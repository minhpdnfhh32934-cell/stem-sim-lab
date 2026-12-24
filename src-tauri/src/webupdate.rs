//! In-app updates of the web part of the app (HTML, JavaScript, CSS and scientific data).
//!
//! Almost every change to SimLab is in the web part. Updating it does not install a
//! new executable, so Windows Smart App Control / SmartScreen never has to approve anything:
//! the app downloads a signed zip, checks it, unpacks it into the app data folder and serves
//! it instead of the copy built into the executable.
//!
//! Safety:
//! - the manifest is signed with Ed25519; the public key is compiled into the app and the
//!   signature covers the version, the required native version, the zip's SHA-256, its size
//!   and its URL;
//! - the zip must come from this project's GitHub releases, its hash must match, paths are
//!   checked (no `..`), and total size is limited;
//! - never downgrades; a newer installer wins over an older downloaded web part;
//! - "Khôi phục bản gốc" removes the downloaded part;
//! - one update channel (`web-update.json`). The signed message still names the edition and the
//!   bundle carries `web-edition.txt`: only `main` is accepted (the pilot edition and its
//!   channel were removed in 0.5.0; the message format stays so published manifests verify).

use base64::Engine as _;
use ed25519_dalek::{Signature, VerifyingKey};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::borrow::Cow;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::{Arc, RwLock};
use std::time::Duration;
use tauri::utils::assets::{AssetKey, AssetsIter, CspHash};
use tauri::{App, AppHandle, Assets, Runtime, State};

const REPO: &str = "minhpdnfhh32934-cell/stem-sim-lab";
/// Edition of this executable; only manifests and bundles of this edition are accepted.
pub const EDITION: &str = "main";
/// Manifest of the newest release (GitHub redirects `latest` to the newest published one).
pub const MANIFEST_URL: &str =
    "https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/latest/download/web-update.json";
pub const RELEASES_PAGE: &str =
    "https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/latest";
/// SimLab's page on APKPure, where the Android copy's new APKs come from (#402, decision Q9).
pub const APKPURE_PAGE: &str = "https://apkpure.com/p/vn.stemsimlab.desktop";
/// Ed25519 public key of the release signing key (private key: GitHub secret
/// `WEB_UPDATE_SIGNING_KEY`, used by `scripts/release/web-bundle.mjs`).
const PUBLIC_KEY_B64: &str = "vjX/dG4Nz3ksc+5a7980uLhoZ4OfZ1F7F3lQu5XKJgg=";
/// Size limits of a web update. An installed app keeps the ones it was built with, so they stay
/// far above the real sizes (0.13.0: 103 MiB zipped, 166 MiB unpacked, a third of it the game's
/// video). `scripts/release/web-bundle.mjs` reads them and fails a release that is over them.
const MAX_ZIP_BYTES: u64 = 256 * 1024 * 1024;
const MAX_UNPACKED_BYTES: u64 = 512 * 1024 * 1024;
const VERSION_FILE: &str = "web-version.txt";
const EDITION_FILE: &str = "web-edition.txt";
const ACTIVE_FILE: &str = "active.json";
/// Answer of the update commands in a Microsoft Store copy.
const STORE_ONLY: &str = "bản cài từ Microsoft Store hoặc trên Android được cập nhật cả gói";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    pub web_version: String,
    /// Oldest native (executable) version that can run this web part.
    pub min_native: String,
    pub sha256: String,
    pub size: u64,
    pub url: String,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub date: String,
    /// "main" (or empty: manifests written before 0.3.0); any other edition is refused.
    #[serde(default)]
    pub edition: String,
    /// Web versions older than this must update before the app can be used (empty = none).
    /// Only trusted when covered by `signature_v2`.
    #[serde(default)]
    pub min_required: String,
    /// Base64 Ed25519 signature of [`signed_message`] (read by apps older than 0.3.0).
    pub signature: String,
    /// Base64 Ed25519 signature of [`signed_message_v2`] (0.3.0+: also covers the edition and
    /// `min_required`). Empty in manifests written before 0.3.0.
    #[serde(default)]
    pub signature_v2: String,
}

/// Edition named by a manifest (empty = "main").
pub fn manifest_edition(m: &Manifest) -> &str {
    if m.edition.is_empty() {
        "main"
    } else {
        &m.edition
    }
}

/// The exact bytes that are signed (kept in sync with `scripts/release/web-bundle.mjs`).
/// Main manifests keep the original format; other editions add an `edition:` line.
pub fn signed_message(m: &Manifest) -> String {
    let base = format!(
        "stemsim-web-update\n{}\n{}\n{}\n{}\n{}",
        m.web_version, m.min_native, m.sha256, m.size, m.url
    );
    match manifest_edition(m) {
        "main" => base,
        e => format!("{base}\nedition:{e}"),
    }
}

/// Signed message of the v2 signature: every field the app acts on, edition and the
/// mandatory-update floor included (kept in sync with `scripts/release/web-bundle.mjs`).
pub fn signed_message_v2(m: &Manifest) -> String {
    format!(
        "stemsim-web-update-v2\n{}\n{}\n{}\n{}\n{}\nedition:{}\nrequired:{}",
        m.web_version,
        m.min_native,
        m.sha256,
        m.size,
        m.url,
        manifest_edition(m),
        m.min_required
    )
}

