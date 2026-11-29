//! Pixy sul desktop (docs/mockup/widget/pixy-desktop-extra.html, docs/WIDGET.md "Pixy sul desktop"): Windows e macOS.
//!
//! Il cervello vive nella finestra principale (widgets/companion): lei manda qui le scelte (`deskpixy_config`) e alla
//! finestra `pixy` lo snapshot da disegnare (evento `deskpixy:state`). Qui sta ciò che riguarda lo schermo e deve
//! correre anche con la principale nascosta: un thread (`deskpixy`) crea e sposta la finestra, la fa camminare sulla
//! barra, la segue col mouse mentre la trascini, lascia passare i clic tranne sul corpo e sulla mini schermata, e la
//! nasconde con un'app a schermo intero sul suo monitor o, se scelto, con la dashboard aperta.
//!
//! La finestra `pixy` (pixy.html, src/pixy-main.tsx) è trasparente, senza bordi, sempre in primo piano, fuori dalla
//! barra delle app e non prende mai il focus (`focusable(false)`, su Windows WS_EX_NOACTIVATE). Per questo il
//! trascinamento non lo fa il sistema (non partirebbe): lo fa questo thread seguendo il cursore.
//!
//! Difese (docs/SICUREZZA.md): la finestra carica solo l'app (`is_app_url`) e ha una capability sua
//! (`capabilities/pixy.json`) con i soli comandi `deskpixy_ready`, `deskpixy_drag`, `deskpixy_panel` e
//! `deskpixy_action`; le azioni sono un elenco chiuso (`Action`), controllato qui, che la principale esegue. Niente DB,
//! file, rete o altri comandi.
//!
//! macOS: un'app a schermo intero sta in uno Spazio suo, dove una finestra normale (anche sempre in primo piano) non
//! compare: lì basta non chiedere di stare in tutti gli Spazi. Linux: non supportato (`deskpixy_supported`).

#![cfg_attr(not(desktop), allow(dead_code, unused_variables, unused_imports))]

use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};

/// Etichetta della finestra (anche in `capabilities/pixy.json`).
pub const WINDOW_LABEL: &str = "pixy";
/// Spazio sopra il corpo per il fumetto, in pixel logici.
const BUBBLE_SPACE: f64 = 96.0;
/// Larghezza minima della finestra a mini schermata chiusa (il fumetto è più largo del corpo).
const MIN_WIDTH: f64 = 230.0;
/// Distanza tra il corpo e la mini schermata.
const PANEL_GAP: f64 = 10.0;
/// Margine dai bordi dell'area di lavoro per la prima posizione "In un angolo".
const CORNER_MARGIN: f64 = 16.0;
/// Velocità della camminata, pixel logici al secondo.
const WALK_SPEED: f64 = 36.0;
/// Col mouse più vicino di così al corpo Pixy si ferma (mockup: "così non è mai sotto il puntatore").
const NEAR_POINTER: f64 = 140.0;
const MAX_PANEL: f64 = 900.0;

/// Le scelte della finestra principale (impostazioni `deskPixy*` per dispositivo e stato del momento).
#[derive(Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Config {
    /// Pixy sul desktop acceso. Spento: la finestra si chiude.
    enabled: bool,
    /// Acceso ma da nascondere adesso (per un'ora, videochiamata).
    hidden: bool,
    /// "bar" o "corner".
    place: String,
    walk: bool,
    drag: bool,
    /// "small", "medium" o "large".
    size: String,
    hide_fullscreen: bool,
    hide_with_dashboard: bool,
    /// Posizione salvata: nome del monitor e centro-x/fondo del corpo in frazioni dell'area di lavoro.
    position: Option<SavedPosition>,
}

#[derive(Deserialize, Serialize, Clone, Debug, PartialEq)]
pub struct SavedPosition {
    monitor: String,
    x: f64,
    y: f64,
}

