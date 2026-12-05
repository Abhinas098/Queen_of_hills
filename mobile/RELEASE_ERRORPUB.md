# Phone app release: errorpub

How to build the errorpub phone app and offer it to staff as an in-app update.

## 1. Two apps, kept apart

| | errorpub | Other restaurant |
|---|---|---|
| Folder on this PC | `Resturant2\testing-serveops` | `Resturant\ServeOps` |
| GitHub | `akashsutradhar06/testing-serveops` | `GAIN2002/ServeOps` |
| Server built into the app | `https://errorpub.tallyaddons.in` | `https://res.tallyaddons.in` |
| Release files | `Resturant2\releases\errorpub\` | its own folder |

**Never send one restaurant's APK to the other.** Both apps have the same app ID
(`com.softynex.serveops.serveops_restaurant`) and the same signing key, so a phone treats one as an
update of the other and replaces it. Always send the file named `serveops-errorpub-...apk`.

Errorpub releases are never written into `Resturant\ServeOps`.

## 2. One-time setup

### This PC
These files are needed in `testing-serveops\mobile\`. They are secret or local and are **not in git**:

| File | What it is |
|---|---|
| `android\app\upload-keystore.jks` | Signing key |
| `android\key.properties` | Signing key passwords |
| `firebase.local.json` | Push notification values (borrowed Firebase project for now) |
| `android\local.properties` | Android SDK path |

**Back up the keystore and `key.properties`** to a private drive. Never send them on WhatsApp and never
commit them. If they are lost or replaced, installed phones cannot be updated; staff would have to
uninstall and install again.

Also needed: Flutter, the Android SDK, and Java (Android Studio, or the portable JDK in
`%USERPROFILE%\.jdks\temurin-21-portable`).

### Server
The server must deploy from `main`. The update offer needs no extra setting: the app asks
`/api/v1/mobile-app/release`, and the server answers from `server/mobile-updates/release.json`.

If you ever copied files into `server/mobile-updates/` on the server by hand, remove them once before
the first `git pull`, or git refuses to overwrite them.

## 3. Release a new version

Run from the `testing-serveops` folder.

**Step 1: build.** The version number goes up by itself (for example 1.0.4+5 becomes 1.0.5+6).

```powershell
powershell -ExecutionPolicy Bypass -File mobile\tool\release_errorpub.ps1 -Notes "Fix one|Fix two"
```

The APK appears in `Resturant2\releases\errorpub\`. Install it on one phone and test it.

**Step 2: publish (this makes the popup).**

```powershell
powershell -ExecutionPolicy Bypass -File mobile\tool\release_errorpub.ps1 -SkipBuild -Publish -Notes "Fix one|Fix two"
```

This commits the release and pushes it to `abhinas_branch` and `main`.

**Step 3: on the server**, in the app folder:

```bash
git pull origin main
```

No restart is needed for the update offer alone. If the release also changed server or web code, do the
full deploy (`.claude/deploy-workflow.md`).

**Step 4: check.** Open
`https://errorpub.tallyaddons.in/api/v1/mobile-app/release?platform=android&build=1`.
It must show the new version.

Staff then see **Update now / Later** when they open the app (or within 10 minutes if it is already open).
They tap Update, the file downloads inside the app, then they tap Install. The first time, Android asks
to allow installs from ServeOps. Later brings the card back the next time the app is opened.
Phones on 1.0.5 (6) or older download this one update in the browser; from then on it is in the app.
A phone that already has the newest version shows nothing.

## 4. Size and server load

- The server only answers one small request per app opening. Each phone downloads the APK once per update.
- The APK is built for real phones only, so it is smaller (x86_64 is left out).
- **Publishing the APK through git keeps every released APK in the repository history.** The repository
  grows with each release.
- To avoid that, upload the APK somewhere that gives a **direct** `https` file link, then publish only the
  small `release.json`. A Google Drive share page is not a direct link: the in-app download would fail.

```powershell
powershell -ExecutionPolicy Bypass -File mobile\tool\release_errorpub.ps1 -SkipBuild -Publish -DownloadUrl "https://..."
```

The server then does not serve the APK at all.

## 5. Problems

| What you see | Reason |
|---|---|
| No popup | Server not pulled, or the phone already has that version (More → About & legal) |
| Check link shows `"release": null` | `release.json` is not on the server |
| "App not installed" on the phone | APK signed with a different key |
| Script says "WRONG SIGNING KEY" | The keystore on this PC changed. Restore the backup |
| No push notifications | Built without `firebase.local.json` |

## 6. Urgent fix: force the update

Add `-Critical`. Every older phone gets a full-screen **Please update** notice with no way past it,
within 10 minutes if the app is open, otherwise as soon as it is opened. A closed app is not woken.

```powershell
powershell -ExecutionPolicy Bypass -File mobile	oolelease_errorpub.ps1 -SkipBuild -Publish -Critical -Notes "Urgent fix"
```

Run it after step 1 (build and test), then do step 3 on the server. It also works to force a release
that is already published. To withdraw a release, publish a newer fixed version.