pub fn release_key() -> Result<VerifyingKey, String> {
    let raw = base64::engine::general_purpose::STANDARD
        .decode(PUBLIC_KEY_B64)
        .map_err(|e| e.to_string())?;
    let bytes: [u8; 32] = raw.try_into().map_err(|_| "bad public key length")?;
    VerifyingKey::from_bytes(&bytes).map_err(|e| e.to_string())
}

fn check_signature(sig_b64: &str, message: &str, key: &VerifyingKey) -> Result<(), String> {
    let sig = base64::engine::general_purpose::STANDARD
        .decode(sig_b64.trim())
        .map_err(|_| "chữ ký không hợp lệ".to_string())?;
    let sig = Signature::from_slice(&sig).map_err(|_| "chữ ký không hợp lệ".to_string())?;
    key.verify_strict(message.as_bytes(), &sig)
        .map_err(|_| "chữ ký không khớp — bản cập nhật bị từ chối".to_string())
}

pub fn verify_manifest(m: &Manifest, key: &VerifyingKey) -> Result<(), String> {
    if m.signature_v2.trim().is_empty() {
        // Manifest from before 0.3.0: no mandatory floor can be trusted without the v2 signature.
        if !m.min_required.is_empty() {
            return Err("mức cập nhật bắt buộc không được ký — bản cập nhật bị từ chối".into());
        }
        check_signature(&m.signature, &signed_message(m), key)?;
    } else {
        check_signature(&m.signature_v2, &signed_message_v2(m), key)?;
    }
    let prefix = format!("https://github.com/{REPO}/releases/download/");
    if !m.url.starts_with(&prefix) {
        return Err("địa chỉ tải không thuộc dự án".into());
    }
    if parse_version(&m.web_version).is_none() || parse_version(&m.min_native).is_none() {
        return Err("số phiên bản không hợp lệ".into());
    }
    if !m.min_required.is_empty()
        && (parse_version(&m.min_required).is_none() || newer(&m.min_required, &m.web_version))
    {
        return Err("mức cập nhật bắt buộc không hợp lệ".into());
    }
    if manifest_edition(m) != EDITION {
        return Err("bản cập nhật dành cho phiên bản khác của ứng dụng — đã từ chối".into());
    }
    Ok(())
}

/// "1.2.3" (a trailing "-…" is ignored) → comparable triple.
pub fn parse_version(s: &str) -> Option<(u64, u64, u64)> {
    let core = s.trim().trim_start_matches('v').split('-').next()?;
    let mut it = core.split('.').map(|p| p.parse::<u64>().ok());
    let v = (it.next()??, it.next()??, it.next()??);
    if it.next().is_some() {
        return None;
    }
    Some(v)
}

pub fn newer(a: &str, b: &str) -> bool {
    matches!((parse_version(a), parse_version(b)), (Some(x), Some(y)) if x > y)
}

pub fn native_version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