/// Dove disegnare corpo e mini schermata dentro la finestra, in pixel CSS (evento `deskpixy:layout`).
#[derive(Serialize, Clone, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
struct CssLayout {
    width: f64,
    height: f64,
    body_left: f64,
    body_top: f64,
    body_size: f64,
    /// null = mini schermata chiusa.
    panel: Option<PanelPlace>,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
struct PanelPlace {
    left: f64,
    top: f64,
    /// La mini schermata sta sotto il corpo (Pixy vicino al bordo alto).
    below: bool,
    /// Altezza disponibile: se la mini schermata è più alta scorre.
    height: f64,
}

/// Camminata, per le gambe (evento `deskpixy:motion`).
#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
struct Motion {
    walking: bool,
    /// -1 verso sinistra, 1 verso destra.
    dir: i8,
}

#[derive(Default)]
struct Inner {
    config: Option<Config>,
    running: bool,
    /// Centro-x e fondo del corpo, in pixel fisici dello schermo. None = da calcolare dalla posizione salvata.
    anchor: Option<(f64, f64)>,
    dir: f64,
    /// Trascinamento in corso: distanza tra il cursore e l'ancora.
    drag: Option<(f64, f64)>,
    /// Dove stava l'ancora alla pressione: un clic senza spostamento non salva la posizione.
    drag_from: Option<(f64, f64)>,
    /// Mini schermata aperta: larghezza e altezza in pixel CSS.
    panel: Option<(f64, f64)>,
    css: CssLayout,
    motion: Option<Motion>,
    shown: bool,
    ignoring: Option<bool>,
}

/// Stato di Pixy sul desktop, registrato in lib.rs con `.manage`.
#[derive(Default)]
pub struct DeskPixyState(Arc<Mutex<Inner>>);

fn lock(shared: &Mutex<Inner>) -> MutexGuard<'_, Inner> {
    shared.lock().unwrap_or_else(|e| e.into_inner())
}

fn body_size(size: &str) -> f64 {
    match size {
        "small" => 64.0,
        "large" => 108.0,
        _ => 84.0,
    }
}

/// Windows e macOS: la finestra trasparente regge. Linux no (l'opzione non compare).
#[tauri::command]
pub fn deskpixy_supported() -> bool {
    cfg!(any(windows, target_os = "macos"))
}

/// Dalla finestra principale, a ogni cambio delle scelte.
#[tauri::command]
pub fn deskpixy_config(app: AppHandle, state: State<'_, DeskPixyState>, config: Config) {
    if !deskpixy_supported() {
        return;
    }
    let start = {
        let mut inner = lock(&state.0);
        // un cambio di posto o grandezza non sposta l'ancora: il giro dopo la riappoggia (`clamp_anchor`)
        inner.config = Some(config.clone());
        let start = config.enabled && !inner.running;
        if start {
            inner.running = true;
        }
        start
    };
    if start {
        let shared = state.0.clone();
        let _ = std::thread::Builder::new().name("deskpixy".into()).spawn(move || run(app, shared));
    }
}

/// Dalla finestra `pixy`: è carica. Le si rimanda la disposizione e la principale le rimanda lo stato.
#[tauri::command]
pub fn deskpixy_ready(app: AppHandle, state: State<'_, DeskPixyState>) {
    let (css, motion) = {
        let mut inner = lock(&state.0);
        // pagina (ri)caricata: la mini schermata è chiusa, anche se prima della ricarica era aperta
        inner.panel = None;
        (inner.css.clone(), inner.motion)
    };
    let _ = app.emit_to(WINDOW_LABEL, "deskpixy:layout", css);
    if let Some(m) = motion {
        let _ = app.emit_to(WINDOW_LABEL, "deskpixy:motion", m);
    }
    let _ = app.emit_to("main", "deskpixy:ready", ());
}

/// Dalla finestra `pixy`: pressione (true) e rilascio (false) sul corpo. Solo se il trascinamento è acceso.
#[tauri::command]
pub fn deskpixy_drag(app: AppHandle, state: State<'_, DeskPixyState>, start: bool) {
    let Some(window) = app.get_webview_window(WINDOW_LABEL) else { return };
    let mut inner = lock(&state.0);
    if !start {
        if inner.drag.take().is_some() {
            drop(inner);
            end_drag(&app, &state.0);
        }
        return;
    }
    if !inner.config.as_ref().is_some_and(|c| c.drag) || inner.panel.is_some() {
        return;
    }
    let (Some((ax, ay)), Ok(cursor)) = (inner.anchor, window.cursor_position()) else { return };
    inner.drag = Some((cursor.x - ax, cursor.y - ay));
    inner.drag_from = Some((ax, ay));
}

/// Dalla finestra `pixy`: mini schermata aperta (con la sua grandezza in pixel CSS) o chiusa.
#[tauri::command]
pub fn deskpixy_panel(state: State<'_, DeskPixyState>, open: bool, width: f64, height: f64) {
    let mut inner = lock(&state.0);
    inner.panel = if open && width.is_finite() && height.is_finite() {
        Some((width.clamp(120.0, 600.0), height.clamp(80.0, MAX_PANEL)))
    } else {
        None
    };
}

