//! Pixy sul desktop (docs/mockup/widget/pixy-desktop-extra.html, docs/WIDGET.md "Pixy sul desktop"): Windows e macOS.
//!
//! Il cervello vive nella finestra principale (widgets/companion): lei manda qui le scelte (`deskpixy_config`) e alla
//! finestra `pixy` lo snapshot da disegnare (evento `deskpixy:state`). Qui sta ciò che riguarda lo schermo e deve
//! correre anche con la principale nascosta: un thread (`deskpixy`) crea e sposta la finestra, la fa muovere
//! (`motion.rs`: sulla barra saltella, in "Esplora" saltella anche lui, sale i fianchi delle finestre, scende col filo, salta, cade
//! se scuoti o chiudi la finestra su cui sta; `world.rs` ricava bordi e fianchi da `windows_list.rs`), la segue col
//! mouse mentre la trascini (e la lancia se la lasci andare in corsa), lascia passare i clic tranne sul corpo, e la
//! nasconde con un'app a schermo intero sul suo monitor o, se scelto, con la dashboard aperta.
//!
//! La finestra `pixy` (pixy.html, src/pixy-main.tsx) è trasparente, senza bordi, sempre in primo piano, fuori dalla
//! barra delle app e non prende mai il focus (`focusable(false)`, su Windows WS_EX_NOACTIVATE). Per questo il
//! trascinamento non lo fa il sistema (non partirebbe): lo fa questo thread seguendo il cursore.
//!
//! Difese (docs/SICUREZZA.md): la finestra carica solo l'app (`is_app_url`) e ha una capability sua
//! (`capabilities/pixy.json`) con i soli comandi `deskpixy_ready`, `deskpixy_drag` e `deskpixy_action`; le azioni
//! sono un elenco chiuso (`Action`: colpetto e doppio clic) che la principale passa al cervello. Niente DB, file,
//! rete o altri comandi.
//!
//! macOS: un'app a schermo intero sta in uno Spazio suo, dove una finestra normale (anche sempre in primo piano) non
//! compare: lì basta non chiedere di stare in tutti gli Spazi. Linux: non supportato (`deskpixy_supported`).

#![cfg_attr(not(desktop), allow(dead_code, unused_variables, unused_imports))]

mod motion;
mod windows_list;
mod world;

use std::sync::{Arc, Mutex, MutexGuard, OnceLock};
use std::time::{Duration, Instant};

use motion::{Event, Input, Lcg, Motion, Mover, Moves, Pose, Rope, SWING_REACH};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};

/// Etichetta della finestra (anche in `capabilities/pixy.json`).
pub const WINDOW_LABEL: &str = "pixy";
/// Spazio sopra il corpo per il fumetto, in pixel logici.
const BUBBLE_SPACE: f64 = 96.0;
/// Larghezza minima della finestra (il fumetto è più largo del corpo).
const MIN_WIDTH: f64 = 230.0;
/// Larghezza della finestra in lati del corpo: margine per la capriola, il lancio e lo schiacciarsi.
const WIDTH_SIDES: f64 = 3.4;
/// Col cursore entro questa distanza dal corpo gli occhi lo seguono.
const POINTER_RANGE: f64 = 420.0;
/// Ogni quanto si rilegge l'elenco delle finestre in "Esplora".
const WINDOWS_EVERY: Duration = Duration::from_millis(250);
/// Margine dai bordi dell'area di lavoro per la prima posizione "In un angolo".
const CORNER_MARGIN: f64 = 16.0;

/// Le scelte della finestra principale (impostazioni `deskPixy*` per dispositivo e stato del momento).
#[derive(Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Config {
    /// Pixy sul desktop acceso. Spento: la finestra si chiude.
    enabled: bool,
    /// Acceso ma da nascondere adesso (per un'ora, videochiamata).
    hidden: bool,
    /// "bar", "corner" o "explore".
    place: String,
    walk: bool,
    drag: bool,
    /// Le azioni accese (una pagina vecchia che non le manda = tutte accese).
    #[serde(default)]
    moves: Moves,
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