/// Unpacks a zip into `dir` (which must not exist yet), refusing unsafe paths and bombs.
pub fn unpack(zip_bytes: &[u8], dir: &Path) -> Result<(), String> {
    let mut archive =
        zip::ZipArchive::new(std::io::Cursor::new(zip_bytes)).map_err(|e| e.to_string())?;
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let mut total: u64 = 0;
    for i in 0..archive.len() {
        let mut file = archive.by_index(i).map_err(|e| e.to_string())?;
        // zip 9: `name()` can fail on a badly encoded name; the raw bytes are only shown here.
        // zip 9's `enclosed_name` turns "/x" or "C:\x" into "x"; such a name is refused instead,
        // since the release script never writes one.
        let raw = file.name_raw();
        let absolute = matches!(raw.first(), Some(b'/' | b'\\'))
            || (raw.len() >= 2 && raw[0].is_ascii_alphabetic() && raw[1] == b':');
        let rel = if absolute { None } else { file.enclosed_name() };
        let Some(rel) = rel else {
            let name = String::from_utf8_lossy(file.name_raw());
            return Err(format!("đường dẫn không an toàn: {name}"));
        };
        let out = dir.join(rel);
        if file.is_dir() {
            std::fs::create_dir_all(&out).map_err(|e| e.to_string())?;
            continue;
        }
        if let Some(parent) = out.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let mut buf = Vec::new();
        (&mut file)
            .take(MAX_UNPACKED_BYTES - total + 1)
            .read_to_end(&mut buf)
            .map_err(|e| e.to_string())?;
        total += buf.len() as u64;
        if total > MAX_UNPACKED_BYTES {
            return Err("gói cập nhật quá lớn".into());
        }
        std::fs::write(&out, buf).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
struct ActiveRecord {
    version: String,
}

/// Which web part is served: the downloaded one (if newer than the built-in one) or none.
#[derive(Default)]
pub struct Shared {
    root: RwLock<Option<PathBuf>>,
    embedded: RwLock<String>,
    active: RwLock<Option<(String, PathBuf)>>,
}

impl Shared {
    fn embedded(&self) -> String {
        self.embedded.read().map(|s| s.clone()).unwrap_or_default()
    }
    fn active_version(&self) -> Option<String> {
        self.active
            .read()
            .ok()
            .and_then(|a| a.as_ref().map(|(v, _)| v.clone()))
    }
    fn running(&self) -> String {
        self.active_version().unwrap_or_else(|| self.embedded())
    }
    fn root(&self) -> Result<PathBuf, String> {
        self.root
            .read()
            .ok()
            .and_then(|r| r.clone())
            .ok_or_else(|| "chưa sẵn sàng".to_string())
    }

    /// Folder of the downloaded web part being served (`None`: the built-in one is served).
    fn active_dir(&self) -> Option<PathBuf> {
        self.active
            .read()
            .ok()
            .and_then(|a| a.as_ref().map(|(_, dir)| dir.clone()))
    }

    /// Start-up: reads `active.json` and keeps it only if it is newer than the built-in web part.
    /// This is also the only place where downloaded folders are deleted (every folder except the
    /// one now served): an update or a reset never touches the web part of the open page, whose
    /// lazy chunks, styles and fonts must keep loading until the restart.
    fn load(&self, root: &Path) {
        let record = std::fs::read(root.join(ACTIVE_FILE))
            .ok()
            .and_then(|b| serde_json::from_slice::<ActiveRecord>(&b).ok());
        let mut keep = None;
        if let Some(rec) = record {
            let dir = root.join(&rec.version);
            let valid = parse_version(&rec.version).is_some() && dir.join("index.html").is_file();
            if valid && newer(&rec.version, &self.embedded()) {
                keep = Some(dir.clone());
                if let Ok(mut a) = self.active.write() {
                    *a = Some((rec.version, dir));
                }
            } else {
                // A newer installer (or a broken download): forget the downloaded web part.
                let _ = std::fs::remove_file(root.join(ACTIVE_FILE));
            }
        }
        remove_unused_versions(root, keep.as_deref());
    }
}

/// Deletes every folder under `root` (downloaded versions, unfinished `.partial` unpacks)
/// except `keep`.
fn remove_unused_versions(root: &Path, keep: Option<&Path>) {
    let Ok(entries) = std::fs::read_dir(root) else {
        return;
    };
    for e in entries.flatten() {
        let p = e.path();
        if p.is_dir() && Some(p.as_path()) != keep {
            let _ = std::fs::remove_dir_all(&p);
        }
    }
}

/// File `key` of the web part unpacked in `dir`.
fn read_asset(dir: &Path, key: &str) -> Option<Vec<u8>> {
    std::fs::read(dir.join(safe_rel(key)?)).ok()
}

/// Serves the downloaded web part when there is one, otherwise the built-in assets.
pub struct OverrideAssets<R: Runtime> {
    fallback: Box<dyn Assets<R>>,
    shared: Arc<Shared>,
}

impl<R: Runtime> OverrideAssets<R> {
    pub fn new(fallback: Box<dyn Assets<R>>, shared: Arc<Shared>) -> Self {
        let embedded = fallback
            .get(&AssetKey::from(VERSION_FILE))
            .map(|b| String::from_utf8_lossy(&b).trim().to_string())
            .unwrap_or_else(|| "0.0.0".into());
        if let Ok(mut e) = shared.embedded.write() {
            *e = embedded;
        }
        Self { fallback, shared }
    }
}

/// Relative asset path, refusing anything that could leave the folder.
fn safe_rel(key: &str) -> Option<&str> {
    let rel = key.trim_start_matches('/');
    let bad = rel.is_empty()
        || rel.contains("..")
        || rel.contains(':')
        || rel.contains('\\')
        || rel.starts_with('/');
    (!bad).then_some(rel)
}

impl<R: Runtime> Assets<R> for OverrideAssets<R> {
    fn setup(&self, app: &App<R>) {
        self.fallback.setup(app);
    }

    fn get(&self, key: &AssetKey) -> Option<Cow<'_, [u8]>> {
        if let Some(dir) = self.shared.active_dir() {
            return read_asset(&dir, key.as_ref()).map(Cow::Owned);
        }
        self.fallback.get(key)
    }

    fn iter(&self) -> Box<AssetsIter<'_>> {
        self.fallback.iter()
    }

    fn csp_hashes(&self, html_path: &AssetKey) -> Box<dyn Iterator<Item = CspHash<'_>> + '_> {
        self.fallback.csp_hashes(html_path)
    }
}

/// Placeholder used while swapping the context's assets.
struct NoAssets;

impl<R: Runtime> Assets<R> for NoAssets {
    fn get(&self, _key: &AssetKey) -> Option<Cow<'_, [u8]>> {
        None
    }
    fn iter(&self) -> Box<AssetsIter<'_>> {
        Box::new(std::iter::empty())
    }
    fn csp_hashes(&self, _html_path: &AssetKey) -> Box<dyn Iterator<Item = CspHash<'_>> + '_> {
        Box::new(std::iter::empty())
    }
}

/// Wraps the built-in assets of `context` so a downloaded web part can replace them.
pub fn install<R: Runtime>(context: &mut tauri::Context<R>) -> Arc<Shared> {
    let shared = Arc::new(Shared::default());
    let embedded = context.set_assets(Box::new(NoAssets));
    context.set_assets(Box::new(OverrideAssets::new(embedded, shared.clone())));
    // A Store or Android copy is replaced whole: it never serves or downloads a web part.
    if !crate::channel::updates_itself() {
        return shared;
    }
    // Same folder as `app.path().app_data_dir()`, resolved before any window loads a page.
    if let Some(data) = dirs::data_dir() {
        let root = data.join(&context.config().identifier).join("web");
        shared.load(&root);
        if let Ok(mut r) = shared.root.write() {
            *r = Some(root);
        }
    }
    shared
}

