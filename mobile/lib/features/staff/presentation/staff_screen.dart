import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/auth/permissions.dart';
import '../../../core/data/restaurant_repository.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../shared/widgets/fields.dart';
import '../../../shared/widgets/filter_sheet.dart';
import '../../../shared/widgets/mobile_ui.dart';
import '../../../shared/widgets/adaptive_layout.dart';
import '../../../shared/widgets/states.dart';
import '../../auth/auth_state.dart';
import '../../kitchen/data/ops_models.dart';
import '../staff_roles.dart';
import '../../tables/floor_state.dart';
import '../../tables/table_order.dart';
import '../../tables/presentation/assign_chips.dart';
import '../../../core/network/api_exception.dart';
import '../../../shared/widgets/app_sheet.dart';

final _staffProvider =
    FutureProvider.autoDispose<List<StaffMember>>((ref) async {
  return ref.watch(restaurantRepoProvider).staff();
});

const _roleColors = {
  'manager': AppColors.primaryDeep,
  'cashier': AppColors.info,
  'waiter': AppColors.successDark,
  'chef': AppColors.warningDark,
  'unassigned': AppColors.slate,
};

/// Designation Master rows — optional: the roster still works with only the built-in roles.
final _designationsProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  try {
    return await ref.watch(restaurantRepoProvider).designations();
  } catch (_) {
    return const [];
  }
});

/// Staff roster: role cards, search, create/edit/deactivate.
class StaffScreen extends ConsumerStatefulWidget {
  const StaffScreen({super.key});

  @override
  ConsumerState<StaffScreen> createState() => _StaffScreenState();
}

class _StaffScreenState extends ConsumerState<StaffScreen> {
  final _search = TextEditingController();
  String _role = 'All';

  String _dept = '';
  String _status = '';

  List<StaffMember> get _staff => ref.read(_staffProvider).valueOrNull ?? const [];

  /// Role + department + status + search; [skip] leaves one group out for its live counts.
  bool _matches(StaffMember s, {String? skip, bool search = true}) {
    if (skip != 'role' && _role != 'All' && s.role.toLowerCase() != _role) return false;
    if (skip != 'dept' && _dept.isNotEmpty && s.department != _dept) return false;
    if (skip != 'status' && _status.isNotEmpty && s.status.toLowerCase() != _status) return false;
    if (!search) return true;
    final q = _search.text.trim().toLowerCase();
    return q.isEmpty ||
        '${s.name} ${s.phone} ${s.empId} ${s.department} ${s.email}'.toLowerCase().contains(q);
  }