/// Le sole cose che la finestra `pixy` può chiedere (mini schermata, doppio clic). Le esegue la principale.
#[derive(Deserialize, Serialize, Clone, Debug)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Action {
    OpenDashboard,
    StartPomodoro,
    HideForHour,
    BackToWidget,
    OpenSettings,
    SetWalk { value: bool },
    SetDrag { value: bool },
    SetPlace { value: String },
    SetSize { value: String },
    SetBubbles { value: String },
}

impl Action {
    fn valid(&self) -> bool {
        match self {
            Action::SetPlace { value } => matches!(value.as_str(), "bar" | "corner"),
            Action::SetSize { value } => matches!(value.as_str(), "small" | "medium" | "large"),
            Action::SetBubbles { value } => matches!(value.as_str(), "important" | "all" | "never"),
            _ => true,
        }
    }
}

#[tauri::command]
pub fn deskpixy_action(app: AppHandle, action: Action) {
    if !action.valid() {
        return;
    }
    // le azioni che portano alla dashboard la mostrano subito, anche se la principale sta nel tray
    if matches!(action, Action::OpenDashboard | Action::StartPomodoro | Action::OpenSettings) {
        #[cfg(desktop)]
        crate::app_tray::show_main(&app);
    }
    let _ = app.emit_to("main", "deskpixy:action", action);
}

/// Chiusura dell'app: la finestra nascosta terrebbe aperto il processo.
pub fn shutdown(app: &AppHandle) {
    if let Some(state) = app.try_state::<DeskPixyState>() {
        lock(&state.0).running = false;
    }
    if let Some(w) = app.get_webview_window(WINDOW_LABEL) {
        let _ = w.destroy();
    }
}

#[cfg(desktop)]
fn create_window(app: &AppHandle) -> tauri::Result<tauri::WebviewWindow> {
    tauri::WebviewWindowBuilder::new(app, WINDOW_LABEL, crate::app_page_url("pixy.html"))
        .title("Pixy")
        .transparent(true)
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .minimizable(false)
        .maximizable(false)
        .shadow(false)
        .focused(false)
        .focusable(false)
        .visible(false)
        // Come la finestra principale: carica solo l'app, mai una pagina esterna (avrebbe i comandi di Pixy).
        .on_navigation(crate::is_app_url)
        .build()
}

/// Area di lavoro di un monitor in pixel fisici, con la sua scala.
#[derive(Clone, Copy, Debug)]
struct Area {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
    scale: f64,
}

impl Area {
    fn of(m: &tauri::Monitor) -> Area {
        let wa = m.work_area();
        Area { x: wa.position.x as f64, y: wa.position.y as f64, w: wa.size.width as f64, h: wa.size.height as f64, scale: m.scale_factor() }
    }
    fn contains(&self, x: f64, y: f64) -> bool {
        x >= self.x && x < self.x + self.w && y >= self.y - 1.0 && y <= self.y + self.h + 1.0
    }
}

/// Il monitor che contiene il punto (o il più vicino): nome, area di lavoro e rettangolo intero.
#[cfg(desktop)]
fn monitor_at(app: &AppHandle, x: f64, y: f64) -> Option<(String, Area, (f64, f64, f64, f64))> {
    let monitors = app.available_monitors().ok()?;
    let full = |m: &tauri::Monitor| (m.position().x as f64, m.position().y as f64, m.size().width as f64, m.size().height as f64);
    let dist = |m: &tauri::Monitor| {
        let a = Area::of(m);
        let dx = (a.x - x).max(0.0).max(x - (a.x + a.w));
        let dy = (a.y - y).max(0.0).max(y - (a.y + a.h));
        dx * dx + dy * dy
    };
    let m = monitors
        .iter()
        .find(|m| Area::of(m).contains(x, y))
        .or_else(|| monitors.iter().min_by(|a, b| dist(a).total_cmp(&dist(b))))?;
    Some((m.name().cloned().unwrap_or_default(), Area::of(m), full(m)))
}

/// Ancora iniziale: la posizione salvata (se il monitor c'è ancora) o in basso a destra del monitor principale.
#[cfg(desktop)]
fn initial_anchor(app: &AppHandle, cfg: &Config) -> Option<(f64, f64)> {
    let monitors = app.available_monitors().ok()?;
    if let Some(pos) = &cfg.position {
        if let Some(m) = monitors.iter().find(|m| m.name().is_some_and(|n| *n == pos.monitor)) {
            let a = Area::of(m);
            return Some((a.x + pos.x.clamp(0.0, 1.0) * a.w, a.y + pos.y.clamp(0.0, 1.0) * a.h));
        }
    }
    let primary = app.primary_monitor().ok().flatten().or_else(|| monitors.first().cloned())?;
    let a = Area::of(&primary);
    let b = body_size(&cfg.size) * a.scale;
    let margin = CORNER_MARGIN * a.scale;
    Some((a.x + a.w - margin - b / 2.0 - 40.0 * a.scale, a.y + a.h - if cfg.place == "bar" { 0.0 } else { margin }))
}

