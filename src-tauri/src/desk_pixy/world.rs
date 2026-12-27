//! Il mondo di Pixy in "Esplora" (puro, provato con `cargo test`): dalle finestre delle altre app e dall'area di
//! lavoro del monitor, i bordi su cui può stare (`Ledge`, orizzontali), i fianchi su cui può salire (`Wall`) e i
//! soffitti sotto cui si appende (`Ceiling`: il bordo alto dello schermo e il fondo delle finestre).
//! Tutto in pixel fisici dello schermo, y verso il basso.

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

impl Rect {
    pub fn right(&self) -> f64 {
        self.x + self.w
    }
    pub fn bottom(&self) -> f64 {
        self.y + self.h
    }
    fn overlaps(&self, o: &Rect) -> bool {
        self.x < o.right() && o.x < self.right() && self.y < o.bottom() && o.y < self.bottom()
    }
}

/// Una finestra di un'altra app (`id` = handle).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Win {
    pub id: isize,
    pub rect: Rect,
}

/// Un bordo su cui stare: il fondo dell'area di lavoro (owner None) o il bordo alto di una finestra.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Ledge {
    pub y: f64,
    pub x0: f64,
    pub x1: f64,
    pub owner: Option<isize>,
    /// L'estremo è l'angolo vero della finestra (non il punto dove comincia una finestra davanti): da lì si cala
    /// con la corda lungo il fianco.
    pub corner0: bool,
    pub corner1: bool,
}

impl Ledge {
    pub fn holds(&self, cx: f64) -> bool {
        cx >= self.x0 && cx <= self.x1
    }
}

/// Un soffitto sotto cui appendersi a testa in giù: il bordo alto dello schermo (owner None) o il fondo di una
/// finestra con posto sotto.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Ceiling {
    pub y: f64,
    pub x0: f64,
    pub x1: f64,
    pub owner: Option<isize>,
}

impl Ceiling {
    pub fn holds(&self, x: f64) -> bool {
        x >= self.x0 && x <= self.x1
    }
}

/// Da che parte del corpo sta il fianco su cui sale.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Side {
    /// Il fianco è alla sinistra del corpo (lato destro di una finestra, bordo sinistro dello schermo).
    Left,
    /// Il fianco è alla destra del corpo.
    Right,
}

/// Un fianco su cui salire: dal basso (`y1`) fino in cima (`y0`). owner None = bordo dello schermo (porta al soffitto).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Wall {
    pub x: f64,
    pub y0: f64,
    pub y1: f64,
    pub side: Side,
    pub owner: Option<isize>,
}

impl Wall {
    /// Il centro del corpo appoggiato al fianco.
    pub fn body_x(&self, size: f64) -> f64 {
        match self.side {
            Side::Left => self.x + size / 2.0,
            Side::Right => self.x - size / 2.0,
        }
    }
}

pub struct World {
    pub area: Rect,
    pub ledges: Vec<Ledge>,
    pub walls: Vec<Wall>,
    /// Il primo è sempre il bordo alto dello schermo.
    pub ceilings: Vec<Ceiling>,
}

/// Toglie dall'intervallo [a, b] i pezzi coperti; restano quelli lunghi almeno `min`.
fn subtract(a: f64, b: f64, covers: &[(f64, f64)], min: f64) -> Vec<(f64, f64)> {
    let mut parts = vec![(a, b)];
    for &(c0, c1) in covers {
        parts = parts
            .into_iter()
            .flat_map(|(p0, p1)| {
                if c1 <= p0 || c0 >= p1 {
                    vec![(p0, p1)]
                } else {
                    let mut v = Vec::new();
                    if c0 > p0 {
                        v.push((p0, c0));
                    }
                    if c1 < p1 {
                        v.push((c1, p1));
                    }
                    v
                }
            })
            .collect();
    }
    parts.into_iter().filter(|(p0, p1)| p1 - p0 >= min).collect()
}

