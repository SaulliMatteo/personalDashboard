//! Le finestre delle altre app su cui Pixy può arrampicarsi in "Esplora" (docs/WIDGET.md "Pixy sul desktop").
//!
//! Solo rettangoli: niente titoli, nomi o contenuti. Windows: `EnumWindows` (ordine z, dalla più in alto) con il
//! rettangolo visibile da `DWMWA_EXTENDED_FRAME_BOUNDS` (senza il bordo invisibile di 8 px). macOS: per ora nessuna
//! finestra (mai provato su un Mac): in Esplora restano i bordi dello schermo.

use super::world::{Rect, Win};

/// Più piccole di così non sono finestre su cui stare (menu, suggerimenti, notifiche).
const MIN_W: f64 = 200.0;
const MIN_H: f64 = 100.0;

#[cfg(windows)]
mod imp {
    use super::*;
    use windows_sys::Win32::Foundation::{BOOL, HWND, LPARAM, RECT};
    use windows_sys::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetClassNameW, GetWindowLongW, GetWindowThreadProcessId, IsIconic, IsWindow, IsWindowVisible, GWL_EXSTYLE,
        WS_EX_TOOLWINDOW,
    };

    /// Il rettangolo di una finestra visibile, non ridotta, non nascosta da DWM (altre scrivanie virtuali, app sospese).
    fn visible_rect(hwnd: HWND) -> Option<Rect> {
        // SAFETY: hwnd è un handle qualunque; se non è più una finestra le chiamate falliscono e basta.
        unsafe {
            if IsWindow(hwnd) == 0 || IsWindowVisible(hwnd) == 0 || IsIconic(hwnd) != 0 {
                return None;
            }
            let mut cloaked: u32 = 0;
            let ok = DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED as u32, &mut cloaked as *mut u32 as *mut _, 4);
            if ok == 0 && cloaked != 0 {
                return None;
            }
            let mut r = RECT { left: 0, top: 0, right: 0, bottom: 0 };
            let ok = DwmGetWindowAttribute(
                hwnd,
                DWMWA_EXTENDED_FRAME_BOUNDS as u32,
                &mut r as *mut RECT as *mut _,
                std::mem::size_of::<RECT>() as u32,
            );
            if ok != 0 {
                return None;
            }
            let rect = Rect { x: r.left as f64, y: r.top as f64, w: (r.right - r.left) as f64, h: (r.bottom - r.top) as f64 };
            (rect.w >= MIN_W && rect.h >= MIN_H).then_some(rect)
        }
    }

    struct Found {
        pid: u32,
        list: Vec<Win>,
    }

    unsafe extern "system" fn collect(hwnd: HWND, lparam: LPARAM) -> BOOL {
        // SAFETY: lparam è il puntatore a `Found` passato da `list`, vivo per tutta EnumWindows (sincrona).
        let found = unsafe { &mut *(lparam as *mut Found) };
        let mut pid = 0u32;
        // SAFETY: hwnd arriva da EnumWindows.
        unsafe { GetWindowThreadProcessId(hwnd, &mut pid) };
        if pid == found.pid {
            return 1;
        }
        // SAFETY: hwnd arriva da EnumWindows.
        let ex = unsafe { GetWindowLongW(hwnd, GWL_EXSTYLE) } as u32;
        if ex & WS_EX_TOOLWINDOW != 0 {
            return 1;
        }
        let mut class = [0u16; 64];
        // SAFETY: il buffer è lungo quanto dichiarato.
        let n = unsafe { GetClassNameW(hwnd, class.as_mut_ptr(), class.len() as i32) }.max(0) as usize;
        let class = String::from_utf16_lossy(&class[..n]);
        if matches!(class.as_str(), "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd") {
            return 1;
        }
        if let Some(rect) = visible_rect(hwnd) {
            found.list.push(Win { id: hwnd as isize, rect });
        }
        1
    }

    pub fn list() -> Vec<Win> {
        let mut found = Found { pid: std::process::id(), list: Vec::new() };
        // SAFETY: la callback usa `found` solo durante la chiamata.
        unsafe { EnumWindows(Some(collect), &mut found as *mut Found as LPARAM) };
        found.list
    }

    pub fn rect_of(id: isize) -> Option<Rect> {
        visible_rect(id as HWND)
    }
}

#[cfg(not(windows))]
mod imp {
    use super::*;
    pub fn list() -> Vec<Win> {
        Vec::new()
    }
    pub fn rect_of(_id: isize) -> Option<Rect> {
        None
    }
}

/// Le finestre delle altre app, dalla più in alto (ordine z), in pixel fisici.
pub fn list() -> Vec<Win> {
    imp::list()
}

/// Il rettangolo attuale di una finestra dell'elenco; None se è chiusa, ridotta o nascosta.
pub fn rect_of(id: isize) -> Option<Rect> {
    imp::rect_of(id)
}
