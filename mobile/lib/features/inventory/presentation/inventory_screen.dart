import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../../core/router/app_router.dart';
import '../../../core/auth/permissions.dart';
import '../../../core/data/restaurant_repository.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../core/billing/gstin_lookup.dart';
import '../../../core/utils/gstin.dart';
import '../../../core/utils/report_export.dart';
import '../../../shared/widgets/fields.dart';
import '../../../shared/widgets/filter_sheet.dart';
import '../../../shared/widgets/mobile_ui.dart';
import '../../../shared/widgets/adaptive_layout.dart';
import '../../../shared/widgets/states.dart';
import '../../auth/auth_state.dart';
import '../../../core/network/api_exception.dart';
import '../data/inventory_logic.dart';
import '../../../shared/widgets/app_sheet.dart';
import '../../../core/utils/memo.dart';
import '../../../shared/widgets/headed_list.dart';
import '../../../shared/widgets/keep_alive_page.dart';
import '../../inventory_transfer/presentation/transfer_requests.dart';

/// Restaurant inventory — mobile mirror of web `views/restaurant/Inventory.jsx`.
///
/// Tabs (web order): Purchase (ReceiptNoteEntry + ReceiptNoteDialog), Store (StoreTab),
/// Activity (AllotmentTab + ConsumptionTab + StoreTab's Return/Spoilage), Reports (ReportsTab).
/// Spoilage Report (SpoilageReportTab) is its own screen behind the app-bar icon.
///
/// Store / Activity / Reports run on the real stock ledger (`restaurant-inventory-ledger`
/// module). Web shows static dummy rows to a tenant without it; mobile shows only Purchase
/// for such a tenant instead of fake data or dialogs that 403 (agent.md §8 — absent, not empty).
///
/// Every row key below is the one the server actually sends — see the shape notes at the top of
/// `../data/inventory_logic.dart`. Masters follow web exactly: Unit dropdowns read Unit Master only
/// (no hardcoded KG/GM fallback, brain.md §138.11-12); item suggestions in the movement dialogs come
/// from `/menu/ingredient-rates` (every item ever purchased); Location / Stock Item / Company
/// masters are Portion Control–gated server-side, like web.
class InventoryScreen extends ConsumerStatefulWidget {
  const InventoryScreen({super.key});

  @override
  ConsumerState<InventoryScreen> createState() => _InventoryScreenState();
}

/// Server enum (restaurantInventoryLedgerController.createReturnSpoilage): exactly
/// 'return' | 'spoilage', lowercase — anything else is a 400. Labels = web StoreTab.
const _reasonTypes = ['return', 'spoilage'];
String _reasonLabel(String t) => t == 'return'
    ? 'Return (sent back to supplier)'
    : 'Spoilage (expired / damaged / wastage)';

final _dmy = DateFormat('dd/MM/yyyy');
String _entryDate(Object? raw) {
  final d = DateTime.tryParse((raw ?? '').toString());
  return d == null ? '—' : _dmy.format(d.toLocal());
}

String _gstLabel(Object? g) => g == null ? '—' : '${numQty(toDouble(g))}%';
String _money(double? v) => v == null ? '—' : inr(v);

