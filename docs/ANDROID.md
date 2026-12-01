# SimLab on Android (APK)

Plan: issue #364 (user decisions 30/11/2026: an Android APK, Android 10 or newer, small screens
fold the library and the Inspector so the stage is as large as possible).

## What the Android copy does

- The same web part as the desktop app, inside Tauri 2's Android shell (`src-tauri/gen/android/`,
  made by `tauri android init`; package `vn.stemsimlab.desktop`, the internal identifier kept from
  the desktop app; minSdk 24, permission `INTERNET` only).
- `channel.rs` reports `android`. Like the Microsoft Store copy, it **never** checks, downloads or
  serves a web update (`updates_itself()` is true only for the GitHub copy): a new version is a new
  APK. The update dialog says so (phase `apk`) and opens the releases page.
- **No AI in the first version.** Android has no system key store that the `keyring` crate can
  use, so `ai_set_key` refuses on Android (`NotAllowed("android")`) and Kết nối AI says why. The
  age gate, the simulations, the samples and manual mode work as on the desktop. Gemma (WebGPU)
  and the built-in Qwen have not been tried on a phone yet (the bundled `llama-server` is a
  Windows build, so the built-in Qwen cannot start there).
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
  question cannot be dismissed), then an overlay whose close button carries `data-back-close`
  (the tour's "Bỏ qua", the chat's close button), then a drawer or presentation mode; then it
  goes one screen back (topic → "Hôm nay học gì?" → launch page, AI Teacher → where it was
  opened, Science Studio → the lab). Only on the launch page does it close the app
  (`core:app:allow-exit`, `src-tauri/capabilities/android.json`).

## Getting a test APK without a local build

The workflow `.github/workflows/android.yml` builds debug APKs (arm64 for phones, x86_64 for the emulator) on Linux for every pull
request that touches `src-tauri/` (and on demand), checks that no `llama-server` file is inside
(`src-tauri/tauri.android.conf.json` drops the Windows resources), and uploads it as the artifact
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
   Developer Mode. This is the user's own setting.

Each build, in the shell that runs it (nothing is stored in the system):

```sh
export ANDROID_HOME='D:\Android'                     # where the SDK is
export NDK_HOME="$ANDROID_HOME\\ndk\\27.3.13750724"
npm run tauri android build -- --apk --debug --target aarch64
```

The APK lands in `src-tauri/gen/android/app/build/outputs/apk/`. Install it on a phone with USB
debugging on: `adb install -r <file>.apk`.

A debug APK is signed with the Android debug key and is for testing only. A release APK needs a
signing key kept outside the repository (like the web-update key): ask the user before creating
one.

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
target) checks the Rust core without Gradle. On a phone: open Ném xiên, Nguyên phân and Chuẩn độ,
answer the age gate, check that the screen stays landscape, open both drawers, press Back from a
drawer, a lesson and the launch page, and open SimLab 3D.

Without a phone: the Android emulator (`emulator -avd <name> -gpu swiftshader_indirect`, never
the AMD integrated card) runs the x86_64 APK from the same artifact. Give it room: with less than
about 2 GB of free memory on the PC, Android's own services stop answering and a first start can
take longer than Tauri's 10 s wait for the WebView version (`wry` then aborts; upstream, not
SimLab). A Google APIs image without the Play Store is lighter than the Play image. Playwright's
`_android` API drives the debug APK's WebView (`device.webView({ pkg: 'vn.stemsimlab.desktop' })`).
