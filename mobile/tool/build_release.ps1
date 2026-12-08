# Google Play release build: signed App Bundle (.aab, what you upload) + signed APK (for direct
# install / testing). Live server (FLAVOR=prod, HTTPS-only), Dart code obfuscated, debug symbols
# kept OUT of the app and out of git (build/symbols - keep a copy per release for crash decoding).
#
#   powershell -ExecutionPolicy Bypass -File mobile\tool\build_release.ps1 `
#     -PrivacyPolicyUrl  https://example.com/privacy `
#     -AccountDeletionUrl https://example.com/delete-account `
#     -ContactEmail      privacy@example.com `
#     [-TermsUrl https://example.com/terms]
#
# The three required values are what Google Play needs: a Privacy Policy reachable in the app and
# in Play Console, and an account-deletion path in the app + on the web (docs/release/).
# Values can also come from env vars PRIVACY_POLICY_URL / ACCOUNT_DELETION_URL / LEGAL_CONTACT_EMAIL.
param(
  [string]$PrivacyPolicyUrl = $env:PRIVACY_POLICY_URL,
  [string]$AccountDeletionUrl = $env:ACCOUNT_DELETION_URL,
  [string]$ContactEmail = $env:LEGAL_CONTACT_EMAIL,
  [string]$TermsUrl = $env:TERMS_URL,
  [switch]$ApkOnly
)
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')

function Require-Https([string]$name, [string]$value) {
  if (-not $value -or $value -notmatch '^https://[^\s/]+\.[^\s]+') {
    throw "$name must be a public https:// URL (got '$value'). See docs/release/PLAY_PUBLISH_CHECKLIST.md."
  }
}
Require-Https 'PrivacyPolicyUrl' $PrivacyPolicyUrl
Require-Https 'AccountDeletionUrl' $AccountDeletionUrl
if ($TermsUrl) { Require-Https 'TermsUrl' $TermsUrl }
if (-not $ContactEmail -or $ContactEmail -notmatch '^[^@\s]+@[^@\s]+\.[^@\s]+$') {
  throw "ContactEmail must be a real email address that receives account-deletion requests."
}
if (-not (Test-Path 'android/restrohub/key.properties')) {
  throw 'android/restrohub/key.properties (upload key) is missing - see docs/release/SIGNING.md.'
}

$flutter = (Get-Command flutter -ErrorAction SilentlyContinue).Source
if (-not $flutter) { $flutter = 'C:\flutter\bin\flutter.bat' }

$defines = @(
  '--dart-define=FLAVOR=prod',
  # Store builds are updated by Google Play: the in-app APK updater (core/update/) is switched off.
  '--dart-define=DISTRIBUTION=store',
  "--dart-define=PRIVACY_POLICY_URL=$PrivacyPolicyUrl",
  "--dart-define=ACCOUNT_DELETION_URL=$AccountDeletionUrl",
  "--dart-define=LEGAL_CONTACT_EMAIL=$ContactEmail"
)
if ($TermsUrl) { $defines += "--dart-define=TERMS_URL=$TermsUrl" }
$common = @('--release', '--obfuscate', '--split-debug-info=build/symbols') + $defines

& $flutter build apk @common
if ($LASTEXITCODE -ne 0) { throw 'APK build failed' }
if (-not $ApkOnly) {
  & $flutter build appbundle @common
  if ($LASTEXITCODE -ne 0) { throw 'App Bundle build failed' }
}

$version = (Select-String -Path pubspec.yaml -Pattern '^version:\s*(.+)$').Matches[0].Groups[1].Value
Write-Host ""
Write-Host "ServeOps $version - release artifacts:" -ForegroundColor Green
Write-Host "  APK : $(Resolve-Path build/app/outputs/flutter-apk/app-release.apk)"
if (-not $ApkOnly) { Write-Host "  AAB : $(Resolve-Path build/app/outputs/bundle/release/app-release.aab)  <-- upload this to Play Console" }
Write-Host "  Dart symbols (keep, do not commit): $(Resolve-Path build/symbols)"
