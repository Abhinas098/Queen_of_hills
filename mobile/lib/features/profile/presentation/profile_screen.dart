import '../../../core/i18n/material.dart';
import '../../../core/i18n/language_picker.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../shared/widgets/fields.dart';
import '../../auth/auth_state.dart';

/// Profile (opened from the avatar on the dashboard): who is signed in, their details, and Sign out.
class ProfileScreen extends ConsumerWidget {
  const ProfileScreen({super.key});

  /// "super-admin" → "Super Admin".
  static String _prettyRole(String role) => role
      .trim()
      .split(RegExp(r'[-_\s]+'))
      .where((w) => w.isNotEmpty)
      .map((w) => w[0].toUpperCase() + w.substring(1).toLowerCase())
      .join(' ');

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(currentUserProvider);
    final pc = user?.printConfig ?? const <String, dynamic>{};
    String s(dynamic v) => (v ?? '').toString().trim();

    final name = (user?.name ?? '').trim().isEmpty ? 'Staff' : user!.name.trim();
    final role = _prettyRole(user?.role ?? '');
    final restaurant = s(pc['name']);
    final place = [s(pc['address']), s(pc['city'])].where((e) => e.isNotEmpty).join(', ');

    // Only rows that have a value are shown — an empty "Phone —" row is noise.
    final rows = <({IconData icon, String label, String value})>[
      if (s(user?.email).isNotEmpty) (icon: Icons.mail_outline_rounded, label: 'Email', value: s(user?.email)),
      if (s(user?.phone).isNotEmpty) (icon: Icons.phone_outlined, label: 'Phone', value: s(user?.phone)),
      if (s(user?.empId).isNotEmpty) (icon: Icons.badge_outlined, label: 'Employee ID', value: s(user?.empId)),
      if (restaurant.isNotEmpty) (icon: Icons.storefront_outlined, label: 'Restaurant', value: restaurant),
      if (place.isNotEmpty) (icon: Icons.place_outlined, label: 'Address', value: place),
    ];

    return Scaffold(
      appBar: AppBar(title: const Text('Profile')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
        children: [
          // ── identity ──
          Container(
            padding: const EdgeInsets.fromLTRB(20, 24, 20, 22),
            decoration: BoxDecoration(
              color: AppColors.navy,
              borderRadius: BorderRadius.circular(24),
            ),
            child: Column(children: [
              Container(
                width: 84,
                height: 84,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: AppColors.primary,
                  shape: BoxShape.circle,
                  border: Border.all(color: Colors.white.withValues(alpha: 0.18), width: 4),
                ),
                child: Text(name[0].toUpperCase(),
                    style: const TextStyle(color: Colors.white, fontSize: 34, fontWeight: FontWeight.w800)),
              ),
              const SizedBox(height: 14),
              Text(name,
                  textAlign: TextAlign.center,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(color: Colors.white, fontSize: 21, fontWeight: FontWeight.w800)),
              if (role.isNotEmpty) ...[
                const SizedBox(height: 10),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                  decoration: BoxDecoration(
                      color: AppColors.primary.withValues(alpha: 0.20),
                      borderRadius: BorderRadius.circular(999)),
                  child: Text(role,
                      style: const TextStyle(
                          color: AppColors.peach, fontSize: 12.5, fontWeight: FontWeight.w800, letterSpacing: 0.3)),
                ),
              ],
              if (restaurant.isNotEmpty) ...[
                const SizedBox(height: 10),
                Text(restaurant, style: AppText.caption.copyWith(color: Colors.white60)),
              ],
            ]),
          ),

          // ── language ──
          const SizedBox(height: 20),
          const Padding(
            padding: EdgeInsets.only(left: 2, bottom: 9),
            child: Text('LANGUAGE', style: AppText.label),
          ),
          const Align(alignment: Alignment.centerLeft, child: LanguagePicker()),

          // ── details ──
          if (rows.isNotEmpty) ...[
            const SizedBox(height: 20),
            const Padding(
              padding: EdgeInsets.only(left: 2, bottom: 9),
              child: Text('DETAILS', style: AppText.label),
            ),
            Container(
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: AppColors.line),
              ),
              child: Column(children: [
                for (var i = 0; i < rows.length; i++) ...[
                  if (i > 0) const Divider(height: 1, indent: 72, color: AppColors.lineSoft),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                    child: Row(children: [
                      Container(
                        width: 42,
                        height: 42,
                        decoration: BoxDecoration(
                            color: AppColors.primarySoft, borderRadius: BorderRadius.circular(13)),
                        child: Icon(rows[i].icon, color: AppColors.primaryDeep, size: 22),
                      ),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(rows[i].label, style: AppText.caption),
                          const SizedBox(height: 2),
                          Text(rows[i].value,
                              style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700),
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis),
                        ]),
                      ),
                    ]),
                  ),
                ],
              ]),
            ),
          ],

          // ── sign out ──
          const SizedBox(height: 24),
          SizedBox(
            height: 54,
            child: FilledButton.icon(
              style: FilledButton.styleFrom(
                backgroundColor: AppColors.errorSoft,
                foregroundColor: AppColors.error,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                textStyle: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w800),
              ),
              icon: const Icon(Icons.logout_rounded),
              label: const Text('Sign out'),
              onPressed: () async {
                final ok = await confirmDialog(context,
                    title: 'Sign out?',
                    message: 'You will need your login ID and password to sign back in.',
                    confirmLabel: 'Sign out',
                    danger: true);
                if (!ok) return;
                await ref.read(authStateProvider.notifier).logout();
              },
            ),
          ),
          const SizedBox(height: 14),
          Center(child: Text('ServeOps Restaurant v1.0.0 • Softynex', style: AppText.caption)),
        ],
      ),
    );
  }
}
