# Direct-install (APK) release with in-app update — use this until the app is on Google Play.
#
#   1. Raise `version:` in mobile/pubspec.yaml (e.g. 1.0.2+3 -> 1.0.3+4). The number after + MUST go up.
#   2. powershell -ExecutionPolicy Bypass -File mobile\tool\publish_update.ps1 `
#        -Notes "Faster billing|Fixed KOT reprint" [-MinBuild 4] [-ServerUrl https://new.example.com]
#   3. Upload BOTH files it prints to the server folder  server/mobile-updates/  (see
#      devops/MOBILE_APP_UPDATES.md). Upload the .apk FIRST, release.json LAST, so no phone is ever
#      offered a file that is not there yet.
#
# -MinBuild   phones on a build below this are blocked until they update (use for breaking changes).
#             Default 0 = the update is optional ("Later" hides it for 12 hours).
# -ServerUrl  moves every phone that checks for updates to this https server (it must already be
#             running ServeOps and answer /ping). Leave empty normally.
# -Critical   critical fix: EVERY older build gets the full-screen "Please update" with no close
#             button (same as -MinBuild <this build>). Without it the update is optional (hot fix /
#             normal release: card with Update now / Later).
# -Notes      release notes shown in the update prompt, separated by |
# -SkipBuild  reuse the APK already built (only rewrite release.json, e.g. to change notes / MinBuild).
# -ApiUrl     server baked into this build as its default (default: the prod default in app_config.dart).
param(
  [string]$Notes = '',
  [int]$MinBuild = 0,
  [string]$ServerUrl = '',
  [string]$ApiUrl = '',
  [string]$PublicBase = '/mobile-updates',
  [switch]$SkipBuild,
  [switch]$Critical
)
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')

$flutter = (Get-Command flutter -ErrorAction SilentlyContinue).Source
if (-not $flutter) { $flutter = 'C:\flutter\bin\flutter.bat' }

$versionLine = (Select-String -Path pubspec.yaml -Pattern '^version:\s*([0-9.]+)\+([0-9]+)\s*$').Matches
if (-not $versionLine) { throw "pubspec.yaml version must look like 1.0.3+4" }
$version = $versionLine[0].Groups[1].Value
$build = [int]$versionLine[0].Groups[2].Value
if ($Critical) { $MinBuild = $build }
if ($MinBuild -gt $build) { throw "-MinBuild ($MinBuild) cannot be above this build ($build)." }
if ($ServerUrl -and $ServerUrl -notmatch '^https://[^\s/]+') { throw "-ServerUrl must be an https:// address." }
if ($ApiUrl -and $ApiUrl -notmatch '^https://[^\s/]+') { throw "-ApiUrl must be an https:// address." }

$defines = @('--dart-define=FLAVOR=prod', '--dart-define=DISTRIBUTION=direct')
# Without these values the app is built with push notifications off.
if (Test-Path 'firebase.local.json') { $defines += '--dart-define-from-file=firebase.local.json' }
elseif (-not $SkipBuild) { Write-Warning 'mobile/firebase.local.json is missing: this build has no push notifications.' }
if ($ApiUrl) { $defines += "--dart-define=API_URL=$ApiUrl" }

$noteList = @($Notes.Split([char]'|') | ForEach-Object { $_.Trim() } | Where-Object { $_ })

if (-not $SkipBuild) {
  & $flutter build apk --release --obfuscate --split-debug-info=build/symbols @defines
  if ($LASTEXITCODE -ne 0) { throw 'APK build failed' }
} elseif (-not (Test-Path build/app/outputs/flutter-apk/app-release.apk)) {
  throw 'No APK built yet - run without -SkipBuild.'
}

$outDir = 'build/mobile-update'
New-Item -ItemType Directory -Force $outDir | Out-Null
$apkName = "serveops-restaurant-$version-$build.apk"
Copy-Item build/app/outputs/flutter-apk/app-release.apk (Join-Path $outDir $apkName) -Force
$sha = (Get-FileHash (Join-Path $outDir $apkName) -Algorithm SHA256).Hash.ToLower()

$manifest = [ordered]@{
  android = [ordered]@{
    version     = $version
    build       = $build
    minBuild    = $MinBuild
    url         = "$($PublicBase.TrimEnd('/'))/$apkName"
    notes       = $noteList
    sha256      = $sha
    publishedAt = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
  }
}
if ($ServerUrl) { $manifest.serverUrl = $ServerUrl.TrimEnd('/') }
$json = $manifest | ConvertTo-Json -Depth 5
# UTF-8 without BOM (the server's JSON.parse rejects a BOM).
[System.IO.File]::WriteAllText((Join-Path (Resolve-Path $outDir) 'release.json'), $json, (New-Object System.Text.UTF8Encoding $false))

Write-Host ""
Write-Host "ServeOps $version (build $build) ready to publish:" -ForegroundColor Green
Write-Host "  $(Resolve-Path (Join-Path $outDir $apkName))"
Write-Host "  $(Resolve-Path (Join-Path $outDir 'release.json'))"
Write-Host ""
Write-Host "Upload to the server folder server/mobile-updates/ - the APK first, release.json last:" -ForegroundColor Yellow
Write-Host "  scp `"$outDir/$apkName`" <user>@<vps>:<app-dir>/server/mobile-updates/"
Write-Host "  scp `"$outDir/release.json`" <user>@<vps>:<app-dir>/server/mobile-updates/"
Write-Host "Then check:  https://<server>/api/v1/mobile-app/release?platform=android&build=1"
Write-Host "Keep build/symbols for this release (crash decoding); do not commit it."
