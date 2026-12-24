//! One SimLab at a time (Windows). Two open copies share one WebView2 data folder: each writes
//! its whole saved state over the other's (progress, lessons, chat), the second one deletes the
//! web files the first still serves (`webupdate::Shared::load`), and WebView2 refuses it when the
//! graphics card changed in between (`gpu::prepare`). So [`claim`] comes before all of them.

use windows::core::{w, PCWSTR};
use windows::Win32::Foundation::{HANDLE, WAIT_ABANDONED, WAIT_OBJECT_0};
use windows::Win32::System::Threading::{CreateMutexW, WaitForSingleObject};
use windows::Win32::UI::WindowsAndMessaging::{
    FindWindowW, IsIconic, IsWindowVisible, SetForegroundWindow, ShowWindow, SW_RESTORE,
};

/// Held by the running copy until its process ends. "Local": one per Windows session.
const MUTEX: PCWSTR = w!("Local\\vn.stemsimlab.desktop");
/// Class tauri gives its windows, and the title in `tauri.conf.json`.
const WINDOW_CLASS: PCWSTR = w!("Tauri Window");
const WINDOW_TITLE: PCWSTR = w!("SimLab");
/// One look at the mutex, and how many before starting anyway (about 10 s).
const LOOK_MS: u32 = 200;
const LOOKS: u32 = 50;

/// Goes on when this is the only copy. Otherwise brings the open window forward and ends this
/// process. `app_restart` needs nothing special: tauri hides the old window before it starts the
/// new process, so the new one finds no window to show and waits here until the old one has ended.
/// Must run on the main thread: the thread that claims owns the mutex until it ends.
pub fn claim() {
    // `npm run tauri dev` starts beside an installed SimLab (its page has its own storage).
    if cfg!(debug_assertions) {
        return;
    }
    // Never closed: Windows gives the mutex back when the process ends, crashed or not.
    let Some(mutex) = open(MUTEX) else {
        return;
    };
    for _ in 0..LOOKS {
        if take(mutex, LOOK_MS) {
            return;
        }
        if show_open_window() {
            std::process::exit(0);
        }
    }
}

fn open(name: PCWSTR) -> Option<HANDLE> {
    // SAFETY: `name` is a null-terminated wide string that outlives the call.
    unsafe { CreateMutexW(None, false, name) }.ok()
}

/// Whether `mutex` is now ours: it was free, or the copy that held it is gone ("abandoned").
fn take(mutex: HANDLE, wait_ms: u32) -> bool {
    // SAFETY: `mutex` comes from `open` and is never closed.
    let answer = unsafe { WaitForSingleObject(mutex, wait_ms) };
    answer == WAIT_OBJECT_0 || answer == WAIT_ABANDONED
}

/// Brings the window of the running copy forward; `false` when it shows none (starting, closing).
fn show_open_window() -> bool {
    // SAFETY: plain calls on a window handle; Windows checks it again in each of them.
    unsafe {
        let Ok(window) = FindWindowW(WINDOW_CLASS, WINDOW_TITLE) else {
            return false;
        };
        if !IsWindowVisible(window).as_bool() {
            return false;
        }
        if IsIconic(window).as_bool() {
            let _ = ShowWindow(window, SW_RESTORE);
        }
        let _ = SetForegroundWindow(window);
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;
    use windows::core::HSTRING;

    #[test]
    fn a_second_copy_waits_until_the_first_is_gone() {
        let name = HSTRING::from(format!("Local\\simlab-test-{}", std::process::id()));
        let first_name = name.clone();
        let (held, is_held) = mpsc::channel();
        let (end, ends) = mpsc::channel::<()>();
        let first = std::thread::spawn(move || {
            let mutex = open(PCWSTR(first_name.as_ptr())).unwrap();
            held.send(take(mutex, 0)).unwrap();
            // Ends while still holding it, as a process that is closed or killed does.
            let _ = ends.recv();
        });
        assert!(is_held.recv().unwrap());
        let mutex = open(PCWSTR(name.as_ptr())).unwrap();
        assert!(!take(mutex, 0), "the first copy is still open");
        end.send(()).unwrap();
        first.join().unwrap();
        assert!(take(mutex, 5_000), "the first copy is gone");
    }

    #[test]
    fn looks_for_the_window_of_this_app() {
        let conf: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        // SAFETY: static, null-terminated wide strings.
        let (mutex, title) = unsafe { (MUTEX.to_string(), WINDOW_TITLE.to_string()) };
        let id = conf["identifier"].as_str().unwrap();
        assert_eq!(mutex.unwrap(), format!("Local\\{id}"));
        assert_eq!(
            conf["app"]["windows"][0]["title"].as_str(),
            Some(title.unwrap().as_str())
        );
    }
}
