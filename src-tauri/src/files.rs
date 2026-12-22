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
    use super::{display_name, FilePath, OpenedFile, MAX_OPEN_BYTES};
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
        let text = String::from_utf8(bytes).map_err(|e| e.to_string())?;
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
        tokio::fs::write(&path, bytes)
            .await
            .map_err(|e| e.to_string())?;
        Ok(Some(path.to_string_lossy().into_owned()))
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
        let text = tokio::fs::read_to_string(&path)
            .await
            .map_err(|e| e.to_string())?;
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
