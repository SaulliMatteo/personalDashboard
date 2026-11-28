//! Notifiche con un'immagine (la faccia di Pixy) e, se servono, con dei pulsanti. `tauri-plugin-notification` su
//! Windows ignora l'immagine (notify-rust passa al toast solo `image_path`, non `icon`) e non ha pulsanti, quindi il
//! toast si costruisce qui con `tauri-winrt-notification`, la stessa libreria che usa il plugin. Sugli altri sistemi
//! ritorna `false` e il frontend ripiega sulla notifica del plugin (`core/notify/notifier.ts`).
//!
//! I pulsanti (`notify_with_actions`, il Guardiano dello Studio): il clic manda all'app l'evento `notify-action` con
//! l'etichetta della notifica (`tag`) e l'azione scelta; il clic sul corpo del toast porta in primo piano la finestra e
//! manda l'azione "open". Funziona finché l'app è aperta (anche nel tray): il toast rimasto nel Centro notifiche dopo
//! una chiusura non richiama nulla. Azioni ed etichetta sono controllate qui (poche lettere): il frontend le
//! ricontrolla prima di fare qualunque cosa.

#[cfg(windows)]
use tauri::Manager;

/// Evento mandato al frontend al clic su un pulsante o sul corpo del toast.
#[cfg_attr(not(windows), allow(dead_code))]
const EVENT_ACTION: &str = "notify-action";

#[derive(serde::Deserialize)]
pub struct NotifyButton {
    /// Azione rimandata al frontend (solo lettere minuscole, al massimo 16).
    id: String,
    /// Testo del pulsante.
    label: String,
}

#[cfg_attr(not(windows), allow(dead_code))]
#[derive(Clone, serde::Serialize)]
struct ActionPayload {
    tag: String,
    action: String,
}

#[tauri::command]
pub async fn notify_with_image(
    app: tauri::AppHandle,
    title: String,
    lines: Vec<String>,
    image_data_url: String,
) -> Result<bool, String> {
    imp::show(&app, &title, &lines, &image_data_url, &[], None)
}

/// Come `notify_with_image`, con al massimo 3 pulsanti. `image_data_url` vuoto = senza immagine.
#[tauri::command]
pub async fn notify_with_actions(
    app: tauri::AppHandle,
    title: String,
    lines: Vec<String>,
    image_data_url: String,
    buttons: Vec<NotifyButton>,
    tag: String,
) -> Result<bool, String> {
    if !valid_word(&tag, 32, |c| c.is_ascii_alphanumeric() || c == '-') {
        return Err("etichetta non valida".into());
    }
    if buttons.len() > 3 {
        return Err("troppi pulsanti".into());
    }
    for b in &buttons {
        if !valid_word(&b.id, 16, |c| c.is_ascii_lowercase()) || b.id == "open" || b.label.trim().is_empty() || b.label.chars().count() > 40 {
            return Err("pulsante non valido".into());
        }
    }
    imp::show(&app, &title, &lines, &image_data_url, &buttons, Some(&tag))
}

fn valid_word(s: &str, max: usize, ok: impl Fn(char) -> bool) -> bool {
    !s.is_empty() && s.len() <= max && s.chars().all(ok)
}

#[cfg(windows)]
mod imp {
    use super::*;
    use base64::Engine;
    use std::hash::{Hash, Hasher};
    use std::path::MAIN_SEPARATOR as SEP;
    use tauri::Emitter;
    use tauri_winrt_notification::{IconCrop, Toast};

    pub fn show(
        app: &tauri::AppHandle,
        title: &str,
        lines: &[String],
        image_data_url: &str,
        buttons: &[NotifyButton],
        tag: Option<&str>,
    ) -> Result<bool, String> {
        let mut toast = Toast::new(&app_id(app)).title(title);
        if !image_data_url.is_empty() || tag.is_none() {
            let path = save_image(app, image_data_url)?;
            toast = toast.icon(&path, IconCrop::Square, "Pixy");
        }
        if let Some(line) = lines.first() {
            toast = toast.text1(line);
        }
        if let Some(line) = lines.get(1) {
            toast = toast.text2(line);
        }
        if let Some(tag) = tag {
            for b in buttons {
                toast = toast.add_button(&b.label, &b.id);
            }
            // Solo le azioni dei pulsanti (o "open" per il corpo) arrivano al frontend.
            let allowed: Vec<String> = buttons.iter().map(|b| b.id.clone()).collect();
            let handle = app.clone();
            let tag = tag.to_string();
            toast = toast.on_activated(move |arg| {
                let action = match arg {
                    Some(a) if allowed.contains(&a) => a,
                    _ => {
                        crate::app_tray::show_main(&handle);
                        "open".to_string()
                    }
                };
                let _ = handle.emit(EVENT_ACTION, ActionPayload { tag: tag.clone(), action });
                Ok(())
            });
        }
        toast.show().map_err(|e| format!("{e:?}"))?;
        Ok(true)
    }

    fn save_image(app: &tauri::AppHandle, image_data_url: &str) -> Result<std::path::PathBuf, String> {
        let b64 = image_data_url
            .strip_prefix("data:image/png;base64,")
            .ok_or("immagine non PNG")?;
        let png = base64::engine::general_purpose::STANDARD
            .decode(b64)
            .map_err(|e| e.to_string())?;

        // Nome dal contenuto: Windows tiene in cache le immagini dei toast per percorso,
        // con un nome fisso mostrerebbe la faccia vecchia. Le varianti sono poche.
        let mut hasher = std::collections::hash_map::DefaultHasher::new();
        png.hash(&mut hasher);
        let dir = app.path().app_cache_dir().map_err(|e| e.to_string())?.join("notifiche");
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let path = dir.join(format!("pixy-{:016x}.png", hasher.finish()));
        if !path.exists() {
            std::fs::write(&path, &png).map_err(|e| e.to_string())?;
        }
        Ok(path)
    }

    /// Come il plugin: l'ID dell'app solo nella versione installata; da `target/debug|release`
    /// Windows non lo conosce e il toast non comparirebbe, quindi si usa quello di PowerShell.
    fn app_id(app: &tauri::AppHandle) -> String {
        let installed = tauri::utils::platform::current_exe()
            .ok()
            .and_then(|exe| exe.parent().map(|dir| dir.display().to_string()))
            .is_some_and(|dir| {
                !(dir.ends_with(&format!("{SEP}target{SEP}debug")) || dir.ends_with(&format!("{SEP}target{SEP}release")))
            });
        if installed {
            app.config().identifier.clone()
        } else {
            Toast::POWERSHELL_APP_ID.to_string()
        }
    }
}

#[cfg(not(windows))]
mod imp {
    use super::NotifyButton;

    pub fn show(
        _app: &tauri::AppHandle,
        _title: &str,
        _lines: &[String],
        _image_data_url: &str,
        _buttons: &[NotifyButton],
        _tag: Option<&str>,
    ) -> Result<bool, String> {
        Ok(false)
    }
}