/// Dove disegnare il corpo dentro la finestra, in pixel CSS (evento `deskpixy:layout`).
#[derive(Serialize, Clone, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
struct CssLayout {
    width: f64,
    height: f64,
    body_left: f64,
    body_top: f64,
    body_size: f64,
    /// Il fumetto va sotto il corpo (appeso o vicino al bordo alto dello schermo).
    bubble_below: bool,
    /// Appeso alla corda: da dove parte (pixel CSS); la pagina la disegna fino al centro della cima del corpo.
    rope: Option<Point>,
    /// La corda appena lanciata verso il prossimo punto (appeso sotto un soffitto, mentre passa di corda in corda).
    toss: Option<Point>,
}

#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
struct Point {
    x: f64,
    y: f64,
}

/// Occhi verso il cursore, -1..1 come `pointer` di FaceAnimator (evento `deskpixy:pointer`; null = lontano).
#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
struct Pointer {
    x: f64,
    y: f64,
}

#[derive(Default)]
struct Inner {
    config: Option<Config>,
    running: bool,
    /// Centro-x e fondo del corpo, in pixel fisici dello schermo. None = da calcolare dalla posizione salvata.
    anchor: Option<(f64, f64)>,
    /// Il movimento sulla barra e in "Esplora" (None "In un angolo").
    mover: Option<Mover>,
    /// Trascinamento in corso: distanza tra il cursore e l'ancora.
    drag: Option<(f64, f64)>,
    /// Dove stava l'ancora alla pressione: un clic senza spostamento non salva la posizione.
    drag_from: Option<(f64, f64)>,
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

/// Secondi da quando è partito il primo Pixy (l'orologio del movimento).
fn clock() -> f64 {
    static START: OnceLock<Instant> = OnceLock::new();
    START.get_or_init(Instant::now).elapsed().as_secs_f64()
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
        let inner = lock(&state.0);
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
    if !inner.config.as_ref().is_some_and(|c| c.drag) {
        return;
    }
    let (Some((ax, ay)), Ok(cursor)) = (inner.anchor, window.cursor_position()) else { return };
    inner.drag = Some((cursor.x - ax, cursor.y - ay));
    inner.drag_from = Some((ax, ay));
    if let Some(m) = inner.mover.as_mut() {
        m.grab(clock());
    }
}

/// Le sole cose che la finestra `pixy` può chiedere: le interazioni col corpo. La principale le passa al cervello.
#[derive(Deserialize, Serialize, Clone, Debug)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Action {
    /// Clic sul corpo: un colpetto.
    Poke,
    /// Doppio clic: un saltello contento.
    DoubleClick,
}