/// Tiene il corpo dentro l'area di lavoro; "Sulla barra" lo appoggia al fondo (sopra la barra delle app).
fn clamp_anchor(cfg: &Config, area: Area, (x, y): (f64, f64)) -> (f64, f64) {
    let b = body_size(&cfg.size) * area.scale;
    let half = b / 2.0;
    let cx = x.clamp(area.x + half, (area.x + area.w - half).max(area.x + half));
    // in un angolo: sopra resta il posto del fumetto (la finestra non esce dal monitor)
    let top = (area.y + b + BUBBLE_SPACE * area.scale).min(area.y + area.h);
    let bottom = if cfg.place == "bar" { area.y + area.h } else { y.clamp(top, area.y + area.h) };
    (cx, bottom)
}

/// Rettangoli (fisici) di finestra, corpo e mini schermata, e la disposizione CSS da mandare alla pagina.
struct Geometry {
    window: (f64, f64, f64, f64),
    body: (f64, f64, f64, f64),
    panel: Option<(f64, f64, f64, f64)>,
    css: CssLayout,
}

fn geometry(cfg: &Config, area: Area, (cx, bottom): (f64, f64), panel: Option<(f64, f64)>) -> Geometry {
    let s = area.scale;
    let b = body_size(&cfg.size);
    let base_w = (b * 2.4).max(MIN_WIDTH);
    // la mini schermata va dal lato con più posto (sopra di solito); se non ci sta, è più bassa e scorre
    let panel = panel.map(|(pw, ph)| {
        let room_above = (bottom - area.y) / s - b - PANEL_GAP;
        let room_below = (area.y + area.h - bottom) / s - PANEL_GAP;
        let below = room_above < ph && room_below > room_above;
        let room = if below { room_below } else { room_above };
        (pw, ph.min((room - 8.0).max(80.0)), below)
    });
    let (w, h, below) = match panel {
        None => (base_w, b + BUBBLE_SPACE, false),
        Some((pw, ph, below)) => (base_w.max(pw + 16.0), b + PANEL_GAP + ph, below),
    };
    let (win_w, win_h) = (w * s, h * s);
    let body_top = if below { 0.0 } else { h - b };
    // finestra centrata sul corpo ma dentro l'area di lavoro: vicino al bordo il corpo non è al centro
    let win_x = (cx - win_w / 2.0).clamp(area.x, (area.x + area.w - win_w).max(area.x));
    let win_y = bottom - (body_top + b) * s;
    // centesimi di pixel: senza il rumore della virgola la disposizione non si rimanda a ogni passo
    let round = |v: f64| (v * 100.0).round() / 100.0;
    let body_left = round((cx - win_x) / s - b / 2.0);
    let css_panel = panel.map(|(pw, ph, _)| {
        let left = round((body_left + b / 2.0 - pw / 2.0).clamp(8.0, (w - pw - 8.0).max(8.0)));
        let top = if below { b + PANEL_GAP } else { h - b - PANEL_GAP - ph };
        PanelPlace { left, top, below, height: round(ph) }
    });
    let panel_rect = css_panel.as_ref().zip(panel).map(|(p, (pw, ph, _))| (win_x + p.left * s, win_y + p.top * s, pw * s, ph * s));
    Geometry {
        window: (win_x, win_y, win_w, win_h),
        body: (win_x + body_left * s, win_y + body_top * s, b * s, b * s),
        panel: panel_rect,
        css: CssLayout { width: w, height: h, body_left, body_top, body_size: b, panel: css_panel },
    }
}

fn inside((x, y, w, h): (f64, f64, f64, f64), px: f64, py: f64) -> bool {
    px >= x && px < x + w && py >= y && py < y + h
}

/// Fine del trascinamento: si appoggia (barra o angolo) e la principale salva la posizione.
#[cfg(desktop)]
fn end_drag(app: &AppHandle, shared: &Arc<Mutex<Inner>>) {
    let (cfg, anchor, from) = {
        let mut inner = lock(shared);
        (inner.config.clone(), inner.anchor, inner.drag_from.take())
    };
    let (Some(cfg), Some((x, y))) = (cfg, anchor) else { return };
    let Some((name, area, _)) = monitor_at(app, x, y - 1.0) else { return };
    // un clic (o un tremolio di pochi pixel) non sposta Pixy e non riscrive la posizione
    if let Some((fx, fy)) = from {
        if (x - fx).hypot(y - fy) < 4.0 * area.scale {
            lock(shared).anchor = Some((fx, fy));
            return;
        }
    }
    let (cx, bottom) = clamp_anchor(&cfg, area, (x, y));
    lock(shared).anchor = Some((cx, bottom));
    let saved = SavedPosition { monitor: name, x: (cx - area.x) / area.w, y: (bottom - area.y) / area.h };
    let _ = app.emit_to("main", "deskpixy:moved", saved);
}

