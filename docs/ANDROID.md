# SimLab on Android (APK)

Plan: issue #364 (user decisions 30/11/2026: an Android APK, Android 10 or newer, small screens
fold the library and the Inspector so the stage is as large as possible).

## What the Android copy does

- The same web part as the desktop app, inside Tauri 2's Android shell (`src-tauri/gen/android/`,
  made by `tauri android init`; package `vn.stemsimlab.desktop`, the internal identifier kept from
  the desktop app; minSdk 24, permission `INTERNET` only).
- `channel.rs` reports `android`. Like the Microsoft Store copy, it **never** checks, downloads or
  serves a web update (`updates_itself()` is true only for the GitHub copy): a new version is a new
  APK. The update dialog says so (phase `apk`); its button and "Lịch sử phiên bản" open SimLab's
  page on APKPure (`open_releases_page` → `APKPURE_PAGE` in `webupdate.rs`, #402), where the
  Android copy is published, instead of the GitHub releases page.
- **No AI in the first version.** Android has no system key store that the `keyring` crate can
  use, so `ai_set_key` refuses on Android (`NotAllowed("android")`) and Kết nối AI says why. The
  age gate, the simulations, the samples and manual mode work as on the desktop. Gemma and the
  on-device MMS voice are switched off on Android (plan #402, decision Q4: phones only have
  integrated graphics, where Gemma is never run): Settings disables their download and says
  "chưa có trên điện thoại", and `localVoice.ts` refuses to read with the voice there (a voice an
  older APK stored still shows "Xóa giọng", so it can be deleted). The built-in Qwen cannot
  start there either (the bundled `llama-server` is a Windows build). AI Teacher's ways in stay on
  screen but locked, saying "AI Teacher chưa có trên điện thoại" (`teacherBlock`, the same rule as
  "under 18", decision Q1 (a)); there is no first-run "Kết nối AI" step, "Tự dựng cảnh" is the
  problem box's main button (the top bar shows icons only on a phone, so the manual mode it opens
  says "Phân tích đề bằng AI chưa có trên điện thoại"), and there is no "AI diễn giải" or camera
  button.