#[tauri::command]
pub fn deskpixy_action(app: AppHandle, action: Action) {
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

/// Rettangoli (fisici) di finestra e corpo, e la disposizione CSS da mandare alla pagina.
struct Geometry {
    window: (f64, f64, f64, f64),
    body: (f64, f64, f64, f64),
    css: CssLayout,
}

/// Come sta adesso: fumetto sotto, corda (pixel fisici) e spazio in più sotto il corpo per l'animazione.
#[derive(Clone, Copy, Debug, Default)]
struct Look {
    below: bool,
    rope: Option<Rope>,
    extra_below: f64,
}

fn geometry(cfg: &Config, area: Area, (cx, bottom): (f64, f64), look: Look) -> Geometry {
    let s = area.scale;
    let b = body_size(&cfg.size);
    let mut w = (b * WIDTH_SIDES).max(MIN_WIDTH);
    // appeso: larga abbastanza per la corda lanciata di lato e per il pendolo (resta uguale finché è appeso)
    if look.rope.is_some() {
        // ma mai più larga del monitor
        w = w.max(2.0 * (SWING_REACH + b / 2.0 + 6.0)).min(area.w / s);
    }
    // margine per schiacciarsi e girare nel salto, dalla parte opposta al fumetto
    let pad = (b * 0.3).round();
    let (top_space, bottom_space) = if look.below { (pad, BUBBLE_SPACE) } else { (BUBBLE_SPACE, pad) };
    let win_w = w * s;
    // finestra centrata sul corpo ma dentro l'area di lavoro: vicino al bordo il corpo non è al centro
    let win_x = (cx - win_w / 2.0).clamp(area.x, (area.x + area.w - win_w).max(area.x));
    // appeso: la finestra parte dal punto della corda (col posto per il fumetto sopra, se va sopra) e ha l'altezza
    // della corda più lunga di questa discesa: non cambia mentre la corda si allunga
    let (win_y, h) = match look.rope {
        Some(r) => {
            let above = if look.below { 2.0 } else { BUBBLE_SPACE };
            // mai sopra il monitor (appeso al bordo alto dello schermo la corda parte proprio lì)
            let y = (r.anchor.1 - above * s).max(area.y.min(r.anchor.1));
            (y, (r.anchor.1 - y) / s + r.room / s + bottom_space)
        }
        None => (bottom - (top_space + b) * s, top_space + b + bottom_space + look.extra_below / s),
    };
    // centesimi di pixel: senza il rumore della virgola la disposizione non si rimanda a ogni passo
    let cents = |v: f64| (v * 100.0).round() / 100.0;
    let body_left = cents((cx - win_x) / s - b / 2.0);
    let body_top = cents((bottom - win_y) / s - b);
    Geometry {
        window: (win_x, win_y, win_w, h * s),
        body: (win_x + body_left * s, win_y + body_top * s, b * s, b * s),
        css: CssLayout {
            width: w,
            height: h,
            body_left,
            body_top,
            body_size: b,
            bubble_below: look.below,
            rope: look.rope.map(|r| Point { x: cents((r.anchor.0 - win_x) / s), y: cents((r.anchor.1 - win_y) / s) }),
            toss: look.rope.and_then(|r| r.toss).map(|(x, y)| Point { x: cents((x - win_x) / s), y: cents((y - win_y) / s) }),
        },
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
    let still = from.is_some_and(|(fx, fy)| (x - fx).hypot(y - fy) < 4.0 * area.scale);
    {
        let mut inner = lock(shared);
        if let Some(m) = inner.mover.as_mut() {
            // sulla barra e in Esplora: lasciato andare cade o vola; la posizione si salva quando è di nuovo fermo
            if m.release(clock(), area.scale, !still, cfg.moves.throw) == Some(Event::Thrown) {
                drop(inner);
                let _ = app.emit_to("main", "deskpixy:event", Event::Thrown);
            }
            return;
        }
        if still {
            inner.anchor = from;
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

/// Salva la posizione (fermo di nuovo dopo un trascinamento o un lancio, sulla barra e in Esplora).
#[cfg(desktop)]
fn save_position(app: &AppHandle, (cx, bottom): (f64, f64)) {
    let Some((name, area, _)) = monitor_at(app, cx, bottom - 1.0) else { return };
    let saved = SavedPosition { monitor: name, x: ((cx - area.x) / area.w).clamp(0.0, 1.0), y: ((bottom - area.y) / area.h).clamp(0.0, 1.0) };
    let _ = app.emit_to("main", "deskpixy:moved", saved);
}

#[cfg(desktop)]
fn run(app: AppHandle, shared: Arc<Mutex<Inner>>) {
    let mut last = Instant::now();
    let mut last_check = Instant::now() - Duration::from_secs(5);
    let mut covered = false;
    let mut rng = Lcg(std::process::id() as u64 ^ 0x9e37_79b9);
    let mut applied: Option<(f64, f64, f64, f64)> = None;
    let mut last_scale = 0.0;
    // il mondo di Esplora: finestre (riletto ogni 250 ms) e bordi/fianchi ricavati
    let mut windows: Vec<world::Win> = Vec::new();
    let mut last_list = Instant::now() - WINDOWS_EVERY;
    let mut built: Option<(world::World, (i64, i64, i64, i64), u64, bool)> = None;
    let mut last_pointer: Option<Option<(i32, i32)>> = None;

    loop {
        let now = Instant::now();
        let dt = now.duration_since(last).as_secs_f64().min(0.25);
        last = now;
        let t = clock();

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
            inner.motion = None;
            inner.mover = None;
            inner.css = CssLayout::default();
            return;
        };

        let window = match app.get_webview_window(WINDOW_LABEL) {
            Some(w) => w,
            None => match create_window(&app) {
                Ok(w) => {
                    applied = None;
                    last_pointer = None;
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

        let dragging = lock(&shared).drag;
        let visible = !cfg.hidden && !covered;
        let b = body_size(&cfg.size) * area.scale;
        let physics = cfg.place != "corner";
        let explore = cfg.place == "explore";
        let mut events: Vec<Event> = Vec::new();

        // trascinamento: il corpo segue il cursore (su Windows finisce anche se il rilascio non arriva alla pagina)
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
            }
        }

        // sulla barra e in Esplora: il movimento (motion.rs) nel mondo del monitor (world.rs)
        let mut motion = Motion { pose: Pose::Rest, dir: -1, step: 0, dur_ms: 0 };
        let mut look = Look::default();
        if physics {
            let area_rect = world::Rect { x: area.x, y: area.y, w: area.w, h: area.h };
            if explore && visible && now.duration_since(last_list) >= WINDOWS_EVERY {
                last_list = now;
                windows = windows_list::list();
                built = None;
            }
            if !explore {
                windows.clear();
            }
            let key = (area.x as i64, area.y as i64, area.w as i64, area.h as i64);
            // mondo nuovo (elenco delle finestre, area di lavoro, grandezza o scelta cambiata): si ricontrolla
            // dove sta, anche sulla barra (barra delle app più alta o più bassa, da Esplora alla barra)
            let mut rebuilt = false;
            if built.as_ref().is_none_or(|(_, k, size, e)| *k != key || *size != b.to_bits() || *e != explore) {
                built = Some((world::build(area_rect, &windows, b, explore), key, b.to_bits(), explore));
                rebuilt = true;
            }
            let world_now = &built.as_ref().expect("appena costruito").0;
            let mut inner = lock(&shared);
            let mover = inner.mover.get_or_insert_with(|| Mover::new(anchor.0, anchor.1, t, rng.next(1, u64::MAX)));
            if dragging_now {
                if !mover.dragged() {
                    mover.grab(t);
                }
                mover.drag_to(t, anchor.0, anchor.1);
                motion.pose = Pose::Dragged;
            } else if visible {
                if rebuilt {
                    mover.check_support(world_now, &mut events);
                }
                if let Some(id) = mover.owner_id() {
                    mover.track(t, windows_list::rect_of(id), area.scale, cfg.moves.shake, &mut events);
                }
                let input = Input {
                    t,
                    dt,
                    world: world_now,
                    size: b,
                    scale: area.scale,
                    explore,
                    walk: cfg.walk,
                    pointer: cursor,
                    moves: cfg.moves,
                };
                motion = mover.step(&input, &mut events);
            }
            anchor = (mover.cx, mover.bottom);
            look = Look {
                below: mover.hanging() || anchor.1 - b - BUBBLE_SPACE * area.scale < area.y,
                rope: mover.rope(b),
                extra_below: mover.reach_below(b),
            };
            inner.anchor = Some(anchor);
        } else {
            let mut inner = lock(&shared);
            inner.mover = None;
            if !dragging_now {
                anchor = clamp_anchor(&cfg, area, anchor);
                inner.anchor = Some(anchor);
            }
            if dragging_now {
                motion.pose = Pose::Dragged;
            }
        }
        for event in events {
            if event == Event::Settled {
                save_position(&app, anchor);
            } else {
                let _ = app.emit_to("main", "deskpixy:event", event);
            }
        }

        // finestra, disposizione e clic che passano
        let geo = geometry(&cfg, area, anchor, look);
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
                // nascosto: niente trascinamento a metà
                let mut inner = lock(&shared);
                inner.drag = None;
                inner.drag_from = None;
            }
        }

        // occhi verso il cursore quando è vicino (a passi di 0,05: niente eventi per ogni pixel)
        let (bx, by, bw, bh) = geo.body;
        let (bcx, bcy) = (bx + bw / 2.0, by + bh / 2.0);
        // "Mi guarda" spento: niente occhi verso il cursore
        let pointer = cursor.filter(|(px, py)| cfg.moves.look && (px - bcx).hypot(py - bcy) < POINTER_RANGE * area.scale).map(|(px, py)| {
            let reach = bw / 2.0 + 160.0 * area.scale;
            ((((px - bcx) / reach).clamp(-1.0, 1.0) * 20.0).round() as i32, (((py - bcy) / reach).clamp(-0.8, 0.8) * 20.0).round() as i32)
        });
        if visible && last_pointer != Some(pointer) {
            last_pointer = Some(pointer);
            let payload = pointer.map(|(x, y)| Pointer { x: x as f64 / 20.0, y: y as f64 / 20.0 });
            let _ = app.emit_to(WINDOW_LABEL, "deskpixy:pointer", payload);
        }

        let over = cursor.is_some_and(|(px, py)| inside(geo.body, px, py));
        let ignore = !(over || dragging_now);
        {
            let mut inner = lock(&shared);
            if inner.ignoring != Some(ignore) {
                inner.ignoring = Some(ignore);
                drop(inner);
                let _ = window.set_ignore_cursor_events(ignore);
            }
        }

        // ritmo: fluido mentre si muove, sta su una finestra (per seguirla e sentire la scossa) o col mouse vicino
        let on_window = lock(&shared).mover.as_ref().is_some_and(|m| m.owner_id().is_some());
        let still = matches!(motion.pose, Pose::Rest | Pose::Peek | Pose::Dizzy);
        let tick = if !visible {
            250
        } else if !still || dragging_now || on_window || pointer.is_some() {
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
            moves: Moves::default(),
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
    fn finestra_dentro_lo_schermo_vicino_al_bordo() {
        let g = geometry(&cfg("bar"), AREA, (1878.0, 1032.0), Look::default());
        let (x, _, w, _) = g.window;
        assert!(x + w <= 1920.0);
        // il corpo resta dove deve anche se la finestra non è centrata
        assert!((g.body.0 + g.body.2 / 2.0 - 1878.0).abs() < 0.01);
    }

    #[test]
    fn con_la_scala_al_150_per_cento() {
        let area = Area { scale: 1.5, ..AREA };
        let g = geometry(&cfg("bar"), area, (900.0, 1032.0), Look::default());
        assert_eq!(g.body.2, 84.0 * 1.5);
        assert_eq!(g.css.body_size, 84.0);
    }

    #[test]
    fn nell_angolo_resta_il_posto_del_fumetto() {
        let (_, bottom) = clamp_anchor(&cfg("corner"), AREA, (500.0, 0.0));
        let g = geometry(&cfg("corner"), AREA, (500.0, bottom), Look::default());
        assert!(g.window.1 >= AREA.y);
        assert_eq!(g.css.body_top, BUBBLE_SPACE);
    }

    #[test]
    fn fumetto_sopra_o_sotto_ha_il_suo_posto() {
        let pad = (84.0f64 * 0.3).round();
        let g = geometry(&cfg("bar"), AREA, (900.0, 1032.0), Look::default());
        assert_eq!(g.css.body_top, BUBBLE_SPACE);
        assert_eq!(g.css.height - g.css.body_top - 84.0, pad);
        assert_eq!(g.body.1 + g.body.3, 1032.0);
        let g = geometry(&cfg("bar"), AREA, (900.0, 600.0), Look { below: true, ..Look::default() });
        assert_eq!(g.css.body_top, pad);
        assert_eq!(g.css.height - g.css.body_top - 84.0, BUBBLE_SPACE);
        assert_eq!(g.body.1 + g.body.3, 600.0);
    }

    #[test]
    fn appeso_la_finestra_contiene_corda_corpo_e_fumetto() {
        // calato dall'angolo (400, 300) con la corda più lunga di 500: la finestra parte sopra il punto della corda
        // (posto per il fumetto) e arriva sotto la corda più lunga; il corpo è dentro a qualunque lunghezza
        let rope = Rope { anchor: (400.0, 300.0), toss: Some((520.0, 300.0)), room: 500.0 + 84.0 };
        for len in [0.0, 250.0, 500.0] {
            let g = geometry(&cfg("explore"), AREA, (444.0, 300.0 + len + 84.0), Look { rope: Some(rope), ..Look::default() });
            let (wx, wy, ww, wh) = g.window;
            assert_eq!(wy, 300.0 - BUBBLE_SPACE);
            assert_eq!(wh, BUBBLE_SPACE + 584.0 + (84.0f64 * 0.3).round());
            assert!(g.body.1 >= wy && g.body.1 + g.body.3 <= wy + wh);
            let (r, t) = (g.css.rope.unwrap(), g.css.toss.unwrap());
            assert_eq!((r.x, r.y), (400.0 - wx, BUBBLE_SPACE));
            assert!(t.x >= 0.0 && t.x <= ww && r.x >= 0.0);
        }
        // girando sullo spigolo il corpo scende di un lato: la finestra lo contiene
        let g = geometry(&cfg("explore"), AREA, (900.0, 600.0), Look { extra_below: 84.0, ..Look::default() });
        assert!(g.window.1 + g.window.3 >= 600.0 + 84.0);
    }

    #[test]
    fn secondo_monitor_con_barra_a_sinistra() {
        // monitor a sinistra del principale, barra delle app a sinistra (area che parte da x = -1860)
        let area = Area { x: -1860.0, y: 0.0, w: 1860.0, h: 1080.0, scale: 1.25 };
        let (cx, bottom) = clamp_anchor(&cfg("bar"), area, (-1900.0, 10.0));
        assert_eq!(bottom, 1080.0);
        assert!(cx >= area.x + 84.0 * 1.25 / 2.0);
        let g = geometry(&cfg("bar"), area, (cx, bottom), Look::default());
        assert!(g.window.0 >= area.x);
        assert!((g.body.0 + g.body.2 / 2.0 - cx).abs() < 0.05);
    }

    #[test]
    fn disposizione_stabile_mentre_cammina() {
        let a = geometry(&cfg("bar"), AREA, (900.123456, 1032.0), Look::default());
        let b = geometry(&cfg("bar"), AREA, (900.987654, 1032.0), Look::default());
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
        // senza "moves" (pagina vecchia): tutte accese
        assert_eq!(c.moves, Moves::default());
        let c: Config = serde_json::from_str(
            r#"{"enabled":true,"hidden":false,"place":"explore","walk":true,"drag":true,"moves":{"climb":false,"thread":true,"jump":true,"hang":false,"peek":true,"approach":true,"look":false,"throw":false,"shake":true},"size":"small","hideFullscreen":true,"hideWithDashboard":false,"position":null}"#,
        )
        .unwrap();
        assert!(!c.moves.climb && !c.moves.hang && !c.moves.look && !c.moves.throw && c.moves.shake);
        let a: Action = serde_json::from_str(r#"{"kind":"poke"}"#).unwrap();
        assert!(matches!(a, Action::Poke));
        let a: Action = serde_json::from_str(r#"{"kind":"doubleClick"}"#).unwrap();
        assert!(matches!(a, Action::DoubleClick));
    }

    #[test]
    fn azioni_controllate() {
        // la finestra pixy non può chiedere altro: le vecchie azioni della mini schermata non passano
        assert!(serde_json::from_str::<Action>(r#"{"kind":"openDashboard"}"#).is_err());
        assert!(serde_json::from_str::<Action>(r#"{"kind":"setSize","value":"small"}"#).is_err());
    }
}
