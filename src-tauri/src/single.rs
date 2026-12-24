//! One SimLab at a time (Windows). Two open copies share one WebView2 data folder: each writes
//! its whole saved state over the other's (progress, lessons, chat), the second one deletes the
//! web files the first still serves (`webupdate::Shared::load`), and WebView2 refuses it when the
//! graphics card changed in between (`gpu::prepare`). So [`claim`] comes before all of them.

use windows::core::{w, PCWSTR};
use windows::Win32::Foundation::{HANDLE, WAIT_ABANDONED, WAIT_OBJECT_0};
use windows::Win32::System::Threading::{CreateMutexW, WaitForSingleObject};
use windows::Win32::UI::WindowsAndMessaging::{
    FindWindowW, IsHungAppWindow, IsIconic, IsWindowVisible, SetForegroundWindow, ShowWindowAsync,
    SW_RESTORE,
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
        if show_open_window(WINDOW_CLASS, WINDOW_TITLE) {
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

/// Brings the window of the running copy forward; `false` when it shows none (starting, closing)
/// or is frozen: then [`claim`] goes on as soon as that copy is ended, or without it.
fn show_open_window(class: PCWSTR, title: PCWSTR) -> bool {
    // SAFETY: both are null-terminated wide strings that outlive the call; Windows checks the
    // window handle again in each of the others.
    unsafe {
        let Ok(window) = FindWindowW(class, title) else {
            return false;
        };
        if !IsWindowVisible(window).as_bool() || IsHungAppWindow(window).as_bool() {
            return false;
        }
        if IsIconic(window).as_bool() {
            // `ShowWindow` would wait for the other process, for ever if it freezes just now.
            let _ = ShowWindowAsync(window, SW_RESTORE);
        }
        let _ = SetForegroundWindow(window);
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;
    use std::time::{Duration, Instant};
    use windows::core::HSTRING;
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DispatchMessageW, PeekMessageW, MSG, PM_REMOVE, WS_CAPTION,
        WS_EX_TOOLWINDOW, WS_MINIMIZE, WS_VISIBLE,
    };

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

    fn wait_until(what: &str, done: impl Fn() -> bool) {
        let start = Instant::now();
        while !done() {
            assert!(start.elapsed() < Duration::from_secs(30), "never: {what}");
            std::thread::sleep(Duration::from_millis(100));
        }
    }

    #[test]
    fn a_frozen_window_is_neither_waited_for_nor_counted_as_shown() {
        const CLASS: PCWSTR = w!("Static");
        let title = HSTRING::from(format!("simlab-test-{}", std::process::id()));
        let own_title = title.clone();
        let (made, is_made) = mpsc::channel();
        let (thaw, thaws) = mpsc::channel::<()>();
        let (end, ends) = mpsc::channel::<()>();
        let owner = std::thread::spawn(move || {
            // SAFETY: a plain window of a class of Windows, used and freed by this thread only.
            // Far off the screen, so that restoring it shows nothing.
            unsafe {
                CreateWindowExW(
                    WS_EX_TOOLWINDOW,
                    CLASS,
                    &own_title,
                    WS_CAPTION | WS_VISIBLE | WS_MINIMIZE,
                    -30_000,
                    -30_000,
                    100,
                    100,
                    None,
                    None,
                    None,
                    None,
                )
                .unwrap();
            }
            made.send(()).unwrap();
            // Frozen: reads no message. The limit ends a call that waits for this thread.
            let _ = thaws.recv_timeout(Duration::from_secs(20));
            while ends.try_recv() == Err(mpsc::TryRecvError::Empty) {
                let mut message = MSG::default();
                // SAFETY: `message` outlives both calls.
                unsafe {
                    while PeekMessageW(&mut message, None, 0, 0, PM_REMOVE).as_bool() {
                        DispatchMessageW(&message);
                    }
                }
                std::thread::sleep(Duration::from_millis(10));
            }
        });
        is_made.recv().unwrap();
        let title = PCWSTR(title.as_ptr());
        // SAFETY: null-terminated wide strings; the owner keeps its window until `end`.
        let window = unsafe { FindWindowW(CLASS, title) }.unwrap();
        // SAFETY: plain questions about a window handle.
        let hung = || unsafe { IsHungAppWindow(window) }.as_bool();
        // SAFETY: as above.
        let iconic = || unsafe { IsIconic(window) }.as_bool();
        wait_until("Windows calls the window frozen", hung);
        assert!(iconic());
        let start = Instant::now();
        let shown = show_open_window(CLASS, title);
        let took = start.elapsed();
        assert!(took < Duration::from_secs(1), "waited {took:?}");
        assert!(!shown, "a frozen window is no open SimLab");

        // It answers again: a second start brings it forward as usual.
        thaw.send(()).unwrap();
        wait_until("Windows sees it answer", || !hung());
        assert!(show_open_window(CLASS, title));
        wait_until("the window is no longer minimised", || !iconic());
        end.send(()).unwrap();
        owner.join().unwrap();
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
