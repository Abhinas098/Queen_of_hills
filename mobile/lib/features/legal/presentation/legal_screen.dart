import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/config/server_endpoint.dart';
import '../../../core/legal/legal_config.dart';
import '../../../core/legal/legal_texts.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/update/app_update.dart';
import '../../../shared/widgets/fields.dart';
import '../../auth/auth_state.dart';
import '../../auth/data/app_user.dart';

/// More → About & legal.
///  - App version and "Check for updates" (direct-install builds; see core/update/).
///  - Terms & Conditions and Privacy Policy, bundled in the app (Play User Data policy: the privacy
///    policy must be reachable inside the app).
///  - "Delete my account" (Play account-deletion policy — admins can create staff logins in the app).
class LegalScreen extends ConsumerStatefulWidget {
  const LegalScreen({super.key});

  @override
  ConsumerState<LegalScreen> createState() => _LegalScreenState();
}

class _LegalScreenState extends ConsumerState<LegalScreen> {
  String _version = '';
  bool _checking = false;

  @override
  void initState() {
    super.initState();
    AppUpdate.info().then((p) {
      if (mounted) setState(() => _version = '${p.version} (${p.buildNumber})');
    }).catchError((_) {});
  }

  static Future<bool> _open(String url) async {
    final uri = Uri.tryParse(url);
    if (uri == null) return false;
    try {
      return await launchUrl(uri, mode: LaunchMode.externalApplication);
    } catch (_) {
      return false;
    }
  }

  static String _identity(AppUser u) => [
        'Name: ${u.name}',
        'Login: ${u.email.isNotEmpty ? u.email : u.phone}',
        if ((u.empId ?? '').isNotEmpty) 'Employee ID: ${u.empId}',
        'Role: ${u.role}',
        'User ID: ${u.id}',
        if (u.tenantId.isNotEmpty) 'Company ID: ${u.tenantId}',
      ].join('\n');

  Future<void> _checkUpdate() async {
    if (_checking) return;
    setState(() => _checking = true);
    final r = await AppUpdate.check();
    if (!mounted) return;
    setState(() => _checking = false);
    if (r.error != null) {
      showAppSnack(context, r.error!, error: true);
      return;
    }
    if (!r.updateAvailable) {
      showAppSnack(context, 'You have the latest version.');
      return;
    }
    AppUpdate.requested.value = r; // the update card (UpdateWatcher) takes it from here
  }

  Future<void> _requestDeletion(AppUser u) async {
    final ok = await confirmDialog(context,
        title: 'Delete my account?',
        message: 'This sends a request to delete your ServeOps login and the personal details in '
            'your profile. Bills and tax records the business must keep by law are retained '
            'without your login. Requests are completed within 30 days.',
        confirmLabel: 'Send request',
        danger: true);
    if (!ok || !mounted) return;
    final email = LegalConfig.contactEmail;
    final mail = Uri(scheme: 'mailto', path: email, query: [
      'subject=${Uri.encodeComponent('ServeOps account deletion request')}',
      'body=${Uri.encodeComponent('Please delete my ServeOps account and associated personal data.\n\n'
          '${_identity(u)}\nRequested on: ${DateTime.now().toUtc().toIso8601String()}\n')}',
    ].join('&'));
    var sent = await _open(mail.toString());
    if (!sent && LegalConfig.deletionUrl.isNotEmpty) sent = await _open(LegalConfig.deletionUrl);
    if (!sent && mounted) {
      showAppSnack(context, 'No email app found. Write to $email from any device.', error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final u = ref.watch(currentUserProvider);
    Widget tile(IconData icon, String title, String subtitle, VoidCallback? onTap,
            {bool danger = false, Widget? trailing}) =>
        ListTile(
          leading: Icon(icon, color: danger ? AppColors.error : AppColors.primaryDeep),
          title: Text(title,
              style: TextStyle(
                  fontWeight: FontWeight.w700, color: danger ? AppColors.errorDark : null)),
          subtitle: Text(subtitle, style: AppText.caption),
          trailing: trailing ?? const Icon(Icons.chevron_right_rounded, color: AppColors.faint),
          onTap: onTap,
        );
    Widget group(List<Widget> children) => Material(
          color: Colors.white,
          clipBehavior: Clip.antiAlias,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
            side: const BorderSide(color: AppColors.lineSoft),
          ),
          child: Column(children: children),
        );
    return Scaffold(
      backgroundColor: AppColors.canvas,
      appBar: AppBar(title: const Text('About & legal')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
        children: [
          const Text('APP', style: AppText.label),
          const SizedBox(height: 8),
          group([
            tile(Icons.info_outline_rounded, 'ServeOps Restaurant',
                _version.isEmpty ? 'Version …' : 'Version $_version', null,
                trailing: const SizedBox.shrink()),
            if (AppUpdate.selfUpdateEnabled)
              tile(Icons.system_update_rounded, 'Check for updates',
                  'Download and install the newest version', _checking ? null : _checkUpdate,
                  trailing: _checking
                      ? const SizedBox(
                          width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                      : null),
            tile(Icons.dns_outlined, 'Server', ServerEndpoint.current, null,
                trailing: const SizedBox.shrink()),
          ]),
          const SizedBox(height: 20),
          const Text('LEGAL', style: AppText.label),
          const SizedBox(height: 8),
          group([
            tile(Icons.description_outlined, 'Terms & Conditions', 'Rules for using the app',
                () => context.push('/legal/terms')),
            tile(Icons.privacy_tip_outlined, 'Privacy Policy', 'How your data is handled',
                () => context.push('/legal/privacy')),
            if (u != null)
              tile(Icons.person_remove_outlined, 'Delete my account',
                  'Request deletion of your login and personal data', () => _requestDeletion(u),
                  danger: true),
          ]),
          const SizedBox(height: 20),
          Text(
            '${LegalTexts.company}\n${LegalTexts.supportEmail}  ·  ${LegalTexts.supportPhone}',
            textAlign: TextAlign.center,
            style: AppText.caption,
          ),
        ],
      ),
    );
  }
}