  List<FilterGroup> _filterGroups() {
    final all = _staff;
    int n(String skip, bool Function(StaffMember) test) =>
        all.where((s) => _matches(s, skip: skip) && test(s)).length;
    final depts = <String>{for (final s in all) if (s.department.isNotEmpty) s.department}.toList()..sort();
    final statuses = <String>{for (final s in all) if (s.status.isNotEmpty) s.status.toLowerCase()}.toList()
      ..sort();
    String cap(String v) => v.isEmpty ? v : v[0].toUpperCase() + v.substring(1);
    return [
      FilterGroup(
        id: 'role',
        title: 'Role',
        icon: Icons.badge_outlined,
        selected: {_role},
        onSelect: (v) => setState(() => _role = v),
        onClear: () => setState(() => _role = 'All'),
        options: [
          for (final r in [
            'All',
            ...staffRoleKeys(ref.read(_designationsProvider).valueOrNull ?? const []),
          ])
            FilterPillItem(
              value: r,
              label: r == 'All' ? 'All' : staffRoleLabel(r),
              dot: _roleColors[r],
              count: n('role', (s) => r == 'All' || s.role.toLowerCase() == r),
            ),
        ],
      ),
      if (depts.length > 1)
        FilterGroup(
          id: 'dept',
          title: 'Department',
          icon: Icons.apartment_rounded,
          selected: {_dept},
          onSelect: (v) => setState(() => _dept = v),
          onClear: () => setState(() => _dept = ''),
          options: [
            FilterPillItem(value: '', label: 'All', count: n('dept', (_) => true)),
            for (final d in depts) FilterPillItem(value: d, label: d, count: n('dept', (s) => s.department == d)),
          ],
        ),
      if (statuses.length > 1)
        FilterGroup(
          id: 'status',
          title: 'Status',
          icon: Icons.toggle_on_outlined,
          selected: {_status},
          onSelect: (v) => setState(() => _status = v),
          onClear: () => setState(() => _status = ''),
          options: [
            FilterPillItem(value: '', label: 'All', count: n('status', (_) => true)),
            for (final st in statuses)
              FilterPillItem(value: st, label: cap(st), count: n('status', (s) => s.status.toLowerCase() == st)),
          ],
        ),
    ];
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final async = ref.watch(_staffProvider);
    ref.watch(_designationsProvider); // custom role pills + editor options
    final user = ref.watch(currentUserProvider);
    final canEdit = user == null ? true : user.can(Permits.staff);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Team Directory'),
        actions: [
          if (canEdit)
            IconButton(
                icon: const Icon(Icons.person_add_rounded),
                onPressed: () => _editor(context, ref, null)),
        ],
      ),
      body: AdaptiveColumn(children: [
        SearchFilterBar(
          controller: _search,
          hint: 'Search name, phone, emp ID…',
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 2),
          onChanged: (_) => setState(() {}),
          sheetTitle: 'Filter team',
          groupsBuilder: _filterGroups,
          resultLabel: () {
            final n = _staff.where((s) => _matches(s)).length;
            return 'Show $n member${n == 1 ? '' : 's'}';
          },
        ),
        Expanded(
          child: async.when(
            loading: () => const ListSkeleton(),
            error: (e, _) => ErrorState(
                message: errorMessage(e),
                onRefresh: () => ref.invalidate(_staffProvider)),
            data: (staff) {
              final list = staff.where((s) => _matches(s)).toList();
              if (list.isEmpty) {
                return const EmptyState(
                    icon: Icons.people_rounded,
                    title: 'No staff found');
              }
              final counts = <String, int>{};
              for (final s in staff) {
                final k = s.role.toLowerCase();
                counts[k] = (counts[k] ?? 0) + 1;
              }
              return RefreshIndicator(
                onRefresh: () async =>
                    ref.invalidate(_staffProvider),
                child: ListView.separated(
                  padding:
                      const EdgeInsets.fromLTRB(16, 8, 16, 24),
                  itemCount: list.length + 1,
                  separatorBuilder: (_, __) =>
                      const SizedBox(height: 10),
                  itemBuilder: (_, i) {
                    if (i == 0) return _statsRow(staff.length, counts);
                    final s = list[i - 1];
                    final c = _roleColors[
                            s.role.toLowerCase()] ??
                        AppColors.slate;
                    return Card(
                      child: ListTile(
                        leading: CircleAvatar(
                          backgroundColor:
                              c.withValues(alpha: 0.12),
                          child: Text(
                              s.name.isNotEmpty
                                  ? s.name[0].toUpperCase()
                                  : '?',
                              style: TextStyle(
                                  color: c,
                                  fontWeight: FontWeight.w800)),
                        ),
                        title: Text(s.name,
                            style: const TextStyle(
                                fontWeight: FontWeight.w600)),
                        // Web staff card: role, employee ID, department, email and phone.
                        subtitle: Text(
                            [
                              '${staffRoleLabel(s.role)}${s.empId.isNotEmpty ? ' • ${s.empId}' : ''}${s.department.isNotEmpty ? ' • ${s.department}' : ''}',
                              if (s.email.isNotEmpty) s.email,
                              if (s.phone.isNotEmpty) s.phone,
                            ].join('\n'),
                            style: AppText.caption),
                        isThreeLine: s.email.isNotEmpty || s.phone.isNotEmpty,
                        trailing: canEdit
                            ? Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  IconButton(
                                      tooltip: tr('Edit ${s.name}'),
                                      icon: const Icon(
                                          Icons.edit_outlined),
                                      onPressed: () => _editor(
                                          context, ref, s)),
                                  IconButton(
                                      tooltip: tr('Delete ${s.name}'),
                                      icon: const Icon(
                                          Icons
                                              .delete_outline_rounded,
                                          color: AppColors.error),
                                      onPressed: () => _remove(
                                          context, ref, s)),
                                ],
                              )
                            : null,
                      ),
                    );
                  },
                ),
              );
            },
          ),
        ),
      ]),
    );
  }

  Widget _statsRow(int total, Map<String, int> counts) {
    Widget cell(String label, int n, Color c) => Expanded(
          child: Container(
            padding:
                const EdgeInsets.symmetric(horizontal: 6, vertical: 10),
            decoration: BoxDecoration(
              color: c.withValues(alpha: 0.08),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: c.withValues(alpha: 0.25)),
            ),
            child: Column(children: [
              Text('$n',
                  style: TextStyle(
                      fontWeight: FontWeight.w900,
                      fontSize: 16,
                      color: c)),
              Text(label,
                  style: const TextStyle(
                      fontSize: 9.5,
                      fontWeight: FontWeight.w700,
                      color: AppColors.muted),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis),
            ]),
          ),
        );
    return Padding(
      padding: const EdgeInsets.only(bottom: 2),
      child: Row(children: [
        cell('Total', total, AppColors.ink),
        const SizedBox(width: 6),
        cell('Managers', counts['manager'] ?? 0,
            AppColors.primaryDeep),
        const SizedBox(width: 6),
        cell('Cashiers', counts['cashier'] ?? 0, AppColors.info),
        const SizedBox(width: 6),
        cell('Waiters', counts['waiter'] ?? 0,
            AppColors.successDark),
        const SizedBox(width: 6),
        cell('Chefs', counts['chef'] ?? 0, AppColors.warningDark),
      ]),
    );
  }

  Future<void> _remove(
      BuildContext context, WidgetRef ref, StaffMember s) async {
    final ok = await confirmDialog(context,
        title: 'Remove ${s.name}?',
        message:
            '"${s.name}" (${s.role}${s.empId.isNotEmpty ? ' • ${s.empId}' : ''}) will lose POS access immediately. This cannot be undone.',
        confirmLabel: 'Remove',
        danger: true);
    if (!ok) return;
    try {
      await ref.read(restaurantRepoProvider).deleteStaff(s.id);
      ref.invalidate(_staffProvider);
      if (context.mounted) {
        showAppSnack(context, '"${s.name}" removed from the team');
      }
    } catch (e) {
      if (context.mounted) {
        showAppSnack(context, errorMessage(e), error: true);
      }
    }
  }

  // Web "Add Staff Member" / "Edit Staff Member" dialog: Employee ID, Full Name, Designation / Role,
  // Department, Email Address, Phone Number, Login Password (staff log in with email + password).
  void _editor(BuildContext context, WidgetRef ref, StaffMember? s) {
    final empId = TextEditingController(text: s?.empId ?? '');
    final name = TextEditingController(text: s?.name ?? '');
    final email = TextEditingController(text: s?.email ?? '');
    final phone = TextEditingController(text: s?.phone ?? '');
    final password = TextEditingController();
    // Designation Master (2026-11-04) — built-ins plus admin-managed custom roles.
    bool showPw = false;
    String role = staffRoleKey(s?.role ?? 'waiter');
    if (role.isEmpty) role = 'unassigned';
    final dept = TextEditingController(
        text: s?.department.isNotEmpty == true ? s!.department : staffDefaultDepartment(role));
    if (s == null) {
      ref.read(restaurantRepoProvider).nextEmpId().then((v) {
        if (empId.text.isEmpty) empId.text = v;
      }).catchError((_) {});
    }
    // Null until the tables are changed here, so saving a profile never undoes an assignment.
    Set<String>? tableIds;
    Widget lbl(String t) =>
        FieldLabel(t, padding: const EdgeInsets.only(bottom: 4, top: 10));
    showAppSheet(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => Padding(
          padding: EdgeInsets.only(left: 20, right: 20, top: 12, bottom: MediaQuery.of(ctx).viewInsets.bottom + 24),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(s == null ? 'Add Staff Member' : 'Edit Staff Member', style: AppText.h2),
                Text(
                    s == null
                        ? 'Register a new team member and assign login credentials'
                        : 'Update team member details',
                    style: AppText.caption),
                lbl('Employee ID *'),
                TextField(
                    controller: empId,
                    textCapitalization: TextCapitalization.characters,
                    decoration: InputDecoration(
                        hintText: tr('e.g. EMP-001'),
                        helperText: tr('Auto-generated or custom ID'))),
                lbl('Full Name *'),
                TextField(
                    controller: name,
                    textCapitalization: TextCapitalization.words,
                    decoration: InputDecoration(hintText: tr('Enter full name'))),
                lbl('Designation / Role *'),
                // Watched, so designations that arrive after the sheet opens still appear.
                Consumer(builder: (_, sheetRef, _) {
                  final designations = sheetRef.watch(_designationsProvider).valueOrNull ?? const [];
                  final keys = staffRoleKeys(designations, current: role);
                  return DropdownButtonFormField<String>(
                    key: ValueKey('role-$role-${keys.length}'),
                    initialValue: role,
                    isExpanded: true,
                    items: [for (final k in keys) DropdownMenuItem(value: k, child: Text(staffRoleLabel(k)))],
                    onChanged: (v) => setS(() {
                      role = v ?? role;
                      dept.text = staffDefaultDepartment(role);
                    }),
                  );
                }),
                lbl('Department *'),
                TextField(
                    controller: dept,
                    textCapitalization: TextCapitalization.words,
                    decoration: InputDecoration(hintText: tr('e.g. Kitchen'))),
                lbl('Email Address *'),
                TextField(
                    controller: email,
                    keyboardType: TextInputType.emailAddress,
                    decoration: InputDecoration(hintText: tr('name@example.com'))),
                lbl('Phone Number *'),
                TextField(
                    controller: phone,
                    keyboardType: TextInputType.phone,
                    decoration: InputDecoration(hintText: tr('10-digit mobile number'))),
                lbl(s == null ? 'Login Password *' : 'Login Password (leave blank to keep)'),
                TextField(
                    controller: password,
                    obscureText: !showPw,
                    maxLength: 20, // web: password max length 20 (02/11/2026)
                    decoration: InputDecoration(
                        hintText: tr('Create secure login password'),
                        helperText:
                            tr('Staff uses this email and password for POS terminal login'),
                        suffixIcon: IconButton(
                          icon: Icon(showPw
                              ? Icons.visibility_off_outlined
                              : Icons.visibility_outlined),
                          onPressed: () =>
                              setS(() => showPw = !showPw),
                        ))),
                if (role == 'waiter')
                  Consumer(builder: (_, sheetRef, _) {
                    final tables = sortFloorTables(sheetRef.watch(floorProvider).tables);
                    if (tables.isEmpty) return const SizedBox.shrink();
                    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      lbl('Tables (optional)'),
                      AssignChips(
                        options: [for (final t in tables) (id: t.id, label: t.name.isEmpty ? t.code : t.name)],
                        selected: tableIds ?? {for (final t in tables) if (s != null && t.looksAfter(s.id)) t.id},
                        onChanged: (v) => setS(() => tableIds = v),
                        empty: 'No tables created yet.',
                      ),
                      const Text('This waiter gets the alerts of these tables.', style: AppText.caption),
                    ]);
                  }),
                const SizedBox(height: 16),
                FilledButton(
                  onPressed: () async {
                    final n = name.text.trim();
                    final e = email.text.trim();
                    final ph = phone.text.trim();
                    final id = empId.text.trim();
                    final d = dept.text.trim().isEmpty ? staffDefaultDepartment(role) : dept.text.trim();
                    if (id.isEmpty || n.isEmpty || e.isEmpty || ph.isEmpty || (s == null && password.text.isEmpty)) {
                      showAppSnack(ctx, 'Employee ID, Full Name, Email, Phone${s == null ? ' and Password' : ''} are required',
                          error: true);
                      return;
                    }
                    if (!RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$').hasMatch(e)) {
                      showAppSnack(ctx,
                          'Enter a valid email address.', error: true);
                      return;
                    }
                    if (ph.replaceAll(RegExp(r'\D'), '').length < 7) {
                      showAppSnack(
                          ctx, 'Enter a valid phone number.', error: true);
                      return;
                    }
                    try {
                      final repo = ref.read(restaurantRepoProvider);
                      final body = <String, dynamic>{
                        'empId': id,
                        'name': n,
                        'email': e,
                        'phone': ph,
                        'phoneNumber': ph,
                        'role': role,
                        'department': d,
                        if (password.text.isNotEmpty) 'password': password.text,
                        if (role == 'waiter' && tableIds != null) 'tableIds': tableIds!.toList(),
                      };
                      if (s == null) {
                        await repo.createStaff({
                          ...body,
                          'avatar': n.length >= 2 ? n.substring(0, 2).toUpperCase() : 'ST',
                          'status': 'available'
                        });
                      } else {
                        await repo.updateStaff(s.id, body);
                      }
                      ref.invalidate(_staffProvider);
                      if (ref.exists(floorProvider)) ref.read(floorProvider.notifier).load();
                      if (ctx.mounted) Navigator.of(ctx).pop();
                    } catch (err) {
                      if (ctx.mounted) showAppSnack(ctx, errorMessage(err), error: true);
                    }
                  },
                  child: const Text('Save Staff Member'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