/// Costruisce il mondo. `windows` in ordine z (la prima è la più in alto), `size` = lato del corpo.
/// `with_windows` false ("Sulla barra"): solo il fondo e i bordi dello schermo.
pub fn build(area: Rect, windows: &[Win], size: f64, with_windows: bool) -> World {
    let mut ledges = vec![Ledge { y: area.bottom(), x0: area.x, x1: area.right(), owner: None, corner0: false, corner1: false }];
    let mut walls = vec![
        Wall { x: area.x, y0: area.y, y1: area.bottom(), side: Side::Left, owner: None },
        Wall { x: area.right(), y0: area.y, y1: area.bottom(), side: Side::Right, owner: None },
    ];
    let mut ceilings = vec![Ceiling { y: area.y, x0: area.x, x1: area.right(), owner: None }];
    if !with_windows {
        return World { area, ledges, walls, ceilings };
    }
    for (i, win) in windows.iter().enumerate() {
        let r = win.rect;
        let above = &windows[..i];
        // bordo alto: sopra deve starci il corpo, sotto il fondo dello schermo; la fascia dove sta non è coperta
        if r.y - size >= area.y && r.y < area.bottom() - size {
            let band = Rect { x: r.x, y: r.y - size, w: r.w, h: size + 2.0 };
            let covers: Vec<(f64, f64)> = above.iter().filter(|o| o.rect.overlaps(&band)).map(|o| (o.rect.x, o.rect.right())).collect();
            for (x0, x1) in subtract(r.x.max(area.x), r.right().min(area.right()), &covers, size) {
                // angolo vero: l'estremo della finestra, dentro lo schermo e con posto accanto per calarsi
                let corner0 = x0 == r.x && r.x - size >= area.x;
                let corner1 = x1 == r.right() && r.right() + size <= area.right();
                ledges.push(Ledge { y: r.y, x0, x1, owner: Some(win.id), corner0, corner1 });
            }
        }
        // fondo: ci si appende sotto se sotto c'è posto (due corpi) e la fascia non è coperta da finestre davanti
        if r.bottom() > area.y && r.bottom() + 2.0 * size <= area.bottom() {
            let band = Rect { x: r.x, y: r.bottom(), w: r.w, h: 2.0 * size };
            let covers: Vec<(f64, f64)> = above.iter().filter(|o| o.rect.overlaps(&band)).map(|o| (o.rect.x, o.rect.right())).collect();
            for (x0, x1) in subtract(r.x.max(area.x), r.right().min(area.right()), &covers, size) {
                ceilings.push(Ceiling { y: r.bottom(), x0, x1, owner: Some(win.id) });
            }
        }
        // fianchi: la colonna accanto, dalla cima in giù fino alla prima finestra davanti che la copre
        for (x, side, col_x) in [(r.x, Side::Right, r.x - size), (r.right(), Side::Left, r.right())] {
            if col_x < area.x || col_x + size > area.right() || r.y - size < area.y {
                continue;
            }
            let col = Rect { x: col_x, y: r.y - size, w: size, h: r.h + size };
            let mut bottom = r.bottom().min(area.bottom());
            let mut top_free = true;
            for o in above.iter().filter(|o| o.rect.overlaps(&col)) {
                if o.rect.y <= r.y + size {
                    top_free = false;
                    break;
                }
                bottom = bottom.min(o.rect.y);
            }
            if top_free && bottom - r.y >= size {
                walls.push(Wall { x, y0: r.y, y1: bottom, side, owner: Some(win.id) });
            }
        }
    }
    World { area, ledges, walls, ceilings }
}

impl World {
    /// Il soffitto di quella finestra (o dello schermo) a quell'altezza che contiene x.
    pub fn ceiling_at(&self, owner: Option<isize>, y: f64, x: f64) -> Option<Ceiling> {
        self.ceilings.iter().copied().find(|c| c.owner == owner && (c.y - y).abs() <= 2.0 && c.holds(x))
    }

    /// Fin dove si può scendere nella colonna [x0, x1] partendo da `from`: il primo bordo sotto, o il fondo.
    pub fn drop_floor(&self, x0: f64, x1: f64, from: f64) -> f64 {
        self.ledges
            .iter()
            .filter(|l| l.y > from + 1.0 && l.x0 < x1 && l.x1 > x0)
            .map(|l| l.y)
            .fold(self.area.bottom(), f64::min)
    }

