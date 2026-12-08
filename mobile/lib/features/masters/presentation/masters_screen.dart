import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/auth/permissions.dart';
import '../../../core/billing/gstin_lookup.dart';
import '../../../core/data/restaurant_repository.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/gstin.dart';
import '../../../shared/widgets/fields.dart';
import '../../../shared/widgets/adaptive_layout.dart';
import '../../../shared/widgets/hub_card.dart';
import '../../../shared/widgets/states.dart';
import '../../../core/network/api_exception.dart';
import '../../auth/auth_state.dart';
import '../../../shared/widgets/app_sheet.dart';

/// One master (web: Company / Stock Item / Location / Item Type / Unit Master).
class _MasterKind {
  final String id; // server group: /restaurant-masters/<id>
  final String label;
  final String noun;
  final IconData icon;
  const _MasterKind(this.id, this.label, this.noun, this.icon);
}

const _kinds = [
  _MasterKind('suppliers', 'Company Master', 'Company', Icons.business_rounded),
  _MasterKind('stock-items', 'Stock Item Master', 'Stock Item', Icons.inventory_rounded),
  _MasterKind('stock-groups', 'Stock Group Master', 'Stock Group', Icons.local_offer_rounded),
  _MasterKind('channels', 'Channel Master', 'Channel', Icons.account_tree_rounded),
  _MasterKind('sale-types', 'Sale Type Master', 'Sale Type', Icons.sell_rounded),
  _MasterKind('designations', 'Designation Master', 'Designation', Icons.badge_rounded),
  _MasterKind('locations', 'Location Master', 'Location', Icons.place_rounded),
  _MasterKind('item-types', 'Item Type Master', 'Item Type', Icons.category_rounded),
  _MasterKind('units', 'Unit Master', 'Unit', Icons.scale_rounded),
];

_MasterKind _kindOf(String id) => _kinds.firstWhere((k) => k.id == id, orElse: () => _kinds.first);

/// Entry count shown on each card. Refreshed (invalidated) when you come back from a list.
final _masterCountProvider = FutureProvider.autoDispose.family<int, String>((ref, group) async {
  final rows = await ref.watch(restaurantRepoProvider).masterEntries(group);
  return rows.length;
});

/// Masters hub (More → Master): one card per master — the same card as the More tab — tap to open
/// its list. Portion-control masters: suppliers, stock items, locations, item types, units.
class MastersScreen extends ConsumerWidget {
  const MastersScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Scaffold(
      appBar: AppBar(title: const Text('Master')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
        children: [
          const Padding(
            padding: EdgeInsets.fromLTRB(2, 0, 2, 10),
            child: Text('Keep the lists your purchases, stock and reports are built on.',
                style: AppText.bodySm),
          ),
          LayoutBuilder(builder: (_, box) {
            // Two big cards per row (a tablet gets three) so the screen is filled, not mostly empty.
            const gap = 14.0;
            final cols = box.maxWidth >= 700 ? 3 : 2;
            final w = (box.maxWidth - gap * (cols - 1)) / cols;
            // Each card follows its own web gate (core/auth/permissions.dart routeGates) — a
            // master the tenant/role can't use is absent, not shown disabled (agent.md §8).
            final user = ref.watch(currentUserProvider);
            final visible = [
              for (final k in _kinds)
                if (user == null || user.allows(gateForPath('/masters/${k.id}') ?? const Gate())) k
            ];
            return Wrap(spacing: gap, runSpacing: gap, children: [
              for (final k in visible) SizedBox(width: w, child: _MasterCard(kind: k)),
            ]);
          }),
        ],
      ),
    );
  }
}

class _MasterCard extends ConsumerWidget {
  final _MasterKind kind;
  const _MasterCard({required this.kind});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final count = ref.watch(_masterCountProvider(kind.id));
    final countText = count.when(
      data: (n) => '$n ${n == 1 ? 'entry' : 'entries'}',
      loading: () => '…',
      error: (_, _) => 'Open',
    );
    return HubCard(
      icon: kind.icon,
      label: kind.label,
      caption: countText,
      large: true,
      onTap: () async {
        await context.push('/masters/${kind.id}');
        ref.invalidate(_masterCountProvider(kind.id)); // entries may have changed
      },
    );
  }
}

