import 'legal_texts.dart';

/// Legal links / contacts (docs/release/, brain.md §206).
///
/// The Terms & Conditions and Privacy Policy are BUNDLED in the app (core/legal/legal_texts.dart),
/// so they open offline and before sign-in in every build. For a Google Play / App Store release the
/// public web copies are also needed in the store listing; their URLs can be passed with
/// `--dart-define` (tool/build_release.ps1) and are then offered as "Open web version".
/// Account-deletion requests go by email to [contactEmail] (Softynex support unless overridden),
/// with [deletionUrl] as the fallback when no email app is installed.
class LegalConfig {
  LegalConfig._();

  static const privacyUrl = String.fromEnvironment('PRIVACY_POLICY_URL');
  static const termsUrl = String.fromEnvironment('TERMS_URL');
  static const deletionUrl = String.fromEnvironment('ACCOUNT_DELETION_URL');
  static const _contactOverride = String.fromEnvironment('LEGAL_CONTACT_EMAIL');
  static String get contactEmail =>
      _contactOverride.isNotEmpty ? _contactOverride : LegalTexts.supportEmail;
}