- **A smaller APK** (#402, user decisions 09/12/2026). In the Android build only,
  `src-tauri/tauri.android.conf.json` runs `scripts/android/prune-dist.mjs` after `npm run build`
  (`beforeBuildCommand`). It removes from `dist/` the SimLab 3D trailer (`game/video`, 59 MB, about
  two thirds of the 0.12.4 APK) and ONNX Runtime (`ort/` and Vite's own copy
  `assets/ort-wasm-simd-threaded.asyncify-*.wasm`), which only Gemma and the MMS voice use; neither
  runs on a phone. The game hides its trailer button there: SimLab tells it through
  `window.simlabGame.android` (`src/app/game/gameBridge.ts`, read by the game's `simlabHost.ts`),
  and the game on its own never counts as Android. A pattern that matches nothing fails the build,
  so a renamed file cannot slip into the APK unnoticed; only Vite's ORT copy is removed when
  present (`ANDROID_PRUNE_IF_PRESENT`), since #402 step 38 stops Vite emitting it in every build
  and the APK check below still fails on any `/assets/ort-wasm` file. The desktop build runs plain
  `npm run build`, which makes `dist/` anew, so the installer keeps everything
  (`tests/tauri-config.test.ts` pins both commands). On a real build `dist/` went from 152 MB to
  45 MB; the APK's size is known only once it is built (the workflow prints it).
- **What the page shows on a phone** follows one rule, `isAndroid()` / `useIsAndroid()`
  (`src/app/android/platform.ts`, plan #402): the WebView's user agent until `app_info` answers
  (the first-run steps are chosen before it does), then `channel === 'android'` (`useAndroid`; a
  failed `app_info` keeps the guess). It only chooses what is shown; Rust stays the real gate. The
  E2E browser has a desktop user agent and no native channel, so it never sees the Android texts:
  they are checked by unit tests (which set `usePlatformStore`) and by hand on the APK.
- Small screens use the compact layout (below 1100 px wide): the library and the Inspector open as
  drawers from the two top-bar buttons (PR #366). On a phone in landscape the "Hỏi thầy" button
  keeps a column on the right instead of a strip at the bottom (`layout.css`), which would take a
  quarter of the height from the stage.
- **Landscape only** (user decision 30/11/2026: portrait is too hard to use). The manifest sets
  `android:screenOrientation="sensorLandscape"` (both landscape sides). Android 16 and newer
  ignore orientation locks on tablets (smallest width 600 dp or more) for apps that target
  Android 16+, so the page shows a "Xoay ngang máy" notice there whenever it stands upright
  (`src/app/android/RotateNotice.tsx`, `android.css`; `<html data-platform="android">`).
- **Full screen.** `MainActivity.kt` hides the status and navigation bars (a swipe from the edge
  shows them for a moment) and pads the page for a camera cutout, a bar the system keeps showing,
  and the on-screen keyboard (`adjustResize`): Android 15+ draws apps edge to edge, and without
  this the clock and the gesture bar covered the top bar and the status bar. Before Android 11,
  edge to edge also sets `LAYOUT_STABLE`, which keeps a hidden bar's room in the insets: the
  activity clears it (a 36 px light strip above the top bar in BlueStacks, Android 9). What the
  padding uncovers (beside a camera cutout, under a bar the system keeps) is black. While the keyboard
  is open (`android.ts` sets `<html data-keyboard>`), the field being typed in scrolls into view
  and the round "Hỏi thầy" button hides: it sat on the right end of a number box, where the
  digits are.
- **Back button** (`src/app/android/android.ts`): closes the top dialog (as Esc would; the age
  question cannot be dismissed; in SimLab 3D the game steps back one layer first, #402: an open
  panel closes, play pauses, the pause menu goes to the main menu, and only the game's main menu
  closes it, `gameStepsBack` in `src/app/game/gameBridge.ts`), then an overlay whose close button carries `data-back-close`
  (the tour's "Bỏ qua", the chat's close button), then a drawer or presentation mode; then it
  goes one screen back (topic → "Hôm nay học gì?" → launch page, AI Teacher → where it was
  opened, Science Studio → the lab). Only on the launch page does it close the app
  (`core:app:allow-exit`, `src-tauri/capabilities/android.json`).
- **Files** (#402): Android's file dialog answers with a `content://` address, not a path, so
  `src-tauri/src/files.rs` opens it through `tauri-plugin-fs` (on Android only: an Android target
  dependency in `Cargo.toml`, registered in `lib.rs` under `cfg(target_os = "android")`; the
  Windows build does not have it). The page gets no `fs:` permission
  (`tests/tauri-config.test.ts`): only Rust's `save_file` and `open_text_file` use the plugin,
  with the same 20 MB limit for opening. The Open dialog shows every file there: the dialog
  plugin turns extensions into MIME types and drops the ones Android does not know, so a
  `.stemsim` filter would grey out the files SimLab saves; the page checks what it reads. A
  message names the file (the file the descriptor points to, else the address's last part, else
  the suggested name when saving, the dialog's label when opening), never the `content://`
  address. A knowledge file without a readable name skips the extension check and is kept
  under that label, numbered "(2)", "(3)"… (`KnowledgeSettings.tsx`): a same name would replace
  the earlier document.

## Getting a test APK without a local build

The workflow `.github/workflows/android.yml` builds debug APKs (arm64 for phones, x86_64 for the emulator) on Linux for every pull
request that touches `src-tauri/` (and on demand), checks that no `llama-server` file is inside
(`src-tauri/tauri.android.conf.json` drops the Windows resources) and that the web part embedded in
the Rust library (`lib/*/*.so`, each file stored under its path in plain text) names no file
the prune removes (`/game/video/`, `/ort/ort-wasm`, `/assets/ort-wasm`), prints the size of that
library, and uploads it as the artifact
`simlab-android-debug` (kept 7 days). Download it from the run's page (GitHub sign-in needed),
unzip it, copy the `.apk` to the phone (cable, Drive, chat) and open it there; the phone asks to
allow installs from that app once. No Developer Mode and no adb needed. Each run signs with a
new debug key, so a newer test APK cannot update an older one ("app not installed" /
`INSTALL_FAILED_UPDATE_INCOMPATIBLE`): uninstall the old copy first (its local progress and
settings go with it).

## Building the APK (Windows)

One-time setup:

1. Android SDK command-line tools, then `platform-tools`, `platforms;android-36`,
   `build-tools;36.0.0` and NDK r27d (`27.3.13750724`).
2. A JDK 17 or newer on `PATH` (Gradle).
3. `rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android`.
4. **Windows Developer Mode on** (Settings → System → For developers): Tauri links the built
   library into `gen/android` with a symlink, which Windows allows without admin only in
   Developer Mode. This is the user's own setting. Without it, use the copy route in "Release
   APK for APKPure" below.

Each build, in the shell that runs it (nothing is stored in the system):

```sh
export ANDROID_HOME='D:\Android'                     # where the SDK is
export NDK_HOME="$ANDROID_HOME\\ndk\\27.3.13750724"
npm run tauri android build -- --apk --debug --target aarch64
```

The APK lands in `src-tauri/gen/android/app/build/outputs/apk/`. Install it on a phone with USB
debugging on: `adb install -r <file>.apk`.

A debug APK is signed with the Android debug key and is for testing only (APKPure declines it). A
release APK is signed with the user's own key: see "Release APK for APKPure" below.

**Launcher icon (01/12/2026).** `tauri android init` leaves Tauri's own logo in `gen/android`; the
first test APKs showed it. The SimLab logo is now in `app/src/main/res`:
`mipmap-*/ic_launcher.png` and `ic_launcher_round.png` come from `npx tauri icon
src-tauri/app-icon.png -o <scratch folder>` (copy only its `android/mipmap-*` files), and an
adaptive icon (`mipmap-anydpi-v26/ic_launcher.xml`) puts the logo's white glyph
(`mipmap-*/ic_launcher_foreground.png`: `public/favicon.svg` without its tile, drawn on the
108 dp canvas with `translate(54 54) scale(2.4) translate(-16 -16)`, so it stays inside the 66 dp
safe zone) over the logo's gradient (`drawable/ic_launcher_background.xml`). Never run
`tauri icon` straight into the repository: it would also rewrite the desktop icons and put back a
white adaptive background.

## Checking a build

`cargo check --lib --target aarch64-linux-android` (with the NDK's clang as `CC`/linker for that
target) checks the Rust core without Gradle. On a phone: follow "Testing on a real phone" below.

Files on a phone (#402), once in Download and once in another folder: Tệp → "Lưu mô phỏng
(.stemsim)", then Tệp → "Mở tệp .stemsim" on the same file (the lesson comes back; both messages
name the file, never a `content://` address); Tệp → "Xuất ảnh PNG" (the picture opens in the
phone's gallery or file app); "Xuất CSV" from a graph; a Science Studio report ("Lưu báo cáo
(.md)"); Soạn bài → "Xuất JSON", then "Nhập tệp JSON" on that file; Cài đặt → Thư viện kiến thức
→ "Thêm tệp kiến thức" with a `.md` or `.txt` file. Cancelling a dialog changes nothing.

Without a phone: the Android emulator (`emulator -avd <name> -gpu swiftshader_indirect`, never
the AMD integrated card) runs the x86_64 APK from the same artifact. Give it room: with less than
about 2 GB of free memory on the PC, Android's own services stop answering and a first start can
take longer than Tauri's 10 s wait for the WebView version (`wry` then aborts; upstream, not
SimLab). A Google APIs image without the Play Store is lighter than the Play image. Playwright's
`_android` API drives the debug APK's WebView (`device.webView({ pkg: 'vn.stemsimlab.desktop' })`).

### Smoke test on the emulator

`npm run android:smoke -- [<apk>] [--no-install] [--topics=<n>]` (`scripts/android/smoke.mjs`,
plan #402) opens a
debug APK on the emulator that is already running (an emulator only, never a plugged-in phone)
and records what it sees: it uninstalls the
app (the emulator copy's progress and settings go with it), installs the APK (by default the
local x86_64 debug build, `src-tauri/gen/android/app/build/outputs/apk/x86_64/debug/`), starts
it, answers the first-run steps (the age gate with "Tôi chưa đủ 18 tuổi", so AI stays off) and
saves a screenshot of the device screen with the main and system logcat lines since the previous
one, plus the crash buffer of the whole run (`crash.log`), in `test-results/android-smoke/` (Vite
does not watch that folder).
Then it opens every lesson of the library, subject by subject, from the drawer, as a learner
does: one screenshot and one stretch of log per lesson (about 160; `--topics=<n>` keeps the
first n of each subject for a quick run). Last, it presses Android's Back up to the launch page
(never once more: Back there closes the app), checks that SimLab still runs, opens SimLab 3D
from the library drawer and presses Back until the game is closed. It exits with 1 on a page error, a crash, a lesson or
step that never came or an app that stopped. Start
the emulator first with `-gpu swiftshader_indirect` and about 2 GB of free memory (see above).
On a machine where several agents work, take the emulator's lock folder in `.agent-logs/` first,
one step per call, as for the Playwright E2E runs. The emulator draws in software: its
screenshots show the layout, never the speed; numbers come from a real phone only.

On GitHub: Actions → Android → Run workflow also runs the job `smoke` after the APK build: an
API 36 emulator (KVM, software GPU) runs the x86_64 APK through the script and keeps its folder
and the emulator's log as the artifact `android-smoke` (7 days). It runs by hand only (about
25–40 minutes more) until the user decides whether pull requests should run it (plan #402,
question 6); `tests/workflows.test.ts` pins that.

## Testing on a real phone

("Thử trên điện thoại thật", #402 group 0.) Until #402 no SimLab build had been tried on a real
phone (#366, #367 and #394 say so). This protocol gives the first baseline; run it again, on the
same phone and the same kind of APK, after each change made for phones. Numbers go into the
"Điện thoại" table of `docs/PERFORMANCE.md`, what people did and said into the "Điện thoại" part
of `docs/USER_TESTING.md`. Write down only what was seen; a step not done stays "Chưa đo".

**Rules for numbers.**

- Performance numbers come only from the **signed release APK** ("Release APK for APKPure"). A
  debug APK has unminified JavaScript and source maps (`vite.config.ts`): use it only to read
  errors through `chrome://inspect` and to compare before/after on the same debug build. A debug
  APK carries another signature, so the APKPure copy must be uninstalled first, and the learning
  progress on that phone is lost.
- Never take numbers from the emulator: it draws with the CPU (SwiftShader).
- Every FPS or frame time names the WebGL renderer the WebView reports (`game/CLAUDE.md`,
  "Honesty"): the "GPU" row of "Thông tin máy", in the table's "renderer WebGL" column.
- Never run Gemma or any other WebGPU model: every phone GPU is an integrated GPU
  (`docs/AUDIT_2026-10-13.md`).

**The phone.** Write down: model; Android version; RAM; the Android System WebView version (the
WebView is the browser inside the app that draws all of SimLab; Settings → Apps → Android System
WebView gives the full version, the "Chrome / WebView" row of "Thông tin máy" only the major
number when the WebView sends a reduced user agent); the screen's refresh rate (Hz); font
size and display size (Settings → Display); battery saver on or off; release or debug APK, and
the app version.

**"Thông tin máy".** A new install starts in Basic mode, and Tệp → Thông tin máy is in Advanced
only: first switch to **Nâng cao** (Settings → Giao diện, or the Cơ bản / Nâng cao switch in the
header of the Inspector drawer), then open Tệp → Thông tin máy. It shows the quality tier, the FPS
of the lesson behind it, the memory, the start-up benchmark (CPU and 2D drawing scores, WebGL2,
threads), the GPU kind and its renderer string, the device pixel ratio with the cap of the current
tier, the screen's frame rate (counted while the dialog is open), the Chrome / WebView version and
the window size. Nothing in it leaves the phone. The status bar shows the same FPS in Advanced.
Only two kinds of picture publish an FPS: a physics lesson's 2D stage while it plays, and a 3D
view of the shared 3D kit while it moves (the 3D physics and biology lessons). Everywhere else the
FPS is a dash, which is expected, not a failed measurement: the launch page, a paused lesson, the
2D pages of the chemistry and biology lessons, and the molecule viewer (Phân tử 3D draws only
when something changes).

**Functional checks** (note pass / fail and what was seen):

1. The age gate on first start (both answers, on two installs or after clearing the app's data).
2. The screen stays landscape when the phone is held upright.
3. Both drawers (library, Inspector) open from the top bar and close with Back and the scrim.
4. Five lessons open, play and pause: Ném xiên, Con lắc đơn in 3D (it opens in 2D: switch to 3D),
   Nguyên phân 3D, Chuẩn độ acid – base, Bảng tuần hoàn.
5. Typing numbers with the on-screen keyboard, also a decimal comma ("0,5"); the field stays in
   view above the keyboard.
6. Back: from a drawer, a dialog, a lesson, the lab home and the launch page (only there does it
   leave the app).
7. SimLab 3D: open it from the library and play for 60 s.
8. Installing a newer APK over the older one keeps the progress (opened topics, settings).

**Performance scenarios**, 5 minutes each, release APK, Advanced mode: write the FPS (status
bar), the renderer, whether a slow-motion or lower-quality notice appeared, and the `adb`
readings below. Scenarios 1, 2 and 7 have no FPS in the status bar (a dash): their frame numbers
come from `dumpsys gfxinfo` only. If the quality tier is Low (chosen by the start-up benchmark, or
lowered by the app after an overload), the 3D scenarios (4, 5, 6, 8) show the 2D picture with a
notice: write that in "Ghi chú"; to measure the 3D view anyway, set Settings → Chất lượng hiển thị
to Trung bình and say so.

1. The launch page in the dark theme, left alone.
2. Ném xiên, paused.
3. Ném xiên, playing.
4. Con lắc đơn in 3D, playing.
5. Sóng điện từ in 3D.
6. Nguyên phân 3D, playing.
7. Phân tử 3D: rotate and tap 20 atoms.
8. A 3D lesson playing, the app sent to the background for 2 minutes, then brought back: does the
   picture come back, or does the lesson fall back to its 2D picture?

**SimLab 3D.** The time from the tap until its menu shows; the frame rate in its three rooms
(preparation room, hall, Physics room); Back inside the game, one layer at a time (a panel, play, the pause menu, the main menu, then
SimLab; the APK has no trailer, so the menu shows no trailer button); the menu at Low graphics
with the short opening (phones and tablets open at Low unless the player chose a preset); the app sent to the background and brought back; opening the game
from a playing physics lesson (the lesson should be paused when you come back, and stay paused). Read the frame rate from the game's own overlay: **F3** shows the FPS, the frame
times (mean and slowest), the display rate the browser offers, the frame cap, the graphics preset
and the GPU (copy the GPU line next to the numbers). On a phone, press F3 on a keyboard plugged
in by USB or paired by Bluetooth. `adb shell input keyevent KEYCODE_F3` is not tried yet and may
not work: it sends the key without a scan code, and the game reads the key's position
(`KeyboardEvent.code`). Without a keyboard, use `dumpsys gfxinfo` (reset, play a timed minute,
read the frames) as a second source; say in the table how each number was read.

**`adb` readings** (`adb` is in the Android SDK's `platform-tools`; USB debugging on):

```sh
adb shell dumpsys gfxinfo vn.stemsimlab.desktop reset   # before a scenario
adb shell dumpsys gfxinfo vn.stemsimlab.desktop         # after: frames, janky frames, percentiles
adb shell top -b -n 1 -m 15                             # CPU of the app and of the WebView
adb shell dumpsys meminfo vn.stemsimlab.desktop         # the app's memory
adb shell dumpsys meminfo | grep -i sandboxed_process   # the WebView's renderer process
adb shell dumpsys thermalservice                        # temperatures and throttling status
adb shell dumpsys batterystats --reset                  # before; unplug for the scenario
adb shell dumpsys batterystats vn.stemsimlab.desktop    # after, plugged in again
adb logcat -b crash -d                                  # crashes since the phone started
```

The phone charges over USB, so battery readings need the scenario to run unplugged (or `adb`
over Wi-Fi).

## Release APK for APKPure

User decision 08/12/2026 ("sau khi fix xong lỗi giao diện điện thoại thì up bản điện thoại lên
apkpure"): once the phone layout fixes are in, the Android app is published on APKPure, the way
the Windows app goes to the Microsoft Store. The APKPure account, accepting its agreement, the listing and the Publish button
are the user's; Claude prepares the APK, the texts and the pictures. The listing (vi + en) links
`https://minhpdnfhh32934-cell.github.io/stem-sim-lab/privacy.html` (`site/privacy.html`), which
covers the Android app since 08/12/2026: keep it in line with what the APK sends. Terms, sources
and the points the user confirms: `docs/LEGAL_COMPLIANCE.md` §2k.

**Signing key (the user's).** The user creates the release key and its password and keeps both;
Claude never sees the password. The key file stays outside the repository, for example with
Tauri's command ([Tauri: Android code signing](https://v2.tauri.app/distribute/sign/android/)).
`keytool` is in the JDK's `bin` folder, which is not on `PATH` on this machine, so call it there:

```powershell
& 'C:\Program Files\Java\jdk-21.0.12.1\bin\keytool.exe' -genkeypair -v -keystore "$env:USERPROFILE\simlab-release.p12" -storetype PKCS12 -keyalg RSA -keysize 4096 -validity 10000 -alias simlab
```

Keep a backup of the file and of the password in two places. Android installs an update over the
app only when it carries the same signature
([app signing](https://developer.android.com/studio/publish/app-signing)), and APKPure accepts a new
version only with the original signature ([APKPure FAQ](https://apkpure.net/faq-safe.html)): losing
the key or its password means no update can be published with the same signature.

`src-tauri/gen/android/keystore.properties` names the key. The user writes it; it is git-ignored
(`gen/android/.gitignore`), never committed, and Claude does not open it:

```properties
password=<the password>
keyAlias=simlab
storeFile=C:/Users/<name>/simlab-release.p12
```

It is a Java properties file: write `storeFile` with forward slashes (a backslash starts an escape
there). `app/build.gradle.kts` signs release builds only when the file exists, with `password` for
both the keystore and the key (a PKCS12 keystore uses one password for both); without it a release build stays unsigned,
so debug builds and CI need nothing.

**Building on Windows without Developer Mode.** `tauri android build` compiles the Rust library,
then fails at the step that links it into `gen/android` with a symlink (Developer Mode is off; it
is the user's setting). Copy the library by hand and run Gradle without its Rust step:

```sh
export JAVA_HOME='C:/Program Files/Java/jdk-21.0.12.1'
export ANDROID_HOME='D:/Android'
export NDK_HOME="$ANDROID_HOME/ndk/27.3.13750724"
npm run tauri android build -- --apk --target aarch64   # builds the .so, then fails at the symlink
mkdir -p src-tauri/gen/android/app/src/main/jniLibs/arm64-v8a
cp src-tauri/target/aarch64-linux-android/release/libstem_sim_lab_lib.so \
  src-tauri/gen/android/app/src/main/jniLibs/arm64-v8a/
cd src-tauri/gen/android
./gradlew.bat assembleArm64Release -x rustBuildArm64Release
```

Folder and task names per ABI: `arm64-v8a` → `Arm64` (target `aarch64`, phones), `x86_64` →
`X86_64` (the emulator), `armeabi-v7a` → `Arm`, `x86` → `X86`. The copied `.so` is git-ignored;
copy it again after every Rust build, since Gradle packs whatever library is in `jniLibs`. The APK
is `app/build/outputs/apk/arm64/release/app-arm64-release.apk`; a name ending in `-unsigned.apk`
means `keystore.properties` was not found.

**Plain HTTP in release builds.** Release builds refuse cleartext traffic (`usesCleartextTraffic`
false), which also blocked SimLab 3D's own room server (`http://127.0.0.1:5189`,
`src-tauri/src/rooms/`): Multiplayer said "Máy chủ phòng chưa chạy" in the first release test
(08/12/2026, `net::ERR_CLEARTEXT_NOT_PERMITTED`). `app/src/release/res/xml/network_security_config.xml`
allows plain HTTP to `127.0.0.1` only; `app/src/debug/res/xml/` keeps it open to any host for the
dev server. Room traffic to other devices goes through Rust sockets, which this setting does not
govern.

**versionCode.** Raise the version code before every upload, so existing users receive the update
([APKPure console](https://developer.apkpure.com/static/js/app.96c475478ffc09d4c2f2.js): "Make sure
to update your app's version code before uploading to APKPure Console so that existing users will
receive your update"). Whether APKPure rejects a version code that is not higher is not confirmed.
The code is in `app/tauri.properties`, which `tauri android build` writes; check that file before
running Gradle. By default Tauri derives it from `version` in `src-tauri/tauri.conf.json`
(major × 1000000 + minor × 1000 + patch: 0.12.3 → 12003). It can also be set on its own with
`bundle > android > versionCode` in `tauri.conf.json` (or `autoIncrementVersionCode`), which leaves
`version` unchanged. Raising `version` instead also raises the Windows web update's `minNative`
(`scripts/release/web-bundle.mjs`, `docs/RELEASE.md`), so older Windows installs are told to
reinstall. Which way to go is the user's choice.

**Checking the signature.**

```sh
"$ANDROID_HOME/build-tools/36.0.0/apksigner.bat" verify --print-certs app/build/outputs/apk/arm64/release/app-arm64-release.apk
```

It must print the user's certificate, not `CN=Android Debug`
([apksigner](https://developer.android.com/tools/apksigner)). Keep the certificate's SHA-256
digest: after publishing, the same command on the APK downloaded from APKPure shows whether it
still carries that signature. Before the first upload, run the functional checks of "Testing on a
real phone" on the signed APK.

**What APKPure asks of a release** (read 08/12/2026 from APKPure's console and pages; details and
the terms in `docs/LEGAL_COMPLIANCE.md` §2k):

- `.apk` or `.xapk` only, no AAB, at most 2 GB
  ([console upload form](https://developer.apkpure.com/static/js/1.afee15e128a21e79248e.js)).
- Every APK is reviewed by hand (same source); expect an answer within seven working days
  ([review guidelines](https://developer.apkpure.com/static/js/11.306866ea19f64cb1ff33.js)).
- APKs with a debug certificate are declined, and every new version must match the original
  signature ([APKPure FAQ](https://apkpure.net/faq-safe.html)).
- Listing assets ([store-listing guidelines](https://developer.apkpure.com/static/js/15.f675613a4e55de6228d3.js);
  screenshot count and sizes also in the
  [console](https://developer.apkpure.com/static/js/app.96c475478ffc09d4c2f2.js)): icon 512 × 512
  px, 32-bit PNG with alpha, at most 1024 KB; at least two screenshots, JPEG or 24-bit PNG without
  alpha, 320 to 3840 px, the long side at most twice the short side, no ranking, price or
  promotional text; feature graphic 1024 × 500 px, JPEG or 24-bit PNG without alpha.
- Required fields include the privacy-policy URL, a short description (80 characters at most) and
  a description (4000 at most) ([console upload form](https://developer.apkpure.com/static/js/1.afee15e128a21e79248e.js)).

The console's script names change whenever APKPure redeploys; the texts were read from them because
`apkpure.com` pages answered 403.