    /// I bordi delle finestre su cui lanciarsi da un punto (appeso, o a metà del lato dello schermo): entro `dx` di
    /// lato (almeno mezzo corpo: è un salto, non una caduta) e al massimo `up` più in alto.
    pub fn leaps_from(&self, cx: f64, bottom: f64, size: f64, dx: f64, up: f64) -> Vec<(Ledge, f64)> {
        self.ledges
            .iter()
            .copied()
            .filter(|o| o.owner.is_some() && o.y >= bottom - up)
            .filter_map(|o| {
                let (lo, hi) = (o.x0 + size / 2.0, o.x1 - size / 2.0);
                if hi < lo {
                    return None;
                }
                let tx = cx.clamp(lo, hi);
                let d = (tx - cx).abs();
                (d <= dx && d >= size * 0.5).then_some((o, tx))
            })
            .collect()
    }

    /// Il bordo su cui sta un corpo col fondo a `bottom` e il centro a `cx` (tolleranza di 2 px).
    pub fn ledge_at(&self, cx: f64, bottom: f64, owner: Option<isize>) -> Option<Ledge> {
        self.ledges.iter().copied().find(|l| l.owner == owner && (l.y - bottom).abs() <= 2.0 && l.holds(cx))
    }

    /// Cadendo dal fondo `from` a `to`: il primo bordo attraversato sotto il centro.
    pub fn landing(&self, cx: f64, from: f64, to: f64) -> Option<Ledge> {
        self.ledges
            .iter()
            .copied()
            .filter(|l| l.holds(cx) && from <= l.y + 1.0 && to >= l.y)
            .min_by(|a, b| a.y.total_cmp(&b.y))
    }

    /// I fianchi su cui salire partendo dal bordo `l` (il corpo appoggiato deve stare sul bordo).
    pub fn walls_from(&self, l: &Ledge, size: f64, reach: f64) -> Vec<Wall> {
        self.walls
            .iter()
            .copied()
            .filter(|w| {
                let bx = w.body_x(size);
                l.holds(bx) && w.y0 < l.y - size * 1.5 && w.y1 >= l.y - reach && !(w.owner.is_some() && w.owner == l.owner)
            })
            .collect()
    }