pub struct WebUpdateState(pub Arc<Shared>);

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub native: String,
    pub embedded: String,
    pub downloaded: Option<String>,
    pub running: String,
    /// "store": the Microsoft Store updates this copy; the in-app update is off.
    pub channel: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckResult {
    pub status: Status,
    pub manifest: Manifest,
    /// A newer web part that this executable can run.
    pub available: bool,
    /// The newest release needs a new executable (install it from the releases page).
    pub needs_installer: bool,
    /// The running web part is older than the signed `min_required`: the learner must update
    /// (in the app, or with the installer when `needs_installer`) before going on.
    pub required: bool,
}

fn status(shared: &Shared) -> Status {
    Status {
        native: native_version().into(),
        embedded: shared.embedded(),
        downloaded: shared.active_version(),
        running: shared.running(),
        channel: crate::channel::current().to_string(),
    }
}

const USER_AGENT: &str = concat!("STEM-Sim-Lab/", env!("CARGO_PKG_VERSION"));
/// The zip download may take as long as the link needs, but it must connect in time and data
/// must keep arriving.
const ZIP_CONNECT_TIMEOUT: Duration = Duration::from_secs(30);
const ZIP_IDLE_TIMEOUT: Duration = Duration::from_secs(60);

/// Client for the small manifest: one total time limit.
fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .timeout(Duration::from_secs(120))
        .build()
        .map_err(|e| e.to_string())
}

/// Client for the web-bundle zip (about 100 MB). No total time limit, which would also cover the
/// body and make every download on a slow but steady link fail: only the connection and each
/// read are limited (`idle`: the longest wait for the next bytes).
fn zip_client_builder(idle: Duration) -> reqwest::ClientBuilder {
    reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .connect_timeout(ZIP_CONNECT_TIMEOUT)
        .read_timeout(idle)
}

fn download_error(e: &reqwest::Error) -> String {
    if e.is_timeout() {
        "mạng ngừng gửi dữ liệu quá lâu — hãy kiểm tra kết nối rồi thử lại".into()
    } else {
        e.to_string()
    }
}

/// Downloads `url`, streaming the body and stopping as soon as it grows past `limit` bytes.
async fn download_limited(
    client: &reqwest::Client,
    url: &str,
    limit: u64,
) -> Result<Vec<u8>, String> {
    let mut resp = client
        .get(url)
        .send()
        .await
        .map_err(|e| download_error(&e))?
        .error_for_status()
        .map_err(|e| download_error(&e))?;
    let mut buf = Vec::new();
    while let Some(chunk) = resp.chunk().await.map_err(|e| download_error(&e))? {
        if (buf.len() + chunk.len()) as u64 > limit {
            return Err("gói cập nhật lớn hơn dung lượng đã ký — đã dừng tải".into());
        }
        buf.extend_from_slice(&chunk);
    }
    Ok(buf)
}

async fn fetch_manifest() -> Result<Manifest, String> {
    let resp = client()?
        .get(MANIFEST_URL)
        .send()
        .await
        .map_err(|e| format!("không kết nối được máy chủ cập nhật ({e})"))?;
    if resp.status() == reqwest::StatusCode::NOT_FOUND {
        return Err("chưa có bản phát hành nào trên máy chủ cập nhật".into());
    }
    if !resp.status().is_success() {
        return Err(format!("máy chủ cập nhật trả lời {}", resp.status()));
    }
    let m: Manifest = resp.json().await.map_err(|e| e.to_string())?;
    verify_manifest(&m, &release_key()?)?;
    Ok(m)
}

/// (available, needs_installer, required) for a verified manifest.
fn evaluate(shared: &Shared, m: &Manifest) -> (bool, bool, bool) {
    let running = shared.running();
    let is_newer = newer(&m.web_version, &running);
    let native_ok = !newer(&m.min_native, native_version());
    let required = is_newer && !m.min_required.is_empty() && newer(&m.min_required, &running);
    (is_newer && native_ok, is_newer && !native_ok, required)
}

#[tauri::command]
pub fn web_update_status(state: State<'_, WebUpdateState>) -> Status {
    status(&state.0)
}

#[tauri::command]
pub async fn web_update_check(state: State<'_, WebUpdateState>) -> Result<CheckResult, String> {
    if !crate::channel::updates_itself() {
        return Err(STORE_ONLY.into());
    }
    let manifest = fetch_manifest().await?;
    let (available, needs_installer, required) = evaluate(&state.0, &manifest);
    Ok(CheckResult {
        status: status(&state.0),
        manifest,
        available,
        needs_installer,
        required,
    })
}

/// Unpacks a verified zip of `version` next to the running web part and names it in
/// `active.json` for the next start. The running web part is left alone (its folder and
/// `Shared::active`): the open page keeps loading its own files until the restart, and
/// [`Shared::load`] deletes the old folders then.
fn stage_bundle(root: &Path, version: &str, zip_bytes: &[u8]) -> Result<(), String> {
    let partial = root.join(format!("{version}.partial"));
    let _ = std::fs::remove_dir_all(&partial);
    unpack(zip_bytes, &partial)?;
    let inner = std::fs::read_to_string(partial.join(VERSION_FILE)).unwrap_or_default();
    let edition = std::fs::read_to_string(partial.join(EDITION_FILE)).unwrap_or_default();
    if inner.trim() != version || edition.trim() != EDITION || !partial.join("index.html").is_file()
    {
        let _ = std::fs::remove_dir_all(&partial);
        return Err("gói cập nhật thiếu tệp hoặc sai phiên bản".into());
    }
    // Never the running folder: an update is always newer than the running version.
    let dir = root.join(version);
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::rename(&partial, &dir).map_err(|e| e.to_string())?;
    let record = serde_json::to_vec(&ActiveRecord {
        version: version.to_string(),
    })
    .map_err(|e| e.to_string())?;
    let tmp = root.join("active.json.tmp");
    std::fs::write(&tmp, record).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, root.join(ACTIVE_FILE)).map_err(|e| e.to_string())
}