#[cfg(not(desktop))]
fn end_drag(_app: &AppHandle, _shared: &Arc<Mutex<Inner>>) {}

/// Piccolo generatore per le soste della camminata (niente dipendenze per due numeri a caso).
struct Lcg(u64);
impl Lcg {
    fn next(&mut self, lo: u64, hi: u64) -> u64 {
        self.0 = self.0.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        lo + (self.0 >> 33) % (hi - lo).max(1)
    }
}

#[cfg(desktop)]
fn run(app: AppHandle, shared: Arc<Mutex<Inner>>) {
    let mut last = Instant::now();
    let mut last_check = Instant::now() - Duration::from_secs(5);
    let mut covered = false;
    let mut rng = Lcg(std::process::id() as u64 ^ 0x9e37_79b9);
    let mut rest_until = Instant::now();
    let mut walk_until = Instant::now() + Duration::from_secs(rng.next(6, 14));
    let mut applied: Option<(f64, f64, f64, f64)> = None;
    let mut was_down = false;
    let mut last_scale = 0.0;

    loop {
        let now = Instant::now();
        let dt = now.duration_since(last).as_secs_f64().min(0.25);
        last = now;

        let (cfg, running) = {
            let inner = lock(&shared);
            (inner.config.clone(), inner.running)
        };
        let Some(cfg) = cfg.filter(|c| c.enabled && running) else {
            // spento: si chiude la finestra (libera la memoria della seconda WebView) e il thread finisce
            if let Some(w) = app.get_webview_window(WINDOW_LABEL) {
                let _ = w.destroy();
            }
            let mut inner = lock(&shared);
            // riacceso mentre si chiudeva: `deskpixy_config` ha visto running e non ha lanciato un altro thread
            if inner.running && inner.config.as_ref().is_some_and(|c| c.enabled) {
                drop(inner);
                continue;
            }
            inner.running = false;
            inner.shown = false;
            inner.ignoring = None;
            inner.drag = None;
            inner.panel = None;
            inner.motion = None;
            inner.css = CssLayout::default();
            return;
        };

        let window = match app.get_webview_window(WINDOW_LABEL) {
            Some(w) => w,
            None => match create_window(&app) {
                Ok(w) => {
                    applied = None;
                    let mut inner = lock(&shared);
                    inner.shown = false;
                    inner.ignoring = None;
                    w
                }
                Err(error) => {
                    // si riprova tra poco finché resta acceso (spento, il giro dopo esce)
                    log::error!("Finestra di Pixy sul desktop non creata: {error}");
                    std::thread::sleep(Duration::from_secs(2));
                    continue;
                }
            },
        };

        // ancora del corpo
        let anchor = {
            let mut inner = lock(&shared);
            if inner.anchor.is_none() {
                inner.anchor = initial_anchor(&app, &cfg);
            }
            inner.anchor
        };
        let Some(mut anchor) = anchor else {
            std::thread::sleep(Duration::from_millis(500));
            continue;
        };
        let Some((_, area, monitor_full)) = monitor_at(&app, anchor.0, anchor.1 - 1.0) else {
            std::thread::sleep(Duration::from_millis(500));
            continue;
        };
        // passato su un monitor con un'altra scala: il sistema può aver ridimensionato la finestra, la si rimette
        if area.scale != last_scale {
            last_scale = area.scale;
            applied = None;
        }
        let cursor = window.cursor_position().ok().map(|p| (p.x, p.y));

        // schermo intero sul monitor di Pixy e dashboard aperta: due volte al secondo
        if now.duration_since(last_check) >= Duration::from_millis(500) {
            last_check = now;
            let fullscreen = cfg.hide_fullscreen && fullscreen_on(monitor_full);
            let dashboard = cfg.hide_with_dashboard
                && app.get_webview_window("main").is_some_and(|m| m.is_visible().unwrap_or(false) && !m.is_minimized().unwrap_or(false));
            covered = fullscreen || dashboard;
        }

        let (dragging, panel) = {
            let inner = lock(&shared);
            (inner.drag, inner.panel)
        };
        let visible = !cfg.hidden && !covered;

        // trascinamento: il corpo segue il cursore (su Windows finisce anche se il rilascio non arriva alla pagina)
        let mut moving = false;
        let mut dragging_now = dragging.is_some();
        if let (Some((ox, oy)), Some((px, py))) = (dragging, cursor) {
            if !button_down() {
                lock(&shared).drag = None;
                end_drag(&app, &shared);
                anchor = lock(&shared).anchor.unwrap_or(anchor);
                dragging_now = false;
            } else {
                anchor = (px - ox, py - oy);
                lock(&shared).anchor = Some(anchor);
                moving = true;
            }
        }

        // camminata sulla barra, con le soste
        let mut motion = Motion { walking: false, dir: if lock(&shared).dir > 0.0 { 1 } else { -1 } };
        if visible && !dragging_now && panel.is_none() && cfg.place == "bar" && cfg.walk {
            let b = body_size(&cfg.size) * area.scale;
            let near = cursor.is_some_and(|(px, py)| {
                let (dx, dy) = (px - anchor.0, py - (anchor.1 - b / 2.0));
                (dx * dx + dy * dy).sqrt() < NEAR_POINTER * area.scale
            });
            if now >= walk_until {
                rest_until = now + Duration::from_secs(rng.next(3, 9));
                walk_until = rest_until + Duration::from_secs(rng.next(6, 15));
            }
            if !near && now >= rest_until {
                let mut inner = lock(&shared);
                if inner.dir == 0.0 {
                    inner.dir = -1.0;
                }
                let (lo, hi) = (area.x + b / 2.0, area.x + area.w - b / 2.0);
                let mut x = anchor.0 + inner.dir * WALK_SPEED * area.scale * dt;
                if x <= lo {
                    x = lo;
                    inner.dir = 1.0;
                } else if x >= hi {
                    x = hi;
                    inner.dir = -1.0;
                }
                anchor = (x, area.y + area.h);
                inner.anchor = Some(anchor);
                motion = Motion { walking: true, dir: if inner.dir > 0.0 { 1 } else { -1 } };
                moving = true;
            }
        }
        if !dragging_now {
            anchor = clamp_anchor(&cfg, area, anchor);
            lock(&shared).anchor = Some(anchor);
        }

        // finestra, disposizione e clic che passano
        let geo = geometry(&cfg, area, anchor, panel);
        let (wx, wy, ww, wh) = geo.window;
        let rounded = (wx.round(), wy.round(), ww.round(), wh.round());
        if applied != Some(rounded) {
            if applied.is_none_or(|a| a.2 != rounded.2 || a.3 != rounded.3) {
                let _ = window.set_size(tauri::PhysicalSize::new(rounded.2 as u32, rounded.3 as u32));
            }
            let _ = window.set_position(tauri::PhysicalPosition::new(rounded.0 as i32, rounded.1 as i32));
            applied = Some(rounded);
        }
        let (css_changed, motion_changed, show_changed) = {
            let mut inner = lock(&shared);
            let c = inner.css != geo.css;
            inner.css = geo.css.clone();
            let m = inner.motion != Some(motion);
            inner.motion = Some(motion);
            let s = inner.shown != visible;
            inner.shown = visible;
            (c, m, s)
        };
        if css_changed {
            let _ = app.emit_to(WINDOW_LABEL, "deskpixy:layout", geo.css.clone());
        }
        if motion_changed {
            let _ = app.emit_to(WINDOW_LABEL, "deskpixy:motion", motion);
        }
        if show_changed {
            if visible {
                let _ = window.show();
                let _ = window.set_always_on_top(true);
            } else {
                let _ = window.hide();
                // nascosto: niente trascinamento a metà e la mini schermata si chiude (non riappare aperta)
                {
                    let mut inner = lock(&shared);
                    inner.drag = None;
                    inner.drag_from = None;
                    inner.panel = None;
                }
                let _ = app.emit_to(WINDOW_LABEL, "deskpixy:outside", ());
            }
        }

        let over = cursor.is_some_and(|(px, py)| inside(geo.body, px, py) || geo.panel.is_some_and(|r| inside(r, px, py)));
        // clic fuori con la mini schermata aperta: la pagina la chiude (solo dove si legge il tasto, Windows)
        if let Some(down) = button_state() {
            if down && !was_down && panel.is_some() && !over && visible {
                let _ = app.emit_to(WINDOW_LABEL, "deskpixy:outside", ());
            }
            was_down = down;
        }
        let ignore = !(over || dragging_now);
        let near_window = cursor.is_some_and(|(px, py)| inside((wx - 60.0, wy - 60.0, ww + 120.0, wh + 120.0), px, py));
        {
            let mut inner = lock(&shared);
            if inner.ignoring != Some(ignore) {
                inner.ignoring = Some(ignore);
                drop(inner);
                let _ = window.set_ignore_cursor_events(ignore);
            }
        }

        // ritmo: fluido mentre si muove, col mouse vicino o la mini schermata aperta (il clic fuori dura ~100 ms),
        // lento altrimenti
        let tick = if !visible {
            250
        } else if moving || dragging_now || near_window || panel.is_some() {
            16
        } else {
            120
        };
        std::thread::sleep(Duration::from_millis(tick));
    }
}

