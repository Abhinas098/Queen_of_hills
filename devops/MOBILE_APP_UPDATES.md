# ServeOps Restaurant app: updates and server changes

This guide covers the Android app installed directly from an APK, before it is on Google Play or the App Store.

## How it works

- The app asks its server for the latest version when it opens, when it comes back to the screen, and every 10 minutes while it stays open:
  `GET /api/v1/mobile-app/release?platform=android&build=<its build number>`
  This endpoint is public, needs no login and touches no tenant database (`server/controller/mobileReleaseController.js`).
- The server answers from one file, `server/mobile-updates/release.json`. The APK sits in the same folder and is served at `/mobile-updates/<file>.apk`. The folder is git-ignored, like `offline-updates/`. Upload its files directly; they never go through git.
- If no `release.json` exists, or the file is broken, the server answers "no update". A bad upload cannot block the app.
- When a newer build is published, the app shows a card: **Update now** or **Later**. Later hides it only until the app is next opened or brought back. On Android, Update downloads the APK inside the app (`ota_update`), checks it against `sha256` and opens the Android installer. The first time, Android asks to allow installs from ServeOps. Nothing installs without the user tapping Install. If the download fails, **Use browser** is offered.
- Phones on a build without the in-app downloader (1.0.5+6 and older) still download their next update in the browser.
- A phone on a build below `minBuild` sees a full-screen **Please update** notice. It can't continue until it updates. Use this only when an old app would break against the new server.
- Users can also check by hand: **More → About & legal → Check for updates**.

## Publish a new version (Windows, from the repo root)

1. Raise `version:` in `mobile/pubspec.yaml`, for example `1.0.2+3` → `1.0.3+4`. The number after `+` must go up.
2. Build the APK and write the manifest:
   ```powershell
   powershell -ExecutionPolicy Bypass -File mobile\tool\publish_update.ps1 -Notes "Faster billing|Fixed KOT reprint"
   ```
   Options: `-MinBuild 4` forces older builds to update. `-SkipBuild` rewrites only `release.json`, for example to change the notes.
3. Upload both files from `mobile/build/mobile-update/` to `server/mobile-updates/` on the VPS. **Upload the APK first and `release.json` last.**
4. Check the result: `https://restrohub.tallyaddons.in/api/v1/mobile-app/release?platform=android&build=1` should show the new version with `"updateAvailable": true`.
5. Keep `mobile/build/symbols/` for that release, because you need it to decode crash stack traces. Don't commit it.

To withdraw a release, put back the previous `release.json`. Phones that already updated keep the new build.

### First installation

Builds before 1.0.2 (build 3) have no update checker. Install 1.0.2 on each phone by hand once. After that, every update reaches the phones through the app.

## Changing the server later

The app's default server is set in `mobile/lib/core/config/app_config.dart` (`prodDefaultUrl`, currently `https://restrohub.tallyaddons.in`). There are three ways to move phones to a new server. Use them in this order:

1. **Push the move from the current server (recommended).** Set up the new server first and confirm `https://new-server/ping` works. Then publish a `release.json` on the **old** server that includes:
   ```json
   { "serverUrl": "https://new-server.example.com", "android": { ...same as before... } }
   ```
   (`publish_update.ps1 -ServerUrl https://new-server.example.com`). On its next update check, each phone confirms the new server answers `/ping` and then switches to it permanently. Keep the old server running, with this file in place, until every phone has opened the app at least once. If the new server uses the same database and JWT secret, staff stay signed in. Otherwise they are asked to sign in again.
2. **Change one phone by hand.** On the sign-in screen, tap the **S** logo 7 times quickly and enter the support PIN (default `0450`; set your own with `--dart-define=SERVER_SETTINGS_PIN=...`). Enter the new address, tap **Test connection**, then **Save**. **Use the default server** undoes the change. The screen appears only when signed out, and production builds accept `https://` addresses only.
3. **Ship a new build** with a new `prodDefaultUrl`, or with `-ApiUrl https://...` passed to `publish_update.ps1`. Phones that never changed their server pick it up after updating.

If the old server is already gone, method 1 can't work. Use method 2 on each phone, or reinstall a build that has the new default.

## Store releases (later)

Google Play and the App Store don't allow an app to install APKs itself. `mobile/tool/build_release.ps1` builds with `--dart-define=DISTRIBUTION=store`, which switches the in-app updater off, so the stores deliver the updates. The server switching above still works in store builds.

## Server checklist for this feature

- `server/app.js` already serves `/mobile-updates` and the release route. Deploy the server as usual, see `.claude/deploy-workflow.md`.
- On the VPS, create the folder if it doesn't exist: `mkdir -p <app-dir>/server/mobile-updates`. The server also creates it on start.
- nginx needs no change: downloads go through the existing proxy. If nginx sets `proxy_max_temp_file_size 0` or uses small buffers, large APK downloads still work, just streamed.
