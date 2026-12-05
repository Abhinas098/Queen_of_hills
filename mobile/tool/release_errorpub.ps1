# Phone app release for ERRORPUB only (https://errorpub.tallyaddons.in). Guide: mobile/RELEASE_ERRORPUB.md
#
#   Build the next version (APK to send by hand):
#     powershell -ExecutionPolicy Bypass -File mobile\tool\release_errorpub.ps1 -Notes "Fix one|Fix two"
#
#   Offer it as the in-app update (commits the release and pushes to main; then `git pull` on the server):
#     powershell -ExecutionPolicy Bypass -File mobile\tool\release_errorpub.ps1 -SkipBuild -Publish -Notes "Fix one|Fix two"
#
# -SkipBuild    use the APK already built (version is not raised).
# -Publish      commit server/mobile-updates/ and push to abhinas_branch and main.
# -DownloadUrl  https link where you already uploaded the APK. Then only release.json goes to git.
# -Critical     older versions cannot continue without updating.
param(
  [string]$Notes = 'Bug fixes and improvements',
  [switch]$SkipBuild,
  [switch]$Publish,
  [string]$DownloadUrl = '',
  [switch]$Critical
)
$ErrorActionPreference = 'Stop'

$server = 'https://errorpub.tallyaddons.in'
$repoName = 'akashsutradhar06/testing-serveops'
# Public fingerprint of the signing certificate. Phones refuse an update signed with any other key.
$certSha256 = 'bdbdbe4d79d4cb07a3b39984c68bf96d107665228ceabb58d6a7ace16a67208f'
$portableJdk = Join-Path $env:USERPROFILE '.jdks\temurin-21-portable\jdk-21.0.13.1+2'

$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$mobile = Join-Path $repo 'mobile'
$releases = Join-Path (Split-Path $repo -Parent) 'releases\errorpub'
$utf8 = New-Object System.Text.UTF8Encoding $false

function Assert-Native([string]$what) { if ($LASTEXITCODE -ne 0) { throw "$what failed" } }

# --- Guards: never build or publish this from another restaurant's copy -------------------------
$origin = git -C $repo remote get-url origin
if ($origin -notlike "*$repoName*") { throw "This is not the errorpub repository (origin: $origin)." }
if (-not (Select-String -Path (Join-Path $mobile 'lib\core\config\app_config.dart') -SimpleMatch "prodDefaultUrl = '$server'")) {
  throw "app_config.dart does not point to $server."
}
foreach ($f in 'android\key.properties', 'android\app\upload-keystore.jks', 'firebase.local.json') {
  if (-not (Test-Path (Join-Path $mobile $f))) { throw "mobile\$f is missing. See mobile/RELEASE_ERRORPUB.md." }
}
if ($DownloadUrl -and $DownloadUrl -notmatch '^https://[^\s/]+') { throw '-DownloadUrl must be an https:// link.' }

$flutter = (Get-Command flutter -ErrorAction SilentlyContinue).Source
if (-not $flutter) { $flutter = 'C:\flutter\bin\flutter.bat' }

# --- Java: use Flutter's own setting; fall back to the portable JDK only while this script runs ---
$settings = Join-Path $env:APPDATA '.flutter_settings'
$oldJdk = $null
if (Test-Path $settings) { $oldJdk = (Get-Content $settings -Raw | ConvertFrom-Json).'jdk-dir' }
$useJdk = $oldJdk
if (-not ($oldJdk -and (Test-Path (Join-Path $oldJdk 'bin\jlink.exe')))) {
  if (-not (Test-Path (Join-Path $portableJdk 'bin\jlink.exe'))) { throw 'No Java found. Install Android Studio.' }
  $useJdk = $portableJdk
}

$pubspec = Join-Path $mobile 'pubspec.yaml'
$apk = Join-Path $mobile 'build\app\outputs\flutter-apk\app-release.apk'

# --- Version: every new build gets a higher number, or phones would not be offered it ------------
$text = [System.IO.File]::ReadAllText($pubspec)
$m = [regex]::Match($text, '(?m)^version:[ \t]*(\d+)\.(\d+)\.(\d+)\+(\d+)')
if (-not $m.Success) { throw 'pubspec.yaml version must look like 1.0.4+5' }
$version = '{0}.{1}.{2}' -f $m.Groups[1].Value, $m.Groups[2].Value, $m.Groups[3].Value
$build = [int]$m.Groups[4].Value