/// Downloads, verifies and stages the newest web part. Takes effect after a restart.
#[tauri::command]
pub async fn web_update_apply(state: State<'_, WebUpdateState>) -> Result<String, String> {
    if !crate::channel::updates_itself() {
        return Err(STORE_ONLY.into());
    }
    let shared = state.0.clone();
    let m = fetch_manifest().await?;
    let (available, _, _) = evaluate(&shared, &m);
    if !available {
        return Err("không có bản cập nhật phù hợp".into());
    }
    if m.size > MAX_ZIP_BYTES {
        return Err("gói cập nhật quá lớn".into());
    }
    let zip_client = zip_client_builder(ZIP_IDLE_TIMEOUT)
        .build()
        .map_err(|e| e.to_string())?;
    let bytes = download_limited(&zip_client, &m.url, m.size).await?;
    if bytes.len() as u64 != m.size {
        return Err("tải về không đủ dung lượng".into());
    }
    let hash = hex(&Sha256::digest(&bytes));
    if !hash.eq_ignore_ascii_case(&m.sha256) {
        return Err("mã kiểm tra (SHA-256) không khớp — bản tải về bị hỏng".into());
    }
    stage_bundle(&shared.root()?, &m.web_version, &bytes)?;
    Ok(m.web_version)
}

/// Forgets the downloaded web part. The open page keeps being served until the restart; the
/// built-in web part is used after it, and [`Shared::load`] deletes the downloaded folders.
fn forget_download(root: &Path) -> Result<(), String> {
    match std::fs::remove_file(root.join(ACTIVE_FILE)) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
        _ => Ok(()),
    }
}

/// "Khôi phục bản gốc": the built-in web part is used after the restart.
#[tauri::command]
pub fn web_update_reset(state: State<'_, WebUpdateState>) -> Result<(), String> {
    forget_download(&state.0.root()?)
}

#[tauri::command]
pub fn app_restart(app: AppHandle) {
    app.restart();
}

/// The page "Cập nhật" and "Lịch sử phiên bản" open: APKPure on Android, else GitHub.
fn releases_page(android: bool) -> &'static str {
    if android {
        APKPURE_PAGE
    } else {
        RELEASES_PAGE
    }
}

