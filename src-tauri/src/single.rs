//! One SimLab at a time (Windows). Two open copies share one WebView2 data folder: each writes
//! its whole saved state over the other's (progress, lessons, chat), the second one deletes the
//! web files the first still serves (`webupdate::Shared::load`), and WebView2 refuses it when the
//! graphics card changed in between (`gpu::prepare`). So [`claim`] comes before all of them.

use windows::core::{w, PCWSTR};
use windows::Win32::Foundation::{HANDLE, WAIT_ABANDONED, WAIT_OBJECT_0};
use windows::Win32::System::Threading::{CreateMutexW, WaitForSingleObject, INFINITE};
use windows::Win32::UI::WindowsAndMessaging::{
    FindWindowExW, IsHungAppWindow, IsIconic, IsWindowVisible, SetForegroundWindow,
    ShowWindowAsync, SW_RESTORE,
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
    if !may_start(mutex, WINDOW_CLASS, WINDOW_TITLE) {
        std::process::exit(0);
    }
}

/// `false` once the open window of another copy was brought forward. `true` when this copy owns
/// `mutex`, or will as soon as the frozen copy it starts beside has ended: the start after this
/// one must not find the mutex free.
fn may_start(mutex: HANDLE, class: PCWSTR, title: PCWSTR) -> bool {
    for _ in 0..LOOKS {
        if take(mutex, LOOK_MS) {
            return true;
        }
        if show_open_window(class, title) {
            return false;
        }
    }
    // The handle is good in every thread of this process; only its type is not `Send`.
    let mutex = mutex.0 as usize;
    std::thread::spawn(move || {
        if take(HANDLE(mutex as *mut _), INFINITE) {
            loop {
                std::thread::park();
            }
        }
    });
    true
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

/// Brings the window of a running copy forward; `false` when none shows one that answers
/// (starting, closing, frozen): then [`claim`] goes on as soon as that copy is ended, or without it.
fn show_open_window(class: PCWSTR, title: PCWSTR) -> bool {
    let mut last = None;
    // SAFETY: both are null-terminated wide strings that outlive the call; Windows checks the
    // window handle again in each of the others.
    unsafe {
        // Every such window: the copy opened beside a frozen one is behind it once minimised.
        while let Ok(window) = FindWindowExW(None, last, class, title) {
            last = Some(window);
            if !IsWindowVisible(window).as_bool() || IsHungAppWindow(window).as_bool() {
                continue;
            }
            if IsIconic(window).as_bool() {
                // `ShowWindow` would wait for the other process, for ever if it freezes just now.
                let _ = ShowWindowAsync(window, SW_RESTORE);
            }
            let _ = SetForegroundWindow(window);
            return true;
        }
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;
    use std::time::{Duration, Instant};
    use windows::core::HSTRING;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::Threading::ReleaseMutex;
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DispatchMessageW, FindWindowW, PeekMessageW, SetWindowPos, HWND_BOTTOM,
        MSG, PM_REMOVE, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, WS_CAPTION, WS_EX_TOOLWINDOW,
        WS_MINIMIZE, WS_VISIBLE,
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
    fn a_copy_opened_beside_a_frozen_one_owns_the_mutex_after_it() {
        let name = HSTRING::from(format!("Local\\simlab-beside-{}", std::process::id()));
        let frozen_name = name.clone();
        let (held, is_held) = mpsc::channel();
        let (end, ends) = mpsc::channel::<()>();
        let frozen = std::thread::spawn(move || {
            let mutex = open(PCWSTR(frozen_name.as_ptr())).unwrap();
            held.send(take(mutex, 0)).unwrap();
            let _ = ends.recv();
        });
        assert!(is_held.recv().unwrap());
        // No window has this title: the other copy shows none, as a frozen one.
        let mutex = open(PCWSTR(name.as_ptr())).unwrap();
        assert!(may_start(mutex, CLASS, PCWSTR(name.as_ptr())));

        end.send(()).unwrap();
        frozen.join().unwrap();
        // This thread stands for the next start, which must not find the mutex free.
        wait_until("the copy opened beside it owns the mutex", || {
            let free = take(mutex, 0);
            if free {
                // SAFETY: just taken by this thread.
                unsafe { ReleaseMutex(mutex) }.unwrap();
            }
            !free
        });
        assert!(!take(mutex, 500), "it keeps the mutex");
    }

    /// A class of Windows.
    const CLASS: PCWSTR = w!("Static");

    struct TestWindow {
        window: HWND,
        thaw: mpsc::Sender<()>,
        end: mpsc::Sender<()>,
        owner: std::thread::JoinHandle<()>,
    }

    impl TestWindow {
        /// Minimised, and far off the screen so that restoring it shows nothing. Frozen until
        /// `thaw`: its thread reads no message.
        fn new(title: &HSTRING) -> Self {
            let title = title.clone();
            let (made, is_made) = mpsc::channel();
            let (thaw, thaws) = mpsc::channel::<()>();
            let (end, ends) = mpsc::channel::<()>();
            let owner = std::thread::spawn(move || {
                // SAFETY: a plain window of a class of Windows, used and freed by this thread only.
                let window = unsafe {
                    CreateWindowExW(
                        WS_EX_TOOLWINDOW,
                        CLASS,
                        &title,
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
                }
                .unwrap();
                made.send(window.0 as usize).unwrap();
                // The limit ends a call that waits for this thread.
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
            let window = HWND(is_made.recv().unwrap() as *mut _);
            Self {
                window,
                thaw,
                end,
                owner,
            }
        }

        fn hung(&self) -> bool {
            // SAFETY: a plain question about a window handle.
            unsafe { IsHungAppWindow(self.window) }.as_bool()
        }

        fn iconic(&self) -> bool {
            // SAFETY: as above.
            unsafe { IsIconic(self.window) }.as_bool()
        }

        fn close(self) {
            self.end.send(()).unwrap();
            self.owner.join().unwrap();
        }
    }

    #[test]
    fn a_frozen_window_is_neither_waited_for_nor_counted_as_shown() {
        let name = HSTRING::from(format!("simlab-test-{}", std::process::id()));
        let title = PCWSTR(name.as_ptr());
        let frozen = TestWindow::new(&name);
        wait_until("Windows calls the window frozen", || frozen.hung());
        assert!(frozen.iconic());
        let start = Instant::now();
        let shown = show_open_window(CLASS, title);
        let took = start.elapsed();
        assert!(took < Duration::from_secs(1), "waited {took:?}");
        assert!(!shown, "a frozen window is no open SimLab");

        // A copy was opened beside it: that one is brought forward, though the frozen one is on top.
        let beside = TestWindow::new(&name);
        beside.thaw.send(()).unwrap();
        let stay = SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE;
        // SAFETY: both windows are open until `close`; the strings are null-terminated.
        unsafe {
            SetWindowPos(beside.window, Some(HWND_BOTTOM), 0, 0, 0, 0, stay).unwrap();
            assert_eq!(FindWindowW(CLASS, title).unwrap(), frozen.window);
        }
        assert!(show_open_window(CLASS, title), "missed the second copy");
        wait_until("the second copy is no longer minimised", || {
            !beside.iconic()
        });
        beside.close();

        // It answers again: a second start brings it forward as usual.
        frozen.thaw.send(()).unwrap();
        wait_until("Windows sees it answer", || !frozen.hung());
        assert!(show_open_window(CLASS, title));
        wait_until("the window is no longer minimised", || !frozen.iconic());
        frozen.close();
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