class _InventoryScreenState extends ConsumerState<InventoryScreen>
    with SingleTickerProviderStateMixin {
  TabController? _tabs;
  late final bool _ledgerOn;
  late final bool _portionOn;
  /// Web Inventory.jsx "Allocation" tab: real ledger and the `inventory-transfer` module.
  late final bool _transferOn;

  List<Map<String, dynamic>> _receipts = [];
  List<Map<String, dynamic>> _stock = [];
  List<Map<String, dynamic>> _ledger = [];
  List<Map<String, dynamic>> _allotments = [];
  List<Map<String, dynamic>> _consumption = [];
  List<Map<String, dynamic>> _spoilage = [];
  bool _loading = true;
  bool _ledgerLoading = false;
  String? _error;

  // Purchase filters (date + search are server-side like web; party is client-side like web)
  DateTime? _rFrom;
  DateTime? _rTo;
  final _rSearch = TextEditingController();
  String _rParty = '';

  // Store filters (all client-side, web StoreTabReal)
  final _storeSearch = TextEditingController();
  DateTime? _sFrom;
  DateTime? _sTo;
  String _stLoc = '';
  String _stParty = '';
  String _stType = '';
  String _stGst = '';

  // Activity filters (web Allotment/Consumption: date range + item + section)
  DateTime? _aFrom;
  DateTime? _aTo;
  String _aItem = '';
  String _aSection = '';
  String _aGst = ''; // Allotment only (web AllotmentTab "All Rates")
  int _actTab = 0; // 0 Allotment · 1 Consumption · 2 Return / Spoilage

  // Reports (web ReportsTabReal: range preset, default Today, + item/type/party/issued-to/GST)
  String _range = 'Today';
  String _cFrom = '';
  String _cTo = '';
  final _ledgerSearch = TextEditingController();
  String _lType = '';
  String _lParty = '';
  String _lIssued = '';
  String _lGst = '';

  // Masters
  List<Map<String, dynamic>> _parties = [];
  List<Map<String, dynamic>> _stockItems = [];
  List<String> _ingredientNames = [];
  List<String> _locations = [];
  List<String> _units = [];

  // Filtered lists and filter counts, kept until the data or a filter changes.
  final _storeMemo = Memo<({List<Map<String, dynamic>> list, List<MapEntry<String, List<Map<String, dynamic>>>> groups, double excl, double incl})>();
  final _storeGroupsMemo = Memo<List<FilterGroup>>();
  final _activityMemo = Memo<({List<Map<String, dynamic>> allot, List<Map<String, dynamic>> cons, List<Map<String, dynamic>> spoil, List<String> rates, List<String> items, List<String> sections})>();
  final _ledgerMemo = Memo<({List<Map<String, dynamic>> list, double excl, double incl})>();
  final _ledgerGroupsMemo = Memo<List<FilterGroup>>();

  @override
  void initState() {
    super.initState();
    final u = ref.read(currentUserProvider);
    _ledgerOn = u?.hasModule(Modules.inventoryLedger) ?? false;
    _portionOn = u?.hasModule(Modules.portionControl) ?? false;
    _transferOn = _ledgerOn && (u?.modules.contains(Modules.inventoryTransfer) ?? false);
    if (_ledgerOn) _tabs = TabController(length: _transferOn ? 5 : 4, vsync: this);
    _rSearch.addListener(() => setState(() {}));
    _storeSearch.addListener(() => setState(() {}));
    _ledgerSearch.addListener(() => setState(() {}));
    Future.microtask(() {
      _load();
      _loadMasters();
      if (_ledgerOn) _loadReport();
    });
  }

  @override
  void dispose() {
    _tabs?.dispose();
    _rSearch.dispose();
    _storeSearch.dispose();
    _ledgerSearch.dispose();
    super.dispose();
  }

  bool get _canWrite {
    final u = ref.read(currentUserProvider);
    return u == null || u.can(Permits.inventory);
  }

  Future<void> _loadMasters() async {
    final repo = ref.read(restaurantRepoProvider);
    Future<List<Map<String, dynamic>>> soft(Future<List<Map<String, dynamic>>> f) =>
        f.catchError((_) => <Map<String, dynamic>>[]);
    List<String> names(List<Map<String, dynamic>> l, [String key = 'name']) => [
          for (final e in l)
            if ((e[key] ?? '').toString().trim().isNotEmpty) (e[key]).toString().trim()
        ].toSet().toList();
    try {
      final r = await Future.wait([
        soft(repo.receiptParties()),
        // Company/Stock Item/Location/Unit masters live under /restaurant-masters, which the
        // server gates on portion-control — exactly what web's dropdowns read.
        soft(repo.masters('suppliers')),
        soft(repo.masters('stock-items')),
        soft(repo.masters('locations')),
        soft(repo.masters('units')),
        soft(repo.ingredientRates()),
      ]);
      if (!mounted) return;
      setState(() {
        _parties = _mergeParties(r[1], r[0]);
        _stockItems = [
          for (final s in r[2])
            if (s['active'] != false && (s['name'] ?? '').toString().trim().isNotEmpty) s
        ];
        _locations = names([for (final l in r[3]) if (l['active'] != false) l]);
        _units = names([for (final u in r[4]) if (u['active'] != false) u]);
        _ingredientNames = names(r[5], 'itemName');
      });
    } catch (_) {}
  }

  /// Web ReceiptNoteEntry.partyOptions: Company Master suppliers first, then receipt-history
  /// parties not already in the master — deduped by GSTIN → contact → name.
  static List<Map<String, dynamic>> _mergeParties(
      List<Map<String, dynamic>> suppliers, List<Map<String, dynamic>> history) {
    String key(Map p) => ((p['gstNumber'] ?? '').toString().trim().isNotEmpty
            ? p['gstNumber']
            : (p['contactNumber'] ?? '').toString().trim().isNotEmpty
                ? p['contactNumber']
                : p['partyName'] ?? '')
        .toString()
        .trim()
        .toLowerCase();
    final merged = <String, Map<String, dynamic>>{};
    for (final s in suppliers) {
      final p = <String, dynamic>{
        'partyName': (s['name'] ?? '').toString(),
        'gstNumber': (s['gstin'] ?? '').toString(),
        'address': (s['address'] ?? '').toString(),
        'state': (s['state'] ?? '').toString(),
        'stateCode': (s['stateCode'] ?? '').toString(),
        'pincode': (s['pincode'] ?? '').toString(),
        'contactNumber': (s['phone'] ?? '').toString(),
      };
      merged[key(p)] = p;
    }
    for (final h in history) {
      final k = key(h);
      if (k.isNotEmpty && !merged.containsKey(k)) merged[k] = h;
    }
    return merged.values.where((p) => (p['partyName'] ?? '').toString().isNotEmpty).toList();
  }

  // Only the newest answer is shown: an older date or search arriving late must not replace it.
  int _loadRequest = 0;
  int _reportRequest = 0;
  Future<void>? _latestLoad;

  Future<void> _load() => _latestLoad = _loadData(++_loadRequest);

  Future<void> _loadData(int request) async {
    if (!mounted) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final repo = ref.read(restaurantRepoProvider);
      // Ledger endpoints 403/404 when the tenant's ledger module is off — that is "absent", not
      // an error. Anything else (500, timeout, offline) must surface instead of looking empty.
      Future<List<Map<String, dynamic>>> soft(Future<List<Map<String, dynamic>>> f) {
        return f.catchError((Object e) {
          if (e is ApiException && (e.statusCode == 403 || e.statusCode == 404)) {
            return <Map<String, dynamic>>[];
          }
          throw e;
        });
      }

      Future<List<Map<String, dynamic>>> none() async => <Map<String, dynamic>>[];
      final results = await Future.wait([
        repo.receiptNotes(
          f: _rFrom == null ? null : dayStr(_rFrom!),
          t: _rTo == null ? null : dayStr(_rTo!),
          s: _rSearch.text.trim().isEmpty ? null : _rSearch.text.trim(),
        ),
        _ledgerOn ? soft(repo.storeStock()) : none(),
        _ledgerOn ? soft(repo.allotments()) : none(),
        _ledgerOn ? soft(repo.consumption()) : none(),
        _ledgerOn ? soft(repo.returnSpoilage()) : none(),
      ]);
      List<Map<String, dynamic>> norm(dynamic l) =>
          (l as List).map((e) => Map<String, dynamic>.from(e as Map)).toList();
      if (!mounted) return;
      if (request != _loadRequest) return await _latestLoad;
      setState(() {
        _receipts = norm(results[0]);
        _stock = norm(results[1]);
        _allotments = norm(results[2]);
        _consumption = norm(results[3]);
        _spoilage = norm(results[4]);
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      if (request != _loadRequest) return await _latestLoad;
      setState(() {
        _error = errorMessage(e);
        _loading = false;
      });
    }
  }

  ({String from, String to}) get _reportDates =>
      reportRange(_range, DateTime.now(), _cFrom, _cTo);

  Future<void> _loadReport() async {
    final d = _reportDates;
    if (_range == 'Custom Range' && (d.from.isEmpty || d.to.isEmpty)) return;
    if (!mounted) return;
    final request = ++_reportRequest;
    setState(() => _ledgerLoading = true);
    try {
      final rows = await ref.read(restaurantRepoProvider).ledgerReport(
          f: d.from.isEmpty ? null : d.from, t: d.to.isEmpty ? null : d.to);
      if (mounted && request == _reportRequest) setState(() => _ledger = rows);
    } catch (e) {
      if (mounted && request == _reportRequest && !(e is ApiException && (e.statusCode == 403 || e.statusCode == 404))) {
        showAppSnack(context, errorMessage(e), error: true);
      }
    } finally {
      if (mounted && request == _reportRequest) setState(() => _ledgerLoading = false);
    }
  }

  Future<void> _reloadAll() async {
    await _load();
    if (_ledgerOn) await _loadReport();
  }

  /// A confirmed or cancelled stock request moved Store stock: read it again without blanking the
  /// page (the Allocation tab stays as it is).
  Future<void> _refreshAfterTransfer() async {
    if (!mounted) return;
    final request = _loadRequest;
    final repo = ref.read(restaurantRepoProvider);
    try {
      final results = await Future.wait([repo.storeStock(), repo.allotments()]);
      if (!mounted || request != _loadRequest) return;
      setState(() {
        _stock = results[0];
        _allotments = results[1];
      });
      await _loadReport();
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  // ── Shared bits ──────────────────────────────────────────────

  Future<DateTime?> _pickDate(BuildContext ctx, DateTime? initial,
      {DateTime? first, DateTime? last}) {
    final now = DateTime.now();
    return showDatePicker(
      context: ctx,
      initialDate: initial ?? now,
      firstDate: first ?? DateTime(2023),
      lastDate: last ?? now.add(const Duration(days: 30)),
    );
  }

  Widget _chip(
      {required String label,
      required bool active,
      required VoidCallback onTap,
      VoidCallback? onClear,
      IconData icon = Icons.calendar_month_rounded}) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        decoration: BoxDecoration(
          color: active ? AppColors.ink : Colors.white,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: active ? AppColors.ink : AppColors.line, width: 1.2),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 14, color: active ? Colors.white : AppColors.muted),
            const SizedBox(width: 5),
            Text(label,
                style: TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w700,
                    color: active ? Colors.white : AppColors.slate)),
            if (active && onClear != null) ...[
              const SizedBox(width: 4),
              GestureDetector(
                onTap: onClear,
                child: const Icon(Icons.clear_rounded, size: 14, color: Colors.white70),
              ),
            ],
          ],
        ),
      ),
    );
  }

  /// From / To date chips that call [onChanged] after every change.
  List<Widget> _rangeChips(DateTime? from, DateTime? to,
      void Function(DateTime? f, DateTime? t) onChanged) {
    return [
      _chip(
        label: from == null ? 'From date' : 'From ${dayStr(from)}',
        active: from != null,
        onTap: () async {
          final d = await _pickDate(context, from);
          if (d != null) onChanged(d, to);
        },
        onClear: () => onChanged(null, to),
      ),
      const SizedBox(width: 8),
      _chip(
        label: to == null ? 'To date' : 'To ${dayStr(to)}',
        active: to != null,
        onTap: () async {
          final d = await _pickDate(context, to);
          if (d != null) onChanged(from, d);
        },
        onClear: () => onChanged(from, null),
      ),
    ];
  }

  /// Autocomplete text field with suggestions; plain free text when there are none.
  Widget _autoField({
    required String label,
    required TextEditingController controller,
    required List<String> options,
    TextCapitalization caps = TextCapitalization.words,
    TextInputType? keyboard,
    bool headed = false,
    ValueChanged<String>? onSelected,
    ValueChanged<String>? onChanged,
  }) {
    // `headed`: a static _lbl heading sits above this field, so the inner label becomes a plain
    // placeholder (no second label inside the border).
    final deco = headed
        ? InputDecoration(hintText: tr(_hintFor(label, options.isEmpty ? 'Type' : 'Type or select')))
        : InputDecoration(labelText: tr(label));
    if (options.isEmpty) {
      return TextField(
          controller: controller,
          textCapitalization: caps,
          keyboardType: keyboard,
          onChanged: onChanged,
          decoration: deco);
    }
    return Autocomplete<String>(
      optionsViewOpenDirection: OptionsViewOpenDirection.mostSpace,
      optionsBuilder: (v) {
        final q = v.text.trim().toLowerCase();
        if (q.isEmpty) return options.take(8);
        return options.where((o) => o.toLowerCase().contains(q)).take(8);
      },
      initialValue: TextEditingValue(text: controller.text),
      onSelected: (v) {
        controller.text = v;
        onSelected?.call(v);
        onChanged?.call(v);
      },
      fieldViewBuilder: (_, c, focus, onSubmit) {
        if (c.text != controller.text) {
          c.value = TextEditingValue(
              text: controller.text,
              selection: TextSelection.collapsed(offset: controller.text.length));
        }
        return TextField(
          controller: c,
          focusNode: focus,
          textCapitalization: caps,
          keyboardType: keyboard,
          onChanged: (v) {
            controller.text = v;
            onChanged?.call(v);
          },
          decoration: deco,
        );
      },
    );
  }

  Widget _dropField<T>({
    required String label,
    required T? value,
    required List<T> options,
    required String Function(T) text,
    required ValueChanged<T?> onChanged,
    bool headed = false,
    String? noneLabel,
  }) {
    final v = options.contains(value) ? value : null;
    return DropdownButtonFormField<T>(
      // Keyed by value so a programmatic change (auto-fill) re-seeds the field.
      key: ValueKey('$label|$v'),
      initialValue: v,
      isExpanded: true,
      decoration: headed
          ? InputDecoration(hintText: tr(_hintFor(label, 'Select')))
          : InputDecoration(labelText: tr(label)),
      items: [
        if (noneLabel != null) DropdownMenuItem<T>(value: null, child: Text(noneLabel)),
        for (final o in options) DropdownMenuItem(value: o, child: Text(text(o))),
      ],
      onChanged: onChanged,
    );
  }

  /// Options for a master-backed dropdown, keeping a saved value that is no longer in the master
  /// (an edit must never silently blank it).
  List<String> _withCurrent(List<String> options, String current) {
    final c = current.trim();
    if (c.isEmpty || options.contains(c)) return options;
    return [...options, c];
  }

  /// Unit dropdown over Unit Master only (no fallback list). Optional, like web ("—").
  Widget _unitField(TextEditingController unit, StateSetter setS,
      {VoidCallback? onChanged, bool headed = true}) {
    return _dropField<String>(
      headed: headed,
      label: 'Unit',
      value: unit.text.trim().isEmpty ? null : unit.text.trim(),
      options: _withCurrent(_units, unit.text),
      text: (u) => u,
      noneLabel: '—',
      onChanged: (v) => setS(() {
        unit.text = v ?? '';
        onChanged?.call();
      }),
    );
  }

  /// Location / Section picker: Location Master dropdown (web `select`); free text only when the
  /// tenant has no Location Master access/entries, so the dialog is never unusable.
  Widget _locField(String label, TextEditingController c, StateSetter setS,
      {List<String>? options, VoidCallback? onChanged}) {
    final opts = options ?? _locations;
    if (opts.isEmpty) {
      return TextField(
          controller: c,
          textCapitalization: TextCapitalization.words,
          onChanged: (_) => onChanged?.call(),
          decoration: InputDecoration(hintText: tr(_hintFor(label, 'Type'))));
    }
    return _dropField<String>(
      headed: true,
      label: label,
      value: c.text.trim().isEmpty ? null : c.text.trim(),
      options: _withCurrent(opts, c.text),
      text: (l) => l,
      onChanged: (v) => setS(() {
        c.text = v ?? '';
        onChanged?.call();
      }),
    );
  }

  Widget _gstField(double value, ValueChanged<double> onChanged) => _dropField<double>(
        headed: true,
        label: 'GST',
        value: kGstSlabs.contains(value) ? value : 0.0,
        options: kGstSlabs,
        text: (g) => '${numQty(g)}%',
        onChanged: (v) => onChanged(v ?? 0),
      );

  Widget _dateBox(String text, VoidCallback onTap) => GestureDetector(
        onTap: onTap,
        child: Container(
          width: double.infinity,
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 15),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: AppColors.line),
          ),
          child: Text(text, style: const TextStyle(fontSize: 14)),
        ),
      );

  Widget _readOnlyBox(String text) => Container(
        width: double.infinity,
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 15),
        decoration: BoxDecoration(
          color: AppColors.canvas,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppColors.line),
        ),
        child: Text(text, style: const TextStyle(fontSize: 14, color: AppColors.slate)),
      );

  /// Placeholder for a field whose heading is a static [_lbl]: "Select unit", "Type item name".
  String _hintFor(String label, String verb) {
    final l = label.replaceAll('*', '').trim().toLowerCase();
    return l.isEmpty ? verb : '$verb $l';
  }

  Widget _lbl(String t, {bool req = false}) {
    final starred = req || t.trimRight().endsWith('*');
    return Padding(
      padding: const EdgeInsets.only(bottom: 5, top: 14),
      child: RichText(
        text: TextSpan(
          text: t.replaceAll('*', '').trim(),
          style: const TextStyle(
              fontSize: 11.5,
              fontWeight: FontWeight.w800,
              letterSpacing: 0.4,
              color: AppColors.slate),
          children: starred
              ? const [TextSpan(text: ' *', style: TextStyle(color: AppColors.primaryDeep))]
              : null,
        ),
      ),
    );
  }

  /// Heading + field, for use inside an Expanded in a Row.
  Widget _col(String label, Widget field, {bool req = false}) => Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [_lbl(label, req: req), field]);

  Widget _kv(String k, String v, {bool bold = false}) => Padding(
        padding: const EdgeInsets.only(bottom: 6),
        child: Row(
          children: [
            Expanded(
                child: Text(k, style: const TextStyle(fontSize: 13, color: AppColors.muted))),
            Flexible(
              child: Text(v,
                  textAlign: TextAlign.right,
                  style: TextStyle(
                      fontSize: 13.5, fontWeight: bold ? FontWeight.w900 : FontWeight.w700)),
            ),
          ],
        ),
      );

  Widget _statusChip(String? status) {
    final label = kStockStatusLabel[status];
    if (label == null) return const SizedBox.shrink();
    final color = switch (status) {
      'critical' => AppColors.error,
      'low' => AppColors.warningDark,
      _ => AppColors.success,
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.1),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(label,
          style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: color)),
    );
  }

  Widget _totalsCard(List<(String, String)> lines) => Container(
        margin: const EdgeInsets.only(top: 4),
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: AppColors.line),
        ),
        child: Column(children: [
          for (var i = 0; i < lines.length; i++)
            _kv(lines[i].$1, lines[i].$2, bold: i == lines.length - 1),
        ]),
      );

  /// One filter group: "All" + each distinct value with live counts.
  FilterGroup _group({
    required String id,
    required String title,
    required IconData icon,
    required List<String> values,
    required String selected,
    required ValueChanged<String> onSelect,
    required int Function(String v) count,
    String Function(String v)? label,
  }) {
    return FilterGroup(
      id: id,
      title: title,
      icon: icon,
      selected: {selected},
      onSelect: (v) => setState(() => onSelect(v)),
      onClear: () => setState(() => onSelect('')),
      options: [
        FilterPillItem(value: '', label: 'All', count: count('')),
        for (final v in values)
          FilterPillItem(value: v, label: label?.call(v) ?? v, count: count(v)),
      ],
    );
  }

  List<String> _distinct(Iterable<Object?> values) {
    final out = <String>{};
    for (final v in values) {
      if (v == null) continue;
      final s = v is num ? numQty(v.toDouble()) : v.toString().trim();
      if (s.isNotEmpty) out.add(s);
    }
    final l = out.toList();
    final allNum = l.every((e) => double.tryParse(e) != null);
    l.sort(allNum ? (a, b) => double.parse(a).compareTo(double.parse(b)) : null);
    return l;
  }

  bool _gstEq(Object? rowGst, String filter) =>
      filter.isEmpty || (rowGst != null && toDouble(rowGst) == double.tryParse(filter));

  // ══ Scaffold ═════════════════════════════════════════════════
  @override
  Widget build(BuildContext context) {
    final tabs = _tabs;
    return Scaffold(
      backgroundColor: const Color(0xFFF8F9FA),
      appBar: AppBar(
        title: const Text('Inventory'),
        bottom: tabs == null
            ? null
            : TabBar(
                controller: tabs,
                isScrollable: _transferOn,
                tabAlignment: _transferOn ? TabAlignment.start : null,
                tabs: [
                  Tab(text: tr('Purchase')),
                  Tab(text: tr('Store')),
                  Tab(text: tr('Activity')),
                  Tab(text: tr('Reports')),
                  if (_transferOn) Tab(text: tr('Allocation')),
                ]),
        actions: [
          // Web Inventory.jsx: the "Spoilage Report" tab exists only with the real ledger module.
          if (canOpen(ref, '/inventory/spoilage-report'))
            IconButton(
                tooltip: tr('Spoilage Report'),
                icon: const Icon(Icons.warning_amber_rounded),
                onPressed: () => context.push('/inventory/spoilage-report')),
          if (_canWrite)
            IconButton(
                tooltip: tr('New receipt note'),
                icon: const Icon(Icons.add_rounded),
                onPressed: () => _receiptEditor(null)),
        ],
      ),
      body: _loading
          ? const ListSkeleton()
          : _error != null
              ? ErrorState(message: _error!, onRefresh: _reloadAll)
              : tabs == null
                  ? _purchasesTab()
                  : TabBarView(
                      controller: tabs,
                      // Builder: a tab's filtering runs only while that tab is on screen.
                      children: [
                        Builder(builder: (_) => _purchasesTab()),
                        Builder(builder: (_) => _storeTab()),
                        Builder(builder: (_) => _activityTab()),
                        Builder(builder: (_) => _ledgerTab()),
                        if (_transferOn) KeepAlivePage(child: TransferRequests(onStockMoved: _refreshAfterTransfer)),
                      ],
                    ),
    );
  }

  // ══ Purchase tab (web ReceiptNoteEntry) ═════════════════════
  double _receiptTotal(Map<String, dynamic> r) {
    if (r['grandTotal'] != null) return toDouble(r['grandTotal']);
    double sum = 0;
    final items = r['items'];
    if (items is List) {
      for (final e in items) {
        if (e is! Map) continue;
        sum += receiptLine(toDouble(e['quantity']), toDouble(e['rate']), toDouble(e['discount']),
                toDouble(e['gstRate']), r['interstate'] == true)
            .total;
      }
    }
    return round2(sum);
  }

  bool _cancelled(Map<String, dynamic> r) => (r['status'] ?? '').toString() == 'cancelled';

  List<Map<String, dynamic>> get _receiptRows => _rParty.isEmpty
      ? _receipts
      : _receipts.where((r) => (r['partyName'] ?? '').toString() == _rParty).toList();

  void _exportReceipts() {
    final rows = _receiptRows;
    final total = rows.fold<double>(0, (s, r) => s + toDouble(r['grandTotal']));
    shareCsv(
      context,
      'receipt-notes${_rFrom == null ? '' : '-${dayStr(_rFrom!)}'}${_rTo == null ? '' : '-to-${dayStr(_rTo!)}'}.csv',
      buildCsv(
        ['Entry Date', 'Particulars', 'Voucher Number', 'Amount'],
        [
          for (final r in rows)
            [
              _entryDate(r['createdAt']),
              (r['partyName'] ?? '').toString(),
              (r['voucherNumber'] ?? '').toString(),
              toDouble(r['grandTotal']).toStringAsFixed(2),
            ]
        ],
        totals: ['', '', 'TOTAL', total.toStringAsFixed(2)],
      ),
    );
  }

  Widget _purchasesTab() {
    final rows = _receiptRows;
    final total = rows.fold<double>(0, (s, r) => s + toDouble(r['grandTotal']));
    final partyOptions = _distinct(_receipts.map((r) => r['partyName']));
    return AdaptiveColumn(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
          child: TextField(
            controller: _rSearch,
            textInputAction: TextInputAction.search,
            onSubmitted: (_) => _load(),
            decoration: InputDecoration(
              hintText: tr('Party name, voucher no., supplier invoice no…'),
              prefixIcon: const Icon(Icons.search_rounded, color: AppColors.muted),
              suffixIcon: _rSearch.text.isNotEmpty
                  ? IconButton(
                      icon: const Icon(Icons.clear_rounded, size: 18),
                      onPressed: () {
                        _rSearch.clear();
                        _load();
                      },
                    )
                  : IconButton(
                      icon: const Icon(Icons.tune_rounded, size: 18),
                      tooltip: tr('Search'),
                      onPressed: _load,
                    ),
              filled: true,
              fillColor: Colors.white,
              contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
              border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(24),
                  borderSide: const BorderSide(color: AppColors.line)),
              enabledBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(24),
                  borderSide: const BorderSide(color: AppColors.line)),
            ),
          ),
        ),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 2),
          child: Row(
            children: [
              ..._rangeChips(_rFrom, _rTo, (f, t) {
                setState(() {
                  _rFrom = f;
                  _rTo = t;
                });
                _load();
              }),
              const SizedBox(width: 8),
              if (partyOptions.isNotEmpty)
                PopupMenuButton<String>(
                  tooltip: tr('Party name'),
                  onSelected: (v) => setState(() => _rParty = v),
                  itemBuilder: (_) => [
                    const PopupMenuItem(value: '', child: Text('All Parties')),
                    for (final p in partyOptions) PopupMenuItem(value: p, child: Text(p)),
                  ],
                  child: IgnorePointer(
                    child: _chip(
                      icon: Icons.storefront_rounded,
                      label: _rParty.isEmpty ? 'All Parties' : _rParty,
                      active: _rParty.isNotEmpty,
                      onTap: () {},
                    ),
                  ),
                ),
              if (_rParty.isNotEmpty)
                IconButton(
                    visualDensity: VisualDensity.compact,
                    tooltip: tr('Clear party'),
                    onPressed: () => setState(() => _rParty = ''),
                    icon: const Icon(Icons.clear_rounded, size: 18)),
              const SizedBox(width: 8),
              _chip(
                  icon: Icons.download_rounded,
                  label: 'Export',
                  active: false,
                  onTap: rows.isEmpty ? () {} : _exportReceipts),
            ],
          ),
        ),
        // Web summary cards: TOTAL INVOICED VALUE + ACTIVE INVOICES (same filtered rows).
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 2),
          child: Row(children: [
            Expanded(child: _statCard('TOTAL INVOICED VALUE', inr(total))),
            const SizedBox(width: 10),
            Expanded(child: _statCard('INVOICES', '${rows.length} Vouchers')),
          ]),
        ),
        Expanded(
          child: rows.isEmpty
              ? EmptyState(
                  icon: Icons.shopping_cart_rounded,
                  title: 'No receipt notes',
                  subtitle: _canWrite
                      ? 'Tap + to record a supplier invoice.'
                      : 'No receipt notes found for the selected period.',
                  actionLabel: _canWrite ? 'New receipt' : null,
                  onAction: _canWrite ? () => _receiptEditor(null) : null,
                )
              : RefreshIndicator(
                  onRefresh: _reloadAll,
                  child: ListView.separated(
                    padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
                    itemCount: rows.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 10),
                    itemBuilder: (_, i) => _receiptCard(rows[i]),
                  ),
                ),
        ),
      ],
    );
  }

  Widget _statCard(String label, String value) => Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: AppColors.line),
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(label,
              style: const TextStyle(
                  fontSize: 10.5,
                  fontWeight: FontWeight.w800,
                  color: AppColors.muted,
                  letterSpacing: 0.4)),
          const SizedBox(height: 4),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(value, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w900)),
          ),
        ]),
      );

  Widget _receiptCard(Map<String, dynamic> r) {
    final items = r['items'];
    final count = items is List ? items.length : 0;
    final cancelled = _cancelled(r);
    final inv = (r['supplierInvoiceNumber'] ?? '').toString();
    return Card(
      child: ListTile(
        title: Row(children: [
          Flexible(
            child: Text((r['voucherNumber'] ?? '—').toString(),
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                    fontWeight: FontWeight.w700,
                    color: cancelled ? AppColors.error : null,
                    decoration: cancelled ? TextDecoration.lineThrough : null)),
          ),
          if (cancelled) ...[
            const SizedBox(width: 6),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
              decoration: BoxDecoration(
                  color: AppColors.error, borderRadius: BorderRadius.circular(6)),
              child: const Text('CANCELLED',
                  style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.w800, color: Colors.white)),
            ),
          ],
        ]),
        subtitle: Text(
            [
              (r['partyName'] ?? '').toString(),
              if (inv.isNotEmpty) 'Supplier Inv: $inv',
              '$count item${count == 1 ? '' : 's'}',
              _entryDate(r['createdAt']),
            ].where((e) => e.isNotEmpty).join(' • '),
            style: AppText.caption),
        trailing: Text(inr(_receiptTotal(r)),
            style: const TextStyle(fontWeight: FontWeight.w800, color: Color(0xFF0F766E))),
        onTap: () => _receiptDetail(r),
      ),
    );
  }

  Widget _outlineAction(String label, IconData icon, Color color, VoidCallback onTap) => InkWell(
        borderRadius: BorderRadius.circular(10),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          decoration: BoxDecoration(
            border: Border.all(color: color == AppColors.ink ? AppColors.line : color),
            borderRadius: BorderRadius.circular(10),
          ),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            Icon(icon, size: 16, color: color),
            const SizedBox(width: 6),
            Text(label,
                style: TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: color)),
          ]),
        ),
      );

  /// Web ReceiptNoteDialog "view" mode: header, items with GST split, totals, cancel + edit log.
  void _receiptDetail(Map<String, dynamic> r) {
    final items = r['items'] is List ? List<Map>.from(r['items'] as List) : const <Map>[];
    final interstate = r['interstate'] == true;
    final cancelled = _cancelled(r);
    final log = r['editLog'] is List ? List<Map>.from(r['editLog'] as List) : const <Map>[];
    String s(String k) => (r[k] ?? '').toString().trim();
    showAppSheet(
      context: context,
      builder: (ctx) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.85,
        minChildSize: 0.5,
        maxChildSize: 0.95,
        builder: (_, ctrl) => SingleChildScrollView(
          controller: ctrl,
          padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('Voucher ${s('voucherNumber').isEmpty ? '—' : s('voucherNumber')}',
                  style: AppText.h2, textAlign: TextAlign.center),
              Text('${s('partyName')} • ${_entryDate(r['createdAt'])}',
                  style: AppText.caption, textAlign: TextAlign.center),
              if (_canWrite && !cancelled) ...[
                const SizedBox(height: 10),
                Wrap(alignment: WrapAlignment.center, spacing: 8, runSpacing: 8, children: [
                  _outlineAction('Edit', Icons.edit_outlined, AppColors.ink, () {
                    Navigator.of(ctx).pop();
                    _receiptEditor(r);
                  }),
                  _outlineAction('Cancel voucher', Icons.cancel_outlined, AppColors.error, () {
                    Navigator.of(ctx).pop();
                    _cancelReceiptNote(r);
                  }),
                ]),
              ],
              if (cancelled)
                Container(
                  margin: const EdgeInsets.only(top: 12),
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: AppColors.errorSoft,
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Text(
                      'Cancelled${s('cancelledBy').isEmpty ? '' : ' by ${s('cancelledBy')}'}'
                      '${r['cancelledAt'] == null ? '' : ' on ${fmtDateTime(r['cancelledAt'])}'}',
                      textAlign: TextAlign.center,
                      style: const TextStyle(
                          fontWeight: FontWeight.w800, color: AppColors.errorDark)),
                ),
              const SizedBox(height: 12),
              _kv('Supplier invoice no', s('supplierInvoiceNumber').isEmpty ? '—' : s('supplierInvoiceNumber')),
              _kv('Invoice date', r['invoiceDate'] == null ? '—' : _entryDate(r['invoiceDate'])),
              _kv('Party name', s('partyName').isEmpty ? '—' : s('partyName')),
              _kv('GST number', s('gstNumber').isEmpty ? '—' : s('gstNumber')),
              if (s('contactNumber').isNotEmpty) _kv('Contact number', s('contactNumber')),
              if (s('address').isNotEmpty) _kv('Address', s('address')),
              if (s('state').isNotEmpty || s('stateCode').isNotEmpty)
                _kv('State', [s('state'), if (s('stateCode').isNotEmpty) '(${s('stateCode')})'].join(' ').trim()),
              if (s('pincode').isNotEmpty) _kv('PIN code', s('pincode')),
              _kv('Supply', interstate ? 'Interstate (IGST)' : 'Intrastate (CGST + SGST)'),
              const Divider(height: 24),
              const Text('ITEMS', style: AppText.label),
              const SizedBox(height: 8),
              for (final e in items) _receiptItemView(e, interstate),
              _totalsCard([
                ('Subtotal', inr(toDouble(r['subTotal']))),
                if (toDouble(r['totalDiscount']) > 0) ('Discount', inr(toDouble(r['totalDiscount']))),
                if (interstate)
                  ('IGST', inr(toDouble(r['totalIgst'])))
                else ...[
                  ('CGST', inr(toDouble(r['totalCgst']))),
                  ('SGST', inr(toDouble(r['totalSgst']))),
                ],
                ('Grand total', inr(_receiptTotal(r))),
              ]),
              if (log.isNotEmpty) ...[
                const SizedBox(height: 16),
                const Text('EDIT LOG', style: AppText.label),
                const SizedBox(height: 6),
                for (final l in log)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 4),
                    child: Text(
                        '${fmtDateTime(l['at'])} — ${(l['summary'] ?? '').toString()}'
                        '${(l['by'] ?? '').toString().isEmpty ? '' : ' by ${l['by']}'}',
                        style: AppText.caption),
                  ),
              ],
              if (_canWrite && _ledgerOn && !cancelled) ...[
                const SizedBox(height: 16),
                Row(children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () {
                        Navigator.of(ctx).pop();
                        _transferDialog();
                      },
                      icon: const Icon(Icons.swap_horiz_rounded, size: 18),
                      label: const Text('Transfer',
                          maxLines: 1, softWrap: false, overflow: TextOverflow.ellipsis),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () {
                        Navigator.of(ctx).pop();
                        _allotDialog();
                      },
                      icon: const Icon(Icons.outbox_rounded, size: 18),
                      label: const Text('Allot',
                          maxLines: 1, softWrap: false, overflow: TextOverflow.ellipsis),
                    ),
                  ),
                ]),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Widget _receiptItemView(Map e, bool interstate) {
    final line = receiptLine(toDouble(e['quantity']), toDouble(e['rate']), toDouble(e['discount']),
        toDouble(e['gstRate']), interstate);
    final total = e['totalAmount'] != null ? toDouble(e['totalAmount']) : line.total;
    final meta = [
      (e['category'] ?? '').toString(),
      (e['location'] ?? '').toString(),
    ].where((x) => x.trim().isNotEmpty).join(' • ');
    final gst = interstate
        ? 'IGST ${inr(e['igst'] != null ? toDouble(e['igst']) : line.igst)}'
        : 'CGST ${inr(e['cgst'] != null ? toDouble(e['cgst']) : line.cgst)} + SGST ${inr(e['sgst'] != null ? toDouble(e['sgst']) : line.sgst)}';
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppColors.line),
      ),
      child: Row(children: [
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text((e['itemName'] ?? '—').toString(),
                style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5)),
            if (meta.isNotEmpty) Text(meta, style: AppText.caption),
            Text(
                '${numQty(toDouble(e['quantity']))} ${(e['unit'] ?? '').toString()} × ${inr(toDouble(e['rate']))}'
                '${toDouble(e['discount']) > 0 ? ' − ${inr(toDouble(e['discount']))}' : ''}'
                ' • GST ${numQty(toDouble(e['gstRate']))}%',
                style: AppText.caption),
            Text(gst, style: AppText.caption),
          ]),
        ),
        Text(inr(total), style: const TextStyle(fontWeight: FontWeight.w800)),
      ]),
    );
  }

  /// Cancel a receipt note voucher (web ReceiptNoteEntry `Cancel Voucher`).
  Future<void> _cancelReceiptNote(Map<String, dynamic> r) async {
    final id = (r['_id'] ?? r['id'] ?? '').toString();
    if (id.isEmpty) return;
    final ok = await confirmDialog(context,
        title: 'Cancel voucher?',
        message: 'Cancel Voucher #${r['voucherNumber'] ?? 'record'}? This cannot be undone.',
        confirmLabel: 'Cancel voucher',
        danger: true);
    if (!ok || !mounted) return;
    try {
      await ref.read(restaurantRepoProvider).cancelReceiptNote(id);
      _load();
      if (mounted) showAppSnack(context, 'Receipt Note cancelled');
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  // ══ Receipt editor (multi-item, web ReceiptNoteDialog parity) ══
  void _receiptEditor(Map<String, dynamic>? existing) {
    final id = existing == null ? null : (existing['_id'] ?? existing['id'] ?? '').toString();
    String ex(String k) => (existing?[k] ?? '').toString();
    final party = TextEditingController(text: ex('partyName'));
    final invNo = TextEditingController(text: ex('supplierInvoiceNumber'));
    final gstin = TextEditingController(text: ex('gstNumber'));
    final address = TextEditingController(text: ex('address'));
    final state = TextEditingController(text: ex('state'));
    final stateCode = TextEditingController(text: ex('stateCode'));
    final pincode = TextEditingController(text: ex('pincode'));
    final contact = TextEditingController(text: ex('contactNumber'));
    var interstate = existing?['interstate'] == true;
    // Web: default Interstate by comparing the supplier GSTIN state code with this company's
    // own state code (printConfig.stateCode); the user can still flip the switch afterwards.
    final ownStateCode =
        (ref.read(currentUserProvider)?.printConfig['stateCode'] ?? '').toString().trim();
    DateTime? invDate = DateTime.tryParse(ex('invoiceDate'))?.toLocal();

    // Web locationOptions: Location Master for Portion Control tenants, else DUMMY_LOCATIONS.
    final locationOptions = _portionOn ? _locations : kReceiptFallbackLocations;
    final stockNames = _portionOn ? [for (final s in _stockItems) (s['name']).toString()] : <String>[];
    final partyNames = [for (final p in _parties) (p['partyName']).toString()];

    Map<String, dynamic>? findParty(String field, String value) {
      final needle = value.trim().toLowerCase();
      if (needle.isEmpty) return null;
      for (final p in _parties) {
        if ((p[field] ?? '').toString().trim().toLowerCase() == needle) return p;
      }
      return null;
    }

    void applyParty(Map<String, dynamic> m) {
      party.text = (m['partyName'] ?? '').toString();
      gstin.text = (m['gstNumber'] ?? '').toString();
      address.text = (m['address'] ?? '').toString();
      state.text = (m['state'] ?? '').toString();
      stateCode.text = (m['stateCode'] ?? '').toString();
      pincode.text = (m['pincode'] ?? '').toString();
      contact.text = (m['contactNumber'] ?? '').toString();
    }

    void onGstin() {
      final g = gstin.text.trim().toUpperCase();
      if (!isValidGstin(g)) return;
      if (ownStateCode.isNotEmpty) interstate = g.substring(0, 2) != ownStateCode.padLeft(2, '0');
      final m = findParty('gstNumber', g);
      if (m != null && party.text.trim().isEmpty) applyParty(m);
    }

    // Web handleGstinAutoFill: a typed GSTIN fills party name and address from the GST lookup.
    var gstFetched = ex('gstNumber').trim().toUpperCase();
    Future<void> gstLookupFill(BuildContext sheet, StateSetter setS) async {
      final g = gstin.text.trim().toUpperCase();
      if (!isValidGstin(g) || g == gstFetched) return;
      gstFetched = g;
      final found = await lookupGstin(ref.read(restaurantRepoProvider), g);
      if (found.isEmpty || !sheet.mounted) return;
      setS(() {
        party.text = found['company'] ?? party.text;
        address.text = found['address'] ?? address.text;
        state.text = found['state'] ?? state.text;
        stateCode.text = found['stateCode'] ?? stateCode.text;
        pincode.text = found['pincode'] ?? pincode.text;
      });
    }

    final rows = <Map<String, TextEditingController>>[];
    void addRow(Map? e) {
      rows.add({
        'name': TextEditingController(text: (e?['itemName'] ?? '').toString()),
        'category': TextEditingController(text: (e?['category'] ?? '').toString()),
        'location': TextEditingController(text: (e?['location'] ?? '').toString()),
        'unit': TextEditingController(text: (e?['unit'] ?? '').toString()),
        'qty': TextEditingController(text: e == null ? '' : numQty(toDouble(e['quantity']))),
        'rate': TextEditingController(text: e == null ? '' : numQty(toDouble(e['rate']))),
        'discount': TextEditingController(
            text: e == null || toDouble(e['discount']) == 0 ? '' : numQty(toDouble(e['discount']))),
        // Web emptyItem(): a new row starts at 5% GST.
        'gst': TextEditingController(text: e == null ? '5' : numQty(toDouble(e['gstRate']))),
      });
    }

    final exItems = existing?['items'] is List ? existing!['items'] as List : const [];
    if (exItems.isEmpty) {
      addRow(null);
    } else {
      for (final e in exItems) {
        addRow(e is Map ? e : null);
      }
    }
    bool busy = false;

    showAppSheet(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) {
          double num(TextEditingController c) => double.tryParse(c.text.trim()) ?? 0;
          final lines = [
            for (final r in rows)
              receiptLine(num(r['qty']!), num(r['rate']!), num(r['discount']!), num(r['gst']!),
                  interstate)
          ];
          final sub = round2(lines.fold<double>(0, (s, l) => s + l.amount));
          final cgst = round2(lines.fold<double>(0, (s, l) => s + l.cgst));
          final sgst = round2(lines.fold<double>(0, (s, l) => s + l.sgst));
          final igst = round2(lines.fold<double>(0, (s, l) => s + l.igst));
          final grand = round2(lines.fold<double>(0, (s, l) => s + l.total));

          Future<void> save() async {
            if (party.text.trim().isEmpty) {
              showAppSnack(ctx, 'Party name is required', error: true);
              return;
            }
            if (gstin.text.trim().isNotEmpty && !isValidGstin(gstin.text.trim())) {
              showAppSnack(ctx, 'GSTIN looks invalid (15 characters).', error: true);
              return;
            }
            final items = <Map<String, dynamic>>[];
            for (final r in rows) {
              final name = r['name']!.text.trim();
              final q = double.tryParse(r['qty']!.text.trim()) ?? -1;
              final rate = double.tryParse(r['rate']!.text.trim()) ?? 0;
              if (name.isEmpty || q <= 0 || rate < 0) {
                showAppSnack(ctx, 'Each item needs a name, quantity over 0 and a rate of 0 or more.',
                    error: true);
                return;
              }
              items.add({
                'itemName': name,
                'category': r['category']!.text.trim(),
                'location': r['location']!.text.trim(),
                'unit': r['unit']!.text.trim(),
                'quantity': q,
                'rate': rate,
                'discount': double.tryParse(r['discount']!.text.trim()) ?? 0,
                'gstRate': double.tryParse(r['gst']!.text.trim()) ?? 0,
              });
            }
            setS(() => busy = true);
            try {
              // Same payload as web handleSubmit — every header field sent (empty clears it).
              await ref.read(restaurantRepoProvider).saveReceiptNote(
                id: id,
                body: {
                  'supplierInvoiceNumber': invNo.text.trim(),
                  if (invDate != null) 'invoiceDate': dayStr(invDate!),
                  'partyName': party.text.trim(),
                  'gstNumber': gstin.text.trim().toUpperCase(),
                  'address': address.text.trim(),
                  'state': state.text.trim(),
                  'stateCode': stateCode.text.trim(),
                  'pincode': pincode.text.trim(),
                  'contactNumber': contact.text.trim(),
                  'interstate': interstate,
                  'items': items,
                },
              );
              if (ctx.mounted) Navigator.of(ctx).pop();
              if (mounted) {
                showAppSnack(context, id == null ? 'Receipt Note saved' : 'Receipt Note updated');
                _load();
                _loadMasters();
              }
            } catch (e) {
              if (ctx.mounted) {
                setS(() => busy = false);
                showAppSnack(ctx, errorMessage(e), error: true);
              }
            }
          }

          Widget numField(TextEditingController c, String label, {String? prefix}) => TextField(
              controller: c,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              onChanged: (_) => setS(() {}),
              decoration: InputDecoration(labelText: tr(label), prefixText: prefix));

          return Padding(
            padding: EdgeInsets.only(
                left: 20, right: 20, top: 8, bottom: MediaQuery.of(ctx).viewInsets.bottom + 24),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(id == null ? 'Add Receipt Note' : 'Edit Receipt Note',
                      style: AppText.h2, textAlign: TextAlign.center),
                  Text(
                      id == null
                          ? 'Record a new supplier invoice'
                          : 'Voucher ${ex('voucherNumber')}',
                      style: AppText.caption,
                      textAlign: TextAlign.center),
                  Row(children: [
                    Expanded(
                        child: _col(
                            'Supplier invoice no',
                            TextField(
                                controller: invNo,
                                decoration: InputDecoration(hintText: tr('e.g. INV-2041'))))),
                    const SizedBox(width: 10),
                    Expanded(
                        child: _col(
                            'Invoice date',
                            _dateBox(invDate == null ? 'Pick date' : dayStr(invDate!), () async {
                              final d = await _pickDate(ctx, invDate ?? DateTime.now());
                              if (d != null) setS(() => invDate = d);
                            }))),
                  ]),
                  _lbl('Party name *', req: true),
                  _autoField(
                      headed: true,
                      label: 'Party name',
                      controller: party,
                      options: partyNames,
                      onSelected: (v) {
                        final m = findParty('partyName', v);
                        if (m != null) {
                          setS(() {
                            applyParty(m);
                            onGstin();
                          });
                        }
                      }),
                  _lbl('GST number'),
                  TextField(
                    controller: gstin,
                    textCapitalization: TextCapitalization.characters,
                    maxLength: 15,
                    onChanged: (_) {
                      setS(onGstin);
                      gstLookupFill(ctx, setS);
                    },
                    decoration: InputDecoration(
                      hintText: tr('15-character GSTIN (optional)'),
                      counterText: '',
                      suffixIcon: gstin.text.trim().isEmpty
                          ? null
                          : Icon(
                              isValidGstin(gstin.text)
                                  ? Icons.check_circle_rounded
                                  : Icons.error_outline_rounded,
                              color: isValidGstin(gstin.text) ? AppColors.success : AppColors.error),
                    ),
                  ),
                  Row(children: [
                    Expanded(
                        child: _col(
                            'State',
                            TextField(
                                controller: state,
                                textCapitalization: TextCapitalization.words,
                                decoration: InputDecoration(hintText: tr('e.g. West Bengal'))))),
                    const SizedBox(width: 8),
                    SizedBox(
                        width: 84,
                        child: _col(
                            'State code',
                            TextField(
                                controller: stateCode,
                                keyboardType: TextInputType.number,
                                maxLength: 2,
                                decoration:
                                    const InputDecoration(counterText: '', hintText: '19')))),
                  ]),
                  Row(children: [
                    Expanded(
                        child: _col(
                            'PIN code',
                            TextField(
                                controller: pincode,
                                keyboardType: TextInputType.number,
                                maxLength: 6,
                                decoration: InputDecoration(
                                    hintText: tr('e.g. 700001'), counterText: '')))),
                    const SizedBox(width: 8),
                    Expanded(
                        child: _col(
                            'Contact number',
                            TextField(
                                controller: contact,
                                keyboardType: TextInputType.phone,
                                maxLength: 15,
                                // Web: a known supplier's contact number fills the rest.
                                onChanged: (v) {
                                  final m = findParty('contactNumber', v);
                                  if (m != null && party.text.trim().isEmpty) setS(() => applyParty(m));
                                },
                                decoration: const InputDecoration(
                                    hintText: '+91 98765 43210', counterText: '')))),
                  ]),
                  _lbl('Address'),
                  TextField(
                      controller: address,
                      maxLines: 2,
                      decoration: InputDecoration(hintText: tr('Street, area…'))),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    value: interstate,
                    onChanged: (v) => setS(() => interstate = v),
                    title: const Text('Interstate Supplier (IGST)'),
                    subtitle: Text(interstate ? 'IGST applies' : 'CGST + SGST applies',
                        style: AppText.caption),
                  ),
                  _lbl('Items *', req: true),
                  for (var i = 0; i < rows.length; i++)
                    Container(
                      margin: const EdgeInsets.only(bottom: 10),
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: AppColors.line),
                      ),
                      child: Column(children: [
                        Row(children: [
                          Text('Row ${i + 1}',
                              style: const TextStyle(
                                  fontSize: 12, fontWeight: FontWeight.w800, color: AppColors.muted)),
                          const Spacer(),
                          if (rows.length > 1)
                            GestureDetector(
                              onTap: () => setS(() => rows.removeAt(i)),
                              child: const Row(mainAxisSize: MainAxisSize.min, children: [
                                Icon(Icons.delete_outline_rounded,
                                    size: 16, color: AppColors.errorDark),
                                Text('Remove',
                                    style: TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w700,
                                        color: AppColors.errorDark)),
                              ]),
                            ),
                        ]),
                        const SizedBox(height: 8),
                        _autoField(
                            label: 'Item name *',
                            controller: rows[i]['name']!,
                            options: stockNames,
                            // Web applyStockItemMatch: picking a Stock Item Master entry fills
                            // Category + Unit (still editable).
                            onSelected: (v) {
                              for (final s in _stockItems) {
                                if ((s['name']).toString() == v) {
                                  setS(() {
                                    final cat = (s['category'] ?? '').toString();
                                    final unit = (s['unit'] ?? '').toString();
                                    if (cat.isNotEmpty) rows[i]['category']!.text = cat;
                                    if (unit.isNotEmpty) rows[i]['unit']!.text = unit;
                                  });
                                  break;
                                }
                              }
                            }),
                        const SizedBox(height: 8),
                        Row(children: [
                          Expanded(
                              child: TextField(
                                  controller: rows[i]['category']!,
                                  decoration: InputDecoration(labelText: tr('Category')))),
                          const SizedBox(width: 8),
                          Expanded(child: _unitField(rows[i]['unit']!, setS, headed: false)),
                        ]),
                        const SizedBox(height: 8),
                        if (locationOptions.isEmpty)
                          TextField(
                              controller: rows[i]['location']!,
                              textCapitalization: TextCapitalization.words,
                              decoration: InputDecoration(
                                  labelText: tr('Location'), hintText: tr('e.g. Main Store')))
                        else
                          _dropField<String>(
                            label: 'Location',
                            value: rows[i]['location']!.text.trim().isEmpty
                                ? null
                                : rows[i]['location']!.text.trim(),
                            options: _withCurrent(locationOptions, rows[i]['location']!.text),
                            text: (l) => l,
                            noneLabel: '—',
                            onChanged: (v) => setS(() => rows[i]['location']!.text = v ?? ''),
                          ),
                        const SizedBox(height: 8),
                        Row(children: [
                          Expanded(child: numField(rows[i]['qty']!, 'Quantity *')),
                          const SizedBox(width: 8),
                          Expanded(child: numField(rows[i]['rate']!, 'Rate', prefix: '₹ ')),
                        ]),
                        const SizedBox(height: 8),
                        Row(children: [
                          Expanded(child: numField(rows[i]['discount']!, 'Discount ₹')),
                          const SizedBox(width: 8),
                          Expanded(
                            child: _dropField<double>(
                              label: 'GST %',
                              value: () {
                                final g = num(rows[i]['gst']!);
                                return kGstSlabs.contains(g) ? g : 0.0;
                              }(),
                              options: kGstSlabs,
                              text: (g) => '${numQty(g)}%',
                              onChanged: (v) => setS(() => rows[i]['gst']!.text = numQty(v ?? 0)),
                            ),
                          ),
                        ]),
                        const SizedBox(height: 8),
                        Wrap(spacing: 6, runSpacing: 6, children: [
                          _miniChip('Amount ${inr(lines[i].amount)}'),
                          if (interstate)
                            _miniChip('IGST ${inr(lines[i].igst)}')
                          else ...[
                            _miniChip('CGST ${inr(lines[i].cgst)}'),
                            _miniChip('SGST ${inr(lines[i].sgst)}'),
                          ],
                          _miniChip('Total ${inr(lines[i].total)}', strong: true),
                        ]),
                      ]),
                    ),
                  OutlinedButton.icon(
                    onPressed: () => setS(() => addRow(null)),
                    icon: const Icon(Icons.add_rounded, size: 18),
                    label: const Text('Add item row'),
                  ),
                  Container(
                    margin: const EdgeInsets.only(top: 12),
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: const Color(0xFFFFF7ED),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: const Color(0xFFFED7AA)),
                    ),
                    child: Column(children: [
                      _kv('Subtotal', inr(sub)),
                      if (interstate)
                        _kv('IGST', inr(igst))
                      else ...[
                        _kv('CGST', inr(cgst)),
                        _kv('SGST', inr(sgst)),
                      ],
                      _kv('Grand total', inr(grand), bold: true),
                    ]),
                  ),
                  const SizedBox(height: 16),
                  FilledButton(
                    onPressed: busy ? null : save,
                    child: Text(busy
                        ? 'Saving…'
                        : (id == null ? 'Save Receipt Note' : 'Update Receipt Note')),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _miniChip(String text, {bool strong = false}) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        decoration: BoxDecoration(
          color: strong ? AppColors.primarySoft : AppColors.canvas,
          borderRadius: BorderRadius.circular(999),
        ),
        child: Text(text,
            style: TextStyle(
                fontSize: 11.5,
                fontWeight: strong ? FontWeight.w800 : FontWeight.w600,
                color: strong ? AppColors.primaryDeep : AppColors.slate)),
      );

  // ══ Store tab (web StoreTabReal) ═════════════════════════════
  bool _stMatches(Map<String, dynamic> s, {String? skip}) {
    final day = rowDay(s['date']);
    if (_sFrom != null && day.compareTo(dayStr(_sFrom!)) < 0) return false;
    if (_sTo != null && day.compareTo(dayStr(_sTo!)) > 0) return false;
    if (skip != 'loc' && _stLoc.isNotEmpty && (s['location'] ?? '').toString() != _stLoc) return false;
    if (skip != 'party' && _stParty.isNotEmpty && (s['party'] ?? '').toString() != _stParty) return false;
    if (skip != 'type' && _stType.isNotEmpty && (s['itemType'] ?? '').toString() != _stType) return false;
    if (skip != 'gst' && !_gstEq(s['gstRate'], _stGst)) return false;
    final q = _storeSearch.text.trim().toLowerCase();
    return q.isEmpty || '${s['item'] ?? ''} ${s['location'] ?? ''}'.toLowerCase().contains(q);
  }

  List<Object?> get _storeInputs =>
      [_stock, _sFrom, _sTo, _stLoc, _stParty, _stType, _stGst, _storeSearch.text.trim().toLowerCase()];

  List<FilterGroup> _storeFilterGroups() => _storeGroupsMemo(_storeInputs, _buildStoreFilterGroups);

  List<FilterGroup> _buildStoreFilterGroups() {
    // The rows each group counts over (everything but its own filter), found once per group.
    final open = <String, List<Map<String, dynamic>>>{};
    int n(String skip, bool Function(Map<String, dynamic>) test) =>
        (open[skip] ??= _stock.where((s) => _stMatches(s, skip: skip)).toList()).where(test).length;
    return [
      _group(
          id: 'loc',
          title: 'Location',
          icon: Icons.place_outlined,
          values: _distinct(_stock.map((s) => s['location'])),
          selected: _stLoc,
          onSelect: (v) => _stLoc = v,
          count: (v) => n('loc', (s) => v.isEmpty || (s['location'] ?? '').toString() == v)),
      _group(
          id: 'party',
          title: 'Party',
          icon: Icons.storefront_outlined,
          values: _distinct(_stock.map((s) => s['party'])),
          selected: _stParty,
          onSelect: (v) => _stParty = v,
          count: (v) => n('party', (s) => v.isEmpty || (s['party'] ?? '').toString() == v)),
      _group(
          id: 'type',
          title: 'Item Type',
          icon: Icons.category_outlined,
          values: _distinct(_stock.map((s) => s['itemType'])),
          selected: _stType,
          onSelect: (v) => _stType = v,
          count: (v) => n('type', (s) => v.isEmpty || (s['itemType'] ?? '').toString() == v)),
      _group(
          id: 'gst',
          title: 'GST',
          icon: Icons.percent_rounded,
          values: _distinct(_stock.map((s) => s['gstRate'])),
          selected: _stGst,
          onSelect: (v) => _stGst = v,
          label: (v) => '$v%',
          count: (v) => n('gst', (s) => _gstEq(s['gstRate'], v))),
    ];
  }

  void _exportStore(List<Map<String, dynamic>> rows) {
    final excl = rows.fold<double>(0, (s, r) => s + (totalValue(r['qty'], r['rateExclGst']) ?? 0));
    final incl = rows.fold<double>(0, (s, r) => s + (totalValue(r['qty'], r['rateInclGst']) ?? 0));
    shareCsv(
      context,
      'store-stock${_sFrom == null ? '' : '-${dayStr(_sFrom!)}'}${_sTo == null ? '' : '-to-${dayStr(_sTo!)}'}.csv',
      buildCsv(
        ['Last Movement', 'Party', 'Item', 'Item Type', 'Location', 'Qty', 'Value Excl. GST', 'GST %', 'Value Incl. GST', 'Status'],
        [
          for (final r in rows)
            [
              rowDay(r['date']).isEmpty ? '—' : rowDay(r['date']),
              (r['party'] ?? '').toString().isEmpty ? '—' : r['party'],
              r['item'],
              (r['itemType'] ?? '').toString().isEmpty ? '—' : r['itemType'],
              r['location'],
              formatQty(toDouble(r['qty']), (r['unit'] ?? '').toString()),
              totalValue(r['qty'], r['rateExclGst'])?.toStringAsFixed(2) ?? '—',
              r['gstRate'] == null ? '—' : '${numQty(toDouble(r['gstRate']))}%',
              totalValue(r['qty'], r['rateInclGst'])?.toStringAsFixed(2) ?? '—',
              kStockStatusLabel[r['status']] ?? '—',
            ]
        ],
        totals: ['', '', '', '', '', 'Total', round2(excl).toStringAsFixed(2), '', round2(incl).toStringAsFixed(2), ''],
      ),
    );
  }

  Widget _storeTab() {
    final (:list, :groups, :excl, :incl) = _storeMemo(_storeInputs, () {
      final list = _stock.where((s) => _stMatches(s)).toList();
      return (
        list: list,
        groups: groupRowsByItem(list),
        excl: round2(list.fold<double>(0, (s, r) => s + (totalValue(r['qty'], r['rateExclGst']) ?? 0))),
        incl: round2(list.fold<double>(0, (s, r) => s + (totalValue(r['qty'], r['rateInclGst']) ?? 0))),
      );
    });
    return AdaptiveColumn(
      children: [
        SearchFilterBar(
          controller: _storeSearch,
          hint: 'Search item or location…',
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
          onChanged: (_) => setState(() {}),
          sheetTitle: 'Filter stock',
          groupsBuilder: _storeFilterGroups,
          resultLabel: () {
            final n = _stock.where((s) => _stMatches(s)).length;
            return 'Show $n stock line${n == 1 ? '' : 's'}';
          },
        ),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.fromLTRB(16, 6, 16, 0),
          child: Row(children: [
            ..._rangeChips(_sFrom, _sTo, (f, t) => setState(() {
                  _sFrom = f;
                  _sTo = t;
                })),
            const SizedBox(width: 8),
            _chip(
                icon: Icons.download_rounded,
                label: 'Export',
                active: false,
                onTap: list.isEmpty ? () {} : () => _exportStore(list)),
          ]),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 6, 8, 0),
          child: Row(children: [
            Expanded(
              child: Text('${groups.length} item${groups.length == 1 ? '' : 's'} • ${list.length} lines',
                  style: AppText.title.copyWith(fontWeight: FontWeight.w800)),
            ),
            if (_canWrite) ...[
              IconButton(
                  tooltip: tr('Transfer stock'),
                  onPressed: _transferDialog,
                  icon: const Icon(Icons.swap_horiz_rounded)),
              IconButton(
                  tooltip: tr('Return / Spoilage'),
                  onPressed: _spoilageDialog,
                  icon: const Icon(Icons.assignment_return_outlined, color: AppColors.error)),
            ],
          ]),
        ),
        Expanded(
          child: list.isEmpty
              ? const EmptyState(
                  icon: Icons.inventory_2_rounded,
                  title: 'No store stock',
                  subtitle: 'Stock appears once receipt notes with a location and unit are recorded.')
              : RefreshIndicator(
                  onRefresh: _reloadAll,
                  child: HeadedList(
                    padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
                    itemCount: groups.length,
                    itemBuilder: (_, i) {
                      final g = groups[i];
                      return Padding(
                        key: ValueKey(g.key),
                        padding: const EdgeInsets.only(bottom: 10),
                        child: g.value.length == 1 ? _storeRowCard(g.value.first) : _storeGroupCard(g.key, g.value),
                      );
                    },
                    tail: [
                      _totalsCard([
                        ('Total Value Excl. GST', inr(excl)),
                        ('Total Value Incl. GST', inr(incl)),
                      ]),
                    ],
                  ),
                ),
        ),
      ],
    );
  }

  Widget _storeDetailLines(Map<String, dynamic> s) {
    final meta = [
      (s['location'] ?? '').toString(),
      if ((s['party'] ?? '').toString().isNotEmpty) s['party'].toString(),
      if ((s['itemType'] ?? '').toString().isNotEmpty) s['itemType'].toString(),
      if (rowDay(s['date']).isNotEmpty) 'Last ${rowDay(s['date'])}',
    ].where((e) => e.isNotEmpty).join(' • ');
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(meta, style: AppText.caption),
      const SizedBox(height: 2),
      Text(
          'Value ${_money(totalValue(s['qty'], s['rateExclGst']))} + GST ${_gstLabel(s['gstRate'])} = ${_money(totalValue(s['qty'], s['rateInclGst']))}',
          style: AppText.caption),
    ]);
  }

  Widget _storeRowCard(Map<String, dynamic> s) => Card(
        child: ListTile(
          title: Row(children: [
            Expanded(
                child: Text((s['item'] ?? '—').toString(),
                    style: const TextStyle(fontWeight: FontWeight.w700))),
            _statusChip(s['status']?.toString()),
          ]),
          subtitle: _storeDetailLines(s),
          trailing: Text(formatQty(toDouble(s['qty']), (s['unit'] ?? '').toString()),
              style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15)),
        ),
      );

  /// Web grouped Store row: one summary (N locations, summed qty, worst status, summed value)
  /// expanding into the per-location/party rows.
  Widget _storeGroupCard(String item, List<Map<String, dynamic>> rows) {
    final locs = uniqueValues(rows, 'location');
    return Card(
      clipBehavior: Clip.antiAlias,
      child: ExpansionTile(
        // Stays open when it scrolls out of view and back.
        key: PageStorageKey('stock-$item'),
        shape: const Border(),
        collapsedShape: const Border(),
        title: Row(children: [
          Expanded(child: Text(item, style: const TextStyle(fontWeight: FontWeight.w700))),
          _statusChip(worstStatus(rows)),
        ]),
        subtitle: Text(
            '${locs.length == 1 ? locs.first : '${locs.length} locations'} • ${summarizeQty(rows)}\n'
            'Value ${_money(groupValue(rows, 'rateExclGst'))} / incl. GST ${_money(groupValue(rows, 'rateInclGst'))}',
            style: AppText.caption),
        childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 10),
        children: [
          for (final r in rows)
            Container(
              margin: const EdgeInsets.only(top: 8),
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: AppColors.canvas,
                borderRadius: BorderRadius.circular(10),
              ),
              child: Row(children: [
                Expanded(child: _storeDetailLines(r)),
                const SizedBox(width: 8),
                Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                  Text(formatQty(toDouble(r['qty']), (r['unit'] ?? '').toString()),
                      style: const TextStyle(fontWeight: FontWeight.w800)),
                  _statusChip(r['status']?.toString()),
                ]),
              ]),
            ),
        ],
      ),
    );
  }

  // ══ Activity tab (web AllotmentTab + ConsumptionTab + Return/Spoilage) ══
  bool _actMatches(Map<String, dynamic> r, {required String sectionKey}) {
    final day = rowDay(r['date']);
    if (_aFrom != null && day.compareTo(dayStr(_aFrom!)) < 0) return false;
    if (_aTo != null && day.compareTo(dayStr(_aTo!)) > 0) return false;
    if (_aItem.isNotEmpty && (r['itemName'] ?? '').toString() != _aItem) return false;
    if (_aSection.isNotEmpty && (r[sectionKey] ?? '').toString() != _aSection) return false;
    return true;
  }

  double _amtExcl(Map<String, dynamic> r) => toDouble(r['quantity']) * toDouble(r['rate']);
  double _amtIncl(Map<String, dynamic> r) =>
      toDouble(r['quantity']) * round6(toDouble(r['rate']) * (1 + toDouble(r['gstRate']) / 100));

  Widget _activityTab() {
    final (:allot, :cons, :spoil, :rates, :items, :sections) = _activityMemo(
        [_allotments, _consumption, _spoilage, _aFrom, _aTo, _aItem, _aSection, _aGst],
        () => (
              allot: _allotments
                  .where((r) => _actMatches(r, sectionKey: 'toLocation') && _gstEq(r['gstRate'], _aGst))
                  .toList(),
              cons: _consumption.where((r) => _actMatches(r, sectionKey: 'fromLocation')).toList(),
              spoil: _spoilage.where((r) => _actMatches(r, sectionKey: 'fromLocation')).toList(),
              rates: _distinct(_allotments.map((r) => r['gstRate'])),
              items: _distinct([..._allotments, ..._consumption, ..._spoilage].map((r) => r['itemName'])),
              sections: _distinct([
                ..._allotments.map((r) => r['toLocation']),
                ..._consumption.map((r) => r['fromLocation']),
              ]),
            ));

    Widget picker(String label, IconData icon, String value, List<String> options,
            ValueChanged<String> onPick) =>
        PopupMenuButton<String>(
          tooltip: tr(label),
          onSelected: (v) => setState(() => onPick(v)),
          itemBuilder: (_) => [
            PopupMenuItem(value: '', child: Text('All ${label.toLowerCase()}s')),
            for (final o in options) PopupMenuItem(value: o, child: Text(o)),
          ],
          child: IgnorePointer(
              child: _chip(
                  icon: icon,
                  label: value.isEmpty ? 'All ${label.toLowerCase()}s' : value,
                  active: value.isNotEmpty,
                  onTap: () {})),
        );

    // Three sub-tabs, always visible at the top (each with its count) — the user picks one and
    // sees only that list, instead of Consumption / Returns hiding below a long scroll.
    final tabs = [
      (label: 'Allotment', icon: Icons.outbox_rounded, count: allot.length),
      (label: 'Consumption', icon: Icons.restaurant_rounded, count: cons.length),
      (label: 'Return / Spoilage', icon: Icons.assignment_return_outlined, count: spoil.length),
    ];
    final Widget body = switch (_actTab) {
      1 => _activityList(
          key: 'cons',
          hint: 'Raw material used by a section',
          rows: cons,
          empty: 'No consumption in this range.',
          emptyIcon: Icons.restaurant_rounded,
          onAdd: _consumeDialog,
          addLabel: 'Record Consumption',
          onExport: () => _exportConsumption(cons),
          card: _consSub,
        ),
      2 => _activityList(
          key: 'spoil',
          hint: 'Stock returned to supplier or written off',
          rows: spoil,
          empty: 'No returns or spoilage in this range.',
          emptyIcon: Icons.assignment_return_outlined,
          onAdd: _spoilageDialog,
          addLabel: 'Record Return / Spoilage',
          addDanger: true,
          card: _spoilSub,
        ),
      _ => _activityList(
          key: 'allot',
          hint: 'Store → section. Tap a row to edit.',
          rows: allot,
          empty: 'Nothing allotted in this range.',
          emptyIcon: Icons.outbox_rounded,
          onAdd: _allotDialog,
          addLabel: 'Allot to Section',
          onEdit: (r) => _allotDialog(existing: r),
          onExport: () => _exportAllotments(allot),
          card: _allotSub,
          footer: allot.isEmpty
              ? null
              : _totalsCard([
                  ('Total Amount Excl. GST', inr(round2(allot.fold<double>(0, (s, r) => s + _amtExcl(r))))),
                  ('Total Amount Incl. GST', inr(round2(allot.fold<double>(0, (s, r) => s + _amtIncl(r))))),
                ]),
        ),
    };

    return AdaptiveColumn(
        children: [
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
            child: Row(children: [
              ..._rangeChips(_aFrom, _aTo, (f, t) => setState(() {
                    _aFrom = f;
                    _aTo = t;
                  })),
              const SizedBox(width: 8),
              if (items.isNotEmpty) picker('Item', Icons.inventory_2_outlined, _aItem, items, (v) => _aItem = v),
              const SizedBox(width: 8),
              if (sections.isNotEmpty)
                picker('Section', Icons.place_outlined, _aSection, sections, (v) => _aSection = v),
              if (_actTab == 0 && rates.isNotEmpty) ...[
                const SizedBox(width: 8),
                PopupMenuButton<String>(
                  tooltip: tr('GST rate'),
                  onSelected: (v) => setState(() => _aGst = v),
                  itemBuilder: (_) => [
                    const PopupMenuItem(value: '', child: Text('All rates')),
                    for (final r in rates) PopupMenuItem(value: r, child: Text('$r%')),
                  ],
                  child: IgnorePointer(
                      child: _chip(
                          icon: Icons.percent_rounded,
                          label: _aGst.isEmpty ? 'All rates' : 'GST $_aGst%',
                          active: _aGst.isNotEmpty,
                          onTap: () {})),
                ),
              ],
              if (_aItem.isNotEmpty || _aSection.isNotEmpty || _aGst.isNotEmpty || _aFrom != null || _aTo != null)
                IconButton(
                    tooltip: tr('Clear filters'),
                    onPressed: () => setState(() {
                          _aItem = _aSection = _aGst = '';
                          _aFrom = _aTo = null;
                        }),
                    icon: const Icon(Icons.filter_alt_off_outlined, size: 20)),
            ]),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
            child: _activitySwitcher(tabs),
          ),
          Expanded(child: body),
        ],
    );
  }

  /// Segmented 3-way selector — all three options and their counts always on screen.
  Widget _activitySwitcher(List<({String label, IconData icon, int count})> tabs) {
    return Container(
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppColors.line),
      ),
      child: Row(children: [
        for (var i = 0; i < tabs.length; i++)
          Expanded(
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: () => setState(() => _actTab = i),
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 180),
                padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 8),
                decoration: BoxDecoration(
                  color: _actTab == i ? AppColors.ink : Colors.transparent,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  Icon(tabs[i].icon, size: 18, color: _actTab == i ? Colors.white : AppColors.muted),
                  const SizedBox(height: 3),
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Text(tabs[i].label,
                        maxLines: 1,
                        style: TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w800,
                            color: _actTab == i ? Colors.white : AppColors.slate)),
                  ),
                  const SizedBox(height: 3),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 1),
                    decoration: BoxDecoration(
                      color: _actTab == i ? Colors.white.withValues(alpha: 0.18) : AppColors.primarySoft,
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: Text('${tabs[i].count}',
                        style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w800,
                            color: _actTab == i ? Colors.white : AppColors.primaryDeep)),
                  ),
                ]),
              ),
            ),
          ),
      ]),
    );
  }

  /// One Activity sub-tab: action row (add + export) and its own scrollable list.
  Widget _activityList({
    required String key,
    required String hint,
    required List<Map<String, dynamic>> rows,
    required String empty,
    required IconData emptyIcon,
    required String Function(Map<String, dynamic>) card,
    VoidCallback? onAdd,
    String? addLabel,
    bool addDanger = false,
    void Function(Map<String, dynamic>)? onEdit,
    VoidCallback? onExport,
    Widget? footer,
  }) {
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
        child: Row(children: [
          Expanded(child: Text(hint, style: AppText.caption)),
          if (onExport != null && rows.isNotEmpty)
            IconButton(
                visualDensity: VisualDensity.compact,
                tooltip: tr('Export CSV'),
                onPressed: onExport,
                icon: const Icon(Icons.download_rounded, size: 20)),
        ]),
      ),
      if (onAdd != null && _canWrite)
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 6, 16, 0),
          child: Align(
            alignment: Alignment.centerLeft,
            child: CardAction(
                label: addLabel ?? 'New',
                icon: Icons.add_rounded,
                tone: addDanger ? CardActionTone.danger : CardActionTone.solid,
                onPressed: onAdd),
          ),
        ),
      Expanded(
        child: RefreshIndicator(
          onRefresh: _reloadAll,
          child: rows.isEmpty
              ? ListView(children: [
                  const SizedBox(height: 40),
                  EmptyState(icon: emptyIcon, title: empty, subtitle: 'Change the dates or filters above.'),
                ])
              : HeadedList(
                  key: PageStorageKey('activity-$key'),
                  padding: const EdgeInsets.fromLTRB(16, 10, 16, 24),
                  itemCount: rows.length,
                  itemBuilder: (_, i) {
                    final r = rows[i];
                    return Card(
                        child: ListTile(
                          dense: true,
                          onTap: onEdit == null || !_canWrite ? null : () => onEdit(r),
                          trailing: onEdit == null || !_canWrite
                              ? null
                              : const Icon(Icons.edit_outlined, size: 18, color: AppColors.muted),
                          title: Text((r['itemName'] ?? '—').toString(),
                              style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13)),
                          subtitle: Text(card(r), style: AppText.caption),
                        ),
                      );
                  },
                  tail: [if (footer != null) footer],
                ),
        ),
      ),
    ]);
  }

  String _qtyOf(Map<String, dynamic> r) =>
      formatQty(toDouble(r['quantity']), (r['unit'] ?? '').toString());

  String _allotSub(Map<String, dynamic> r) {
    final hasRate = toDouble(r['rate']) > 0;
    return [
      '${(r['fromLocation'] ?? '').toString()} → ${(r['toLocation'] ?? '').toString()}',
      _qtyOf(r),
      if (hasRate) '${inr(_amtExcl(r))} + GST ${_gstLabel(r['gstRate'])} = ${inr(_amtIncl(r))}',
      fmtDateTime(r['date']),
    ].where((e) => e.trim().isNotEmpty).join(' • ');
  }

  String _consSub(Map<String, dynamic> r) => [
        (r['fromLocation'] ?? '').toString(),
        _qtyOf(r),
        (r['mealPeriod'] ?? '').toString(),
        (r['chef'] ?? '').toString(),
        // Web Consumption "Source" column — Recipe rows come from Portion Control on KOT send.
        r['auto'] == true ? 'Recipe' : 'Manual',
        rowDay(r['date']),
      ].where((e) => e.trim().isNotEmpty).join(' • ');

  String _spoilSub(Map<String, dynamic> r) => [
        (r['type'] ?? '').toString() == 'return' ? 'Return' : 'Spoilage',
        (r['fromLocation'] ?? '').toString(),
        _qtyOf(r),
        if (toDouble(r['rate']) > 0) inr(_amtIncl(r)),
        (r['reason'] ?? '').toString(),
        rowDay(r['date']),
      ].where((e) => e.trim().isNotEmpty).join(' • ');

  String get _actRangeTag =>
      '${_aFrom == null ? '' : '-${dayStr(_aFrom!)}'}${_aTo == null ? '' : '-to-${dayStr(_aTo!)}'}';

  void _exportAllotments(List<Map<String, dynamic>> rows) {
    shareCsv(
      context,
      'allotments$_actRangeTag.csv',
      buildCsv(
        ['Date & Time', 'Item', 'From', 'Qty', 'Section', 'Amount Excl. GST', 'GST %', 'Amount Incl. GST'],
        [
          for (final r in rows)
            [
              fmtDateTime(r['date']),
              r['itemName'],
              r['fromLocation'],
              _qtyOf(r),
              r['toLocation'],
              _amtExcl(r).toStringAsFixed(2),
              '${numQty(toDouble(r['gstRate']))}%',
              _amtIncl(r).toStringAsFixed(2),
            ]
        ],
        totals: [
          '', '', '', '', 'Total',
          round2(rows.fold<double>(0, (s, r) => s + _amtExcl(r))).toStringAsFixed(2),
          '',
          round2(rows.fold<double>(0, (s, r) => s + _amtIncl(r))).toStringAsFixed(2),
        ],
      ),
    );
  }

  void _exportConsumption(List<Map<String, dynamic>> rows) {
    shareCsv(
      context,
      'consumption$_actRangeTag.csv',
      buildCsv(
        ['Date', 'Item', 'Section', 'Qty Used', 'Meal Period', 'Chef', 'Source'],
        [
          for (final r in rows)
            [
              rowDay(r['date']),
              r['itemName'],
              r['fromLocation'],
              _qtyOf(r),
              r['mealPeriod'],
              r['chef'],
              r['auto'] == true ? 'Recipe' : 'Manual',
            ]
        ],
      ),
    );
  }

  // ══ Reports tab (web ReportsTabReal) ═════════════════════════
  bool _lMatches(Map<String, dynamic> r, {String? skip}) {
    if (skip != 'type' && _lType.isNotEmpty && (r['itemType'] ?? '').toString() != _lType) return false;
    if (skip != 'party' && _lParty.isNotEmpty && (r['party'] ?? '').toString() != _lParty) return false;
    if (skip != 'issued' && _lIssued.isNotEmpty && !splitIssuedTo(r['issuedTo']).contains(_lIssued)) {
      return false;
    }
    if (skip != 'gst' && !_gstEq(r['gstRate'], _lGst)) return false;
    final q = _ledgerSearch.text.trim().toLowerCase();
    return q.isEmpty || (r['item'] ?? '').toString().toLowerCase().contains(q);
  }

  List<Object?> get _ledgerInputs =>
      [_ledger, _lType, _lParty, _lIssued, _lGst, _ledgerSearch.text.trim().toLowerCase()];

  List<FilterGroup> _ledgerFilterGroups() => _ledgerGroupsMemo(_ledgerInputs, _buildLedgerFilterGroups);

  List<FilterGroup> _buildLedgerFilterGroups() {
    final open = <String, List<Map<String, dynamic>>>{};
    int n(String skip, bool Function(Map<String, dynamic>) t) =>
        (open[skip] ??= _ledger.where((r) => _lMatches(r, skip: skip)).toList()).where(t).length;
    return [
      _group(
          id: 'type',
          title: 'Item Type',
          icon: Icons.category_outlined,
          values: _distinct(_ledger.map((r) => r['itemType'])),
          selected: _lType,
          onSelect: (v) => _lType = v,
          count: (v) => n('type', (r) => v.isEmpty || (r['itemType'] ?? '').toString() == v)),
      _group(
          id: 'party',
          title: 'Party',
          icon: Icons.storefront_outlined,
          values: _distinct(_ledger.map((r) => r['party'])),
          selected: _lParty,
          onSelect: (v) => _lParty = v,
          count: (v) => n('party', (r) => v.isEmpty || (r['party'] ?? '').toString() == v)),
      _group(
          id: 'issued',
          title: 'Issued To',
          icon: Icons.place_outlined,
          values: _distinct(_ledger.expand((r) => splitIssuedTo(r['issuedTo']))),
          selected: _lIssued,
          onSelect: (v) => _lIssued = v,
          count: (v) => n('issued', (r) => v.isEmpty || splitIssuedTo(r['issuedTo']).contains(v))),
      _group(
          id: 'gst',
          title: 'GST',
          icon: Icons.percent_rounded,
          values: _distinct(_ledger.map((r) => r['gstRate'])),
          selected: _lGst,
          onSelect: (v) => _lGst = v,
          label: (v) => '$v%',
          count: (v) => n('gst', (r) => _gstEq(r['gstRate'], v))),
    ];
  }

  double? _closingValue(Map<String, dynamic> r, String rateKey) =>
      r[rateKey] == null ? null : round2(toDouble(r['closing']) * toDouble(r[rateKey]));

  void _exportLedger(List<Map<String, dynamic>> rows) {
    final d = _reportDates;
    String q(Map r, String k) => formatQty(toDouble(r[k]), (r['unit'] ?? '').toString());
    shareCsv(
      context,
      'inventory-report${d.from.isEmpty ? '' : '-${d.from}'}${d.to.isEmpty ? '' : '-to-${d.to}'}.csv',
      buildCsv(
        ['Item', 'Item Type', 'Party', 'Opening', 'Purchased', 'Allotted', 'Issued To', 'Return/Spoilage', 'Closing', 'Closing Value Excl. GST', 'GST %', 'Closing Value Incl. GST'],
        [
          for (final r in rows)
            [
              r['item'],
              (r['itemType'] ?? '').toString().isEmpty ? '—' : r['itemType'],
              (r['party'] ?? '').toString().isEmpty ? '—' : r['party'],
              q(r, 'opening'),
              q(r, 'purchased'),
              q(r, 'allotted'),
              (r['issuedTo'] ?? '').toString().isEmpty ? '—' : r['issuedTo'],
              q(r, 'returnSpoilage'),
              q(r, 'closing'),
              _closingValue(r, 'rateExclGst')?.toStringAsFixed(2) ?? '—',
              _gstLabel(r['gstRate']),
              _closingValue(r, 'rateInclGst')?.toStringAsFixed(2) ?? '—',
            ]
        ],
        totals: [
          '', '', '', '', '', '', '', '', 'Total',
          round2(rows.fold<double>(0, (s, r) => s + (_closingValue(r, 'rateExclGst') ?? 0))).toStringAsFixed(2),
          '',
          round2(rows.fold<double>(0, (s, r) => s + (_closingValue(r, 'rateInclGst') ?? 0))).toStringAsFixed(2),
        ],
      ),
    );
  }

  Widget _ledgerTab() {
    final (:list, :excl, :incl) = _ledgerMemo(_ledgerInputs, () {
      final list = _ledger.where((r) => _lMatches(r)).toList();
      return (
        list: list,
        excl: round2(list.fold<double>(0, (s, r) => s + (_closingValue(r, 'rateExclGst') ?? 0))),
        incl: round2(list.fold<double>(0, (s, r) => s + (_closingValue(r, 'rateInclGst') ?? 0))),
      );
    });
    final d = _reportDates;
    void setRange(String r) {
      setState(() => _range = r);
      _loadReport();
    }

    return AdaptiveColumn(
      children: [
        SearchFilterBar(
          controller: _ledgerSearch,
          hint: 'Search item…',
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
          onChanged: (_) => setState(() {}),
          sheetTitle: 'Filter report',
          groupsBuilder: _ledgerFilterGroups,
          resultLabel: () {
            final n = _ledger.where((r) => _lMatches(r)).length;
            return 'Show $n item${n == 1 ? '' : 's'}';
          },
        ),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.fromLTRB(16, 6, 16, 2),
          child: Row(children: [
            for (final r in const ['Today', 'This Week', 'This Month', 'Custom Range']) ...[
              _chip(
                  icon: Icons.date_range_rounded,
                  label: r,
                  active: _range == r,
                  onTap: () => setRange(r)),
              const SizedBox(width: 8),
            ],
            _chip(
                icon: Icons.download_rounded,
                label: 'Export',
                active: false,
                onTap: list.isEmpty ? () {} : () => _exportLedger(list)),
          ]),
        ),
        if (_range == 'Custom Range')
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(16, 6, 16, 2),
            child: Row(
              children: _rangeChips(DateTime.tryParse(_cFrom), DateTime.tryParse(_cTo), (f, t) {
                setState(() {
                  _cFrom = f == null ? '' : dayStr(f);
                  _cTo = t == null ? '' : dayStr(t);
                });
                _loadReport();
              }),
            ),
          ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 6, 16, 0),
          child: Text(
              d.from.isEmpty && d.to.isEmpty
                  ? 'Pick both dates for a custom range'
                  : 'Date range: ${d.from.isEmpty ? '—' : d.from} to ${d.to.isEmpty ? '—' : d.to}',
              style: AppText.caption),
        ),
        Expanded(
          child: _ledgerLoading
              ? const ListSkeleton()
              : list.isEmpty
                  ? const EmptyState(
                      icon: Icons.table_chart_rounded,
                      title: 'No ledger rows',
                      subtitle: 'No stock movement for this range and filters.')
                  : RefreshIndicator(
                      onRefresh: _loadReport,
                      child: HeadedList(
                        padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
                        itemCount: list.length,
                        itemBuilder: (_, i) =>
                            Padding(padding: const EdgeInsets.only(bottom: 8), child: _ledgerCard(list[i])),
                        tail: [
                          _totalsCard([
                            ('Closing Value Excl. GST', inr(excl)),
                            ('Closing Value Incl. GST', inr(incl)),
                          ]),
                        ],
                      ),
                    ),
        ),
      ],
    );
  }

  Widget _ledgerCard(Map<String, dynamic> r) {
    final unit = (r['unit'] ?? '').toString();
    String q(String k) => formatQty(toDouble(r[k]), unit);
    Widget cell(String label, String value, {Color? color}) => SizedBox(
          width: 96,
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(label, style: const TextStyle(fontSize: 10.5, color: AppColors.muted, fontWeight: FontWeight.w700)),
            Text(value, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: color)),
          ]),
        );
    final meta = [
      (r['itemType'] ?? '').toString(),
      (r['party'] ?? '').toString(),
    ].where((e) => e.isNotEmpty).join(' • ');
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text((r['item'] ?? '—').toString(), style: const TextStyle(fontWeight: FontWeight.w800)),
          if (meta.isNotEmpty) Text(meta, style: AppText.caption),
          const SizedBox(height: 8),
          Wrap(spacing: 8, runSpacing: 8, children: [
            cell('Opening', q('opening')),
            cell('Purchased', q('purchased'), color: AppColors.successDark),
            cell('Allotted', q('allotted')),
            cell('Return', q('returnSpoilage'), color: AppColors.errorDark),
            cell('Closing', q('closing'), color: AppColors.primaryDeep),
          ]),
          if ((r['issuedTo'] ?? '').toString().isNotEmpty) ...[
            const SizedBox(height: 6),
            Text('Issued to: ${r['issuedTo']}', style: AppText.caption),
          ],
          const SizedBox(height: 4),
          Text(
              'Closing value ${_money(_closingValue(r, 'rateExclGst'))} + GST ${_gstLabel(r['gstRate'])} = ${_money(_closingValue(r, 'rateInclGst'))}',
              style: AppText.caption),
        ]),
      ),
    );
  }

  // ══ Movement dialogs ════════════════════════════════════════

  String _dateTimeLabel(DateTime d) => DateFormat('dd MMM yyyy, hh:mm a').format(d);

  Future<DateTime?> _pickDateTime(BuildContext ctx, DateTime initial) async {
    final d = await _pickDate(ctx, initial);
    if (d == null || !ctx.mounted) return null;
    final t = await showTimePicker(context: ctx, initialTime: TimeOfDay.fromDateTime(initial));
    return DateTime(d.year, d.month, d.day, t?.hour ?? initial.hour, t?.minute ?? initial.minute);
  }

  Widget _sheet(BuildContext ctx, String title, String subtitle, List<Widget> children) => Padding(
        padding: EdgeInsets.only(
            left: 20, right: 20, top: 12, bottom: MediaQuery.of(ctx).viewInsets.bottom + 24),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(title, style: AppText.h2, textAlign: TextAlign.center),
              Text(subtitle, style: AppText.caption, textAlign: TextAlign.center),
              ...children,
            ],
          ),
        ),
      );

  /// Allot to Section — create AND edit (web RealAllotDialog). Amount is the TOTAL for the
  /// quantity (never a per-unit rate: that caused a real 1000x error); the per-unit `rate` the
  /// ledger stores is amount / qty. Auto-filled, unit-aware, from the item's latest Store purchase.
  void _allotDialog({Map<String, dynamic>? existing}) {
    final editId = existing == null ? null : (existing['_id'] ?? existing['id'] ?? '').toString();
    final item = TextEditingController(text: (existing?['itemName'] ?? '').toString());
    final unit = TextEditingController(text: (existing?['unit'] ?? '').toString());
    final from = TextEditingController(text: (existing?['fromLocation'] ?? '').toString());
    final to = TextEditingController(text: (existing?['toLocation'] ?? '').toString());
    final qty = TextEditingController(
        text: existing == null ? '' : numQty(toDouble(existing['quantity'])));
    final amount = TextEditingController(
        text: existing == null || existing['rate'] == null
            ? ''
            : numQty(round2(toDouble(existing['rate']) * toDouble(existing['quantity']))));
    var gst = toDouble(existing?['gstRate']);
    var amountEdited = existing != null; // don't let auto-fill clobber a saved amount
    var rateVaries = false;
    var when = DateTime.tryParse((existing?['date'] ?? '').toString())?.toLocal() ?? DateTime.now();
    var busy = false;

    void autofill() {
      if (amountEdited) return;
      final match = storeMatch(_stock, item.text, from.text);
      if (match == null || match['rateExclGst'] == null) {
        amount.text = '';
        gst = 0;
        rateVaries = false;
        return;
      }
      if (unit.text.trim().isEmpty && (match['unit'] ?? '').toString().isNotEmpty) {
        unit.text = match['unit'].toString();
      }
      final a = autoAmount(match, unit.text, double.tryParse(qty.text.trim()) ?? 0);
      amount.text = a == null ? '' : numQty(a);
      gst = toDouble(match['gstRate']);
      rateVaries = match['rateVaries'] == true;
    }

    showAppSheet(
      context: context,
      builder: (ctx) => StatefulBuilder(builder: (ctx, setS) {
        void refill() => setS(autofill);
        final a = double.tryParse(amount.text.trim());
        final incl = a == null ? null : round2(a * (1 + gst / 100));
        return _sheet(ctx, editId == null ? 'Allot to Section' : 'Edit Allotment',
            'Move store stock to a section', [
          _lbl('Date & Time *', req: true),
          _dateBox(_dateTimeLabel(when), () async {
            final d = await _pickDateTime(ctx, when);
            if (d != null) setS(() => when = d);
          }),
          _lbl('Item *', req: true),
          _autoField(
              headed: true,
              label: 'Item name',
              controller: item,
              options: _ingredientNames,
              onChanged: (_) => refill()),
          Row(children: [
            Expanded(
                child: _col('From store location *',
                    _locField('From store location', from, setS, onChanged: autofill),
                    req: true)),
            const SizedBox(width: 10),
            Expanded(child: _col('Section *', _locField('Section', to, setS), req: true)),
          ]),
          Row(children: [
            Expanded(child: _col('Unit', _unitField(unit, setS, onChanged: autofill))),
            const SizedBox(width: 10),
            Expanded(
                child: _col(
                    'Quantity *',
                    TextField(
                        controller: qty,
                        keyboardType: const TextInputType.numberWithOptions(decimal: true),
                        onChanged: (_) => refill(),
                        decoration: const InputDecoration(hintText: '0')),
                    req: true)),
          ]),
          _lbl('Amount (excl. GST)'),
          TextField(
              controller: amount,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              onChanged: (_) => setS(() => amountEdited = true),
              decoration: InputDecoration(
                  hintText: tr('Total price for the above quantity'), prefixText: '₹ ')),
          if (rateVaries)
            Container(
              margin: const EdgeInsets.only(top: 8),
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                  color: AppColors.warningSoft, borderRadius: BorderRadius.circular(10)),
              child: Text(
                  '${item.text.trim()} has been purchased at more than one rate. The Amount above was '
                  'auto-filled using the LATEST purchase rate — please verify it matches the actual '
                  'batch you\'re allotting from before saving.',
                  style: const TextStyle(fontSize: 12.5, color: AppColors.warningDark)),
            ),
          Row(children: [
            Expanded(
                child: _col('GST %',
                    _gstField(gst, (v) => setS(() {
                          gst = v;
                          amountEdited = true;
                        })))),
            const SizedBox(width: 10),
            Expanded(child: _col('Amount (incl. GST)', _readOnlyBox(incl == null ? '—' : inr(incl)))),
          ]),
          const SizedBox(height: 16),
          FilledButton(
            onPressed: busy
                ? null
                : () async {
                    final q = double.tryParse(qty.text.trim());
                    if (item.text.trim().isEmpty ||
                        from.text.trim().isEmpty ||
                        to.text.trim().isEmpty ||
                        q == null ||
                        q <= 0) {
                      showAppSnack(ctx, 'Item, store location, section and a positive quantity are required',
                          error: true);
                      return;
                    }
                    setS(() => busy = true);
                    final body = {
                      'itemName': item.text.trim(),
                      'unit': unit.text.trim(),
                      'fromLocation': from.text.trim(),
                      'toLocation': to.text.trim(),
                      'quantity': q,
                      'date': when.toUtc().toIso8601String(),
                      'rate': rateFromAmount(amount.text, q),
                      'gstRate': gst,
                    };
                    try {
                      final repo = ref.read(restaurantRepoProvider);
                      if (editId == null) {
                        await repo.createAllotment(body);
                      } else {
                        await repo.updateAllotment(editId, body);
                      }
                      if (ctx.mounted) Navigator.of(ctx).pop();
                      if (mounted) {
                        showAppSnack(context, editId == null ? 'Item allotted to section' : 'Allotment updated');
                        _reloadAll();
                      }
                    } catch (e) {
                      if (ctx.mounted) {
                        setS(() => busy = false);
                        showAppSnack(ctx, errorMessage(e), error: true);
                      }
                    }
                  },
            child: Text(busy ? 'Saving…' : (editId == null ? 'Allot to Section' : 'Save Changes')),
          ),
        ]);
      }),
    );
  }

  /// Transfer Stock between two Store locations (web RealTransferDialog).
  void _transferDialog() {
    final item = TextEditingController();
    final unit = TextEditingController();
    final from = TextEditingController();
    final to = TextEditingController();
    final qty = TextEditingController();
    DateTime? date;
    var busy = false;
    showAppSheet(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => _sheet(ctx, 'Transfer Stock', 'Move already-purchased stock between locations', [
          _lbl('Item *', req: true),
          _autoField(headed: true, label: 'Item name', controller: item, options: _ingredientNames),
          Row(children: [
            Expanded(child: _col('From location *', _locField('From location', from, setS), req: true)),
            const SizedBox(width: 10),
            Expanded(child: _col('To location *', _locField('To location', to, setS), req: true)),
          ]),
          Row(children: [
            Expanded(child: _col('Unit', _unitField(unit, setS))),
            const SizedBox(width: 10),
            Expanded(
                child: _col(
                    'Quantity *',
                    TextField(
                        controller: qty,
                        keyboardType: const TextInputType.numberWithOptions(decimal: true),
                        decoration: const InputDecoration(hintText: '0')),
                    req: true)),
          ]),
          _lbl('Date'),
          _dateBox(date == null ? 'Today' : dayStr(date!), () async {
            final d = await _pickDate(ctx, date);
            if (d != null) setS(() => date = d);
          }),
          const SizedBox(height: 16),
          FilledButton(
            onPressed: busy
                ? null
                : () async {
                    final q = double.tryParse(qty.text.trim());
                    if (item.text.trim().isEmpty || q == null || q <= 0) {
                      showAppSnack(ctx, 'Item and a positive quantity are required', error: true);
                      return;
                    }
                    if (from.text.trim().isEmpty || to.text.trim().isEmpty) {
                      showAppSnack(ctx, 'Pick both locations', error: true);
                      return;
                    }
                    if (normName(from.text) == normName(to.text)) {
                      showAppSnack(ctx, 'From and To locations must differ', error: true);
                      return;
                    }
                    setS(() => busy = true);
                    try {
                      await ref.read(restaurantRepoProvider).storeTransfer({
                        'itemName': item.text.trim(),
                        'unit': unit.text.trim(),
                        'fromLocation': from.text.trim(),
                        'toLocation': to.text.trim(),
                        'quantity': q,
                        if (date != null) 'date': dayStr(date!),
                      });
                      if (ctx.mounted) Navigator.of(ctx).pop();
                      if (mounted) {
                        showAppSnack(context, 'Stock transferred');
                        _reloadAll();
                      }
                    } catch (e) {
                      if (ctx.mounted) {
                        setS(() => busy = false);
                        showAppSnack(ctx, errorMessage(e), error: true);
                      }
                    }
                  },
            child: Text(busy ? 'Transferring…' : 'Transfer'),
          ),
        ]),
      ),
    );
  }

  /// Record Consumption (web RealConsumptionDialog): item, section, unit, qty, meal, chef, date —
  /// section + meal period + chef are server-required.
  void _consumeDialog() {
    final item = TextEditingController();
    final unit = TextEditingController();
    final section = TextEditingController();
    final qty = TextEditingController();
    final chef = TextEditingController();
    String? meal;
    var date = DateTime.now();
    var busy = false;
    showAppSheet(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) => _sheet(ctx, 'Record Consumption', 'Raw material used by a section', [
          _lbl('Item *', req: true),
          _autoField(headed: true, label: 'Item name', controller: item, options: _ingredientNames),
          _lbl('Section *', req: true),
          _locField('Section', section, setS),
          Row(children: [
            Expanded(child: _col('Unit', _unitField(unit, setS))),
            const SizedBox(width: 10),
            Expanded(
                child: _col(
                    'Quantity used *',
                    TextField(
                        controller: qty,
                        keyboardType: const TextInputType.numberWithOptions(decimal: true),
                        decoration: const InputDecoration(hintText: '0')),
                    req: true)),
          ]),
          Row(children: [
            Expanded(
                child: _col(
                    'Meal period *',
                    _dropField<String>(
                        headed: true,
                        label: 'Meal period',
                        value: meal,
                        options: kMealPeriods,
                        text: (m) => m,
                        onChanged: (v) => setS(() => meal = v)),
                    req: true)),
            const SizedBox(width: 10),
            Expanded(
                child: _col('Date', _dateBox(dayStr(date), () async {
              final d = await _pickDate(ctx, date);
              if (d != null) setS(() => date = d);
            }))),
          ]),
          _lbl('Chef name *', req: true),
          TextField(
              controller: chef,
              textCapitalization: TextCapitalization.words,
              decoration: InputDecoration(hintText: tr('Who used it'))),
          const SizedBox(height: 16),
          FilledButton(
            onPressed: busy
                ? null
                : () async {
                    final q = double.tryParse(qty.text.trim());
                    if (item.text.trim().isEmpty || q == null || q <= 0) {
                      showAppSnack(ctx, 'Item and a positive quantity are required', error: true);
                      return;
                    }
                    if (section.text.trim().isEmpty || meal == null || chef.text.trim().isEmpty) {
                      showAppSnack(ctx, 'Section, meal period and chef name are required', error: true);
                      return;
                    }
                    setS(() => busy = true);
                    try {
                      await ref.read(restaurantRepoProvider).createConsumption({
                        'itemName': item.text.trim(),
                        'unit': unit.text.trim(),
                        'fromLocation': section.text.trim(),
                        'quantity': q,
                        'mealPeriod': meal,
                        'chef': chef.text.trim(),
                        'date': dayStr(date),
                      });
                      if (ctx.mounted) Navigator.of(ctx).pop();
                      if (mounted) {
                        showAppSnack(context, 'Consumption recorded');
                        _reloadAll();
                      }
                    } catch (e) {
                      if (ctx.mounted) {
                        setS(() => busy = false);
                        showAppSnack(ctx, errorMessage(e), error: true);
                      }
                    }
                  },
            child: Text(busy ? 'Saving…' : 'Record'),
          ),
        ]),
      ),
    );
  }

  /// Return / Spoilage (web RealReturnSpoilageDialog): TOTAL amount (excl. GST) auto-filled,
  /// unit-aware, from the latest Store purchase; per-unit rate derived on save.
  void _spoilageDialog() {
    final item = TextEditingController();
    final unit = TextEditingController();
    final from = TextEditingController();
    final qty = TextEditingController();
    final amount = TextEditingController();
    final reason = TextEditingController();
    var reasonType = _reasonTypes.first;
    var gst = 0.0;
    var amountEdited = false;
    DateTime? date;
    var busy = false;

    void autofill() {
      if (amountEdited) return;
      final match = storeMatch(_stock, item.text, from.text);
      if (match == null || match['rateExclGst'] == null) {
        amount.text = '';
        gst = 0;
        return;
      }
      if (unit.text.trim().isEmpty && (match['unit'] ?? '').toString().isNotEmpty) {
        unit.text = match['unit'].toString();
      }
      final a = autoAmount(match, unit.text, double.tryParse(qty.text.trim()) ?? 0);
      amount.text = a == null ? '' : numQty(a);
      gst = toDouble(match['gstRate']);
    }

    showAppSheet(
      context: context,
      builder: (ctx) => StatefulBuilder(builder: (ctx, setS) {
        void refill() => setS(autofill);
        final a = double.tryParse(amount.text.trim());
        final incl = a == null ? null : round2(a * (1 + gst / 100));
        return _sheet(ctx, 'Return / Spoilage', 'Log stock leaving Store as a supplier return or waste', [
          _lbl('Type *', req: true),
          _dropField<String>(
              headed: true,
              label: 'Type',
              value: reasonType,
              options: _reasonTypes,
              text: _reasonLabel,
              onChanged: (v) => setS(() => reasonType = v ?? _reasonTypes.first)),
          _lbl('Item *', req: true),
          _autoField(
              headed: true,
              label: 'Item name',
              controller: item,
              options: _ingredientNames,
              onChanged: (_) => refill()),
          Row(children: [
            Expanded(
                child: _col('Store location *',
                    _locField('Store location', from, setS, onChanged: autofill),
                    req: true)),
            const SizedBox(width: 10),
            Expanded(child: _col('Unit', _unitField(unit, setS, onChanged: autofill))),
          ]),
          Row(children: [
            Expanded(
                child: _col(
                    'Quantity *',
                    TextField(
                        controller: qty,
                        keyboardType: const TextInputType.numberWithOptions(decimal: true),
                        onChanged: (_) => refill(),
                        decoration: const InputDecoration(hintText: '0')),
                    req: true)),
            const SizedBox(width: 10),
            Expanded(
                child: _col('Date', _dateBox(date == null ? 'Today' : dayStr(date!), () async {
              final d = await _pickDate(ctx, date);
              if (d != null) setS(() => date = d);
            }))),
          ]),
          _lbl('Amount (excl. GST)'),
          TextField(
              controller: amount,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              onChanged: (_) => setS(() => amountEdited = true),
              decoration: InputDecoration(
                  hintText: tr('Total price for the above quantity'), prefixText: '₹ ')),
          Row(children: [
            Expanded(
                child: _col('GST %',
                    _gstField(gst, (v) => setS(() {
                          gst = v;
                          amountEdited = true;
                        })))),
            const SizedBox(width: 10),
            Expanded(child: _col('Amount (incl. GST)', _readOnlyBox(incl == null ? '—' : inr(incl)))),
          ]),
          _lbl('Reason'),
          TextField(
              controller: reason,
              decoration: InputDecoration(hintText: tr('e.g. Expired, Damaged in transit'))),
          const SizedBox(height: 16),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: AppColors.error),
            onPressed: busy
                ? null
                : () async {
                    final q = double.tryParse(qty.text.trim());
                    if (item.text.trim().isEmpty || q == null || q <= 0) {
                      showAppSnack(ctx, 'Item and a positive quantity are required', error: true);
                      return;
                    }
                    if (from.text.trim().isEmpty) {
                      showAppSnack(ctx, 'Store location is required', error: true);
                      return;
                    }
                    setS(() => busy = true);
                    try {
                      await ref.read(restaurantRepoProvider).createReturnSpoilage({
                        'reasonType': reasonType,
                        'itemName': item.text.trim(),
                        'unit': unit.text.trim(),
                        'fromLocation': from.text.trim(),
                        'quantity': q,
                        'rate': rateFromAmount(amount.text, q),
                        'gstRate': gst,
                        'reason': reason.text.trim(),
                        if (date != null) 'date': dayStr(date!),
                      });
                      if (ctx.mounted) Navigator.of(ctx).pop();
                      if (mounted) {
                        showAppSnack(context, reasonType == 'return' ? 'Return recorded' : 'Spoilage recorded');
                        _reloadAll();
                      }
                    } catch (e) {
                      if (ctx.mounted) {
                        setS(() => busy = false);
                        showAppSnack(ctx, errorMessage(e), error: true);
                      }
                    }
                  },
            child: Text(busy ? 'Saving…' : 'Record'),
          ),
        ]);
      }),
    );
  }
}
