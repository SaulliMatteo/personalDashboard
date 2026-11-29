//! Come si muove Pixy sulla barra e in "Esplora" (puro, provato con `cargo test`; mockup
//! docs/mockup/widget/pixy-desktop-vivo.html). Niente braccia né gambe: si sposta a saltellini (in Ombra scivola),
//! sale i fianchi a gradini, scende col filo, salta, cade, vola lanciato.
//!
//! Tempi in secondi (`t` cresce sempre), posizioni in pixel fisici: `cx` = centro, `bottom` = fondo del corpo.
//! Le velocità e le distanze sono in pixel logici e si moltiplicano per la scala del monitor.

use serde::{Deserialize, Serialize};

use super::world::{Ledge, Rect, Side, Wall, World};

/// Un gradino della salita: il corpo si allunga e si ritira, sale di un terzo abbondante del lato.
pub const CLIMB_S: f64 = 0.6;
const CLIMB_STEP: f64 = 0.35;
/// Camminata a saltelli (sulla barra e in Esplora), pixel logici al secondo.
pub const HOP_SPEED: f64 = 36.0;
const GRAVITY: f64 = 2600.0;
const MAX_SPEED: f64 = 4200.0;
/// Lasciato andare più veloce di così: è un lancio.
const THROWN_MIN: f64 = 450.0;
/// Atterrato più forte di così: stordito.
const DIZZY_SPEED: f64 = 1500.0;
/// Sotto questa velocità non è un atterraggio (nessuno schiacciamento): è già appoggiato.
const SOFT_SPEED: f64 = 120.0;
const LAND_S: f64 = 0.35;
const DIZZY_S: f64 = 1.8;
/// Col mouse più vicino di così si ferma e lo guarda.
pub const NEAR_POINTER: f64 = 140.0;
/// Il filo sotto il soffitto quando è appeso a testa in giù.
pub const HANG_THREAD: f64 = 16.0;
const THREAD_SPEED: f64 = 110.0;
/// Fin dove salta: in orizzontale e in su.
const JUMP_DX: f64 = 420.0;
const JUMP_UP: f64 = 260.0;
/// Un fianco che finisce più in alto di così sopra il bordo non si raggiunge con un salto.
const WALL_REACH: f64 = 300.0;
/// Scossa: inversioni di direzione in un secondo e ampiezza (pixel logici) per mollare la presa.
const SHAKE_REVERSALS: usize = 3;
const SHAKE_SPAN: f64 = 30.0;

/// La posa che la finestra `pixy` disegna (desk.css, `data-pose`).
#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Pose {
    Rest,
    Look,
    Hop,
    Climb,
    Peek,
    Thread,
    Hang,
    Jump,
    Shake,
    Thrown,
    Fall,
    Land,
    Dizzy,
    Dragged,
}

/// Evento `deskpixy:motion`: posa, verso, contatore dei passi (ogni passo fa ripartire l'animazione) e durata.
#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Motion {
    pub pose: Pose,
    /// -1 verso sinistra, 1 verso destra.
    pub dir: i8,
    pub step: u32,
    /// Durata di un passo o del salto, in millisecondi.
    pub dur_ms: u32,
}

/// Cose successe che il cervello fa commentare (evento `deskpixy:event` alla principale).
#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Event {
    /// Lasciato andare in corsa.
    Thrown,
    /// Caduto: la finestra sotto è sparita o l'hai scossa troppo.
    Fell,
    /// Atterrato forte.
    Dizzy,
    /// Hai cominciato a scuotere la finestra su cui sta.
    Shaken,
    /// Fermo di nuovo dopo un trascinamento o un lancio: la posizione si salva.
    Settled,
}

/// Piccolo generatore per le scelte a caso (niente dipendenze per due numeri).
pub struct Lcg(pub u64);
impl Lcg {
    pub fn next(&mut self, lo: u64, hi: u64) -> u64 {
        self.0 = self.0.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        lo + (self.0 >> 33) % (hi - lo).max(1)
    }
    fn secs(&mut self, lo: f64, hi: f64) -> f64 {
        lo + (hi - lo) * self.next(0, 1000) as f64 / 1000.0
    }
}

/// Riconosce la scossa della finestra su cui sta: inversioni di direzione nell'ultimo secondo e ampiezza.
#[derive(Default)]
pub struct ShakeMeter {
    /// (t, x, y) della finestra.
    samples: Vec<(f64, f64, f64)>,
    told: bool,
}

impl ShakeMeter {
    fn clear(&mut self) {
        self.samples.clear();
        self.told = false;
    }

