import 'package:serveops_restaurant/core/config/server_endpoint.dart';
import '../../../core/i18n/material.dart';
import '../../../core/i18n/language_picker.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/auth/permissions.dart';
import '../../../core/data/restaurant_repository.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../shared/widgets/fields.dart';
import '../../auth/auth_state.dart';
import 'counter_printers_card.dart';
import 'order_alerts_card.dart';
import '../../../core/network/api_exception.dart';
import '../../../shared/widgets/app_sheet.dart';

/// Settings: business date, counter printers, access-control viewer, profile,
/// server info + sign out.
class SettingsScreen extends ConsumerStatefulWidget {
  const SettingsScreen({super.key});

  @override
  ConsumerState<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends ConsumerState<SettingsScreen> {
  Map<String, dynamic>? _bizDate;
  List<Map<String, dynamic>> _perms = [];

  /// Web AccessControl.jsx shownPermissions: a property without Happy Hour / birthday offers / Bar
  /// Inventory has no such permissions to show (they are still sent back unchanged on save).
  List<Map<String, dynamic>> get _shownPerms {
    final u = ref.read(currentUserProvider);
    final pc = u?.printConfig ?? const <String, dynamic>{};
    return [
      for (final p in _perms)
        if ((pc['happyHourEnabled'] == true || !(p['key'] ?? '').toString().startsWith('happy-hour')) &&
            (pc['birthdayOfferEnabled'] == true || p['key'] != 'special-customers') &&
            ((u?.modules.contains('bar-inventory') ?? false) || p['key'] != 'bar-inventory'))
          p
    ];
  }
  /// Server role list (GET /access-control `roles`) — built-ins + custom designations.
  List<String> _roles = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    Future.microtask(_load);
  }