/// One master's list + add / edit / delete (forms mirror each master's real server schema).
class MasterListScreen extends ConsumerStatefulWidget {
  final String group;
  const MasterListScreen({super.key, required this.group});

  @override
  ConsumerState<MasterListScreen> createState() => _MasterListScreenState();
}

class _MasterListScreenState extends ConsumerState<MasterListScreen> {
  String get _group => widget.group;
  List<Map<String, dynamic>> _rows = [];
  bool _loading = true;
  String? _error;
  final _search = TextEditingController();

  @override
  void initState() {
    super.initState();
    _search.addListener(() => setState(() {}));
    Future.microtask(_load);
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    if (!mounted) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final rows =
          await ref.read(restaurantRepoProvider).masterEntries(_group);
      if (!mounted) return;
      setState(() {
        _rows = rows;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = errorMessage(e);
        _loading = false;
      });
    }
  }

  _MasterKind get _kind => _kindOf(_group);
  String get _noun => _kind.noun;
  String get _label => _kind.label;

  @override
  Widget build(BuildContext context) {
    final q = _search.text.trim().toLowerCase();
    final list = _rows.where((r) {
      if (q.isEmpty) return true;
      return '${r['name'] ?? ''} ${r['gstin'] ?? ''} ${r['phone'] ?? ''} ${r['contactPerson'] ?? ''} ${r['category'] ?? ''} ${r['unit'] ?? ''} ${r['key'] ?? ''} ${r['hsn'] ?? ''} ${r['taxType'] ?? ''}'
          .toLowerCase()
          .contains(q);
    }).toList();
    return Scaffold(
      appBar: AppBar(
        title: Text(_label),
        actions: [
          IconButton(
              tooltip: tr('Add $_noun'),
              icon: const Icon(Icons.add_rounded),
              onPressed: () => _editor(null)),
        ],
      ),
      body: AdaptiveColumn(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
          child: TextField(
            controller: _search,
            decoration: InputDecoration(
                hintText: tr('Search $_noun…'),
                prefixIcon: const Icon(Icons.search_rounded,
                    color: AppColors.muted),
                suffixIcon: _search.text.isNotEmpty
                    ? IconButton(
                        icon:
                            const Icon(Icons.clear_rounded, size: 18),
                        onPressed: () => _search.clear(),
                      )
                    : null),
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 0),
          child: Row(children: [
            Text('${list.length} ${list.length == 1 ? 'entry' : 'entries'}',
                style: AppText.title
                    .copyWith(fontWeight: FontWeight.w800)),
          ]),
        ),
        Expanded(
          child: _loading
              ? const ListSkeleton()
              : _error != null
                  ? ErrorState(
                      message: _error!, onRefresh: _load)
                  : list.isEmpty
                      ? EmptyState(
                          icon: _kind.icon,
                          title: q.isEmpty
                              ? 'No $_noun yet'
                              : 'No match for "$q"',
                          actionLabel: q.isEmpty
                              ? 'Add First $_noun'
                              : null,
                          onAction: q.isEmpty
                              ? () => _editor(null)
                              : null)
                      : RefreshIndicator(
                          onRefresh: _load,
                          child: ListView.separated(
                            padding: const EdgeInsets.fromLTRB(
                                16, 8, 16, 24),
                            itemCount: list.length,
                            separatorBuilder: (_, __) =>
                                const SizedBox(height: 8),
                            itemBuilder: (_, i) {
                              final r = list[i];
                              final id = (r['_id'] ?? r['id'] ?? '')
                                  .toString();
                              // Channel Hide/Show (web 2026-11-29): a hidden row stays listed, dimmed,
                              // with a HIDDEN chip, so it can be shown again.
                              final hiddenChannel = _group == 'channels' && r['active'] == false;
                              return Opacity(
                                opacity: hiddenChannel ? 0.55 : 1,
                                child: Card(
                                child: ListTile(
                                  dense: true,
                                  title: Row(children: [
                                    Flexible(
                                      child: Text(
                                          (r['name'] ?? '—').toString(),
                                          style: const TextStyle(
                                              fontWeight:
                                                  FontWeight.w600)),
                                    ),
                                    if (hiddenChannel)
                                      Container(
                                        margin: const EdgeInsets.only(left: 6),
                                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
                                        decoration: BoxDecoration(
                                            color: AppColors.canvasDeep, borderRadius: BorderRadius.circular(6)),
                                        child: const Text('HIDDEN',
                                            style: TextStyle(fontSize: 9, fontWeight: FontWeight.w800, color: AppColors.slate)),
                                      ),
                                  ]),
                                  subtitle: _summary(r).isEmpty
                                      ? null
                                      : Text(_summary(r), style: AppText.caption),
                                  trailing: Row(
                                      mainAxisSize:
                                          MainAxisSize.min,
                                      children: [
                                        // Web ChannelMaster row switch: ON = the channel has its own tables.
                                        if (_group == 'channels')
                                          Tooltip(
                                            message: tr(r['anyTable'] == true
                                                ? 'Works on any table (no table assignment)'
                                                : 'Filters to this channel’s own assigned tables'),
                                            child: Switch(
                                              value: r['anyTable'] != true,
                                              onChanged: (v) => _setAnyTable(r, !v),
                                            ),
                                          ),
                                        // Web ChannelMaster "Open POS" → /channel/:key.
                                        if (_group == 'channels' &&
                                            (r['key'] ?? '').toString().isNotEmpty)
                                          IconButton(
                                              tooltip: tr('Open POS'),
                                              icon: const Icon(
                                                  Icons.launch_rounded,
                                                  size: 20),
                                              onPressed: () => context.push(
                                                  '/channel/${Uri.encodeComponent((r['key'] ?? '').toString())}'
                                                  '?name=${Uri.encodeQueryComponent((r['name'] ?? '').toString())}')),
                                        // Hide / Show — every channel, Dine In and Bar too (they still
                                        // cannot be deleted). Hidden = no pill on the floor.
                                        if (_group == 'channels')
                                          IconButton(
                                              tooltip: tr(hiddenChannel ? 'Show on the Tables screen' : 'Hide from the Tables screen'),
                                              icon: Icon(
                                                  hiddenChannel ? Icons.visibility_off_outlined : Icons.visibility_outlined,
                                                  size: 20),
                                              onPressed: () => _setActive(r, hiddenChannel)),
                                        IconButton(
                                            icon: const Icon(
                                                Icons.edit_outlined,
                                                size: 20),
                                            onPressed: () =>
                                                _editor(r)),
                                        // Web: Dine In / Bar can be renamed but never removed.
                                        if (!(_group == 'channels' &&
                                            const ['dine-in', 'bar'].contains((r['key'] ?? '').toString())))
                                          IconButton(
                                              tooltip: tr('Delete $_noun'),
                                              icon: const Icon(
                                                  Icons
                                                      .delete_outline_rounded,
                                                  size: 20,
                                                  color:
                                                      AppColors.error),
                                              onPressed: () =>
                                                  _remove(id)),
                                      ]),
                                ),
                              ),
                              );
                            },
                          ),
                        ),
        ),
      ]),
    );
  }

  /// Web ChannelMaster handleToggleActive → PUT /channels/:id {active}.
  Future<void> _setActive(Map<String, dynamic> r, bool active) async {
    final id = (r['_id'] ?? r['id'] ?? '').toString();
    try {
      await ref.read(restaurantRepoProvider).saveMasterEntry(_group, id: id, body: {'active': active});
      await _load();
      if (mounted) showAppSnack(context, '${r['name']} ${active ? 'shown on' : 'hidden from'} the Tables screen');
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  Future<void> _setAnyTable(Map<String, dynamic> r, bool anyTable) async {
    final id = (r['_id'] ?? r['id'] ?? '').toString();
    try {
      await ref
          .read(restaurantRepoProvider)
          .saveMasterEntry(_group, id: id, body: {'name': r['name'], 'anyTable': anyTable});
      await _load();
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  void _editor(Map<String, dynamic>? r) {
    final id = r == null ? null : (r['_id'] ?? r['id'] ?? '').toString();
    // Web hides the Liquor switch for a tenant without the Bar Module.
    final barOn = ref.read(currentUserProvider)?.modules.contains(Modules.barModule) ?? false;
    final fields = [
      for (final f in _fieldsFor(_group))
        if (!f.barOnly || barOn) f
    ];
    final ctrls = {
      for (final f in fields) f.key: TextEditingController(text: _initial(r, f))
    };
    // `active` (and Channel's `anyTable`) are booleans on the server schema —
    // never send them as strings or Mongoose silently drops them.
    final bools = {
      for (final f in fields) f.key: r == null || r[f.key] == null ? f.defaultOn : r[f.key] == true
    };
    // Web SupplierMaster: a typed GSTIN fills name and address from the GST lookup.
    var gstFetched = (r?['gstin'] ?? '').toString().trim().toUpperCase();
    Future<void> fillFromGstin(String value) async {
      final g = value.trim().toUpperCase();
      if (!isValidGstin(g) || g == gstFetched) return;
      gstFetched = g;
      final found = await lookupGstin(ref.read(restaurantRepoProvider), g);
      if (!mounted) return;
      void put(String field, String key) {
        final v = found[key];
        if (v != null) ctrls[field]?.text = v;
      }

      put('name', 'company');
      put('address', 'address');
      put('state', 'state');
      put('stateCode', 'stateCode');
      put('pincode', 'pincode');
    }

    showAppSheet(
      context: context,
      builder: (ctx) => StatefulBuilder(builder: (ctx, setS) => Padding(
        padding: EdgeInsets.fromLTRB(
            20, 12, 20, MediaQuery.of(ctx).viewInsets.bottom + 24),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                  id == null
                      ? 'Add $_noun'
                      : 'Edit $_noun',
                  style: AppText.h3),
              const SizedBox(height: 12),
              for (final f in fields) ...[
                if (f.boolean)
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(f.label, style: AppText.bodySm),
                    subtitle: f.hint == null ? null : Text(f.hint!, style: AppText.caption),
                    value: f.inverted ? !bools[f.key]! : bools[f.key]!,
                    onChanged: (v) => setS(() => bools[f.key] = f.inverted ? !v : v),
                  )
                else if (f.options.isNotEmpty)
                  DropdownButtonFormField<String>(
                    initialValue: ctrls[f.key]!.text.trim(),
                    isExpanded: true,
                    decoration: InputDecoration(labelText: tr(f.label)),
                    items: [
                      const DropdownMenuItem(value: '', child: Text('—')),
                      for (final o in {
                        ...f.options,
                        if (ctrls[f.key]!.text.trim().isNotEmpty) ctrls[f.key]!.text.trim(),
                      })
                        DropdownMenuItem(value: o, child: Text(o)),
                    ],
                    onChanged: (v) => ctrls[f.key]!.text = v ?? '',
                  )
                else
                  TextField(
                    controller: ctrls[f.key],
                    autofocus: f.key == 'name',
                    onChanged: f.key == 'gstin' ? fillFromGstin : null,
                    keyboardType: f.number
                        ? const TextInputType.numberWithOptions(decimal: true)
                        : (f.key == 'phone'
                            ? TextInputType.phone
                            : (f.key == 'email'
                                ? TextInputType.emailAddress
                                : TextInputType.text)),
                    textCapitalization: f.key == 'gstin'
                        ? TextCapitalization.characters
                        : (f.key == 'email'
                            ? TextCapitalization.none
                            : TextCapitalization.words),
                    decoration: InputDecoration(
                        labelText: tr(f.required ? '${f.label} *' : f.label)),
                  ),
                const SizedBox(height: 10),
              ],
              const SizedBox(height: 6),
              FilledButton(
                onPressed: () async {
                  if (ctrls['name']!.text.trim().isEmpty) {
                    showAppSnack(ctx, 'Name is required', error: true);
                    return;
                  }
                  final bad = _formatProblem(ctrls);
                  if (bad != null) {
                    showAppSnack(ctx, bad, error: true);
                    return;
                  }
                  // Only fields that exist on this master's server schema are ever sent — an unknown
                  // key is silently dropped by the API, which used to lose the typed value.
                  final body = <String, dynamic>{};
                  for (final f in fields) {
                    if (f.boolean) {
                      body[f.key] = bools[f.key]!;
                      continue;
                    }
                    var v = ctrls[f.key]!.text.trim();
                    if (f.key == 'gstin' || f.key == 'taxType') v = v.toUpperCase();
                    if (_group == 'units' && f.key == 'name') {
                      v = v.toUpperCase(); // web UnitMaster uppercases on save
                    }
                    // Channel key is a lowercase slug derived from the name (server keeps it stable).
                    if (f.key == 'key' && v.isEmpty) {
                      v = ctrls['name']!.text.trim().toLowerCase().replaceAll(RegExp(r'[^a-z0-9]+'), '-');
                    }
                    if (f.number) {
                      body[f.key] = double.tryParse(v) ?? 0;
                    } else if (v.isNotEmpty || f.required) {
                      body[f.key] = v;
                    } else if (id != null) {
                      body[f.key] = ''; // allow clearing an optional field on edit
                    }
                  }
                  // Stock Group holds effective-dated rates in an array; the server
                  // picks the rate in force on each bill's own businessDate.
                  if (_group == 'stock-groups') {
                    final rate = double.tryParse(ctrls['rate']?.text.trim() ?? '') ?? 0;
                    final from = ctrls['effectiveFrom']?.text.trim() ?? '';
                    body['rateHistory'] = [
                      if (rate > 0)
                        {
                          'rate': rate,
                          'effectiveFrom': from.isEmpty
                              ? DateTime.now().toUtc().toIso8601String()
                              : from,
                        }
                    ];
                    body.remove('rate');
                    body.remove('effectiveFrom');
                    final tax = (body['taxType'] ?? 'GST').toString().toUpperCase();
                    if (tax != 'GST' && tax != 'VAT') {
                      if (ctx.mounted) {
                        showAppSnack(ctx, 'Tax type must be GST or VAT', error: true);
                      }
                      return;
                    }
                    body['taxType'] = tax;
                  }
                  try {
                    await ref
                        .read(restaurantRepoProvider)
                        .saveMasterEntry(_group, id: id, body: body);
                    if (ctx.mounted) Navigator.of(ctx).pop();
                    _load();
                  } catch (e) {
                    if (ctx.mounted) {
                      showAppSnack(ctx, errorMessage(e), error: true);
                    }
                  }
                },
                child: const Text('Save'),
              ),
            ],
          ),
        ),
      )),
    );
  }

  /// Fields per master group — mirror server/models/{Supplier,StockItem,Location,ItemType,Unit}Master.js.
  List<_MasterField> _fieldsFor(String group) {
    switch (group) {
      case 'suppliers':
        return const [
          _MasterField('name', 'Name', required: true),
          _MasterField('gstin', 'GSTIN'),
          _MasterField('contactPerson', 'Contact person'),
          _MasterField('phone', 'Phone'),
          _MasterField('email', 'Email'),
          _MasterField('address', 'Address'),
          _MasterField('state', 'State'),
          _MasterField('stateCode', 'State code'),
          _MasterField('pincode', 'Pincode'),
        ];
      case 'stock-items':
        return const [
          _MasterField('name', 'Name', required: true),
          _MasterField('category', 'Category (e.g. Meat, Dairy)'),
          _MasterField('unit', 'Unit', options: ['GM', 'KG', 'ML', 'L', 'PCS']),
          _MasterField('reorderLevel', 'Reorder level', number: true),
          _MasterField('isLiquor', 'Liquor Item', boolean: true, defaultOn: false, barOnly: true,
              hint: 'Only tagged items show up on Bar Stock Report & Excise Report'),
        ];
      case 'stock-groups':
        return const [
          _MasterField('name', 'Name', required: true),
          _MasterField('hsn', 'HSN code'),
          _MasterField('taxType', 'Tax type (GST / VAT)'),
          _MasterField('rate', 'Rate % (new effective rate)', number: true),
          _MasterField('effectiveFrom', 'Effective from (YYYY-MM-DD)'),
          _MasterField('active', 'Active', boolean: true),
        ];
      case 'channels':
        return const [
          _MasterField('name', 'Name', required: true),
          _MasterField('key', 'Key (auto from name)'),
          // Stored `anyTable`, shown inverted like web: ON = has its own individual tables.
          _MasterField('anyTable', 'Individual Table', boolean: true, defaultOn: false, inverted: true,
              hint: "On: filters to this channel's own assigned tables (like Dine In/Bar). Off: works on any table (like Event)"),
          _MasterField('active', 'Active', boolean: true),
        ];
      case 'sale-types':
        return const [
          _MasterField('name', 'Name', required: true),
          _MasterField('active', 'Active', boolean: true),
        ];
      case 'designations':
        return const [
          _MasterField('name', 'Name', required: true),
          _MasterField('active', 'Active', boolean: true),
        ];
      default: // locations, item-types, units: the schema is just a name
        return const [_MasterField('name', 'Name', required: true)];
    }
  }

  String _initial(Map<String, dynamic>? r, _MasterField f) {
    final v = r?[f.key];
    if (v == null) return '';
    if (f.number) {
      final d = double.tryParse(v.toString()) ?? 0;
      return d == 0 ? '' : (d == d.roundToDouble() ? d.round().toString() : d.toString());
    }
    return v.toString();
  }

  /// Format validation mirroring the web masters (GstinField + email/phone
  /// inputs): empty optional fields pass, malformed ones block the save.
  String? _formatProblem(Map<String, TextEditingController> ctrls) {
    String v(String k) => (ctrls[k]?.text ?? '').trim();
    if (ctrls.containsKey('gstin') &&
        v('gstin').isNotEmpty &&
        !isValidGstin(v('gstin'))) {
      return 'GSTIN looks invalid (15 characters, e.g. 29ABCDE1234F1Z5).';
    }
    if (ctrls.containsKey('email') &&
        v('email').isNotEmpty &&
        !RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$').hasMatch(v('email'))) {
      return 'Enter a valid email address.';
    }
    if (ctrls.containsKey('phone') &&
        v('phone').isNotEmpty &&
        v('phone').replaceAll(RegExp(r'\D'), '').length < 7) {
      return 'Enter a valid phone number.';
    }
    if (ctrls.containsKey('pincode') &&
        v('pincode').isNotEmpty &&
        !RegExp(r'^\d{6}$').hasMatch(v('pincode'))) {
      return 'Pincode must be 6 digits.';
    }
    return null;
  }

  /// One-line summary under each row, from the fields that group really has.
  String _summary(Map<String, dynamic> r) {
    String s(String k) => (r[k] ?? '').toString().trim();
    switch (_group) {
      case 'suppliers':
        return [s('gstin'), s('phone'), s('contactPerson')]
            .where((e) => e.isNotEmpty)
            .join(' • ');
      case 'stock-items':
        return [
          s('category'), s('unit'),
          if (r['isLiquor'] == true) 'Liquor',
          if (s('reorderLevel').isNotEmpty && s('reorderLevel') != '0') 'reorder ${s('reorderLevel')}'
        ].where((e) => e.isNotEmpty).join(' • ');
      case 'stock-groups': {
        final hist = r['rateHistory'];
        final rate = hist is List && hist.isNotEmpty
            ? '${(hist.last as Map)['rate']}%'
            : '';
        return [s('hsn'), s('taxType'), if (rate.isNotEmpty) rate, r['active'] == false ? 'Inactive' : '']
            .where((e) => e.isNotEmpty)
            .join(' • ');
      }
      case 'channels':
        return [s('key'), r['anyTable'] == true ? 'Any table' : '', r['active'] == false ? 'Inactive' : '']
            .where((e) => e.isNotEmpty)
            .join(' • ');
      case 'sale-types':
      case 'designations':
        return r['active'] == false ? 'Inactive' : '';
    }
    return '';
  }

  Future<void> _remove(String id) async {
    final ok = await confirmDialog(context,
        title: 'Delete $_noun?',
        message: 'This removes it from $_label.',
        confirmLabel: 'Delete',
        danger: true);
    if (!ok) return;
    try {
      await ref.read(restaurantRepoProvider).deleteMasterEntry(_group, id);
      _load();
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }
}

class _MasterField {
  final String key;
  final String label;
  final bool required;
  final bool number;
  final bool boolean;
  /// Switch state for a new entry (`active` defaults on; flags default off).
  final bool defaultOn;
  /// The switch shows the opposite of the stored value.
  final bool inverted;
  final bool barOnly;
  final String? hint;
  final List<String> options;
  const _MasterField(this.key, this.label,
      {this.required = false,
      this.number = false,
      this.boolean = false,
      this.defaultOn = true,
      this.inverted = false,
      this.barOnly = false,
      this.hint,
      this.options = const []});
}
