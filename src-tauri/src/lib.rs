//! Rust backend for SimLab.
//!
//! - `app_info`: build information
//! - `ai_*`: AI gateway (`AIProvider`: Gemini, Claude, Groq; keys in the OS keychain; retry,
//!   timeout, cancel, daily cap); `ai_chat_stream` streams text answers through a channel
//! - `local_ai_*`: language models run by another program on this computer (Ollama, LM Studio,
//!   llama.cpp, OpenAI-compatible): loopback only, streamed, cancellable, never counted and
//!   never sent to the cloud
//! - `builtin_ai_*`: Qwen inside the app (#190): the bundled `llama-server` on a discrete card,
//!   loopback with a key only Rust knows, the pinned model downloaded from HuggingFace
//!
//! - `safety_*`: 18+ confirmation and incident log (PROMPT_PHAN_2 A3)
//! - `save_file` / `open_text_file`: native Save/Open dialogs (`.stemsim`, PNG, CSV)
//! - `open_known_page`: opens a fixed list of external pages (Gemma terms, model pages)
//! - `navigation`: the window never navigates away from the app (audit SEC-03)
//! - `single`: one copy at a time; a second start brings the open window forward (Windows)
//! - `gpu_*`: graphics card for the in-app AI (WebView2 adapter, applied at start-up)
//! - `history_*`: simulation history in SQLite (app data folder)
//! - `web_update_*`: signed in-app updates of the web part (no new executable)
//! - `rooms_*`: LAN rooms of the SimLab 3D game (#339): its room server on 127.0.0.1:5189, open
//!   to the private network only while a page of this computer is in a room here

mod ai;
mod app_info;
mod channel;
mod files;
mod gpu;
mod history;
mod links;
mod navigation;
mod rooms;
mod safety;
#[cfg(windows)]
mod single;
mod webupdate;

pub use app_info::AppInfo;

/// Tauri command: returns static information about the running build.
#[tauri::command]
fn app_info() -> AppInfo {
    AppInfo::current()
}

/// WebView2 is not told that its window was minimised: the page went on drawing, unseen (0.12.5: 86 %
/// of a core on the launch page, #481). Hidden, it sleeps as a background tab does.
#[cfg(windows)]
fn sleep_while_minimised(window: &tauri::Window, event: &tauri::WindowEvent) {
    use std::sync::atomic::{AtomicBool, Ordering};
    use tauri::Manager;
    static ASLEEP: AtomicBool = AtomicBool::new(false);
    if !matches!(event, tauri::WindowEvent::Resized(_)) {
        return;
    }
    let minimised = window.is_minimized().unwrap_or(false);
    if ASLEEP.swap(minimised, Ordering::Relaxed) == minimised {
        return;
    }
    let Some(page) = window.get_webview_window(window.label()) else {
        return;
    };
    let page: &tauri::Webview = page.as_ref();
    let _ = if minimised {
        page.hide()
    } else {
        // Hiding took the keyboard away from the page.
        page.show().and_then(|()| page.set_focus())
    };
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Before anything the open copy shares: its web files, its WebView2 data.
    #[cfg(windows)]
    single::claim();
    let mut context = tauri::generate_context!();
    let web = webupdate::install(&mut context);
    // Before any window exists: WebView2 reads its GPU switch only when it starts.
    let gpu = gpu::prepare(&mut context);
    let builder = tauri::Builder::default();
    // Android only (#402): Save / Open read the dialog's `content://` URIs through it (`files.rs`).
    #[cfg(target_os = "android")]
    let builder = builder.plugin(tauri_plugin_fs::init());
    #[cfg(windows)]
    let builder = builder.on_window_event(sleep_while_minimised);
    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(navigation::init())
        .manage(webupdate::WebUpdateState(web))
        .manage(gpu)
        .manage(ai::AiState::default())
        .manage(ai::builtin::BuiltinState::default())
        .manage(history::HistoryState::default())
        .manage(safety::SafetyState::default())
        .manage(rooms::RoomsState::default())
        .invoke_handler(tauri::generate_handler![
            app_info,
            ai::ai_chat,
            ai::ai_chat_stream,
            ai::tts::ai_tts,
            ai::ai_cancel,
            ai::ai_models,
            ai::ai_set_key,
            ai::ai_has_key,
            ai::ai_delete_key,
            ai::ai_usage,
            ai::ai_key_hint,
            ai::ai_test_key,
            ai::ai_edition,
            ai::open_gemini_key_page,
            ai::open_groq_key_page,
            ai::local::local_ai_detect,
            ai::local::local_ai_probe,
            ai::local::local_ai_models,
            ai::local::local_ai_model_info,
            ai::local::local_ai_test,
            ai::local::local_ai_chat,
            ai::builtin::builtin_ai_status,
            ai::builtin::builtin_ai_download,
            ai::builtin::builtin_ai_cancel,
            ai::builtin::builtin_ai_delete,
            ai::builtin::builtin_ai_start,
            ai::builtin::builtin_ai_stop,
            ai::builtin::builtin_ai_enable,
            ai::builtin::builtin_ai_chat,
            safety::safety_status,
            safety::safety_answer_adult,
            safety::safety_log_incident,
            safety::safety_incidents,
            safety::safety_clear_incidents,
            files::save_file,
            files::open_text_file,
            links::open_known_page,
            gpu::gpu_status,
            gpu::gpu_set_choice,
            history::history_add,
            history::history_update,
            history::history_list,
            history::history_delete,
            history::history_clear,
            webupdate::web_update_status,
            webupdate::web_update_check,
            webupdate::web_update_apply,
            webupdate::web_update_reset,
            webupdate::app_restart,
            webupdate::open_releases_page,
            rooms::rooms_start,
            rooms::rooms_stop,
            rooms::rooms_status
        ])
        .build(context)
        .expect("error while running SimLab")
        .run(|app, event| {
            // The Windows job also stops it if SimLab crashes.
            if let tauri::RunEvent::Exit = event {
                use tauri::Manager;
                app.state::<ai::builtin::BuiltinState>().stop_now();
                app.state::<rooms::RoomsState>().stop_now();
            }
        });
}

#[cfg(test)]
mod tests {
    #[test]
    fn one_copy_is_claimed_before_anything_shared_is_touched() {
        let code = include_str!("lib.rs").split("#[cfg(test)]").next().unwrap();
        let run = &code[code.find("pub fn run()").unwrap()..];
        let at = |call: &str| {
            run.find(call)
                .unwrap_or_else(|| panic!("run() has no {call}"))
        };
        let claim = at("single::claim(");
        // A second copy would delete the web part the first one serves, and could not open its
        // window with another graphics card.
        assert!(claim < at("webupdate::install("));
        assert!(claim < at("gpu::prepare("));
    }
}