#[cfg(not(desktop))]
fn run(_app: AppHandle, _shared: Arc<Mutex<Inner>>) {}

/// Tasto sinistro del mouse premuto adesso. Fuori da Windows il rilascio lo dice la pagina (`deskpixy_drag(false)`).
#[cfg(windows)]
fn button_down() -> bool {
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON};
    // con i tasti del mouse invertiti nel sistema VK_LBUTTON è comunque il tasto principale fisico: si guardano tutti e due
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::VK_RBUTTON;
    unsafe { (GetAsyncKeyState(VK_LBUTTON as i32) as u16 & 0x8000) != 0 || (GetAsyncKeyState(VK_RBUTTON as i32) as u16 & 0x8000) != 0 }
}

#[cfg(not(windows))]
fn button_down() -> bool {
    true
}

/// Tasto premuto, dove si può sapere (Windows); None altrove.
fn button_state() -> Option<bool> {
    if cfg!(windows) {
        Some(button_down())
    } else {
        None
    }
}

/// Un'app a schermo intero sul monitor dato (x, y, larghezza, altezza fisici): la finestra in primo piano lo copre
/// tutto e non è solo ingrandita (con la barra a scomparsa anche una finestra ingrandita copre il monitor), e non è la
/// scrivania né una finestra di questa app. Un gioco Direct3D esclusivo è la finestra in primo piano sul suo monitor.
#[cfg(windows)]
fn fullscreen_on(monitor: (f64, f64, f64, f64)) -> bool {
    use windows_sys::Win32::Foundation::RECT;
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetClassNameW, GetForegroundWindow, GetWindowRect, GetWindowThreadProcessId, IsZoomed};

    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.is_null() || IsZoomed(hwnd) != 0 {
            return false;
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, &mut pid);
        if pid == std::process::id() {
            return false;
        }
        let mut class = [0u16; 64];
        let n = GetClassNameW(hwnd, class.as_mut_ptr(), class.len() as i32).max(0) as usize;
        let class = String::from_utf16_lossy(&class[..n]);
        if class == "Progman" || class == "WorkerW" || class == "Shell_TrayWnd" {
            return false;
        }
        let mut r = RECT { left: 0, top: 0, right: 0, bottom: 0 };
        if GetWindowRect(hwnd, &mut r) == 0 {
            return false;
        }
        let (mx, my, mw, mh) = monitor;
        r.left as f64 <= mx && r.top as f64 <= my && r.right as f64 >= mx + mw && r.bottom as f64 >= my + mh
    }
}