  Future<void> _load() async {
    final repo = ref.read(restaurantRepoProvider);
    final user = ref.read(currentUserProvider);
    try {
      // Own try/catch: an account with no tenant (legacy single-tenant login) gets
      // "Tenant context required" here - that must not also skip print settings / permissions.
      Map<String, dynamic>? b;
      try {
        final r = await repo.businessDate();
        if ((r['date'] ?? '').toString().isNotEmpty) b = r;
      } catch (_) {}
      List<Map<String, dynamic>> perms = [];
      List<String> roles = [];
      if (user == null || user.can(Permits.accessControl)) {
        try {
          final m = await repo.accessControlMatrix();
          perms = m.permissions;
          roles = m.roles;
        } catch (_) {}
      }
      if (mounted) {
        setState(() {
          _bizDate = b;
          _perms = perms;
          _roles = roles;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(currentUserProvider);
    // Web BusinessDateSection: read-only for everyone except a Super Admin (server route is
    // SUPER_ADMIN only, so offering it to anyone else could only fail).
    final canBiz = user == null || user.superAdmin;

    if (_loading) {
      return Scaffold(
        appBar: AppBar(title: const Text('Settings')),
        body: const Center(child: CircularProgressIndicator()),
      );
    }
    return Scaffold(
      appBar: AppBar(title: const Text('Settings')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
        children: [
          Card(
            child: ListTile(
              leading: CircleAvatar(
                  backgroundColor: AppColors.primarySoft,
                  child: Text(
                      (user?.name.isNotEmpty == true
                              ? user!.name[0]
                              : '?')
                          .toUpperCase(),
                      style: const TextStyle(
                          color: AppColors.primaryDeep,
                          fontWeight: FontWeight.w800))),
              title: Text(user?.name ?? 'Staff',
                  style:
                      const TextStyle(fontWeight: FontWeight.w700)),
              subtitle: Text(
                  '${user?.role ?? ''} • ${user?.email ?? user?.phone ?? ''}',
                  style: AppText.caption),
            ),
          ),
          const SizedBox(height: 16),
          const Text('LANGUAGE', style: AppText.label),
          const SizedBox(height: 8),
          const Align(alignment: Alignment.centerLeft, child: LanguagePicker()),
          // Absent (not "—") when the account has no business date to show.
          if (_bizDate != null) ...[
            const SizedBox(height: 16),
            const Text('BUSINESS', style: AppText.label),
            const SizedBox(height: 8),
            Card(
              child: ListTile(
                leading: const Icon(Icons.calendar_today_rounded,
                    color: AppColors.primaryDeep),
                title: const Text('Business date'),
                subtitle: Text(_bizDate!['date'].toString(),
                    style: AppText.caption),
                trailing: canBiz
                    ? TextButton(
                        onPressed: _changeDate,
                        child: const Text('Correct'))
                    : null,
              ),
            ),
          ],
          // Only for someone who may answer table or online orders.
          if (user != null && ['/qr-orders', '/online-orders'].any((p) => user.allows(gateForPath(p)!))) ...[
            const SizedBox(height: 16),
            const Text('ORDER ALERTS ON THIS PHONE', style: AppText.label),
            const SizedBox(height: 8),
            const OrderAlertsCard(),
          ],
          // Only with the company's Print Agent switch on; without it the phone's print screen is used.
          if (user != null &&
              user.flag('printAgentEnabled') &&
              user.hasAnyModule(const [Modules.restaurant, Modules.takeaway])) ...[
            const SizedBox(height: 16),
            const Text('PRINTING', style: AppText.label),
            const SizedBox(height: 8),
            const CounterPrintersCard(),
          ],
          if (_perms.isNotEmpty) ...[
            const SizedBox(height: 16),
            Row(children: [
              const Text('ACCESS CONTROL', style: AppText.label),
              const Spacer(),
              // Web route /access-control = permission 'access-control' (any role holding it), not super admin only.
              if (ref.watch(currentUserProvider)?.can(Permits.accessControl) ?? false)
                TextButton(
                    onPressed: _accessEditor,
                    child: const Text('Edit')),
            ]),
            const SizedBox(height: 8),
            Card(
              child: Column(children: [
                for (final p in _shownPerms)
                  ListTile(
                    dense: true,
                    title: Text(
                        (p['title'] ?? p['key'] ?? '').toString(),
                        style: const TextStyle(fontSize: 13)),
                    subtitle: Text(
                        ((p['allowedRoles'] as List?)?.join(', ') ??
                                '')
                            .toString(),
                        style: AppText.caption),
                  ),
              ]),
            ),
          ],
          if (user == null || user.can(Permits.communicationSettings)) ...[
            const SizedBox(height: 16),
            const Text('COMMUNICATION', style: AppText.label),
            const SizedBox(height: 8),
            Card(
              child: ListTile(
                leading: const Icon(Icons.chat_bubble_outline_rounded,
                    color: AppColors.primaryDeep),
                title: const Text('WhatsApp & Email'),
                subtitle: const Text(
                    'Report recipients and automatic send schedule',
                    style: AppText.caption),
                trailing: TextButton(
                    onPressed: _commEditor,
                    child: const Text('Manage')),
              ),
            ),
          ],
          if (user == null || user.can(Permits.communicationSettings)) ...[
            const SizedBox(height: 16),
            const Text('NOTIFICATIONS', style: AppText.label),
            const SizedBox(height: 8),
            Card(
              child: ListTile(
                leading: const Icon(Icons.notifications_none_rounded,
                    color: AppColors.primaryDeep),
                title: const Text('Alerts & notifications'),
                subtitle: const Text('Item reorder, KDS and table reservations',
                    style: AppText.caption),
                trailing: TextButton(
                    onPressed: () => context.push('/notification-settings'),
                    child: const Text('Manage')),
              ),
            ),
          ],
          const SizedBox(height: 16),
          const Text('SERVER', style: AppText.label),
          const SizedBox(height: 8),
          Card(
            child: ListTile(
              leading: const Icon(Icons.dns_rounded,
                  color: AppColors.primaryDeep),
              title: const Text('API endpoint'),
              subtitle: Text(ServerEndpoint.current, style: AppText.caption),
            ),
          ),
          const SizedBox(height: 24),
          OutlinedButton.icon(
            onPressed: () async {
              final ok = await confirmDialog(context,
                  title: 'Sign out?',
                  message:
                      'You will need your login ID and password to sign back in.');
              if (!ok) return;
              await ref.read(authStateProvider.notifier).logout();
            },
            icon: const Icon(Icons.logout_rounded),
            label: const Text('Sign out'),
            style: OutlinedButton.styleFrom(
                foregroundColor: AppColors.error),
          ),
          const SizedBox(height: 12),
          Center(
              child: Text('ServeOps Restaurant v1.0.0 • Softynex',
                  style: AppText.caption)),
        ],
      ),
    );
  }

  /// Super-admin permission matrix editor (mirrors web AccessControl).
  void _accessEditor() {
    // Web AccessControl.jsx: one column per server role (built-ins + custom designations);
    // Super Admin is never editable (always keeps every permission).
    final serverRoles = _roles.where((r) => normalizeRole(r) != 'super admin').toList();
    final roles = serverRoles.isNotEmpty ? serverRoles : const ['manager', 'cashier', 'waiter', 'chef'];
    final sel = <String, Set<String>>{
      for (final p in _perms)
        (p['key'] ?? '').toString(): {
          for (final r in ((p['allowedRoles'] as List?) ?? []))
            r.toString()
        }
    };
    showAppSheet(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => DraggableScrollableSheet(
          expand: false,
          initialChildSize: 0.9,
          builder: (_, ctrl) => ListView(
            controller: ctrl,
            padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
            children: [
              const Center(
                  child: Text('Access control', style: AppText.h2)),
              const SizedBox(height: 4),
              const Center(
                  child: Text('Super admin always keeps access.',
                      style: AppText.caption)),
              const SizedBox(height: 12),
              // Web "role preset" — grant / revoke every permission for one role at once.
              const Text('ROLE PRESETS', style: AppText.label),
              const SizedBox(height: 6),
              Wrap(spacing: 6, runSpacing: 6, children: [
                for (final r in roles)
                  Builder(builder: (_) {
                    final all = _shownPerms.isNotEmpty &&
                        _shownPerms.every((p) => (sel[(p['key'] ?? '').toString()] ?? const {}).contains(r));
                    return FilterChip(
                      label: Text('All · $r', style: const TextStyle(fontSize: 12)),
                      selected: all,
                      onSelected: (v) => setS(() {
                        for (final p in _shownPerms) {
                          final s = sel[(p['key'] ?? '').toString()] ??= {};
                          v ? s.add(r) : s.remove(r);
                        }
                      }),
                    );
                  }),
              ]),
              const SizedBox(height: 12),
              for (final p in _shownPerms)
                Builder(builder: (_) {
                  final key = (p['key'] ?? '').toString();
                  final set = sel[key] ??= {};
                  return Card(
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Column(
                        crossAxisAlignment:
                            CrossAxisAlignment.start,
                        children: [
                          Text(
                              (p['title'] ?? key).toString(),
                              style: const TextStyle(
                                  fontWeight: FontWeight.w700)),
                          Wrap(
                            spacing: 6,
                            children: [
                              for (final r in roles)
                                FilterChip(
                                  label: Text(r,
                                      style: const TextStyle(
                                          fontSize: 12)),
                                  selected: set.contains(r),
                                  onSelected: (_) => setS(() {
                                    set.contains(r)
                                        ? set.remove(r)
                                        : set.add(r);
                                  }),
                                ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  );
                }),
              const SizedBox(height: 12),
              FilledButton(
                onPressed: () async {
                  try {
                    await ref
                        .read(restaurantRepoProvider)
                        .saveAccessControl([
                      for (final e in sel.entries)
                        {'key': e.key, 'allowedRoles': e.value.toList()}
                    ]);
                    if (ctx.mounted) Navigator.of(ctx).pop();
                    _load();
                    // Web: refreshUser() so the new permissions apply without signing out.
                    ref.read(authStateProvider.notifier).refreshUser();
                    if (mounted) {
                      showAppSnack(
                          context, 'Permissions updated');
                    }
                  } catch (e) {
                    if (ctx.mounted) {
                      showAppSnack(ctx, errorMessage(e),
                          error: true);
                    }
                  }
                },
                child: const Text('Save permissions'),
              ),
            ],
          ),
        ),
      ),
    );
  }

  /// Web "Correct Business Date": the only value the server accepts is exactly yesterday, and never
  /// a date already closed by Day End. The date otherwise rolls over by itself.
  Future<void> _changeDate() async {
    final now = DateTime.now();
    final ds = dayStr(DateTime(now.year, now.month, now.day - 1));
    final ok = await confirmDialog(context,
        title: 'Correct Business Date',
        message: 'Current: ${_bizDate?['date'] ?? '—'}. It can only be corrected to yesterday ($ds) — '
            'rejected if that date has already been closed via Day End. '
            'Affects new bills across Hotel, Restaurant and Banquet.',
        confirmLabel: 'Set to $ds');
    if (!ok) return;
    try {
      await ref.read(restaurantRepoProvider).setBusinessDate(ds);
      _load();
      if (mounted) showAppSnack(context, 'Business date set to $ds');
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  /// Per-tenant WhatsApp/Email settings (web CommunicationSettings, 2026-11-16).
  void _commEditor() {
    final repo = ref.read(restaurantRepoProvider);
    final nameC = TextEditingController();
    final phoneC = TextEditingController();
    final emailC = TextEditingController();
    final apiKeyC = TextEditingController();
    final smtpHostC = TextEditingController();
    final smtpPortC = TextEditingController(text: '465');
    final smtpUserC = TextEditingController();
    final smtpPassC = TextEditingController();
    List<Map<String, dynamic>> recipients = [];
    void Function(void Function())? rebuild;
    bool pdfOn = false;
    bool excelOn = false;
    final pdfTime = TextEditingController(text: '22:00');
    final excelTime = TextEditingController(text: '22:30');
    bool loading = true;

    Future<void> load() async {
      try {
        final rs = await repo.whatsappRecipients();
        final cfg = await repo.whatsappAutoConfig();
        final pdf = cfg['autoSendPdf'];
        final excel = cfg['autoSendExcel'];
        if (!mounted) return;
        apiKeyC.text = (cfg['apiKey'] ?? '').toString();
        smtpHostC.text = (cfg['smtpHost'] ?? '').toString();
        smtpPortC.text = (cfg['smtpPort'] ?? 465).toString();
        smtpUserC.text = (cfg['smtpUser'] ?? '').toString();
        smtpPassC.text = (cfg['smtpPass'] ?? '').toString();
        rebuild?.call(() {
          recipients = rs;
          pdfOn = pdf is Map && pdf['enabled'] == true;
          excelOn = excel is Map && excel['enabled'] == true;
          if (pdf is Map && (pdf['time'] ?? '').toString().isNotEmpty) {
            pdfTime.text = pdf['time'].toString();
          }
          if (excel is Map && (excel['time'] ?? '').toString().isNotEmpty) {
            excelTime.text = excel['time'].toString();
          }
          loading = false;
        });
      } catch (_) {
        rebuild?.call(() => loading = false);
      }
    }

    Future<void> saveSchedule() async {
      try {
        await repo.updateWhatsappAutoConfig({
          'autoSendPdf': {'enabled': pdfOn, 'time': pdfTime.text.trim()},
          'autoSendExcel': {'enabled': excelOn, 'time': excelTime.text.trim()},
        });
        if (mounted) showAppSnack(context, 'Schedule saved');
      } catch (e) {
        if (mounted) showAppSnack(context, errorMessage(e), error: true);
      }
    }

    Future<void> addRecipient() async {
      if (nameC.text.trim().isEmpty || phoneC.text.trim().isEmpty) {
        showAppSnack(context, 'Name and phone are required', error: true);
        return;
      }
      try {
        await repo.addWhatsappRecipient(
            name: nameC.text.trim(),
            phone: phoneC.text.trim(),
            email: emailC.text.trim());
        nameC.clear();
        phoneC.clear();
        emailC.clear();
        await load();
      } catch (e) {
        if (mounted) showAppSnack(context, errorMessage(e), error: true);
      }
    }

    Future<void> toggle(Map<String, dynamic> r) async {
      try {
        await repo.toggleWhatsappRecipient(
            (r['_id'] ?? r['id']).toString(), r['active'] != true);
        await load();
      } catch (e) {
        if (mounted) showAppSnack(context, errorMessage(e), error: true);
      }
    }

    Future<void> remove(Map<String, dynamic> r) async {
      try {
        await repo.deleteWhatsappRecipient((r['_id'] ?? r['id']).toString());
        await load();
      } catch (e) {
        if (mounted) showAppSnack(context, errorMessage(e), error: true);
      }
    }

    bool loadedOnce = false;
    showAppSheet(
      context: context,
      builder: (ctx) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.9,
        builder: (_, ctrl) => StatefulBuilder(builder: (ctx, setS) {
          rebuild = setS;
          if (!loadedOnce) {
            loadedOnce = true;
            Future.microtask(load);
          }
          return ListView(
            controller: ctrl,
            padding: EdgeInsets.fromLTRB(
                20, 12, 20, MediaQuery.of(ctx).viewInsets.bottom + 24),
            children: [
              const Text('WhatsApp & Email', style: AppText.h2),
              const SizedBox(height: 4),
              const Text('Recipients and automatic report delivery.',
                  style: AppText.caption),
              const SizedBox(height: 14),
              const Text('CONNECTION', style: AppText.label),
              const SizedBox(height: 8),
              TextField(
                  controller: apiKeyC,
                  decoration: InputDecoration(
                      labelText: tr('WhatsApp API key'),
                      hintText: tr('Leave blank to skip WhatsApp sending'))),
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton(
                    onPressed: () async {
                      try {
                        await repo.updateWhatsappAutoConfig(
                            {'apiKey': apiKeyC.text.trim()});
                        if (mounted) {
                          showAppSnack(context, 'WhatsApp key saved');
                        }
                      } catch (e) {
                        if (mounted) {
                          showAppSnack(context, errorMessage(e), error: true);
                        }
                      }
                    },
                    child: const Text('Save WhatsApp key')),
              ),
              const SizedBox(height: 6),
              TextField(
                  controller: smtpHostC,
                  decoration: InputDecoration(
                      labelText: tr('SMTP host'), hintText: tr('mail.example.com'))),
              const SizedBox(height: 8),
              Row(children: [
                Expanded(
                    child: TextField(
                        controller: smtpPortC,
                        keyboardType: TextInputType.number,
                        decoration:
                            InputDecoration(labelText: tr('SMTP port')))),
                const SizedBox(width: 10),
                Expanded(
                    child: TextField(
                        controller: smtpUserC,
                        decoration: InputDecoration(
                            labelText: tr('SMTP email / user')))),
              ]),
              const SizedBox(height: 8),
              TextField(
                  controller: smtpPassC,
                  obscureText: true,
                  decoration: InputDecoration(labelText: tr('SMTP password'))),
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton(
                    onPressed: () async {
                      try {
                        await repo.updateWhatsappAutoConfig({
                          'smtpHost': smtpHostC.text.trim(),
                          'smtpPort': int.tryParse(smtpPortC.text.trim()) ?? 465,
                          'smtpUser': smtpUserC.text.trim(),
                          'smtpPass': smtpPassC.text.trim(),
                        });
                        if (mounted) {
                          showAppSnack(context, 'Email (SMTP) settings saved');
                        }
                      } catch (e) {
                        if (mounted) {
                          showAppSnack(context, errorMessage(e), error: true);
                        }
                      }
                    },
                    child: const Text('Save email settings')),
              ),
              const Divider(height: 20),
              const Text('RECIPIENTS', style: AppText.label),
              const SizedBox(height: 8),
              if (loading)
                const Padding(
                    padding: EdgeInsets.all(16),
                    child: LinearProgressIndicator())
              else
                for (final r in recipients)
                  Card(
                    child: ListTile(
                      dense: true,
                      title: Text((r['name'] ?? '').toString()),
                      subtitle: Text(
                          '${r['phone'] ?? ''} ${r['email'] ?? ''}'.trim(),
                          style: AppText.caption),
                      trailing: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          IconButton(
                              icon: Icon(
                                  r['active'] != false
                                      ? Icons.check_circle_rounded
                                      : Icons.radio_button_off_rounded,
                                  color: r['active'] != false
                                      ? AppColors.success
                                      : AppColors.muted),
                              onPressed: () => toggle(r)),
                          IconButton(
                              icon: const Icon(Icons.delete_outline_rounded,
                                  color: AppColors.error),
                              onPressed: () => remove(r)),
                        ],
                      ),
                    ),
                  ),
              const SizedBox(height: 8),
              TextField(
                  controller: nameC,
                  decoration: InputDecoration(labelText: tr('Name'))),
              const SizedBox(height: 8),
              TextField(
                  controller: phoneC,
                  keyboardType: TextInputType.phone,
                  decoration: InputDecoration(
                      labelText: tr('Phone (with country code)'), hintText: '+919876543210')),
              const SizedBox(height: 8),
              TextField(
                  controller: emailC,
                  keyboardType: TextInputType.emailAddress,
                  decoration: InputDecoration(labelText: tr('Email (optional)'))),
              const SizedBox(height: 8),
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton.icon(
                    onPressed: addRecipient,
                    icon: const Icon(Icons.add_rounded),
                    label: const Text('Add recipient')),
              ),
              const SizedBox(height: 16),
              const Text('DAILY SALES AUTO-SEND', style: AppText.label),
              SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('PDF summary'),
                  value: pdfOn,
                  onChanged: (v) => setS(() => pdfOn = v)),
              if (pdfOn)
                TextField(
                    controller: pdfTime,
                    decoration: InputDecoration(
                        labelText: tr('Send time (HH:mm)'), hintText: '22:00')),
              SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Excel / CSV detail'),
                  value: excelOn,
                  onChanged: (v) => setS(() => excelOn = v)),
              if (excelOn)
                TextField(
                    controller: excelTime,
                    decoration: InputDecoration(
                        labelText: tr('Send time (HH:mm)'), hintText: '22:30')),
              const SizedBox(height: 14),
              FilledButton(
                  onPressed: saveSchedule,
                  child: const Text('Save schedule')),
            ],
          );
        }),
      ),
    );
  }
}
