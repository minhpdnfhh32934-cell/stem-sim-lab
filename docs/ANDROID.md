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
  drawers from the two top-bar buttons (PR #366).

## Getting a test APK without a local build

The workflow `.github/workflows/android.yml` builds a debug APK (arm64) on Linux for every pull
request that touches `src-tauri/` (and on demand), checks that no `llama-server` file is inside
(`src-tauri/tauri.android.conf.json` drops the Windows resources), and uploads it as the artifact
`simlab-android-debug` (kept 7 days). Download it from the run's page (GitHub sign-in needed),
unzip it, copy the `.apk` to the phone (cable, Drive, chat) and open it there; the phone asks to
allow installs from that app once. No Developer Mode and no adb needed.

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

## Checking a build

`cargo check --lib --target aarch64-linux-android` (with the NDK's clang as `CC`/linker for that
target) checks the Rust core without Gradle. On a phone: open Ném xiên, Nguyên phân and Chuẩn độ,
answer the age gate, rotate the screen, open both drawers, and open SimLab 3D.