#[cfg(not(windows))]
fn fullscreen_on(_monitor: (f64, f64, f64, f64)) -> bool {
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cfg(place: &str) -> Config {
        Config {
            enabled: true,
            hidden: false,
            place: place.into(),
            walk: true,
            drag: true,
            size: "medium".into(),
            hide_fullscreen: true,
            hide_with_dashboard: false,
            position: None,
        }
    }

    const AREA: Area = Area { x: 0.0, y: 0.0, w: 1920.0, h: 1032.0, scale: 1.0 };

    #[test]
    fn sulla_barra_si_appoggia_al_fondo() {
        assert_eq!(clamp_anchor(&cfg("bar"), AREA, (500.0, 300.0)), (500.0, 1032.0));
        // mai fuori dai bordi
        assert_eq!(clamp_anchor(&cfg("bar"), AREA, (-50.0, 300.0)).0, 42.0);
    }

    #[test]
    fn nell_angolo_resta_dove_lo_lasci() {
        assert_eq!(clamp_anchor(&cfg("corner"), AREA, (500.0, 300.0)), (500.0, 300.0));
        // in alto resta il posto del fumetto
        assert_eq!(clamp_anchor(&cfg("corner"), AREA, (500.0, 10.0)).1, 84.0 + 96.0);
    }

    #[test]
    fn mini_schermata_sopra_o_sotto() {
        let g = geometry(&cfg("bar"), AREA, (1000.0, 1032.0), Some((300.0, 500.0)));
        assert!(!g.css.panel.unwrap().below);
        assert_eq!(g.css.body_top + g.css.body_size, g.css.height);
        let g = geometry(&cfg("corner"), AREA, (1000.0, 200.0), Some((300.0, 500.0)));
        assert!(g.css.panel.unwrap().below);
        assert_eq!(g.css.body_top, 0.0);
    }

    #[test]
    fn finestra_dentro_lo_schermo_vicino_al_bordo() {
        let g = geometry(&cfg("bar"), AREA, (1878.0, 1032.0), None);
        let (x, _, w, _) = g.window;
        assert!(x + w <= 1920.0);
        // il corpo resta dove deve anche se la finestra non è centrata
        assert!((g.body.0 + g.body.2 / 2.0 - 1878.0).abs() < 0.01);
    }

    #[test]
    fn con_la_scala_al_150_per_cento() {
        let area = Area { scale: 1.5, ..AREA };
        let g = geometry(&cfg("bar"), area, (900.0, 1032.0), None);
        assert_eq!(g.body.2, 84.0 * 1.5);
        assert_eq!(g.css.body_size, 84.0);
    }

    #[test]
    fn mini_schermata_troppo_alta_dal_lato_piu_libero_e_accorciata() {
        // portatile al 200%: area di 540 px CSS, mini schermata da 620
        let area = Area { x: 0.0, y: 0.0, w: 3840.0, h: 1080.0, scale: 2.0 };
        let g = geometry(&cfg("bar"), area, (1900.0, 1080.0), Some((300.0, 620.0)));
        let p = g.css.panel.unwrap();
        assert!(!p.below);
        assert!(p.height < 620.0);
        let (_, y, _, _) = g.window;
        assert!(y >= area.y);
        // in un angolo vicino al bordo alto: sotto, e dentro lo schermo
        let g = geometry(&cfg("corner"), area, (1900.0, 380.0), Some((300.0, 620.0)));
        let p = g.css.panel.unwrap();
        assert!(p.below);
        let (_, y, _, h) = g.window;
        assert!(y + h <= area.y + area.h + 0.01);
    }

    #[test]
    fn nell_angolo_resta_il_posto_del_fumetto() {
        let (_, bottom) = clamp_anchor(&cfg("corner"), AREA, (500.0, 0.0));
        let g = geometry(&cfg("corner"), AREA, (500.0, bottom), None);
        assert!(g.window.1 >= AREA.y);
    }

    #[test]
    fn secondo_monitor_con_barra_a_sinistra() {
        // monitor a sinistra del principale, barra delle app a sinistra (area che parte da x = -1860)
        let area = Area { x: -1860.0, y: 0.0, w: 1860.0, h: 1080.0, scale: 1.25 };
        let (cx, bottom) = clamp_anchor(&cfg("bar"), area, (-1900.0, 10.0));
        assert_eq!(bottom, 1080.0);
        assert!(cx >= area.x + 84.0 * 1.25 / 2.0);
        let g = geometry(&cfg("bar"), area, (cx, bottom), None);
        assert!(g.window.0 >= area.x);
        assert!((g.body.0 + g.body.2 / 2.0 - cx).abs() < 0.05);
    }

    #[test]
    fn disposizione_stabile_mentre_cammina() {
        let a = geometry(&cfg("bar"), AREA, (900.123456, 1032.0), None);
        let b = geometry(&cfg("bar"), AREA, (900.987654, 1032.0), None);
        assert_eq!(a.css, b.css);
    }

    #[test]
    fn config_e_azioni_dal_frontend() {
        let c: Config = serde_json::from_str(
            r#"{"enabled":true,"hidden":false,"place":"corner","walk":false,"drag":true,"size":"large","hideFullscreen":true,"hideWithDashboard":false,"position":{"monitor":"\\\\.\\DISPLAY1","x":0.5,"y":0.9}}"#,
        )
        .unwrap();
        assert_eq!(c.place, "corner");
        assert!(c.position.is_some());
        let a: Action = serde_json::from_str(r#"{"kind":"setSize","value":"small"}"#).unwrap();
        assert!(a.valid());
        let a: Action = serde_json::from_str(r#"{"kind":"hideForHour"}"#).unwrap();
        assert!(matches!(a, Action::HideForHour));
    }

    #[test]
    fn azioni_controllate() {
        assert!(!Action::SetPlace { value: "window".into() }.valid());
        assert!(Action::SetSize { value: "large".into() }.valid());
        assert!(!Action::SetBubbles { value: "x".into() }.valid());
    }
}
