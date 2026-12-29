fn main() {
    // Il motore HTTP di File Transfer è scritto in C (Winsock su Windows,
    // socket POSIX su macOS e Linux, vedi filetransfer/c/platform.h). Sugli
    // altri sistemi l'app si compila comunque e il widget segnala che il
    // server non è disponibile.
    // `ft_native` dice a file_transfer.rs che il server C è stato collegato.
    println!("cargo:rustc-check-cfg=cfg(ft_native)");
    let target_os = std::env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();
    if matches!(target_os.as_str(), "windows" | "macos" | "linux") {
        println!("cargo:rustc-cfg=ft_native");
        let files = ["network.c", "http.c", "httpserver.c"];
        let headers = ["platform.h", "network.h", "http.h", "httpserver.h"];

        for name in files.iter().chain(headers.iter()) {
            println!("cargo:rerun-if-changed=filetransfer/c/{name}");
        }

        cc::Build::new()
            .files(files.iter().map(|f| format!("filetransfer/c/{f}")))
            .include("filetransfer/c")
            .warnings(true)
            .compile("file_transfer_server");

        if target_os == "windows" {
            println!("cargo:rustc-link-lib=ws2_32");
        }
    }

    // Su macOS l'app installata gira da http://localhost (tauri-plugin-localhost), che per Tauri è
    // un'origine remota: da lì i comandi dell'app passano dall'ACL come quelli dei plugin. Il
    // manifesto genera i permessi `allow-<comando>`, concessi in capabilities/default.json.
    // Un comando nuovo va in generate_handler! (src/lib.rs), qui e in quella capability.
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "ft_start_server",
            "ft_stop_server",
            "ft_status",
            "ft_list_files",
            "ft_read_preview",
            "ft_open_folder",
            "ft_check_target",
            "ft_send_file",
            "companion_snapshot",
            "notify_with_image",
            "notify_with_actions",
            "secure_store_get",
            "secure_store_set",
            "secure_store_remove",
            "file_open",
            "file_share",
            "db_export_prepare",
            "db_export_save",
            "db_import_stage",
            "db_import_apply",
            "updater_prepare_install",
            "sysmon_capabilities",
            "sysmon_subscribe",
            "sysmon_unsubscribe",
            "sysmon_reset",
            "sysmon_set_interval",
            "screenblock_set",
            "screenblock_current",
            "screenblock_close_target",
            "screenblock_extend",
            "screenblock_open_dashboard",
            "screentime_start",
            "screentime_take",
            "screentime_stop",
            "screentime_usage_access",
            "screentime_usage_open_settings",
            "screentime_usage_events",
            "deskpixy_supported",
            "deskpixy_config",
            "deskpixy_ready",
            "deskpixy_drag",
            "deskpixy_action",
            "cart_bridge_status",
            "cart_bridge_start",
            "cart_bridge_stop",
            "cart_bridge_pair_start",
            "cart_bridge_pair_cancel",
            "cart_bridge_unpair",
            "cart_bridge_reply",
            "cart_extension_open",
            "app_set_close_to_tray",
            "app_quit",
            "tray_set_today",
            "app_launch_at_startup",
            "mail_add_gmail",
            "mail_forget",
            "mail_fetch",
            "app_set_launch_at_startup",
        ]),
    ))
    .expect("errore nel build di Tauri");
}