#[tauri::command]
pub fn open_releases_page(app: AppHandle) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    app.opener()
        .open_url(releases_page(cfg!(target_os = "android")), None::<&str>)
        .map_err(|e| e.to_string())
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use ed25519_dalek::{Signer, SigningKey};
    use std::io::Write;

    #[test]
    fn android_opens_simlab_on_apkpure() {
        // The APKPure page is named by the package id, which is the app identifier.
        let conf: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let id = conf["identifier"].as_str().unwrap();
        assert_eq!(APKPURE_PAGE, format!("https://apkpure.com/p/{id}"));
        assert_eq!(releases_page(true), APKPURE_PAGE);
        assert_eq!(releases_page(false), RELEASES_PAGE);
    }

    fn signed(key: &SigningKey, version: &str, url: &str) -> Manifest {
        let mut m = Manifest {
            web_version: version.into(),
            min_native: "0.2.0".into(),
            sha256: "ab".repeat(32),
            size: 1234,
            url: url.into(),
            notes: String::new(),
            date: String::new(),
            edition: EDITION.into(),
            min_required: String::new(),
            signature: String::new(),
            signature_v2: String::new(),
        };
        let sig = key.sign(signed_message(&m).as_bytes());
        m.signature = base64::engine::general_purpose::STANDARD.encode(sig.to_bytes());
        m
    }

    /// A 0.3.0+ manifest: v1 signature for old apps, v2 covering `min_required`.
    fn signed_v2(key: &SigningKey, version: &str, min_required: &str) -> Manifest {
        let mut m = signed(key, version, URL);
        m.min_required = min_required.into();
        let sig = key.sign(signed_message_v2(&m).as_bytes());
        m.signature_v2 = base64::engine::general_purpose::STANDARD.encode(sig.to_bytes());
        m
    }

    #[test]
    fn the_mandatory_floor_is_only_trusted_when_signed() {
        let key = SigningKey::from_bytes(&[7u8; 32]);
        let m = signed_v2(&key, "0.3.2", "0.3.1");
        assert!(verify_manifest(&m, &key.verifying_key()).is_ok());
        // Changing the floor breaks the v2 signature.
        let mut raised = m.clone();
        raised.min_required = "0.3.2".into();
        assert!(verify_manifest(&raised, &key.verifying_key()).is_err());
        // Removing the v2 signature but keeping a floor: refused (no unsigned floors).
        let mut stripped = m.clone();
        stripped.signature_v2.clear();
        assert!(verify_manifest(&stripped, &key.verifying_key()).is_err());
        // Old-style manifest without a floor: still accepted (v1 signature).
        let old = signed(&key, "0.3.2", URL);
        assert!(verify_manifest(&old, &key.verifying_key()).is_ok());
        // A floor above the release itself makes no sense.
        let silly = signed_v2(&key, "0.3.2", "0.4.0");
        assert!(verify_manifest(&silly, &key.verifying_key()).is_err());
        // Pre-0.3.0 apps only check `signature`, which stays valid on the same manifest.
        assert!(check_signature(&m.signature, &signed_message(&m), &key.verifying_key()).is_ok());
    }

    #[test]
    fn signed_messages_match_the_release_script() {
        // Same literals as tests/web-update-message.test.ts (scripts/release/manifest-message.mjs).
        let sha = "ab".repeat(32);
        let url = "https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/download/v0.3.2/web-bundle.zip";
        let mut m = Manifest {
            web_version: "0.3.2".into(),
            min_native: "0.3.0".into(),
            sha256: sha.clone(),
            size: 1234,
            url: url.into(),
            notes: String::new(),
            date: String::new(),
            edition: "main".into(),
            min_required: "0.3.1".into(),
            signature: String::new(),
            signature_v2: String::new(),
        };
        assert_eq!(
            signed_message(&m),
            format!("stemsim-web-update\n0.3.2\n0.3.0\n{sha}\n1234\n{url}")
        );
        assert_eq!(
            signed_message_v2(&m),
            format!("stemsim-web-update-v2\n0.3.2\n0.3.0\n{sha}\n1234\n{url}\nedition:main\nrequired:0.3.1")
        );
        m.edition = "pilot".into();
        m.min_required = String::new();
        assert_eq!(
            signed_message(&m),
            format!("stemsim-web-update\n0.3.2\n0.3.0\n{sha}\n1234\n{url}\nedition:pilot")
        );
        assert_eq!(
            signed_message_v2(&m),
            format!(
                "stemsim-web-update-v2\n0.3.2\n0.3.0\n{sha}\n1234\n{url}\nedition:pilot\nrequired:"
            )
        );
    }

    #[test]
    fn required_when_running_below_the_floor() {
        let key = SigningKey::from_bytes(&[7u8; 32]);
        let s = Shared::default();
        *s.embedded.write().unwrap() = "0.3.0".into();
        let mut m = signed_v2(&key, "0.3.2", "0.3.1");
        m.min_native = native_version().into();
        assert_eq!(evaluate(&s, &m), (true, false, true));
        m.min_required = "0.3.0".into();
        assert_eq!(evaluate(&s, &m), (true, false, false));
        m.min_required = String::new();
        assert_eq!(evaluate(&s, &m), (true, false, false));
        // Needs a new installer and is mandatory.
        m.min_required = "0.3.2".into();
        m.min_native = "99.0.0".into();
        assert_eq!(evaluate(&s, &m), (false, true, true));
        // Already up to date: nothing required.
        *s.embedded.write().unwrap() = "0.3.2".into();
        assert_eq!(evaluate(&s, &m), (false, false, false));
    }

    const URL: &str =
        "https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/download/v0.2.1/web-bundle.zip";

    #[test]
    fn built_in_public_key_is_valid() {
        assert!(release_key().is_ok());
    }

    #[test]
    fn accepts_a_correct_signature_and_rejects_tampering() {
        let key = SigningKey::from_bytes(&[7u8; 32]);
        let m = signed(&key, "0.2.1", URL);
        assert!(verify_manifest(&m, &key.verifying_key()).is_ok());

        let mut bad = m.clone();
        bad.sha256 = "cd".repeat(32);
        assert!(verify_manifest(&bad, &key.verifying_key()).is_err());

        let other = SigningKey::from_bytes(&[9u8; 32]);
        assert!(verify_manifest(&m, &other.verifying_key()).is_err());

        let foreign = signed(&key, "0.2.1", "https://example.com/web-bundle.zip");
        assert!(verify_manifest(&foreign, &key.verifying_key()).is_err());
    }

    fn resign(key: &SigningKey, m: &mut Manifest) {
        let sig = key.sign(signed_message(m).as_bytes());
        m.signature = base64::engine::general_purpose::STANDARD.encode(sig.to_bytes());
    }

    #[test]
    fn a_manifest_of_the_other_edition_is_rejected() {
        let key = SigningKey::from_bytes(&[7u8; 32]);
        let m = signed(&key, "0.3.1", URL);
        assert!(verify_manifest(&m, &key.verifying_key()).is_ok());
        // Correctly signed, but for the other edition: refused.
        let mut other = m.clone();
        other.edition = "pilot".into();
        resign(&key, &mut other);
        assert!(verify_manifest(&other, &key.verifying_key()).is_err());
        // The edition is part of the signed message: relabelling a pilot manifest breaks it.
        let mut pilot = m.clone();
        pilot.edition = "pilot".into();
        resign(&key, &mut pilot);
        let mut relabelled = pilot.clone();
        relabelled.edition = "main".into();
        assert_ne!(signed_message(&pilot), signed_message(&relabelled));
        assert!(verify_manifest(&relabelled, &key.verifying_key()).is_err());
    }

    #[test]
    fn main_manifests_keep_the_original_signed_format() {
        let mut m = signed(&SigningKey::from_bytes(&[7u8; 32]), "0.3.1", URL);
        let old = format!(
            "stemsim-web-update\n{}\n{}\n{}\n{}\n{}",
            m.web_version, m.min_native, m.sha256, m.size, m.url
        );
        m.edition = String::new();
        assert_eq!(signed_message(&m), old);
        m.edition = "main".into();
        assert_eq!(signed_message(&m), old);
    }

    /// Signed by `scripts/release/web-bundle.mjs` (Node) with the real release key.
    #[test]
    fn node_signed_manifest_verifies_with_the_built_in_key() {
        let m: Manifest =
            serde_json::from_str(include_str!("../tests/fixtures/web-update-sample.json")).unwrap();
        assert!(verify_manifest(&m, &release_key().unwrap()).is_ok());
        let mut tampered = m.clone();
        tampered.min_native = "0.0.1".into();
        assert!(verify_manifest(&tampered, &release_key().unwrap()).is_err());
    }

    #[test]
    fn compares_versions() {
        assert!(newer("0.2.1", "0.2.0"));
        assert!(newer("1.0.0", "0.9.9"));
        assert!(newer("v0.10.0", "0.9.0"));
        assert!(!newer("0.2.0", "0.2.0"));
        assert!(!newer("0.1.9", "0.2.0"));
        assert!(!newer("abc", "0.1.0"));
        assert_eq!(parse_version("1.2.3-beta"), Some((1, 2, 3)));
        assert_eq!(parse_version("1.2"), None);
    }

    fn zip_of(entries: &[(&str, &[u8])]) -> Vec<u8> {
        let mut w = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
        for (name, data) in entries {
            w.start_file(*name, zip::write::SimpleFileOptions::default())
                .unwrap();
            w.write_all(data).unwrap();
        }
        w.finish().unwrap().into_inner()
    }

    #[test]
    fn unpacks_and_refuses_path_traversal() {
        let tmp = std::env::temp_dir().join(format!("stemsim-unpack-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&tmp);
        let good = zip_of(&[("index.html", b"<html>"), ("assets/a.js", b"1")]);
        unpack(&good, &tmp.join("ok")).unwrap();
        assert!(tmp.join("ok/assets/a.js").is_file());

        let evil = zip_of(&[("../evil.txt", b"x")]);
        assert!(unpack(&evil, &tmp.join("bad")).is_err());
        assert!(!tmp.join("evil.txt").exists());

        // Absolute and drive-prefixed names are refused, not rewritten into the folder.
        for name in ["/abs.txt", "\\abs.txt", "C:/abs.txt", "C:\\abs.txt"] {
            let dir = tmp.join("abs");
            let absolute = zip_of(&[(name, b"x")]);
            assert!(unpack(&absolute, &dir).is_err(), "{name} must be refused");
            assert!(!dir.join("abs.txt").exists(), "{name} must write nothing");
        }
        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn asset_paths_cannot_escape() {
        assert_eq!(safe_rel("/index.html"), Some("index.html"));
        assert_eq!(safe_rel("assets/x.js"), Some("assets/x.js"));
        assert_eq!(safe_rel("/../secret"), None);
        assert_eq!(safe_rel("C:/Windows"), None);
        assert_eq!(safe_rel("a\\b"), None);
    }

    #[test]
    fn downloaded_part_is_used_only_when_newer_than_built_in() {
        let tmp = std::env::temp_dir().join(format!("stemsim-load-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&tmp);
        std::fs::create_dir_all(tmp.join("0.2.1")).unwrap();
        std::fs::write(tmp.join("0.2.1/index.html"), "x").unwrap();
        std::fs::write(tmp.join(ACTIVE_FILE), r#"{"version":"0.2.1"}"#).unwrap();

        let s = Shared::default();
        *s.embedded.write().unwrap() = "0.2.0".into();
        s.load(&tmp);
        assert_eq!(s.running(), "0.2.1");

        // After installing a newer executable (built-in 0.3.0) the download is dropped.
        let s2 = Shared::default();
        *s2.embedded.write().unwrap() = "0.3.0".into();
        s2.load(&tmp);
        assert_eq!(s2.running(), "0.3.0");
        assert!(!tmp.join(ACTIVE_FILE).exists());
        assert!(!tmp.join("0.2.1").exists());
        let _ = std::fs::remove_dir_all(&tmp);
    }

    /// A downloaded 0.6.1 is running (built-in 0.6.0), with a lazy chunk the page has not
    /// loaded yet.
    fn running_download(name: &str) -> (PathBuf, Shared) {
        let root = std::env::temp_dir().join(format!("stemsim-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join("0.6.1/assets")).unwrap();
        std::fs::write(root.join("0.6.1/index.html"), "<old>").unwrap();
        std::fs::write(root.join("0.6.1/assets/topic-old.js"), "old chunk").unwrap();
        std::fs::write(root.join(ACTIVE_FILE), r#"{"version":"0.6.1"}"#).unwrap();
        let s = Shared::default();
        *s.embedded.write().unwrap() = "0.6.0".into();
        s.load(&root);
        assert_eq!(s.running(), "0.6.1");
        (root, s)
    }

    fn served(s: &Shared, key: &str) -> Option<Vec<u8>> {
        read_asset(&s.active_dir()?, key)
    }

    #[test]
    fn an_update_keeps_serving_the_open_page_until_the_restart() {
        let (root, s) = running_download("stage");
        std::fs::create_dir_all(root.join("0.5.9.partial")).unwrap();
        let bundle = zip_of(&[
            (VERSION_FILE, b"0.6.2"),
            (EDITION_FILE, b"main"),
            ("index.html", b"<new>"),
            ("assets/topic-new.js", b"new chunk"),
        ]);
        stage_bundle(&root, "0.6.2", &bundle).unwrap();
        // The open page still gets its own files (not the new index.html as a fallback).
        assert_eq!(s.running(), "0.6.1");
        assert_eq!(served(&s, "/assets/topic-old.js").unwrap(), b"old chunk");
        assert_eq!(served(&s, "/index.html").unwrap(), b"<old>");
        assert!(root.join("0.6.1/assets/topic-old.js").is_file());

        // After the restart: the new part is served and the unused folders are gone.
        let after = Shared::default();
        *after.embedded.write().unwrap() = "0.6.0".into();
        after.load(&root);
        assert_eq!(after.running(), "0.6.2");
        assert_eq!(
            served(&after, "/assets/topic-new.js").unwrap(),
            b"new chunk"
        );
        assert!(!root.join("0.6.1").exists());
        assert!(!root.join("0.5.9.partial").exists());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn a_bundle_of_another_version_is_not_staged() {
        let (root, s) = running_download("stage-bad");
        let bundle = zip_of(&[
            (VERSION_FILE, b"0.6.3"),
            (EDITION_FILE, b"main"),
            ("index.html", b"x"),
        ]);
        assert!(stage_bundle(&root, "0.6.2", &bundle).is_err());
        assert!(!root.join("0.6.2").exists() && !root.join("0.6.2.partial").exists());
        assert_eq!(
            std::fs::read_to_string(root.join(ACTIVE_FILE)).unwrap(),
            r#"{"version":"0.6.1"}"#
        );
        assert_eq!(served(&s, "/assets/topic-old.js").unwrap(), b"old chunk");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn a_reset_keeps_serving_the_open_page_until_the_restart() {
        let (root, s) = running_download("reset");
        forget_download(&root).unwrap();
        forget_download(&root).unwrap(); // nothing left to forget: still fine
        assert_eq!(served(&s, "/assets/topic-old.js").unwrap(), b"old chunk");

        let after = Shared::default();
        *after.embedded.write().unwrap() = "0.6.0".into();
        after.load(&root);
        assert_eq!(after.running(), "0.6.0");
        assert!(after.active_dir().is_none());
        assert!(!root.join("0.6.1").exists());
        let _ = std::fs::remove_dir_all(&root);
    }

    /// One-shot HTTP server on 127.0.0.1: answers with `head` (status line and headers), then
    /// writes `chunks` with `pause` before each one.
    fn slow_server(head: &'static str, chunks: Vec<Vec<u8>>, pause: Duration) -> String {
        use std::net::TcpListener;
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        std::thread::spawn(move || {
            let Ok((mut stream, _)) = listener.accept() else {
                return;
            };
            let mut req = Vec::new();
            let mut byte = [0u8; 1];
            while !req.ends_with(b"\r\n\r\n") && stream.read(&mut byte).unwrap_or(0) == 1 {
                req.push(byte[0]);
            }
            let _ = stream.write_all(head.as_bytes());
            for c in chunks {
                std::thread::sleep(pause);
                if stream.write_all(&c).and_then(|_| stream.flush()).is_err() {
                    return;
                }
            }
        });
        format!("http://{addr}/web-bundle.zip")
    }

    fn get_zip(url: &str, idle: Duration, limit: u64) -> Result<Vec<u8>, String> {
        let client = zip_client_builder(idle).no_proxy().build().unwrap();
        tauri::async_runtime::block_on(download_limited(&client, url, limit))
    }

    #[test]
    fn a_slow_but_steady_download_is_not_cut_off() {
        // 8 pieces, 120 ms apart: about 1 s in all, far longer than the 400 ms idle limit.
        let head = "HTTP/1.1 200 OK\r\nContent-Length: 8192\r\nConnection: close\r\n\r\n";
        let url = slow_server(head, vec![vec![7u8; 1024]; 8], Duration::from_millis(120));
        let started = std::time::Instant::now();
        let body = get_zip(&url, Duration::from_millis(400), 8192).unwrap();
        assert_eq!(body.len(), 8192);
        assert!(started.elapsed() > Duration::from_millis(800));
    }

    #[test]
    fn a_stalled_download_stops_with_a_clear_message() {
        let head = "HTTP/1.1 200 OK\r\nContent-Length: 2048\r\nConnection: close\r\n\r\n";
        let url = slow_server(head, vec![vec![7u8; 1024]; 2], Duration::from_millis(900));
        let err = get_zip(&url, Duration::from_millis(300), 2048).unwrap_err();
        assert!(err.contains("ngừng gửi dữ liệu"), "{err}");
    }

    #[test]
    fn a_body_larger_than_the_signed_size_is_not_kept() {
        // No Content-Length: only the streamed byte count can stop it.
        let head = "HTTP/1.1 200 OK\r\nConnection: close\r\n\r\n";
        let url = slow_server(head, vec![vec![7u8; 1024]; 4], Duration::from_millis(10));
        let err = get_zip(&url, Duration::from_secs(5), 1500).unwrap_err();
        assert!(err.contains("lớn hơn dung lượng đã ký"), "{err}");
    }
}