    /// Ritorna (scossa in corso, da mollare la presa).
    fn feed(&mut self, t: f64, x: f64, y: f64, scale: f64) -> (bool, bool) {
        self.samples.push((t, x, y));
        self.samples.retain(|s| t - s.0 <= 1.0);
        let min_move = 2.0 * scale;
        let reversals = |axis: fn(&(f64, f64, f64)) -> f64| {
            let mut count = 0;
            let mut last_sign = 0.0;
            let mut prev = axis(&self.samples[0]);
            for s in &self.samples[1..] {
                let d = axis(s) - prev;
                if d.abs() >= min_move {
                    let sign = d.signum();
                    if last_sign != 0.0 && sign != last_sign {
                        count += 1;
                    }
                    last_sign = sign;
                    prev = axis(s);
                }
            }
            count
        };
        let span = |axis: fn(&(f64, f64, f64)) -> f64| {
            let (lo, hi) = self.samples.iter().map(axis).fold((f64::MAX, f64::MIN), |(a, b), v| (a.min(v), b.max(v)));
            hi - lo
        };
        let rev = reversals(|s| s.1).max(reversals(|s| s.2));
        let amp = span(|s| s.1).max(span(|s| s.2));
        let recent = self.samples.len() >= 2 && {
            let n = self.samples.len();
            let (a, b) = (self.samples[n - 2], self.samples[n - 1]);
            (a.1 - b.1).abs() + (a.2 - b.2).abs() > 0.5
        };
        (rev >= 1 && recent, rev >= SHAKE_REVERSALS && amp >= SHAKE_SPAN * scale)
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum Goal {
    None,
    /// Cammina fino a quell'istante.
    Wander(f64),
    /// Va fino a x (verso il mouse) e si ferma.
    Toward(f64),
    Climb(Wall),
    Jump(Ledge, f64),
    Thread(f64),
    Peek(f64),
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum After {
    Land(Ledge),
    Climb(Wall),
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum ThreadPhase {
    Down,
    Wait(f64),
    Up,
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum Mode {
    Ground { ledge: Ledge, goal: Goal, next_step: f64, peek_until: f64 },
    Climb { wall: Wall, next_step: f64 },
    Thread { ledge: Ledge, edge: f64, len: f64, target: f64, phase: ThreadPhase },
    Hang { until: f64 },
    Jump { from: (f64, f64), to: (f64, f64), t0: f64, dur: f64, peak: f64, then: After },
    Air { vx: f64, vy: f64, thrown: bool },
    Land { ledge: Ledge, until: f64 },
    Dizzy { ledge: Ledge, until: f64 },
    Dragged,
}

/// Le azioni che si possono spegnere una per una (impostazioni `deskPixy*` di DeskOptions); tutte accese di default.
#[derive(Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(default)]
pub struct Moves {
    /// Sale i fianchi delle finestre e dello schermo.
    pub climb: bool,
    /// Scende col filo dal bordo di una finestra.
    pub thread: bool,
    /// Salta da un bordo all'altro.
    pub jump: bool,
    /// Si appende in cima allo schermo (senza, non sale i bordi dello schermo: porterebbero solo lì).
    pub hang: bool,
    /// Si affaccia dal bordo di una finestra.
    pub peek: bool,
    /// Ogni tanto va incontro al mouse.
    pub approach: bool,
    /// Si ferma e guarda il mouse vicino, e gli occhi lo seguono.
    pub look: bool,
    /// Lasciato andare in corsa vola; senza, cade e basta.
    pub throw: bool,
    /// Scuotendo la finestra su cui sta molla la presa.
    pub shake: bool,
}

impl Default for Moves {
    fn default() -> Self {
        Moves { climb: true, thread: true, jump: true, hang: true, peek: true, approach: true, look: true, throw: true, shake: true }
    }
}

/// Ciò che serve a un passo del movimento.
pub struct Input<'a> {
    pub t: f64,
    pub dt: f64,
    pub world: &'a World,
    /// Lato del corpo in pixel fisici.
    pub size: f64,
    pub scale: f64,
    /// "Esplora" (finestre, fianchi, filo, salti); false = "Sulla barra".
    pub explore: bool,
    /// "Cammina da solo".
    pub walk: bool,
    /// Il cursore, in pixel fisici.
    pub pointer: Option<(f64, f64)>,
    pub moves: Moves,
}

pub struct Mover {
    pub cx: f64,
    pub bottom: f64,
    mode: Mode,
    dir: f64,
    step: u32,
    /// La finestra su cui sta (o a cui si tiene), col rettangolo dell'ultima volta.
    owner: Option<(isize, Rect)>,
    shake: ShakeMeter,
    shaking: bool,
    rng: Lcg,
    think_at: f64,
    /// Dopo un trascinamento o un lancio: all'arrivo si salva la posizione.
    save_on_land: bool,
    /// Trascinamento: gli ultimi punti (t, x, y) per la velocità del lancio.
    drag_samples: Vec<(f64, f64, f64)>,
    /// Lo spostamento del gradino in corso (salita), fatto alla fine del passo: l'animazione parte dal
    /// posto di prima e finisce dove va il corpo (desk.css).
    pending: (f64, f64),
    pending_at: f64,
    /// Com'era prima della pressione: un clic senza spostamento lo rimette com'era.
    before_grab: Option<(Mode, f64, f64, Option<(isize, Rect)>)>,
}

impl Mover {
    /// Parte da fermo in quel punto: se è sospeso, cade.
    pub fn new(cx: f64, bottom: f64, t: f64, seed: u64) -> Mover {
        Mover {
            cx,
            bottom,
            mode: Mode::Air { vx: 0.0, vy: 0.0, thrown: false },
            dir: -1.0,
            step: 0,
            owner: None,
            shake: ShakeMeter::default(),
            shaking: false,
            rng: Lcg(seed),
            think_at: t + 2.0,
            save_on_land: false,
            drag_samples: Vec::new(),
            pending: (0.0, 0.0),
            pending_at: 0.0,
            before_grab: None,
        }
    }

    /// La finestra da seguire (se ce n'è una): il giro la rilegge ogni volta e la passa a `track`.
    pub fn owner_id(&self) -> Option<isize> {
        self.owner.map(|o| o.0)
    }

    /// Il punto da cui parte il filo (in pixel fisici, y), quando è appeso.
    pub fn thread_top(&self, area: &Rect) -> Option<f64> {
        match self.mode {
            Mode::Thread { ledge, .. } => Some(ledge.y),
            Mode::Hang { .. } => Some(area.y),
            _ => None,
        }
    }

    pub fn hanging(&self) -> bool {
        matches!(self.mode, Mode::Hang { .. })
    }

    pub fn dragged(&self) -> bool {
        matches!(self.mode, Mode::Dragged)
    }

    fn set_owner(&mut self, owner: Option<isize>, world: &World) {
        let _ = world;
        self.owner = owner.map(|id| (id, Rect { x: f64::NAN, y: f64::NAN, w: 0.0, h: 0.0 }));
        self.shake.clear();
        self.shaking = false;
    }

    fn fall(&mut self, vx: f64, vy: f64, thrown: bool) {
        self.pending = (0.0, 0.0);
        self.mode = Mode::Air { vx, vy, thrown };
        self.owner = None;
        self.shake.clear();
        self.shaking = false;
    }

    fn ground(&mut self, ledge: Ledge, t: f64) {
        self.mode = Mode::Ground { ledge, goal: Goal::None, next_step: t, peek_until: 0.0 };
        self.owner = ledge.owner.map(|id| (id, Rect { x: f64::NAN, y: f64::NAN, w: 0.0, h: 0.0 }));
        self.think_at = t + 1.0;
    }

    /// Inizio del trascinamento.
    pub fn grab(&mut self, t: f64) {
        if !self.dragged() {
            // un passo a metà si conclude: la posa di prima riparte da lì
            self.cx += self.pending.0;
            self.bottom += self.pending.1;
            self.pending = (0.0, 0.0);
            self.before_grab = Some((self.mode, self.cx, self.bottom, self.owner));
        }
        self.mode = Mode::Dragged;
        self.owner = None;
        self.shake.clear();
        self.shaking = false;
        self.drag_samples.clear();
        self.drag_samples.push((t, self.cx, self.bottom));
    }

    /// Durante il trascinamento: il corpo segue il cursore.
    pub fn drag_to(&mut self, t: f64, cx: f64, bottom: f64) {
        self.cx = cx;
        self.bottom = bottom;
        self.drag_samples.push((t, cx, bottom));
        self.drag_samples.retain(|s| t - s.0 <= 0.1);
    }

    /// Lasciato andare: con la velocità degli ultimi 100 ms vola (lancio, se `throw`) o cade. `moved` false = era un
    /// clic: torna com'era (anche a metà salita o appeso al filo).
    pub fn release(&mut self, t: f64, scale: f64, moved: bool, throw: bool) -> Option<Event> {
        let before = self.before_grab.take();
        if !moved {
            if let Some((mode, cx, bottom, owner)) = before {
                self.mode = mode;
                self.cx = cx;
                self.bottom = bottom;
                // il rettangolo si rilegge: intanto la finestra può essersi mossa
                self.owner = owner.map(|(id, _)| (id, Rect { x: f64::NAN, y: f64::NAN, w: 0.0, h: 0.0 }));
                return None;
            }
        }
        if !self.dragged() {
            return None;
        }
        self.drag_samples.retain(|s| t - s.0 <= 0.1);
        let (vx, vy) = match (self.drag_samples.first(), self.drag_samples.last()) {
            (Some(a), Some(b)) if b.0 - a.0 > 0.01 => ((b.1 - a.1) / (b.0 - a.0), (b.2 - a.2) / (b.0 - a.0)),
            _ => (0.0, 0.0),
        };
        let max = MAX_SPEED * scale;
        let (vx, vy) = (vx.clamp(-max, max), vy.clamp(-max, max));
        let thrown = throw && vx.hypot(vy) >= THROWN_MIN * scale;
        self.save_on_land = true;
        if thrown {
            self.fall(vx, vy, true);
            Some(Event::Thrown)
        } else {
            self.fall(0.0, 0.0, false);
            None
        }
    }

    /// La finestra su cui sta, riletta adesso (None = chiusa, ridotta o nascosta): la segue, o cade. `shake` false =
    /// scossa, la segue senza mollare la presa.
    pub fn track(&mut self, t: f64, rect: Option<Rect>, scale: f64, shake: bool, events: &mut Vec<Event>) {
        let Some((id, last)) = self.owner else { return };
        let Some(r) = rect else {
            self.fall(0.0, 0.0, false);
            events.push(Event::Fell);
            return;
        };
        self.owner = Some((id, r));
        if last.x.is_nan() {
            self.shake.feed(t, r.x, r.y, scale);
            return;
        }
        let (dx, dy) = (r.x - last.x, r.y - last.y);
        if dx != 0.0 || dy != 0.0 {
            self.cx += dx;
            self.bottom += dy;
            match &mut self.mode {
                Mode::Ground { ledge, goal, .. } => {
                    shift_ledge(ledge, dx, dy);
                    match goal {
                        Goal::Toward(x) | Goal::Thread(x) | Goal::Peek(x) => *x += dx,
                        Goal::Jump(_, _) | Goal::Climb(_) => *goal = Goal::None,
                        _ => {}
                    }
                }
                Mode::Climb { wall, .. } => {
                    wall.x += dx;
                    wall.y0 += dy;
                    wall.y1 += dy;
                }
                Mode::Thread { ledge, edge, .. } => {
                    shift_ledge(ledge, dx, dy);
                    *edge += dx;
                }
                Mode::Land { ledge, .. } | Mode::Dizzy { ledge, .. } => shift_ledge(ledge, dx, dy),
                _ => {}
            }
        }
        let (shaking, let_go) = self.shake.feed(t, r.x, r.y, scale);
        let (shaking, let_go) = (shaking && shake, let_go && shake);
        if shaking && !self.shaking {
            events.push(Event::Shaken);
        }
        self.shaking = shaking;
        if let_go {
            // molla la presa con la spinta della finestra
            let n = self.shake.samples.len();
            let (a, b) = (self.shake.samples[n.saturating_sub(2)], self.shake.samples[n - 1]);
            let dt = (b.0 - a.0).max(0.016);
            let max = 1200.0 * scale;
            self.fall(((b.1 - a.1) / dt).clamp(-max, max), ((b.2 - a.2) / dt).clamp(-max, 0.0), false);
            events.push(Event::Fell);
        }
    }

    /// Il mondo è stato ricostruito (elenco delle finestre): se sotto di lui il bordo non c'è più, cade.
    pub fn check_support(&mut self, world: &World, events: &mut Vec<Event>) {
        let (cx, bottom) = (self.cx, self.bottom);
        let on_thread = matches!(self.mode, Mode::Thread { .. });
        match &mut self.mode {
            Mode::Ground { ledge, .. } | Mode::Land { ledge, .. } | Mode::Dizzy { ledge, .. } | Mode::Thread { ledge, .. } => {
                let probe = if on_thread { None } else { Some(cx) };
                let found = match probe {
                    Some(x) => world.ledge_at(x, bottom, ledge.owner),
                    None => world.ledges.iter().copied().find(|l| l.owner == ledge.owner && (l.y - ledge.y).abs() <= 2.0),
                };
                match found {
                    Some(l) => *ledge = l,
                    None => {
                        let was_window = ledge.owner.is_some();
                        self.fall(0.0, 0.0, false);
                        if was_window {
                            events.push(Event::Fell);
                        }
                    }
                }
            }
            Mode::Climb { wall, .. } => {
                let w = *wall;
                if w.owner.is_some() && !world.walls.iter().any(|o| o.owner == w.owner && o.side == w.side && (o.x - w.x).abs() <= 2.0) {
                    self.fall(0.0, 0.0, false);
                    events.push(Event::Fell);
                }
            }
            _ => {}
        }
    }

    /// Un passo: muove il corpo e dice la posa. Gli eventi si aggiungono a `events`.
    pub fn step(&mut self, input: &Input, events: &mut Vec<Event>) -> Motion {
        let Input { t, dt, world, size, scale, .. } = *input;
        let area = world.area;
        let mut pose;
        let mut dur = 0.0;
        if self.pending != (0.0, 0.0) && t >= self.pending_at {
            self.cx += self.pending.0;
            self.bottom += self.pending.1;
            self.pending = (0.0, 0.0);
        }
        match self.mode {
            Mode::Dragged => pose = Pose::Dragged,
            Mode::Air { mut vx, mut vy, thrown } => {
                vy = (vy + GRAVITY * scale * dt).min(MAX_SPEED * scale);
                // lasciato sotto il fondo (trascinato sulla barra delle app, area di lavoro rimpicciolita): atterra lì
                let from = self.bottom.min(area.bottom());
                self.cx += vx * dt;
                self.bottom += vy * dt;
                let half = size / 2.0;
                if self.cx - half < area.x {
                    self.cx = area.x + half;
                    vx = vx.abs() * 0.5;
                } else if self.cx + half > area.right() {
                    self.cx = area.right() - half;
                    vx = -vx.abs() * 0.5;
                }
                if self.bottom - size < area.y {
                    self.bottom = area.y + size;
                    vy = vy.abs() * 0.4;
                }
                if vx != 0.0 {
                    self.dir = vx.signum();
                }
                self.mode = Mode::Air { vx, vy, thrown };
                pose = if thrown { Pose::Thrown } else { Pose::Fall };
                if vy >= 0.0 {
                    if let Some(l) = world.landing(self.cx, from, self.bottom) {
                        self.bottom = l.y;
                        let impact = vy / scale;
                        self.ground(l, t);
                        if impact >= DIZZY_SPEED {
                            self.mode = Mode::Dizzy { ledge: l, until: t + DIZZY_S };
                            events.push(Event::Dizzy);
                            pose = Pose::Dizzy;
                        } else if impact >= SOFT_SPEED {
                            self.mode = Mode::Land { ledge: l, until: t + LAND_S };
                            pose = Pose::Land;
                        } else {
                            pose = Pose::Rest;
                        }
                        if self.save_on_land {
                            self.save_on_land = false;
                            events.push(Event::Settled);
                        }
                    }
                }
            }
            Mode::Land { ledge, until } | Mode::Dizzy { ledge, until } => {
                pose = if matches!(self.mode, Mode::Land { .. }) { Pose::Land } else { Pose::Dizzy };
                if t >= until {
                    self.ground(ledge, t);
                    pose = Pose::Rest;
                }
            }
            Mode::Jump { from, to, t0, dur: d, peak, then } => {
                let u = ((t - t0) / d).clamp(0.0, 1.0);
                self.cx = from.0 + (to.0 - from.0) * u;
                self.bottom = from.1 + (to.1 - from.1) * u - 4.0 * peak * u * (1.0 - u);
                pose = Pose::Jump;
                dur = d;
                if u >= 1.0 {
                    match then {
                        After::Land(l) => match world.ledge_at(self.cx, self.bottom, l.owner) {
                            Some(l) => {
                                self.ground(l, t);
                                self.mode = Mode::Land { ledge: l, until: t + LAND_S };
                                pose = Pose::Land;
                            }
                            None => self.fall(0.0, 0.0, false),
                        },
                        After::Climb(w) => {
                            if world.walls.iter().any(|o| o.owner == w.owner && o.side == w.side && (o.x - w.x).abs() <= 2.0) {
                                self.mode = Mode::Climb { wall: w, next_step: t };
                                self.set_owner(w.owner, world);
                            } else {
                                self.fall(0.0, 0.0, false);
                            }
                        }
                    }
                }
            }
            // passato da Esplora alla barra (o salita spenta) a metà salita: molla e cade
            Mode::Climb { wall, .. } if !input.explore || !input.moves.climb || (wall.owner.is_none() && !input.moves.hang) => {
                self.fall(0.0, 0.0, false);
                pose = Pose::Fall;
            }
            Mode::Climb { wall, next_step } => {
                pose = Pose::Climb;
                dur = CLIMB_S;
                self.dir = if wall.side == Side::Right { 1.0 } else { -1.0 };
                self.cx = wall.body_x(size);
                if t >= next_step {
                    let rise = size * CLIMB_STEP;
                    if self.bottom - size - rise <= wall.y0 - size {
                        // in cima
                        match wall.owner {
                            Some(id) => {
                                let cx = match wall.side {
                                    Side::Right => wall.x + size / 2.0 + 1.0,
                                    Side::Left => wall.x - size / 2.0 - 1.0,
                                };
                                match world.ledge_at(cx, wall.y0, Some(id)) {
                                    Some(l) => {
                                        self.cx = cx;
                                        self.bottom = l.y;
                                        self.ground(l, t);
                                        pose = Pose::Rest;
                                    }
                                    None => self.fall(0.0, 0.0, false),
                                }
                            }
                            None => {
                                // bordo dello schermo: in cima si appende a testa in giù sotto il soffitto
                                self.bottom = area.y + HANG_THREAD * scale + size;
                                self.mode = Mode::Hang { until: t + self.rng.secs(4.0, 9.0) };
                                pose = Pose::Hang;
                            }
                        }
                    } else {
                        self.pending = (0.0, -rise);
                        self.pending_at = t + CLIMB_S;
                        self.step = self.step.wrapping_add(1);
                        self.mode = Mode::Climb { wall, next_step: t + CLIMB_S };
                    }
                }
            }
            Mode::Hang { until } => {
                pose = Pose::Hang;
                self.bottom = area.y + HANG_THREAD * scale + size;
                if t >= until {
                    self.fall(0.0, 0.0, false);
                    pose = Pose::Fall;
                }
            }
            Mode::Thread { ledge, edge, mut len, target, mut phase } => {
                pose = Pose::Thread;
                let speed = THREAD_SPEED * scale * dt;
                match phase {
                    ThreadPhase::Down => {
                        len = (len + speed).min(target);
                        if len >= target {
                            phase = ThreadPhase::Wait(t + self.rng.secs(1.5, 3.5));
                        }
                    }
                    ThreadPhase::Wait(until) => {
                        if t >= until {
                            phase = ThreadPhase::Up;
                        }
                    }
                    ThreadPhase::Up => len = (len - speed).max(0.0),
                }
                self.cx = edge + self.dir * (size / 2.0 + 2.0 * scale);
                self.bottom = ledge.y + len + size;
                self.mode = Mode::Thread { ledge, edge, len, target, phase };
                if phase == ThreadPhase::Up && len <= 0.0 {
                    // di nuovo sul bordo
                    self.cx = edge - self.dir * size / 2.0;
                    self.bottom = ledge.y;
                    self.ground(ledge, t);
                    pose = Pose::Rest;
                }
            }
            Mode::Ground { .. } => pose = self.ground_step(input, events, &mut dur),
        }
        if self.shaking && matches!(self.mode, Mode::Ground { .. } | Mode::Climb { .. } | Mode::Thread { .. }) {
            pose = Pose::Shake;
        }
        // mai fuori dall'area di lavoro in orizzontale
        let half = size / 2.0;
        self.cx = self.cx.clamp(area.x + half, (area.right() - half).max(area.x + half));
        Motion { pose, dir: if self.dir > 0.0 { 1 } else { -1 }, step: self.step, dur_ms: (dur * 1000.0).round() as u32 }
    }

    fn ground_step(&mut self, input: &Input, events: &mut Vec<Event>, dur: &mut f64) -> Pose {
        let _ = events;
        let Input { t, dt, size, scale, walk, pointer, moves, .. } = *input;
        let Mode::Ground { ledge, mut goal, mut next_step, peek_until } = self.mode else { return Pose::Rest };
        let (lo, hi) = (ledge.x0 + size / 2.0, ledge.x1 - size / 2.0);
        let center_y = self.bottom - size / 2.0;
        let near = moves.look && pointer.is_some_and(|(px, py)| (px - self.cx).hypot(py - center_y) < NEAR_POINTER * scale);

        if t < peek_until {
            return Pose::Peek;
        }
        // decide cosa fare
        if t >= self.think_at && matches!(goal, Goal::None) || matches!(goal, Goal::Wander(until) if t >= until) {
            goal = self.think(input, &ledge, lo, hi);
            next_step = t;
        }
        // un'azione scelta prima che la spegnessi (o prima di passare da Esplora alla barra) non si fa più
        if !Self::allowed(&goal, input) {
            goal = Goal::None;
        }
        if near {
            // col mouse vicino si ferma e lo guarda (il cammino riprende quando si allontana)
            if let Some((px, _)) = pointer {
                self.dir = if px >= self.cx { 1.0 } else { -1.0 };
            }
            self.mode = Mode::Ground { ledge, goal, next_step: t + 0.2, peek_until };
            return Pose::Look;
        }
        let target = match goal {
            Goal::None => None,
            Goal::Wander(_) => Some(if self.dir > 0.0 { hi } else { lo }),
            Goal::Toward(x) | Goal::Peek(x) | Goal::Thread(x) => Some(x.clamp(lo, hi.max(lo))),
            Goal::Climb(w) => Some(w.body_x(size)),
            Goal::Jump(_, _) => Some(if self.dir > 0.0 { hi } else { lo }),
        };
        let Some(target) = target.filter(|_| walk) else {
            self.mode = Mode::Ground { ledge, goal: Goal::None, next_step, peek_until };
            return Pose::Rest;
        };
        let remaining = target - self.cx;
        if remaining.abs() < 1.0 {
            // arrivato: comincia l'azione
            self.mode = Mode::Ground { ledge, goal: Goal::None, next_step, peek_until };
            self.think_at = t + self.rng.secs(2.0, 6.0);
            return self.arrive(goal, ledge, input);
        }
        self.dir = remaining.signum();
        // a saltelli, continuo (sulla barra e in Esplora); vagando, in fondo al bordo torna indietro
        let step = HOP_SPEED * scale * dt;
        self.cx += step.min(remaining.abs()) * self.dir;
        if matches!(goal, Goal::Wander(_)) && ((self.dir > 0.0 && self.cx >= hi) || (self.dir < 0.0 && self.cx <= lo)) {
            self.dir = -self.dir;
        }
        let _ = dur;
        self.mode = Mode::Ground { ledge, goal, next_step, peek_until };
        Pose::Hop
    }

    /// Un obiettivo si può ancora fare con le scelte di adesso.
    fn allowed(goal: &Goal, input: &Input) -> bool {
        let (m, explore) = (input.moves, input.explore);
        match goal {
            Goal::Climb(w) => explore && m.climb && (m.hang || w.owner.is_some()),
            Goal::Jump(_, _) => explore && m.jump,
            Goal::Thread(_) => explore && m.thread,
            Goal::Peek(_) => explore && m.peek,
            Goal::Toward(_) => m.approach,
            Goal::None | Goal::Wander(_) => true,
        }
    }

    fn arrive(&mut self, goal: Goal, ledge: Ledge, input: &Input) -> Pose {
        let Input { t, world, size, scale, .. } = *input;
        match goal {
            Goal::Climb(w) => {
                let gap = ledge.y - w.y1;
                if gap > 2.0 {
                    // il fianco comincia più su: un salto per afferrarlo
                    let to = (w.body_x(size), ledge.y.min(w.y1 + size * 0.5));
                    self.start_jump(to, After::Climb(w), t, scale);
                    return Pose::Jump;
                }
                self.mode = Mode::Climb { wall: w, next_step: t + CLIMB_S };
                self.set_owner(w.owner, world);
                Pose::Climb
            }
            Goal::Jump(l, x) => {
                self.start_jump((x, l.y), After::Land(l), t, scale);
                Pose::Jump
            }
            Goal::Thread(edge) => {
                let room = world.area.bottom() - ledge.y - size - 10.0 * scale;
                let target = self.rng.secs(60.0, 160.0) * scale;
                if room < 40.0 * scale {
                    return Pose::Rest;
                }
                let edge_x = if self.dir > 0.0 { ledge.x1 } else { ledge.x0 };
                let _ = edge;
                self.mode = Mode::Thread { ledge, edge: edge_x, len: 0.0, target: target.min(room), phase: ThreadPhase::Down };
                Pose::Thread
            }
            Goal::Peek(_) => {
                self.mode = Mode::Ground { ledge, goal: Goal::None, next_step: t, peek_until: t + self.rng.secs(2.5, 5.0) };
                Pose::Peek
            }
            _ => Pose::Rest,
        }
    }

    fn start_jump(&mut self, to: (f64, f64), then: After, t: f64, scale: f64) {
        let from = (self.cx, self.bottom);
        let dist = (to.0 - from.0).hypot(to.1 - from.1) / scale;
        let dur = (0.45 + dist * 0.0012).clamp(0.45, 1.0);
        let rise = (from.1 - to.1).max(0.0);
        let peak = 50.0 * scale + rise * 0.6 + (to.0 - from.0).abs() * 0.12;
        self.dir = if to.0 >= from.0 { 1.0 } else { -1.0 };
        self.step = self.step.wrapping_add(1);
        self.owner = None;
        self.pending = (0.0, 0.0);
        self.mode = Mode::Jump { from, to, t0: t, dur, peak, then };
    }

    fn think(&mut self, input: &Input, ledge: &Ledge, lo: f64, hi: f64) -> Goal {
        let Input { t, world, size, scale, explore, walk, pointer, moves, .. } = *input;
        self.think_at = t + self.rng.secs(3.0, 8.0);
        if !walk {
            return Goal::None;
        }
        // ogni tanto va incontro al mouse, se è più o meno alla sua altezza
        if let Some((px, py)) = pointer.filter(|_| moves.approach) {
            let dx = px - self.cx;
            if (py - (self.bottom - size / 2.0)).abs() < 250.0 * scale
                && dx.abs() > NEAR_POINTER * scale
                && dx.abs() < 450.0 * scale
                && self.rng.next(0, 100) < 35
            {
                return Goal::Toward((px - dx.signum() * NEAR_POINTER * 0.8 * scale).clamp(lo, hi.max(lo)));
            }
        }
        let mut options: Vec<(u64, Goal)> = vec![(3, Goal::Wander(t + self.rng.secs(3.0, 8.0))), (2, Goal::None)];
        if explore {
            // i bordi dello schermo portano solo in cima, ad appendersi
            let walls: Vec<Wall> =
                world.walls_from(ledge, size, WALL_REACH * scale).into_iter().filter(|w| moves.climb && (moves.hang || w.owner.is_some())).collect();
            if !walls.is_empty() {
                let w = walls[self.rng.next(0, walls.len() as u64) as usize];
                options.push((2, Goal::Climb(w)));
            }
            let jumps = if moves.jump { world.jumps_from(ledge, size, JUMP_DX * scale, JUMP_UP * scale) } else { Vec::new() };
            if !jumps.is_empty() {
                let (l, x) = jumps[self.rng.next(0, jumps.len() as u64) as usize];
                options.push((2, Goal::Jump(l, x)));
            }
            if ledge.owner.is_some() {
                let right = self.rng.next(0, 2) == 1;
                let edge = if right { hi } else { lo };
                if moves.thread {
                    options.push((1, Goal::Thread(edge)));
                }
                if moves.peek {
                    options.push((1, Goal::Peek(edge)));
                }
            }
        }
        let total: u64 = options.iter().map(|o| o.0).sum();
        let mut pick = self.rng.next(0, total);
        let mut goal = Goal::None;
        for (w, g) in options {
            if pick < w {
                goal = g;
                break;
            }
            pick -= w;
        }
        match goal {
            Goal::Wander(_) => {
                if self.rng.next(0, 2) == 1 {
                    self.dir = -self.dir;
                }
            }
            Goal::Jump(l, x) => {
                // prima fino al bordo da cui saltare
                self.dir = if x >= self.cx { 1.0 } else { -1.0 };
                let _ = l;
            }
            Goal::Thread(x) | Goal::Peek(x) => self.dir = if x >= self.cx { 1.0 } else { -1.0 },
            _ => {}
        }
        goal
    }
}

fn shift_ledge(l: &mut Ledge, dx: f64, dy: f64) {
    l.y += dy;
    l.x0 += dx;
    l.x1 += dx;
}

#[cfg(test)]
mod tests {
    use super::super::world::{build, Win};
    use super::*;

    const AREA: Rect = Rect { x: 0.0, y: 0.0, w: 1920.0, h: 1032.0 };
    const SIZE: f64 = 84.0;

    fn input<'a>(world: &'a World, t: f64, explore: bool) -> Input<'a> {
        Input { t, dt: 0.016, world, size: SIZE, scale: 1.0, explore, walk: true, pointer: None, moves: Moves::default() }
    }

    /// Fa girare il movimento per `secs` secondi a 60 passi al secondo.
    fn run(m: &mut Mover, world: &World, t0: f64, secs: f64, explore: bool) -> (f64, Vec<Event>, Vec<Pose>) {
        let mut events = Vec::new();
        let mut poses = Vec::new();
        let mut t = t0;
        while t < t0 + secs {
            t += 0.016;
            poses.push(m.step(&input(world, t, explore), &mut events).pose);
        }
        (t, events, poses)
    }

    #[test]
    fn sospeso_cade_e_atterra_sul_fondo() {
        let w = build(AREA, &[], SIZE, true);
        let mut m = Mover::new(500.0, 200.0, 0.0, 1);
        let (_, events, poses) = run(&mut m, &w, 0.0, 2.0, true);
        assert_eq!(m.bottom, 1032.0);
        assert!(poses.contains(&Pose::Fall));
        // da 830 px di caduta arriva forte: stordito
        assert!(events.contains(&Event::Dizzy));
    }

    #[test]
    fn appoggiato_non_si_schiaccia() {
        let w = build(AREA, &[], SIZE, true);
        let mut m = Mover::new(500.0, 1032.0, 0.0, 1);
        let (_, events, poses) = run(&mut m, &w, 0.0, 0.1, true);
        assert!(events.is_empty());
        assert!(!poses.contains(&Pose::Land));
    }

    #[test]
    fn atterra_sulla_finestra() {
        let w = build(AREA, &[Win { id: 7, rect: Rect { x: 300.0, y: 700.0, w: 600.0, h: 300.0 } }], SIZE, true);
        let mut m = Mover::new(500.0, 600.0, 0.0, 1);
        run(&mut m, &w, 0.0, 1.0, true);
        assert_eq!(m.bottom, 700.0);
        assert_eq!(m.owner_id(), Some(7));
    }

    #[test]
    fn lancio_rimbalza_sui_bordi_e_atterra() {
        let w = build(AREA, &[], SIZE, true);
        let mut m = Mover::new(1700.0, 1032.0, 0.0, 1);
        m.grab(0.0);
        m.drag_to(0.05, 1760.0, 980.0);
        m.drag_to(0.1, 1820.0, 930.0);
        assert_eq!(m.release(0.1, 1.0, true, true), Some(Event::Thrown));
        let (_, events, poses) = run(&mut m, &w, 0.1, 4.0, true);
        assert!(poses.contains(&Pose::Thrown));
        assert!(m.cx + SIZE / 2.0 <= 1920.0 && m.cx - SIZE / 2.0 >= 0.0);
        assert_eq!(m.bottom, 1032.0);
        assert!(events.contains(&Event::Settled));
    }

    #[test]
    fn un_clic_non_lo_stacca_dal_fianco() {
        let r = Rect { x: 900.0, y: 300.0, w: 500.0, h: 732.0 };
        let w = build(AREA, &[Win { id: 7, rect: r }], SIZE, true);
        let wall = w.walls.iter().copied().find(|x| x.owner == Some(7) && x.side == Side::Right).unwrap();
        let mut m = Mover::new(wall.body_x(SIZE), 800.0, 0.0, 1);
        m.mode = Mode::Climb { wall, next_step: 1.0 };
        m.grab(0.5);
        assert_eq!(m.release(0.6, 1.0, false, true), None);
        assert!(matches!(m.mode, Mode::Climb { .. }));
        assert_eq!(m.bottom, 800.0);
    }

    #[test]
    fn lasciato_piano_non_e_un_lancio() {
        let mut m = Mover::new(500.0, 1032.0, 0.0, 1);
        m.grab(0.0);
        m.drag_to(0.05, 502.0, 1032.0);
        m.drag_to(0.1, 503.0, 1032.0);
        assert_eq!(m.release(0.1, 1.0, true, true), None);
    }

    #[test]
    fn lasciato_sotto_il_fondo_atterra() {
        let w = build(AREA, &[], SIZE, true);
        let mut m = Mover::new(500.0, 1032.0, 0.0, 1);
        m.grab(0.0);
        m.drag_to(0.05, 500.0, 1040.0);
        m.drag_to(0.1, 500.0, 1045.0);
        m.release(0.1, 1.0, true, true);
        let (_, events, _) = run(&mut m, &w, 0.1, 1.0, true);
        assert_eq!(m.bottom, 1032.0);
        assert!(events.contains(&Event::Settled));
    }

    #[test]
    fn da_esplora_alla_barra_scende_dalla_finestra() {
        let r = Rect { x: 300.0, y: 700.0, w: 600.0, h: 300.0 };
        let w = build(AREA, &[Win { id: 7, rect: r }], SIZE, true);
        let mut m = Mover::new(500.0, 700.0, 0.0, 1);
        let mut ev = Vec::new();
        m.step(&input(&w, 0.016, true), &mut ev);
        assert_eq!(m.owner_id(), Some(7));
        let bar = build(AREA, &[], SIZE, false);
        m.check_support(&bar, &mut ev);
        assert_eq!(m.owner_id(), None);
        run(&mut m, &bar, 0.02, 1.5, false);
        assert_eq!(m.bottom, 1032.0);
    }

    #[test]
    fn barra_delle_app_piu_alta_cade_sul_fondo_nuovo() {
        let w = build(AREA, &[], SIZE, false);
        let mut m = Mover::new(500.0, 1032.0, 0.0, 1);
        run(&mut m, &w, 0.0, 0.2, false);
        let higher = build(Rect { h: 1000.0, ..AREA }, &[], SIZE, false);
        let mut ev = Vec::new();
        m.check_support(&higher, &mut ev);
        run(&mut m, &higher, 0.3, 1.0, false);
        assert_eq!(m.bottom, 1000.0);
    }

    #[test]
    fn bordo_piu_corto_del_corpo_non_si_blocca() {
        // pezzo di bordo di 90 px e corpo Grande (108): niente panico di clamp
        let w = build(AREA, &[], SIZE, true);
        let mut m = Mover::new(500.0, 1032.0, 0.0, 1);
        m.ground(Ledge { y: 1032.0, x0: 460.0, x1: 550.0, owner: None }, 0.0);
        let mut ev = Vec::new();
        for i in 0..200 {
            let mut inp = input(&w, 0.016 * i as f64, true);
            inp.size = 108.0;
            inp.pointer = Some((900.0, 1000.0));
            m.step(&inp, &mut ev);
        }
    }

    #[test]
    fn finestra_che_sparisce_lo_fa_cadere() {
        let r = Rect { x: 300.0, y: 700.0, w: 600.0, h: 300.0 };
        let w = build(AREA, &[Win { id: 7, rect: r }], SIZE, true);
        let mut m = Mover::new(500.0, 700.0, 0.0, 1);
        let mut ev = Vec::new();
        m.step(&input(&w, 0.016, true), &mut ev);
        assert_eq!(m.owner_id(), Some(7));
        m.track(0.03, Some(r), 1.0, true, &mut ev);
        m.track(0.05, None, 1.0, true, &mut ev);
        assert_eq!(ev, vec![Event::Fell]);
        assert_eq!(m.owner_id(), None);
    }

    #[test]
    fn segue_la_finestra_spostata_piano() {
        let r = Rect { x: 300.0, y: 700.0, w: 600.0, h: 300.0 };
        let w = build(AREA, &[Win { id: 7, rect: r }], SIZE, true);
        let mut m = Mover::new(500.0, 700.0, 0.0, 1);
        let mut ev = Vec::new();
        m.step(&input(&w, 0.016, true), &mut ev);
        let mut t = 0.03;
        for i in 0..30 {
            m.track(t, Some(Rect { x: 300.0 + i as f64 * 3.0, y: 700.0 - i as f64, ..r }), 1.0, true, &mut ev);
            t += 0.016;
        }
        assert!(ev.is_empty());
        assert_eq!(m.cx, 500.0 + 29.0 * 3.0);
        assert_eq!(m.bottom, 700.0 - 29.0);
    }

    #[test]
    fn senza_lancio_cade_e_basta() {
        let mut m = Mover::new(1700.0, 1032.0, 0.0, 1);
        m.think_at = 1e9;
        m.grab(0.0);
        m.drag_to(0.05, 1760.0, 980.0);
        m.drag_to(0.1, 1820.0, 930.0);
        assert_eq!(m.release(0.1, 1.0, true, false), None);
        let w = build(AREA, &[], SIZE, true);
        // cade dritto dove l'hai lasciato (in 0,35 s è giù, prima che riprenda a camminare)
        let (_, events, poses) = run(&mut m, &w, 0.1, 1.0, true);
        assert!(!poses.contains(&Pose::Thrown));
        assert_eq!((m.cx, m.bottom), (1820.0, 1032.0));
        // la posizione si salva lo stesso
        assert!(events.contains(&Event::Settled));
    }

    #[test]
    fn senza_scossa_resta_sulla_finestra() {
        let r = Rect { x: 300.0, y: 700.0, w: 600.0, h: 300.0 };
        let w = build(AREA, &[Win { id: 7, rect: r }], SIZE, true);
        let mut m = Mover::new(500.0, 700.0, 0.0, 1);
        let mut ev = Vec::new();
        m.step(&input(&w, 0.016, true), &mut ev);
        let mut t = 0.03;
        for i in 0..40 {
            let x = 300.0 + if (i / 5) % 2 == 0 { 0.0 } else { 40.0 };
            m.track(t, Some(Rect { x, ..r }), 1.0, false, &mut ev);
            t += 0.016;
        }
        assert!(ev.is_empty());
        assert_eq!(m.owner_id(), Some(7));
    }

    #[test]
    fn azioni_spente_in_esplora_solo_saltelli() {
        // finestre a portata di salto, salita e filo: con tutto spento cammina e basta
        let wins = [Win { id: 7, rect: Rect { x: 300.0, y: 700.0, w: 600.0, h: 300.0 } }, Win { id: 8, rect: Rect { x: 1000.0, y: 800.0, w: 500.0, h: 200.0 } }];
        let w = build(AREA, &wins, SIZE, true);
        let off = Moves { climb: false, thread: false, jump: false, hang: false, peek: false, approach: false, look: false, throw: false, shake: false };
        for seed in 1..6 {
            let mut m = Mover::new(500.0, 700.0, 0.0, seed);
            let mut ev = Vec::new();
            let mut t = 0.0;
            while t < 60.0 {
                t += 0.016;
                let mut inp = input(&w, t, true);
                inp.moves = off;
                inp.pointer = Some((m.cx + 300.0, m.bottom - 40.0));
                let pose = m.step(&inp, &mut ev).pose;
                assert!(matches!(pose, Pose::Rest | Pose::Hop), "posa {pose:?} con le azioni spente");
            }
            assert_eq!(m.bottom, 700.0);
        }
        // controprova: con le azioni accese, nelle stesse condizioni, ne fa almeno una
        let mut did = false;
        for seed in 1..6 {
            let mut m = Mover::new(500.0, 700.0, 0.0, seed);
            let mut ev = Vec::new();
            let mut t = 0.0;
            while t < 60.0 && !did {
                t += 0.016;
                let mut inp = input(&w, t, true);
                inp.pointer = Some((m.cx + 300.0, m.bottom - 40.0));
                did = matches!(m.step(&inp, &mut ev).pose, Pose::Climb | Pose::Jump | Pose::Thread | Pose::Peek);
            }
        }
        assert!(did);
    }

    #[test]
    fn senza_mi_guarda_non_si_ferma_col_mouse_vicino() {
        let w = build(AREA, &[], SIZE, true);
        let moves = Moves { look: false, ..Moves::default() };
        let mut m = Mover::new(1000.0, 1032.0, 0.0, 3);
        let mut ev = Vec::new();
        let mut t = 0.0;
        while t < 20.0 {
            t += 0.016;
            let mut inp = input(&w, t, true);
            inp.moves = moves;
            inp.pointer = Some((m.cx + 60.0, m.bottom - 40.0));
            assert_ne!(m.step(&inp, &mut ev).pose, Pose::Look);
        }
    }

    #[test]
    fn azione_gia_scelta_e_poi_spenta_non_si_fa() {
        let wins = [Win { id: 7, rect: Rect { x: 300.0, y: 500.0, w: 600.0, h: 480.0 } }];
        let w = build(AREA, &wins, SIZE, true);
        let wall = *w.walls.iter().find(|x| x.owner == Some(7) && x.side == Side::Right).unwrap();
        let mut m = Mover::new(100.0, 1032.0, 0.0, 1);
        m.mode = Mode::Ground { ledge: w.ledges[0], goal: Goal::Climb(wall), next_step: 0.0, peek_until: 0.0 };
        m.think_at = 1e9;
        let moves = Moves { climb: false, ..Moves::default() };
        let mut ev = Vec::new();
        let mut t = 0.0;
        while t < 10.0 {
            t += 0.016;
            let mut inp = input(&w, t, true);
            inp.moves = moves;
            assert!(!matches!(m.step(&inp, &mut ev).pose, Pose::Climb | Pose::Jump));
        }
        assert_eq!(m.bottom, 1032.0);
    }

    #[test]
    fn da_esplora_alla_barra_a_meta_salita_cade() {
        let w = build(AREA, &[], SIZE, true);
        let wall = w.walls[0];
        let mut m = Mover::new(SIZE / 2.0, 800.0, 0.0, 1);
        m.mode = Mode::Climb { wall, next_step: 0.0 };
        let bar = build(AREA, &[], SIZE, false);
        let (_, _, poses) = run(&mut m, &bar, 0.0, 2.0, false);
        assert!(poses.contains(&Pose::Fall));
        assert!(!poses.contains(&Pose::Hang));
        assert_eq!(m.bottom, 1032.0);
    }

    #[test]
    fn senza_appendersi_non_sale_i_bordi_dello_schermo() {
        let w = build(AREA, &[], SIZE, true);
        let moves = Moves { hang: false, ..Moves::default() };
        for seed in 1..6 {
            let mut m = Mover::new(1000.0, 1032.0, 0.0, seed);
            let mut ev = Vec::new();
            let mut t = 0.0;
            while t < 60.0 {
                t += 0.016;
                let mut inp = input(&w, t, true);
                inp.moves = moves;
                let pose = m.step(&inp, &mut ev).pose;
                assert!(!matches!(pose, Pose::Climb | Pose::Hang));
            }
        }
        // controprova: senza finestre gli unici fianchi sono i bordi dello schermo, e con "si appende" ci sale
        let mut climbed = false;
        for seed in 1..10 {
            let mut m = Mover::new(1000.0, 1032.0, 0.0, seed);
            let (_, _, poses) = run(&mut m, &w, 0.0, 90.0, true);
            climbed |= poses.contains(&Pose::Climb);
        }
        assert!(climbed);
    }

    #[test]
    fn scossa_avanti_e_indietro_lo_fa_cadere() {
        let r = Rect { x: 300.0, y: 700.0, w: 600.0, h: 300.0 };
        let w = build(AREA, &[Win { id: 7, rect: r }], SIZE, true);
        let mut m = Mover::new(500.0, 700.0, 0.0, 1);
        let mut ev = Vec::new();
        m.step(&input(&w, 0.016, true), &mut ev);
        let mut t = 0.03;
        for i in 0..40 {
            // 40 px avanti e indietro ogni 5 passi
            let x = 300.0 + if (i / 5) % 2 == 0 { 0.0 } else { 40.0 };
            m.track(t, Some(Rect { x, ..r }), 1.0, true, &mut ev);
            t += 0.016;
            if m.owner_id().is_none() {
                break;
            }
        }
        assert_eq!(ev.first(), Some(&Event::Shaken));
        assert!(ev.contains(&Event::Fell));
    }

    #[test]
    fn coperto_da_una_finestra_davanti_cade() {
        let r = Rect { x: 300.0, y: 700.0, w: 600.0, h: 300.0 };
        let w = build(AREA, &[Win { id: 7, rect: r }], SIZE, true);
        let mut m = Mover::new(500.0, 700.0, 0.0, 1);
        let mut ev = Vec::new();
        m.step(&input(&w, 0.016, true), &mut ev);
        let covered = build(AREA, &[Win { id: 8, rect: Rect { x: 400.0, y: 600.0, w: 300.0, h: 300.0 } }, Win { id: 7, rect: r }], SIZE, true);
        m.check_support(&covered, &mut ev);
        assert_eq!(ev, vec![Event::Fell]);
    }

    #[test]
    fn in_esplora_prima_o_poi_sale_su_una_finestra() {
        // una finestra che arriva quasi al fondo: dal fondo ci si arrampica (o ci si salta)
        let r = Rect { x: 900.0, y: 600.0, w: 500.0, h: 400.0 };
        let w = build(AREA, &[Win { id: 7, rect: r }], SIZE, true);
        let mut reached = false;
        for seed in 1..8 {
            let mut m = Mover::new(700.0, 1032.0, 0.0, seed);
            let mut ev = Vec::new();
            let mut t = 0.0;
            while t < 90.0 {
                t += 0.016;
                m.step(&input(&w, t, true), &mut ev);
                if m.owner_id().is_some() {
                    m.track(t, Some(r), 1.0, true, &mut ev);
                }
                if m.bottom == 600.0 {
                    reached = true;
                    break;
                }
            }
            if reached {
                break;
            }
        }
        assert!(reached);
    }

    #[test]
    fn sulla_barra_cammina_a_saltelli_senza_finestre() {
        let w = build(AREA, &[Win { id: 7, rect: Rect { x: 300.0, y: 700.0, w: 600.0, h: 300.0 } }], SIZE, false);
        let mut m = Mover::new(1000.0, 1032.0, 0.0, 3);
        let (_, _, poses) = run(&mut m, &w, 0.0, 40.0, false);
        assert!(poses.contains(&Pose::Hop));
        assert!(!poses.contains(&Pose::Climb));
        assert_eq!(m.bottom, 1032.0);
    }

    #[test]
    fn in_esplora_cammina_a_saltelli() {
        let w = build(AREA, &[], SIZE, true);
        let mut m = Mover::new(1000.0, 1032.0, 0.0, 3);
        let mut ev = Vec::new();
        let mut moved = 0;
        let mut t = 0.0;
        while t < 60.0 {
            t += 0.016;
            let before = m.cx;
            let mut inp = input(&w, t, true);
            // solo la camminata: senza salite (il primo gradino sposta il corpo sul fianco restando giù)
            inp.moves = Moves { climb: false, ..Moves::default() };
            let pose = m.step(&inp, &mut ev).pose;
            if m.cx != before && m.bottom == 1032.0 {
                // sul fondo si sposta solo saltellando, a piccoli tratti continui
                assert_eq!(pose, Pose::Hop);
                assert!((m.cx - before).abs() <= HOP_SPEED * 0.016 + 1e-9);
                moved += 1;
            }
        }
        assert!(moved > 0);
    }

    #[test]
    fn col_mouse_vicino_si_ferma_e_guarda() {
        let w = build(AREA, &[], SIZE, true);
        let mut m = Mover::new(1000.0, 1032.0, 0.0, 3);
        let mut ev = Vec::new();
        let mut inp = input(&w, 5.0, true);
        inp.pointer = Some((1080.0, 990.0));
        let x = m.cx;
        m.step(&inp, &mut ev);
        inp.t = 5.016;
        let motion = m.step(&inp, &mut ev);
        assert_eq!(motion.pose, Pose::Look);
        assert_eq!(motion.dir, 1);
        assert_eq!(m.cx, x);
    }
}
