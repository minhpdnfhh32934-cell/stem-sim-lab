//! Save / open files through the native dialog.
//!
//! The web page never chooses a path itself: it hands over the contents, Rust shows the
//! dialog and writes (or reads) only the file the user picked.
//!
//! On Android the dialog hands back `content://` URIs, which are not paths: they are opened
//! through the fs plugin (#402), and the page gets a file name, never the URI.

use base64::Engine as _;
use serde::Serialize;
use tauri::AppHandle;
use tauri_plugin_dialog::{DialogExt, FilePath};
use tokio::sync::oneshot;

/// Largest file `open_text_file` will read (project files are small JSON).
const MAX_OPEN_BYTES: u64 = 20 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct OpenedFile {
    pub name: String,
    pub text: String,
}

#[cfg(not(target_os = "android"))]
fn to_path(p: FilePath) -> Result<std::path::PathBuf, String> {
    p.into_path().map_err(|e| e.to_string())
}

/// A readable name for a file picked on Android, never a `content://` string (#402): the name
/// of the file its descriptor points to, else the last part of the URI, else `fallback`.
#[cfg(any(target_os = "android", test))]
fn display_name(uri: &str, fd_target: Option<&str>, fallback: &str) -> String {
    let last = percent_decode(uri.rsplit('/').next().unwrap_or_default());
    let from_fd = fd_target.and_then(|t| t.trim_end_matches(" (deleted)").rsplit('/').next());
    // A document id: "primary:Download/bai.stemsim" (a file name), "msf:1000000123" (none).
    let from_uri = last.rsplit([':', '/']).next();
    let named = [from_fd, from_uri]
        .into_iter()
        .flatten()
        .find(|n| !n.contains(':') && n.rfind('.').is_some_and(|i| i > 0 && i + 1 < n.len()));
    named.unwrap_or(fallback).to_owned()
}