    /// I bordi su cui saltare da `l`: entro `dx` di distanza, al massimo `up` più in alto.
    pub fn jumps_from(&self, l: &Ledge, size: f64, dx: f64, up: f64) -> Vec<(Ledge, f64)> {
        self.ledges
            .iter()
            .copied()
            .filter(|o| *o != *l && o.y >= l.y - up)
            .filter_map(|o| {
                // il punto d'arrivo più vicino, col corpo tutto sul bordo
                let (lo, hi) = (o.x0 + size / 2.0, o.x1 - size / 2.0);
                if hi < lo {
                    return None;
                }
                let from = if o.x0 >= l.x1 { l.x1 - size / 2.0 } else { l.x0 + size / 2.0 };
                let tx = from.clamp(lo, hi);
                ((tx - from).abs() <= dx && (tx - from).abs() >= size * 0.5).then_some((o, tx))
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const AREA: Rect = Rect { x: 0.0, y: 0.0, w: 1920.0, h: 1032.0 };

    fn win(id: isize, x: f64, y: f64, w: f64, h: f64) -> Win {
        Win { id, rect: Rect { x, y, w, h } }
    }

    #[test]
    fn senza_finestre_solo_fondo_e_bordi() {
        let w = build(AREA, &[], 84.0, true);
        assert_eq!(w.ledges.len(), 1);
        assert_eq!(w.ledges[0].y, 1032.0);
        assert_eq!(w.walls.len(), 2);
    }

    #[test]
    fn bordo_alto_e_fianchi_di_una_finestra() {
        let w = build(AREA, &[win(1, 400.0, 300.0, 600.0, 500.0)], 84.0, true);
        let top = w.ledges.iter().find(|l| l.owner == Some(1)).unwrap();
        assert_eq!((top.y, top.x0, top.x1), (300.0, 400.0, 1000.0));
        assert_eq!(w.walls.iter().filter(|x| x.owner == Some(1)).count(), 2);
    }

    #[test]
    fn la_finestra_davanti_copre_il_bordo() {
        // la 2 è davanti e copre il mezzo del bordo alto della 1
        let w = build(AREA, &[win(2, 600.0, 250.0, 200.0, 300.0), win(1, 400.0, 300.0, 600.0, 500.0)], 84.0, true);
        let parts: Vec<_> = w.ledges.iter().filter(|l| l.owner == Some(1)).map(|l| (l.x0, l.x1)).collect();
        assert_eq!(parts, vec![(400.0, 600.0), (800.0, 1000.0)]);
    }

    #[test]
    fn angoli_veri_solo_agli_estremi_della_finestra() {
        // la 2 davanti taglia il bordo della 1: i tagli non sono angoli (da lì niente corda)
        let w = build(AREA, &[win(2, 600.0, 250.0, 200.0, 300.0), win(1, 400.0, 300.0, 600.0, 500.0)], 84.0, true);
        let parts: Vec<_> = w.ledges.iter().filter(|l| l.owner == Some(1)).map(|l| (l.corner0, l.corner1)).collect();
        assert_eq!(parts, vec![(true, false), (false, true)]);
        // attaccata al bordo dello schermo: di là non c'è posto per calarsi
        let w = build(AREA, &[win(1, 0.0, 300.0, 600.0, 500.0)], 84.0, true);
        let l = w.ledges.iter().find(|l| l.owner == Some(1)).unwrap();
        assert_eq!((l.corner0, l.corner1), (false, true));
    }

    #[test]
    fn soffitti_dello_schermo_e_sotto_le_finestre_con_posto() {
        let w = build(AREA, &[win(1, 400.0, 300.0, 600.0, 500.0), win(2, 1200.0, 300.0, 400.0, 680.0)], 84.0, true);
        assert_eq!(w.ceilings[0], Ceiling { y: 0.0, x0: 0.0, x1: 1920.0, owner: None });
        // sotto la 1 c'è posto (800 + 2 corpi < 1032), sotto la 2 no
        assert!(w.ceilings.iter().any(|c| c.owner == Some(1) && c.y == 800.0));
        assert!(!w.ceilings.iter().any(|c| c.owner == Some(2)));
        assert!(w.ceiling_at(Some(1), 800.0, 700.0).is_some());
        // sotto la 1 il primo bordo è il fondo
        assert_eq!(w.drop_floor(600.0, 684.0, 800.0), 1032.0);
        // una finestra più giù nella colonna ferma la discesa; una accanto no
        let w = build(AREA, &[win(1, 400.0, 300.0, 600.0, 400.0), win(3, 650.0, 850.0, 300.0, 150.0)], 84.0, true);
        assert_eq!(w.drop_floor(600.0, 684.0, 700.0), 850.0);
        assert_eq!(w.drop_floor(450.0, 534.0, 700.0), 1032.0);
    }

    #[test]
    fn finestra_in_cima_allo_schermo_senza_posto_sopra() {
        let w = build(AREA, &[win(1, 0.0, 0.0, 1920.0, 1032.0)], 84.0, true);
        assert!(w.ledges.iter().all(|l| l.owner.is_none()));
    }

    #[test]
    fn sulla_barra_niente_finestre() {
        let w = build(AREA, &[win(1, 400.0, 300.0, 600.0, 500.0)], 84.0, false);
        assert_eq!(w.ledges.len(), 1);
    }

    #[test]
    fn monitor_a_sinistra_con_coordinate_negative() {
        let area = Rect { x: -1920.0, y: 0.0, w: 1920.0, h: 1040.0 };
        let w = build(area, &[win(1, -1500.0, 400.0, 500.0, 400.0)], 84.0, true);
        assert!(w.ledges.iter().any(|l| l.owner == Some(1) && l.x0 == -1500.0));
        let l = w.ledge_at(-1300.0, 400.0, Some(1)).unwrap();
        assert_eq!(l.owner, Some(1));
    }

    #[test]
    fn atterra_sul_primo_bordo_sotto() {
        let w = build(AREA, &[win(1, 400.0, 600.0, 600.0, 300.0)], 84.0, true);
        assert_eq!(w.landing(500.0, 500.0, 700.0).unwrap().owner, Some(1));
        // fuori dalla finestra: fino al fondo
        assert_eq!(w.landing(200.0, 500.0, 1100.0).unwrap().owner, None);
    }

    #[test]
    fn sale_dal_fondo_su_una_finestra_che_arriva_quasi_giu() {
        let w = build(AREA, &[win(1, 400.0, 500.0, 600.0, 480.0)], 84.0, true);
        let floor = w.ledges[0];
        let walls = w.walls_from(&floor, 84.0, 300.0);
        assert!(walls.iter().any(|x| x.owner == Some(1) && x.side == Side::Right));
    }
}