if (-not $SkipBuild) {
  $version = '{0}.{1}.{2}' -f $m.Groups[1].Value, $m.Groups[2].Value, ([int]$m.Groups[3].Value + 1)
  $build = $build + 1
  $newText = $text.Substring(0, $m.Index) + "version: $version+$build" + $text.Substring($m.Index + $m.Length)
  [System.IO.File]::WriteAllText($pubspec, $newText, $utf8)
  $built = $false
  Push-Location $mobile
  try {
    if ($useJdk -ne $oldJdk) { & $flutter config --jdk-dir="$useJdk" | Out-Null }
    # Real phones only (32 and 64 bit ARM): leaving out x86_64 makes the download much smaller.
    & $flutter build apk --release --obfuscate "--split-debug-info=build/symbols-errorpub-$version-$build" `
      --target-platform android-arm,android-arm64 `
      --dart-define=FLAVOR=prod --dart-define=DISTRIBUTION=direct --dart-define-from-file=firebase.local.json
    Assert-Native 'APK build'
    $built = $true
  } finally {
    if ($useJdk -ne $oldJdk) { & $flutter config --jdk-dir="$oldJdk" | Out-Null }
    Pop-Location
    # A failed build must not use up a version number.
    if (-not $built) { [System.IO.File]::WriteAllText($pubspec, $text, $utf8) }
  }
}
if (-not (Test-Path $apk)) { throw 'No APK built yet - run without -SkipBuild.' }

# --- Check the APK before anyone gets it ---------------------------------------------------------
$sdkLine = Select-String -Path (Join-Path $mobile 'android\local.properties') -Pattern '^sdk\.dir=(.+)$'
$sdk = $sdkLine.Matches[0].Groups[1].Value.Replace('\\', '\').Replace('\:', ':')
$tools = (Get-ChildItem (Join-Path $sdk 'build-tools') -Directory | Sort-Object Name | Select-Object -Last 1).FullName
$badging = (& (Join-Path $tools 'aapt.exe') dump badging $apk) -join "`n"
if ($badging -notmatch "versionCode='$build' versionName='$([regex]::Escape($version))'") {
  throw "The built APK is not version $version+$build. Run without -SkipBuild."
}
$oldJavaHome = $env:JAVA_HOME
$env:JAVA_HOME = $useJdk
$certs = (& (Join-Path $tools 'apksigner.bat') verify --print-certs $apk) -join "`n"
$env:JAVA_HOME = $oldJavaHome
if ($certs -notmatch $certSha256) { throw 'WRONG SIGNING KEY. Phones could not install this as an update.' }

# --- release.json and the errorpub release folder ------------------------------------------------
$here = Get-Location
& (Join-Path $PSScriptRoot 'publish_update.ps1') -SkipBuild -Notes $Notes -Critical:$Critical | Out-Null
Set-Location $here
$outDir = Join-Path $mobile 'build\mobile-update'
$apkName = "serveops-restaurant-$version-$build.apk"
$manifest = Join-Path $outDir 'release.json'
if ($DownloadUrl) {
  $json = Get-Content $manifest -Raw | ConvertFrom-Json
  $json.android.url = $DownloadUrl
  [System.IO.File]::WriteAllText($manifest, ($json | ConvertTo-Json -Depth 5), $utf8)
}
New-Item -ItemType Directory -Force $releases | Out-Null
$handOut = Join-Path $releases "serveops-errorpub-$version-$build.apk"
Copy-Item $apk $handOut -Force
Copy-Item $manifest (Join-Path $releases 'release.json') -Force
Write-Host "APK to send: $handOut" -ForegroundColor Green

if (-not $Publish) {
  Write-Host 'Not published: phones get no popup until you run again with -SkipBuild -Publish.'
  return
}

# --- Publish: the server picks the update up with `git pull origin main` -------------------------
$branch = git -C $repo branch --show-current
if ($branch -ne 'abhinas_branch') { throw "Publish from abhinas_branch (now on '$branch')." }
git -C $repo fetch -q origin; Assert-Native 'git fetch'
git -C $repo merge-base --is-ancestor origin/main HEAD
if ($LASTEXITCODE -ne 0) { throw 'main has newer commits. Merge origin/main first.' }
Write-Host 'Commits that go to main with this release:'
git -C $repo log --oneline origin/main..HEAD

$updates = Join-Path $repo 'server\mobile-updates'
New-Item -ItemType Directory -Force $updates | Out-Null
# Only the newest APK stays in the folder.
foreach ($old in @(git -C $repo ls-files 'server/mobile-updates/*.apk')) {
  if ($old -and (Split-Path $old -Leaf) -ne $apkName) { git -C $repo rm -q -f -- $old; Assert-Native 'git rm' }
}
New-Item -ItemType Directory -Force $updates | Out-Null
Copy-Item $manifest (Join-Path $updates 'release.json') -Force
$files = @('server/mobile-updates/release.json')
if (-not $DownloadUrl) {
  Copy-Item $apk (Join-Path $updates $apkName) -Force
  $files += "server/mobile-updates/$apkName"
}
git -C $repo add -f -- $files; Assert-Native 'git add'
git -C $repo commit -q -m "release(mobile): errorpub $version ($build)" -- server/mobile-updates mobile/pubspec.yaml
Assert-Native 'git commit'
git -C $repo push -q origin HEAD; Assert-Native 'push to abhinas_branch'
git -C $repo push -q origin HEAD:main; Assert-Native 'push to main'
Write-Host "Pushed $version ($build) to main." -ForegroundColor Green
Write-Host 'Now on the server, in the app folder:  git pull origin main'
Write-Host "Check: $server/api/v1/mobile-app/release?platform=android&build=1"