/// Decodes `%XX` escapes ("b%C3%A0i" → "bài"); anything else is kept as it is.
#[cfg(any(target_os = "android", test))]
fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        let hex = b
            .get(i + 1..i + 3)
            .filter(|h| b[i] == b'%' && h.iter().all(u8::is_ascii_hexdigit))
            .and_then(|h| u8::from_str_radix(std::str::from_utf8(h).ok()?, 16).ok());
        if let Some(v) = hex {
            out.push(v);
            i += 3;
        } else {
            out.push(b[i]);
            i += 1;
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Android (#402): reads and writes the picked `content://` file through the fs plugin.
#[cfg(target_os = "android")]
mod android {
    use super::{decode_text, display_name, FilePath, OpenedFile, MAX_OPEN_BYTES};
    use std::io::{Read, Write};
    use tauri::AppHandle;
    use tauri_plugin_fs::{FsExt, OpenOptions};

    /// The file a descriptor points to ("/storage/emulated/0/Download/bai.stemsim" for a file
    /// on the phone; a pipe or nothing for some providers).
    fn fd_target(file: &std::fs::File) -> Option<String> {
        use std::os::fd::AsRawFd;
        let link = std::fs::read_link(format!("/proc/self/fd/{}", file.as_raw_fd())).ok()?;
        Some(link.to_string_lossy().into_owned())
    }

    /// Writes `bytes` to the picked file; returns the name to show.
    pub fn write(
        app: &AppHandle,
        picked: FilePath,
        bytes: &[u8],
        fallback: &str,
    ) -> Result<String, String> {
        let uri = picked.to_string();
        let mut opts = OpenOptions::new();
        opts.read(false).write(true).truncate(true);
        let mut file = app.fs().open(picked, opts).map_err(|e| e.to_string())?;
        file.write_all(bytes).map_err(|e| e.to_string())?;
        Ok(display_name(&uri, fd_target(&file).as_deref(), fallback))
    }

    /// Reads the picked file as text, at most `MAX_OPEN_BYTES`.
    pub fn read(app: &AppHandle, picked: FilePath, fallback: &str) -> Result<OpenedFile, String> {
        let uri = picked.to_string();
        let mut opts = OpenOptions::new();
        opts.read(true);
        let file = app.fs().open(picked, opts).map_err(|e| e.to_string())?;
        let name = display_name(&uri, fd_target(&file).as_deref(), fallback);
        let mut bytes = Vec::new();
        // `take`: a provider may hand over a pipe, whose length is unknown before reading.
        file.take(MAX_OPEN_BYTES + 1)
            .read_to_end(&mut bytes)
            .map_err(|e| e.to_string())?;
        if bytes.len() as u64 > MAX_OPEN_BYTES {
            return Err("file too large".into());
        }
        let text = decode_text(bytes)?;
        Ok(OpenedFile { name, text })
    }
}

/// Decodes the payload: plain UTF-8 text, or base64 for binary files (PNG).
pub fn decode_contents(contents: &str, base64: bool) -> Result<Vec<u8>, String> {
    if base64 {
        base64::engine::general_purpose::STANDARD
            .decode(contents)
            .map_err(|e| format!("base64: {e}"))
    } else {
        Ok(contents.as_bytes().to_vec())
    }
}

/// Text of a picked file: UTF-8, or UTF-16 when it starts with that mark (Notepad's "UTF-16",
/// Excel's "Unicode Text"). The mark is not part of the text: JSON refuses it. Any other code
/// page is refused, never guessed; the page explains `not utf-8`.
fn decode_text(bytes: Vec<u8>) -> Result<String, String> {
    let utf16 = |rest: &[u8], unit: fn([u8; 2]) -> u16| {
        let units: Vec<u16> = rest.chunks_exact(2).map(|b| unit([b[0], b[1]])).collect();
        String::from_utf16(&units)
            .ok()
            .filter(|_| rest.len() % 2 == 0)
    };
    let text = match bytes.as_slice() {
        [0xFF, 0xFE, rest @ ..] => utf16(rest, u16::from_le_bytes),
        [0xFE, 0xFF, rest @ ..] => utf16(rest, u16::from_be_bytes),
        [0xEF, 0xBB, 0xBF, rest @ ..] => String::from_utf8(rest.to_vec()).ok(),
        _ => String::from_utf8(bytes).ok(),
    };
    text.ok_or_else(|| "not utf-8".into())
}

/// Saves over `path` with a whole new file written next to it, then put in its place: a full disk
/// or a stick pulled out half-way leaves the old file as it was. (Android writes to a `content://`
/// URI, which cannot be renamed.)
#[cfg(any(not(target_os = "android"), test))]
fn replace_file(path: &std::path::Path, bytes: &[u8]) -> Result<(), String> {
    use std::io::Write as _;
    let fill = |mut file: std::fs::File| {
        file.write_all(bytes)?;
        file.sync_all()
    };
    // Nothing to protect yet, and a school's hand-in folder may let learners create files but not
    // rename or delete them. `create_new`: a file that appears meanwhile is somebody else's; the
    // save is refused (saving again asks whether to replace it).
    if matches!(path.try_exists(), Ok(false)) {
        match std::fs::File::create_new(path) {
            Ok(file) => {
                let written = fill(file);
                if written.is_err() {
                    let _ = std::fs::remove_file(path);
                }
                return written.map_err(|e| e.to_string());
            }
            Err(e) => return Err(e.to_string()),
        }
    }
    // A name nobody uses: a file already there may be the copy an interrupted save left.
    let mut n = 0;
    let (tmp, copy) = loop {
        let mut name = path.file_name().unwrap_or_default().to_os_string();
        name.push(".simlab-tmp");
        if n > 0 {
            name.push(n.to_string());
        }
        let tmp = path.with_file_name(name);
        match std::fs::File::create_new(&tmp) {
            Ok(copy) => break (tmp, copy),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists && n < 99 => n += 1,
            Err(e) => return Err(e.to_string()),
        }
    };
    let mut cut = false;
    let mut moved = false;
    let written = fill(copy).and_then(|()| match std::fs::rename(&tmp, path) {
        // Refused in such a folder, or while another program holds the file open: write into the
        // file itself.
        Err(e) if e.kind() == std::io::ErrorKind::PermissionDenied => {
            let file = std::fs::OpenOptions::new().write(true).open(path)?;
            // Cut the old text only when nothing can refuse the new one: that program may have
            // locked a part of it. (A drive without locks answers another error: nobody holds one.)
            // Rust 1.89, above our `rust-version`; tauri itself needs 1.90.
            #[allow(clippy::incompatible_msrv)]
            if let Err(held @ std::fs::TryLockError::WouldBlock) = file.try_lock() {
                return Err(held.into());
            }
            // The room for the new text first: a full disk refuses here, the old text still whole.
            let new = bytes.len() as u64;
            if new > file.metadata()?.len() {
                file.set_len(new)?;
            }
            cut = true;
            file.set_len(new)?;
            fill(file)
        }
        renamed => {
            moved = renamed.is_ok();
            renamed
        }
    });
    // A drive that goes away while the file itself is written: the copy is then the only whole one.
    // (Once moved the name is free, and may be the copy of another save by now.)
    if !moved && (written.is_ok() || !cut) {
        let _ = std::fs::remove_file(&tmp);
    }
    written.map_err(|e| e.to_string())
}

/// Shows a "Save as" dialog and writes the file. Returns the chosen path (on Android only a
/// name to show, never a path or URI), or `None` when the user cancelled.
#[tauri::command]
pub async fn save_file(
    app: AppHandle,
    default_name: String,
    filter_name: String,
    extensions: Vec<String>,
    contents: String,
    base64: bool,
) -> Result<Option<String>, String> {
    let bytes = decode_contents(&contents, base64)?;
    let (tx, rx) = oneshot::channel();
    let exts: Vec<&str> = extensions.iter().map(String::as_str).collect();
    app.dialog()
        .file()
        .add_filter(&filter_name, &exts)
        .set_file_name(&default_name)
        .save_file(move |p| {
            let _ = tx.send(p);
        });
    let Some(picked) = rx.await.map_err(|e| e.to_string())? else {
        return Ok(None);
    };
    #[cfg(target_os = "android")]
    return android::write(&app, picked, &bytes, &default_name).map(Some);
    #[cfg(not(target_os = "android"))]
    {
        let path = to_path(picked)?;
        let shown = path.to_string_lossy().into_owned();
        tauri::async_runtime::spawn_blocking(move || replace_file(&path, &bytes))
            .await
            .map_err(|e| e.to_string())??;
        Ok(Some(shown))
    }
}

/// Shows an "Open" dialog and returns the text of the chosen file (`None` if cancelled).
#[tauri::command]
pub async fn open_text_file(
    app: AppHandle,
    filter_name: String,
    extensions: Vec<String>,
) -> Result<Option<OpenedFile>, String> {
    let (tx, rx) = oneshot::channel();
    let exts: Vec<&str> = extensions.iter().map(String::as_str).collect();
    let mut dialog = app.dialog().file();
    // Android turns extensions into MIME types and drops the ones it does not know, so a
    // ".stemsim" filter greys out the very files SimLab saves (#402): show every file there;
    // the page checks what it reads.
    if !cfg!(target_os = "android") {
        dialog = dialog.add_filter(&filter_name, &exts);
    }
    dialog.pick_file(move |p| {
        let _ = tx.send(p);
    });
    let Some(picked) = rx.await.map_err(|e| e.to_string())? else {
        return Ok(None);
    };
    #[cfg(target_os = "android")]
    return android::read(&app, picked, &filter_name).map(Some);
    #[cfg(not(target_os = "android"))]
    {
        let path = to_path(picked)?;
        let meta = tokio::fs::metadata(&path)
            .await
            .map_err(|e| e.to_string())?;
        if meta.len() > MAX_OPEN_BYTES {
            return Err("file too large".into());
        }
        let text = decode_text(tokio::fs::read(&path).await.map_err(|e| e.to_string())?)?;
        let name = path
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default();
        Ok(Some(OpenedFile { name, text }))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_text_and_base64() {
        assert_eq!(decode_contents("héllo", false).unwrap(), "héllo".as_bytes());
        assert_eq!(decode_contents("aGk=", true).unwrap(), b"hi");
        assert!(decode_contents("***", true).is_err());
    }

    #[test]
    fn reads_the_text_formats_windows_programs_save() {
        let text = "Định luật";
        let marked = |mark: &[u8], bytes: Vec<u8>| [mark.to_vec(), bytes].concat();
        let units = |to: fn(u16) -> [u8; 2]| text.encode_utf16().flat_map(to).collect::<Vec<u8>>();
        for bytes in [
            text.as_bytes().to_vec(),
            marked(&[0xEF, 0xBB, 0xBF], text.as_bytes().to_vec()),
            marked(&[0xFF, 0xFE], units(u16::to_le_bytes)),
            marked(&[0xFE, 0xFF], units(u16::to_be_bytes)),
        ] {
            assert_eq!(
                decode_text(bytes.clone()).as_deref(),
                Ok(text),
                "{bytes:x?}"
            );
        }
        // Another code page ("é" of Windows-1252), half a UTF-16 letter: never guessed.
        for broken in [
            vec![0xE9],
            vec![0xFF, 0xFE, 0x41],
            vec![0xFF, 0xFE, 0x00, 0xD8],
        ] {
            assert_eq!(decode_text(broken), Err("not utf-8".into()));
        }
    }

    #[test]
    fn a_save_leaves_every_other_file_alone() {
        let dir = std::env::temp_dir().join(format!("simlab-save-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let (path, tmp) = (dir.join("bài.json"), dir.join("bài.json.simlab-tmp"));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(&path, "old").unwrap();
        // The copy an interrupted save left behind.
        std::fs::write(&tmp, "earlier work").unwrap();
        replace_file(&path, b"new").unwrap();
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "new");
        assert_eq!(std::fs::read_to_string(&tmp).unwrap(), "earlier work");
        assert!(!dir.join("bài.json.simlab-tmp1").exists());

        std::fs::remove_file(&tmp).unwrap();
        replace_file(&path, b"newer").unwrap();
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "newer");
        assert!(!tmp.exists());
        // A file that was not there yet.
        let first = dir.join("mới.json");
        replace_file(&first, b"new").unwrap();
        assert_eq!(std::fs::read_to_string(&first).unwrap(), "new");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_new_file_needs_no_temporary_file() {
        let dir = std::env::temp_dir().join(format!("simlab-new-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        // A folder in the way of the temporary file: only a save without one gets through.
        std::fs::create_dir_all(dir.join("mới.json.simlab-tmp")).unwrap();
        let path = dir.join("mới.json");
        replace_file(&path, b"new").unwrap();
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "new");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(windows)]
    #[test]
    fn saves_over_a_file_another_program_holds_open() {
        use std::os::windows::fs::OpenOptionsExt as _;
        let dir = std::env::temp_dir().join(format!("simlab-held-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("bài.csv");
        std::fs::write(&path, "a longer old text").unwrap();
        // Others may read and write it, not delete it (3), as C's `fopen` does: no rename over it.
        let held = std::fs::OpenOptions::new()
            .read(true)
            .share_mode(3)
            .open(&path)
            .unwrap();
        let saved = replace_file(&path, b"new");
        drop(held);
        assert_eq!(saved, Ok(()));
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "new");
        assert!(!dir.join("bài.csv.simlab-tmp").exists());

        // The same with a text longer than the old one.
        let held = std::fs::OpenOptions::new()
            .read(true)
            .share_mode(3)
            .open(&path)
            .unwrap();
        let saved = replace_file(&path, b"a much longer new text");
        drop(held);
        assert_eq!(saved, Ok(()));
        assert_eq!(
            std::fs::read_to_string(&path).unwrap(),
            "a much longer new text"
        );
        replace_file(&path, b"new").unwrap();

        // Others may only read it (1): refused, and the old text stays.
        let held = std::fs::OpenOptions::new()
            .read(true)
            .share_mode(1)
            .open(&path)
            .unwrap();
        let saved = replace_file(&path, b"newer");
        drop(held);
        assert!(saved.is_err());
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "new");
        assert!(!dir.join("bài.csv.simlab-tmp").exists());

        // Others may write it (3), but its text is locked: refused before the old text is cut.
        let held = std::fs::OpenOptions::new()
            .read(true)
            .share_mode(3)
            .open(&path)
            .unwrap();
        held.try_lock().unwrap();
        let saved = replace_file(&path, b"newer");
        drop(held);
        assert!(saved.is_err());
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "new");
        assert!(!dir.join("bài.csv.simlab-tmp").exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn android_names_are_readable() {
        let external = "content://com.android.externalstorage.documents/document/primary%3ADownload%2Fb%C3%A0i%20m%E1%BB%99t.stemsim";
        assert_eq!(display_name(external, None, "x"), "bài một.stemsim");
        // Downloads ids carry no name: the descriptor's file, else the suggested name.
        let downloads =
            "content://com.android.providers.downloads.documents/document/msf%3A1000000123";
        assert_eq!(
            display_name(
                downloads,
                Some("/storage/emulated/0/Download/nem-xien.stemsim"),
                "x"
            ),
            "nem-xien.stemsim"
        );
        assert_eq!(
            display_name(downloads, None, "nem-xien-1.stemsim"),
            "nem-xien-1.stemsim"
        );
        assert_eq!(
            display_name(downloads, Some("pipe:[81234]"), "SimLab"),
            "SimLab"
        );
        assert_eq!(
            display_name("content://media/external/file/42", None, "SimLab"),
            "SimLab"
        );
        assert_eq!(
            display_name(
                downloads,
                Some("/data/user/0/x/cache/notes.md (deleted)"),
                "x"
            ),
            "notes.md"
        );
        assert_eq!(
            display_name("/storage/emulated/0/a.json", None, "x"),
            "a.json"
        );
        assert_eq!(display_name("content://p/document/.hidden", None, "x"), "x");
    }

    #[test]
    fn percent_decoding_keeps_broken_escapes() {
        assert_eq!(percent_decode("a%2Fb%3a%C3%A0"), "a/b:à");
        assert_eq!(percent_decode("100%"), "100%");
        assert_eq!(percent_decode("%zz%+1%4"), "%zz%+1%4");
    }
}
