# Ithren: Dawnmere Vale (standalone build)

A sellable, crypto-free, offline single-player build of Burn City's Undercroft RPG (the Ruin of Vael Ithren + Dawnmere Vale),
for Steam (Windows/Linux, Electron), the web (itch.io zip) and, next, Google Play / the App Store (Capacitor).

**One codebase.** Nothing is forked: `build.mjs` copies `client/undercroft` (+ the three `client/dungeon` data files, three.js and
three Undercroft models), applies the small exact text patches in `patches.mjs` to the copy, swaps the presence module for an
offline stub, and adds the shell in `shell/`. Every improvement to the live RPG flows into the next build. If a live change
breaks an anchor, `test/patches.test.mjs` (CI: `.github/workflows/dawnmere-standalone.yml`) fails with the exact patch.

## Build
```sh
node standalone/dawnmere/build.mjs --out /tmp/dv --zip                       # web/ + itch.io zip
node standalone/dawnmere/build.mjs --out /tmp/dv --zip --desktop linux,win   # + Electron folders and archives
#   other targets: --desktop linux-arm64 | mac   (mac = darwin-arm64 folder; signing/notarising needs a Mac)
node standalone/dawnmere/test/patches.test.mjs                                # overlay applies, no forbidden strings, licences
node standalone/dawnmere/test/smoke.mjs /tmp/dv/web --shots /tmp/dv-shots      # headless end-to-end (needs playwright)
node standalone/dawnmere/tools/capture.mjs /tmp/dv/web /tmp/shots [--probe]  # store screenshots (+ shader-link probe)
node standalone/dawnmere/tools/art.mjs /tmp/shots /tmp/kit                   # capsules, logo, icons, feature graphic
```
Electron is downloaded once from github.com/electron/electron releases into `~/.cache/dawnmere-electron` (v39.8.10).
The Windows build is a portable folder/zip (`Ithren Dawnmere Vale.exe`); the exe keeps Electron's icon and version strings
until `rcedit` (needs Windows or wine) or electron-builder sets them. Linux: run `start.sh` (falls back to `--no-sandbox`
where unprivileged user namespaces are disabled).

## What the standalone changes (patches.mjs)
- `window.__rpgHost` hooks in game.js: slot storage, quality tier, the Ember Stair exit (Warden's camp), quit-to-title,
  per-frame input hook (gamepad), and exposing a few game functions to the shell. With no host (the live game) they are inert.
- No City: no Ember Crossroads waystone/exit, City wording replaced, `ithren-net.js` replaced by an offline stub (no sockets).
- Audio: master / music / effects buses for the volume sliders; `suspendAudio` when the app is backgrounded.
- Foes slide around town building footprints instead of walking through them (`G.foeSteer`, standalone only for now).
- The build fails if any shipped file mentions $BURN, XRPL/XRP, wallets, NFTs, crypto, Burn City, fly.dev, `/api/`,
  `WebSocket(` or Gemini.

## The shell (shell/)
Title (Continue / New Game / Load / Settings / Achievements / Credits / Quit), 3 local save slots with metadata, settings
(quality, render scale, fullscreen, window size, FPS counter, master/music/effects volume, mouse + gamepad sensitivity, invert
pad Y, full key rebinding), pause menu (Esc / Start / pointer-lock loss / app background), gamepad (standard mapping, menu
navigation with a focus ring), the Warden's camp at the top of the Ember Stair (Ossia and Varro: hand-ins and the way out,
replacing the City's Ledger Hall), a new-hero intro, an ending screen after the first Thornmother kill (then free play),
10 local achievements (forwarded to Steam when the Steam bridge is on), a credits screen and LICENSES/ in every build.

## Desktop (desktop/)
`main.cjs` serves the game from `app://dawnmere/` (a secure standard scheme: fetch, module workers and localStorage work;
file:// would not), denies navigation away and new windows, stores window size/fullscreen in userData. `preload.cjs` exposes
only `window.dvNative` (fullscreen, window size, quit, achievement). `steam.cjs` is the optional Steamworks bridge: OFF unless
`DV_STEAM=1`/`--steam` and the MIT `steamworks.js` package is added; achievement API names = ids in `shell/shell.js` ACH.

## Mobile (mobile/, Capacitor 7)
Same web build in a native WebView (`appId` com.ithren.dawnmerevale). `mobile/www` and `android/app/src/main/assets/public`
are generated (git-ignored); `npm ci` in `mobile/` first.

Android (JDK 21, Android SDK platform 35 + build-tools 34/35):
```
cd standalone/dawnmere/mobile && npm ci
npm run android:debug     # -> android/app/build/outputs/apk/debug/app-debug.apk  (sideload: adb install -r …)
npm run android:bundle    # -> android/app/build/outputs/bundle/release/app-release.aab  (UNSIGNED)
```
Play upload needs the AAB signed with an upload key (`keytool -genkey -v -keystore upload.jks -alias upload -keyalg RSA
-keysize 2048 -validity 10000`, then a `signingConfigs.release` in `android/app/build.gradle` reading the passwords from
`~/.gradle/gradle.properties`, never from the repo) and Play App Signing turned on in the Play Console. Bump `versionCode`
for every upload. On an aarch64 Linux host AGP's Maven aapt2 is x86-only: add
`android.aapt2FromMavenOverride=<sdk>/build-tools/35.0.0/aapt2` (an arm64 aapt2) to `~/.gradle/gradle.properties`.

iOS (needs a Mac with Xcode 16+, an Apple Developer account for devices/TestFlight):
```
cd standalone/dawnmere/mobile && npm ci && npm run sync     # copies www/ into ios/App/App/public
npx cap open ios                                            # opens ios/App/App.xcodeproj (Swift Package Manager, no CocoaPods)
```
In Xcode: select the App target → Signing & Capabilities → your Team, set the bundle id (com.ithren.dawnmerevale or your
own), Version 1.0.0 / Build 1, then Product → Archive → Distribute App → App Store Connect (TestFlight first). The icon is
`ios/App/App/Assets.xcassets/AppIcon.appiconset` (1024 px, from the store kit); orientation is landscape only (Info.plist), and
the game asks for no permissions, so no usage-description strings are needed. Privacy: "Data Not Collected" (see
`store/privacy-policy.md`).

## Saves
Electron: the app's userData (`~/.config/Ithren Dawnmere Vale`, `%APPDATA%\Ithren Dawnmere Vale`). Web: the site's
localStorage. Keys: `dv.slot.N` (the live game's save format), `dv.meta.N`, `dv.settings`, `dv.ach`.

## Store kits
`store/steam.md` (descriptions, tags, requirements, content survey), `store/mobile.md`, `store/privacy-policy.md`.
Images are generated (see Build). Nothing is submitted; Steamworks ($100), Play ($25) and Apple ($99/yr) are the owner's call.
