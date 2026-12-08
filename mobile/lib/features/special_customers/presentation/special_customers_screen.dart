import 'dart:async';
import 'package:dio/dio.dart';
import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/data/restaurant_repository.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../core/utils/report_export.dart';
import '../../../shared/widgets/adaptive_layout.dart';
import '../../../shared/widgets/app_sheet.dart';
import '../../../shared/widgets/fields.dart';
import '../../../shared/widgets/mobile_ui.dart';
import '../../../shared/widgets/states.dart';
import '../../../shared/widgets/headed_list.dart';

const _pink = Color(0xFFBE185D);
const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
String _dm(Map? d) {
  if (d == null) return '—';
  final m = toInt(d['month']);
  return '${toInt(d['day'])} ${m >= 1 && m <= 12 ? _months[m - 1] : ''}';
}

String _offerText(Map? o) =>
    o == null ? '' : (o['type'] == 'flat' ? '${inr(toDouble(o['value']))} off' : '${numQty(toDouble(o['value']))}% off');

/// Special Customers (web views/restaurant/SpecialCustomers*.jsx, Tenant.birthdayOfferEnabled +
/// `special-customers`): customers with a birthday / anniversary, the offer each can have, summary
/// cards that filter, paging (50 a page, server), add / edit / delete, Offer Settings (per occasion:
/// percent or flat, same day or a window) and WhatsApp greetings with a test send.
class SpecialCustomersScreen extends ConsumerStatefulWidget {
  const SpecialCustomersScreen({super.key});

  @override
  ConsumerState<SpecialCustomersScreen> createState() => _SpecialCustomersScreenState();
}

class _SpecialCustomersScreenState extends ConsumerState<SpecialCustomersScreen> {
  final _search = TextEditingController();
  String _occasion = '';
  String _when = '';
  String _offer = '';
  int _page = 1;
  int _pages = 1;
  int _total = 0;
  List<Map<String, dynamic>> _rows = [];
  Map<String, dynamic> _summary = {};
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    Future.microtask(_load);
  }

  @override
  void dispose() {
    _typing?.cancel();
    _search.dispose();
    super.dispose();
  }

  Dio get _dio => ref.read(restaurantRepoProvider).api.dio;

  Map<String, dynamic> get _query => {
        if (_search.text.trim().isNotEmpty) 'search': _search.text.trim(),
        if (_occasion.isNotEmpty) 'occasion': _occasion,
        if (_when.isNotEmpty) 'when': _when,
        if (_offer.isNotEmpty) 'offer': _offer,
      };

  /// Only the newest request may answer (typing in the search box starts several).
  int _request = 0;
  Timer? _typing;

  void _searchSoon() {
    _typing?.cancel();
    _typing = Timer(const Duration(milliseconds: 400), _load);
  }

  Future<void> _load({bool more = false}) async {
    final request = ++_request;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await _dio.get('/api/v1/special-customers', queryParameters: {..._query, 'page': more ? _page + 1 : 1});
      final body = res.data is Map ? res.data as Map : const {};
      final list = [for (final e in (body['data'] as List? ?? const [])) if (e is Map) Map<String, dynamic>.from(e)];
      if (!mounted || request != _request) return;
      setState(() {
        _rows = more ? [..._rows, ...list] : list;
        _page = toInt(body['page'] ?? 1);
        _pages = toInt(body['pages'] ?? 1);
        _total = toInt(body['total'] ?? list.length);
        _summary = body['summary'] is Map ? Map<String, dynamic>.from(body['summary'] as Map) : {};
      });
    } on DioException catch (e) {
      if (mounted && request == _request) setState(() => _error = ApiException.fromDio(e).message);
    } catch (e) {
      if (mounted && request == _request) setState(() => _error = errorMessage(e));
    } finally {
      if (mounted && request == _request) setState(() => _loading = false);
    }
  }

  Future<void> _export() async {
    try {
      final res = await _dio.get('/api/v1/special-customers', queryParameters: {..._query, 'all': 'true'});
      final rows = [for (final e in ((res.data as Map)['data'] as List? ?? const [])) if (e is Map) e];
      String state(Map c, String occ) {
        final e = (c['occasions'] as List? ?? const []).whereType<Map>().where((x) => x['occasion'] == occ).firstOrNull;
        return switch (e?['state']) {
          'available' => 'Available',
          'used' => 'Used this year',
          'no-offer' => 'No offer set',
          'not-now' => 'Not now',
          _ => '',
        };
      }

      final csv = buildCsv(
        ['Name', 'Phone', 'Birthday', 'Birthday Offer', 'Anniversary', 'Anniversary Offer', 'Own Offer', 'WhatsApp'],
        [
          for (final c in rows)
            [
              c['name'],
              c['phone'],
              c['birthday'] is Map ? _dm(c['birthday'] as Map) : '',
              state(c, 'birthday'),
              c['anniversary'] is Map ? _dm(c['anniversary'] as Map) : '',
              state(c, 'anniversary'),
              _offerText(c['offer'] as Map?),
              c['whatsappOptIn'] == true ? 'Yes' : 'No',
            ]
        ],
      );
      if (mounted) shareCsv(context, 'Special_Customers', csv);
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  Future<void> _delete(Map c) async {
    final ok = await confirmDialog(context,
        title: 'Delete customer?', message: '${c['name']} will be removed from the list.', confirmLabel: 'Delete', danger: true);
    if (!ok) return;
    try {
      await ref.read(restaurantRepoProvider).api.delete('/api/v1/special-customers/${c['_id']}');
      await _load();
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  Future<void> _edit([Map<String, dynamic>? c]) async {
    final saved = await showAppSheet<bool>(
      context: context,
      builder: (_) => Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
        child: _CustomerForm(customer: c),
      ),
    );
    if (saved == true) _load();
  }

  @override
  Widget build(BuildContext context) {
    final s = _summary;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Special Customers'),
        actions: [
          IconButton(tooltip: tr('Export'), icon: const Icon(Icons.file_download_outlined), onPressed: _export),
          IconButton(
            tooltip: tr('Offer Settings'),
            icon: const Icon(Icons.tune_rounded),
            onPressed: () => showAppSheet<void>(
              context: context,
              builder: (_) => Padding(
                padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
                child: const _SettingsSheet(),
              ),
            ),
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        backgroundColor: _pink,
        foregroundColor: Colors.white,
        onPressed: () => _edit(),
        icon: const Icon(Icons.person_add_alt_1_rounded),
        label: const Text('Add Customer'),
      ),
      body: AdaptiveColumn(children: [
        // Web SpecialCustomerSummary: pressing a card filters the list.
        SizedBox(
          height: 78,
          child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.fromLTRB(16, 10, 16, 4), children: [
            _sumCard('Customers', s['total'], () => _set(when: '', offer: '')),
            _sumCard('Today', s['today'], () => _set(when: 'today')),
            _sumCard('Next 7 days', s['week'], () => _set(when: 'week')),
            _sumCard('Used this year', s['used'], () => _set(offer: 'used')),
            _sumCard('No offer set', s['noOffer'], () => _set(offer: 'no-offer')),
          ]),
        ),
        FilterPills<String>(
          items: const [
            FilterPillItem(value: '', label: 'Both occasions'),
            FilterPillItem(value: 'birthday', label: 'Birthday'),
            FilterPillItem(value: 'anniversary', label: 'Anniversary'),
          ],
          selected: _occasion,
          onSelect: (v) => _set(occasion: v),
        ),
        FilterPills<String>(
          items: const [
            FilterPillItem(value: '', label: 'Any date'),
            FilterPillItem(value: 'today', label: 'Today'),
            FilterPillItem(value: 'week', label: 'Next 7 days'),
            FilterPillItem(value: 'month30', label: 'Next 30 days'),
          ],
          selected: _when,
          onSelect: (v) => _set(when: v),
        ),
        FilterPills<String>(
          items: const [
            FilterPillItem(value: '', label: 'Any offer'),
            FilterPillItem(value: 'available', label: 'Available'),
            FilterPillItem(value: 'used', label: 'Used this year'),
            FilterPillItem(value: 'no-offer', label: 'No offer set'),
          ],
          selected: _offer,
          onSelect: (v) => _set(offer: v),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 6),
          child: MobileSearchBar(controller: _search, hint: 'Search name or phone', onChanged: (_) => _searchSoon()),
        ),
        Expanded(
          child: _loading && _rows.isEmpty
              ? const ListSkeleton()
              : _error != null && _rows.isEmpty
                  ? ErrorState(message: _error!, onRefresh: _load)
                  : _rows.isEmpty
                      ? const EmptyState(
                          icon: Icons.cake_rounded,
                          title: 'No special customers here',
                          subtitle: 'Add a customer with a birthday or an anniversary.')
                      : RefreshIndicator(
                          onRefresh: _load,
                          child: HeadedList(
                            padding: EdgeInsets.fromLTRB(16, 0, 16, dockClearance(context) + 72),
                            head: [
                              Text('$_total customer${_total == 1 ? '' : 's'}', style: AppText.caption),
                              const SizedBox(height: 6),
                            ],
                            itemCount: _rows.length,
                            itemBuilder: (_, i) => _card(_rows[i]),
                            tail: [
                              // The next page loads by itself on reaching the end.
                              if (_page < _pages)
                                NextPageLoader(
                                    key: ValueKey('page$_page-${_error != null}'),
                                    failed: _error != null,
                                    onLoad: () {
                                      if (!_loading) _load(more: true);
                                    }),
                            ],
                          ),
                        ),
        ),
      ]),
    );
  }

  void _set({String? occasion, String? when, String? offer}) {
    setState(() {
      if (occasion != null) _occasion = occasion;
      if (when != null) _when = when;
      if (offer != null) _offer = offer;
    });
    _load();
  }

  Widget _sumCard(String label, dynamic value, VoidCallback onTap) => Padding(
        padding: const EdgeInsets.only(right: 8),
        child: InkWell(
          borderRadius: BorderRadius.circular(14),
          onTap: onTap,
          child: Container(
            width: 116,
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: AppColors.lineSoft),
            ),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${toInt(value)}', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: _pink)),
              Text(label, style: AppText.caption, maxLines: 1, overflow: TextOverflow.ellipsis),
            ]),
          ),
        ),
      );

  Widget _card(Map<String, dynamic> c) {
    Widget occ(Map e) {
      final name = e['occasion'] == 'anniversary' ? 'Anniversary' : 'Birthday';
      final (text, color) = switch (e['state']) {
        'available' => ('Offer: ${_offerText(e['offer'] as Map?)}', AppColors.successDark),
        'used' => ('Used this year${(e['usedBillNo'] ?? '').toString().isEmpty ? '' : ' · bill ${e['usedBillNo']}'}', AppColors.slate),
        'no-offer' => ('No offer set', AppColors.warningDark),
        _ => ('Offer ${_offerText(e['offer'] as Map?)} on the day', AppColors.muted),
      };
      return Padding(
        padding: const EdgeInsets.only(top: 3),
        child: Row(children: [
          Icon(e['occasion'] == 'anniversary' ? Icons.favorite_rounded : Icons.cake_rounded, size: 14, color: _pink),
          const SizedBox(width: 6),
          Text('$name ${_dm(e['date'] as Map?)}', style: AppText.bodySm),
          const SizedBox(width: 8),
          Expanded(child: Text(text, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: color))),
        ]),
      );
    }

    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text((c['name'] ?? '').toString(), style: AppText.title),
                Text([
                  (c['phone'] ?? '').toString(),
                  if (c['whatsappOptIn'] == true) 'WhatsApp greetings on',
                  if (c['offer'] is Map) 'Own offer ${_offerText(c['offer'] as Map)}',
                ].join(' · '), style: AppText.caption),
              ]),
            ),
            IconButton(icon: const Icon(Icons.edit_outlined, size: 20), onPressed: () => _edit(c)),
            IconButton(
                icon: const Icon(Icons.delete_outline_rounded, size: 20, color: AppColors.error),
                onPressed: () => _delete(c)),
          ]),
          for (final e in (c['occasions'] as List? ?? const [])) if (e is Map) occ(e),
        ]),
      ),
    );
  }
}

/// Add / Edit customer (web SpecialCustomerDialog). Day and month only (no year); an empty date or
/// offer is removed, not saved as zero.
class _CustomerForm extends ConsumerStatefulWidget {
  final Map<String, dynamic>? customer;
  const _CustomerForm({this.customer});

  @override
  ConsumerState<_CustomerForm> createState() => _CustomerFormState();
}

class _CustomerFormState extends ConsumerState<_CustomerForm> {
  late final _name = TextEditingController(text: (widget.customer?['name'] ?? '').toString());
  late final _phone = TextEditingController(text: (widget.customer?['phone'] ?? '').toString());
  late Map<String, int>? _birthday = _dmOf(widget.customer?['birthday']);
  late Map<String, int>? _anniversary = _dmOf(widget.customer?['anniversary']);
  late bool _wa = widget.customer?['whatsappOptIn'] == true;
  late String _offerType = (widget.customer?['offer'] is Map ? (widget.customer!['offer']['type'] ?? '') : '').toString();
  late final _offerValue = TextEditingController(
      text: widget.customer?['offer'] is Map ? numQty(toDouble(widget.customer!['offer']['value'])) : '');
  bool _busy = false;
  String? _error;

  static Map<String, int>? _dmOf(dynamic v) =>
      v is Map && toInt(v['day']) > 0 ? {'day': toInt(v['day']), 'month': toInt(v['month'])} : null;

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    _offerValue.dispose();
    super.dispose();
  }

  Future<void> _pick(bool birthday) async {
    final cur = birthday ? _birthday : _anniversary;
    final now = DateTime.now();
    final d = await showDatePicker(
      context: context,
      initialDate: cur == null ? now : DateTime(2000, cur['month']!, cur['day']!),
      firstDate: DateTime(1900),
      lastDate: DateTime(now.year + 1, 12, 31),
      helpText: tr('Pick the day and month (the year is not saved)'),
    );
    if (d == null) return;
    setState(() => birthday ? _birthday = {'day': d.day, 'month': d.month} : _anniversary = {'day': d.day, 'month': d.month});
  }

  Future<void> _save() async {
    final phone = _phone.text.replaceAll(RegExp(r'\D'), '');
    String? err;
    if (_name.text.trim().isEmpty) err = 'Customer name is required';
    if (err == null && phone.length < 10) err = 'Enter a 10 digit phone number';
    if (err == null && _birthday == null && _anniversary == null) err = 'Enter a birthday or an anniversary';
    final v = double.tryParse(_offerValue.text) ?? 0;
    if (err == null && _offerType.isNotEmpty && (!(v > 0) || (_offerType == 'percent' && v > 100))) {
      err = "The customer's own offer needs a value above 0 (at most 100 for a percentage)";
    }
    if (err != null) {
      setState(() => _error = err);
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    final body = {
      'name': _name.text.trim(),
      'phone': phone.substring(phone.length - 10),
      'birthday': _birthday,
      'anniversary': _anniversary,
      'whatsappOptIn': _wa,
      'offer': _offerType.isEmpty ? null : {'type': _offerType, 'value': v},
    };
    final api = ref.read(restaurantRepoProvider).api;
    try {
      final id = (widget.customer?['_id'] ?? '').toString();
      if (id.isEmpty) {
        await api.postVoid('/api/v1/special-customers', body: body);
      } else {
        await api.putVoid('/api/v1/special-customers/$id', body: body);
      }
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      if (mounted) setState(() => _error = errorMessage(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Widget _dateRow(String label, Map<String, int>? value, bool birthday) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Row(children: [
          Expanded(
            child: OutlinedButton.icon(
              icon: Icon(birthday ? Icons.cake_rounded : Icons.favorite_rounded, size: 18),
              label: Text(value == null ? label : '$label: ${_dm(value)}'),
              onPressed: () => _pick(birthday),
            ),
          ),
          if (value != null)
            IconButton(
              tooltip: tr('Remove'),
              icon: const Icon(Icons.close_rounded, size: 18),
              onPressed: () => setState(() => birthday ? _birthday = null : _anniversary = null),
            ),
        ]),
      );

  @override
  Widget build(BuildContext context) => SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 12, 20, 20),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(widget.customer == null ? 'Add Customer' : 'Edit Customer', style: AppText.h2),
            const SizedBox(height: 12),
            TextField(controller: _name, decoration: InputDecoration(labelText: tr('Name *'))),
            const SizedBox(height: 10),
            TextField(
                controller: _phone,
                keyboardType: TextInputType.phone,
                decoration: InputDecoration(labelText: tr('Phone *'), hintText: tr('10 digits'))),
            const SizedBox(height: 12),
            _dateRow('Birthday', _birthday, true),
            _dateRow('Anniversary', _anniversary, false),
            const Text("Customer's own offer (optional — replaces the common one)", style: AppText.label),
            const SizedBox(height: 6),
            SegmentedButton<String>(
              showSelectedIcon: false,
              segments: const [
                ButtonSegment(value: '', label: Text('None')),
                ButtonSegment(value: 'percent', label: Text('%')),
                ButtonSegment(value: 'flat', label: Text('Flat ₹')),
              ],
              selected: {_offerType},
              onSelectionChanged: (s) => setState(() => _offerType = s.first),
            ),
            if (_offerType.isNotEmpty) ...[
              const SizedBox(height: 8),
              TextField(
                controller: _offerValue,
                keyboardType: const TextInputType.numberWithOptions(decimal: true),
                decoration: InputDecoration(labelText: tr(_offerType == 'percent' ? 'Offer %' : 'Offer ₹')),
              ),
            ],
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              value: _wa,
              onChanged: (v) => setState(() => _wa = v),
              title: const Text('WhatsApp greetings'),
              subtitle: const Text('The customer agreed to get greeting messages.', style: AppText.caption),
            ),
            if (_error != null)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Text(_error!, style: const TextStyle(color: AppColors.error, fontWeight: FontWeight.w600)),
              ),
            FilledButton(
              style: FilledButton.styleFrom(backgroundColor: _pink),
              onPressed: _busy ? null : _save,
              child: Text(_busy ? 'Saving…' : 'Save'),
            ),
          ]),
        ),
      );
}

/// Offer Settings (web SpecialOfferSettingsDialog): per occasion on/off, % or flat, same day or a
/// window of days before / after; WhatsApp greetings (time, days before, messages) + test send.
class _SettingsSheet extends ConsumerStatefulWidget {
  const _SettingsSheet();

  @override
  ConsumerState<_SettingsSheet> createState() => _SettingsSheetState();
}

class _SettingsSheetState extends ConsumerState<_SettingsSheet> {
  Map<String, dynamic>? _s;
  String? _error;
  bool _busy = false;
  final Map<String, TextEditingController> _ctl = {};

  TextEditingController _c(String key, Object? init) =>
      _ctl.putIfAbsent(key, () => TextEditingController(text: init == null ? '' : init.toString()));

  @override
  void initState() {
    super.initState();
    Future.microtask(() async {
      try {
        final s = await ref
            .read(restaurantRepoProvider)
            .api
            .get('/api/v1/special-customers/settings', decode: (j) => j is Map ? Map<String, dynamic>.from(j) : <String, dynamic>{});
        if (mounted) setState(() => _s = s);
      } catch (e) {
        if (mounted) setState(() => _error = errorMessage(e));
      }
    });
  }

  @override
  void dispose() {
    for (final c in _ctl.values) {
      c.dispose();
    }
    super.dispose();
  }

  Map<String, dynamic> _rule(String occ) {
    final cur = _s![occ];
    if (cur is Map<String, dynamic>) return cur;
    final m = cur is Map ? Map<String, dynamic>.from(cur) : <String, dynamic>{};
    _s![occ] = m;
    return m;
  }

  Map<String, dynamic> get _wa => _rule('whatsapp');

  Future<void> _save() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    Map<String, dynamic> rule(String occ) {
      final r = _rule(occ);
      return {
        'enabled': r['enabled'] == true,
        'type': r['type'] == 'flat' ? 'flat' : 'percent',
        'value': double.tryParse(_c('$occ.value', r['value']).text) ?? 0,
        'window': r['window'] == 'range' ? 'range' : 'same-day',
        'daysBefore': int.tryParse(_c('$occ.before', r['daysBefore']).text) ?? 0,
        'daysAfter': int.tryParse(_c('$occ.after', r['daysAfter']).text) ?? 0,
      };
    }

    final body = {
      'birthday': rule('birthday'),
      'anniversary': rule('anniversary'),
      'whatsapp': {
        'enabled': _wa['enabled'] == true,
        'time': _c('wa.time', _wa['time'] ?? '10:00').text.trim(),
        'daysBefore': int.tryParse(_c('wa.before', _wa['daysBefore']).text) ?? 0,
        'birthdayMessage': _c('wa.bmsg', _wa['birthdayMessage']).text,
        'anniversaryMessage': _c('wa.amsg', _wa['anniversaryMessage']).text,
      },
    };
    try {
      await ref.read(restaurantRepoProvider).api.putVoid('/api/v1/special-customers/settings', body: body);
      if (mounted) {
        showAppSnack(context, 'Offer settings saved');
        Navigator.of(context).pop();
      }
    } catch (e) {
      if (mounted) setState(() => _error = errorMessage(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _test() async {
    final phone = TextEditingController();
    var occasion = 'birthday';
    final go = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setD) => AlertDialog(
          title: const Text('Send a test greeting'),
          content: Column(mainAxisSize: MainAxisSize.min, children: [
            TextField(controller: phone, keyboardType: TextInputType.phone, decoration: InputDecoration(labelText: tr('Phone (10 digits)'))),
            const SizedBox(height: 8),
            SegmentedButton<String>(
              showSelectedIcon: false,
              segments: const [
                ButtonSegment(value: 'birthday', label: Text('Birthday')),
                ButtonSegment(value: 'anniversary', label: Text('Anniversary')),
              ],
              selected: {occasion},
              onSelectionChanged: (s) => setD(() => occasion = s.first),
            ),
          ]),
          actions: [
            TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Cancel')),
            FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Send')),
          ],
        ),
      ),
    );
    if (go != true || !mounted) return;
    try {
      await ref
          .read(restaurantRepoProvider)
          .api
          .postVoid('/api/v1/special-customers/settings/test', body: {'phone': phone.text.trim(), 'occasion': occasion});
      if (mounted) showAppSnack(context, 'Test greeting sent');
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  Widget _occasion(String occ, String title) {
    final r = _rule(occ);
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(borderRadius: BorderRadius.circular(14), border: Border.all(color: AppColors.lineSoft)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          value: r['enabled'] == true,
          onChanged: (v) => setState(() => r['enabled'] = v),
          title: Text('$title Offer', style: AppText.title),
        ),
        if (r['enabled'] == true) ...[
          SegmentedButton<String>(
            showSelectedIcon: false,
            segments: const [ButtonSegment(value: 'percent', label: Text('%')), ButtonSegment(value: 'flat', label: Text('Flat ₹'))],
            selected: {r['type'] == 'flat' ? 'flat' : 'percent'},
            onSelectionChanged: (s) => setState(() => r['type'] = s.first),
          ),
          const SizedBox(height: 8),
          TextField(
            controller: _c('$occ.value', r['value']),
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            decoration: InputDecoration(labelText: tr('Value')),
          ),
          const SizedBox(height: 8),
          SegmentedButton<String>(
            showSelectedIcon: false,
            segments: const [
              ButtonSegment(value: 'same-day', label: Text('Same day')),
              ButtonSegment(value: 'range', label: Text('Days around')),
            ],
            selected: {r['window'] == 'range' ? 'range' : 'same-day'},
            onSelectionChanged: (s) => setState(() => r['window'] = s.first),
          ),
          if (r['window'] == 'range')
            Row(children: [
              Expanded(
                  child: TextField(
                      controller: _c('$occ.before', r['daysBefore']),
                      keyboardType: TextInputType.number,
                      decoration: InputDecoration(labelText: tr('Days before')))),
              const SizedBox(width: 10),
              Expanded(
                  child: TextField(
                      controller: _c('$occ.after', r['daysAfter']),
                      keyboardType: TextInputType.number,
                      decoration: InputDecoration(labelText: tr('Days after')))),
            ]),
        ],
      ]),
    );
  }

  @override
  Widget build(BuildContext context) => SafeArea(
        child: SizedBox(
          height: MediaQuery.sizeOf(context).height * 0.88,
          child: _s == null
              ? Center(child: _error != null ? Text(_error!) : const CircularProgressIndicator())
              : ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 20), children: [
                  const Text('Offer Settings', style: AppText.h2),
                  const Text('Once per occasion per year. A customer\'s own offer replaces the common one.',
                      style: AppText.caption),
                  const SizedBox(height: 12),
                  _occasion('birthday', 'Birthday'),
                  _occasion('anniversary', 'Anniversary'),
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration:
                        BoxDecoration(borderRadius: BorderRadius.circular(14), border: Border.all(color: AppColors.lineSoft)),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                      SwitchListTile(
                        contentPadding: EdgeInsets.zero,
                        value: _wa['enabled'] == true,
                        onChanged: (v) => setState(() => _wa['enabled'] = v),
                        title: const Text('WhatsApp greetings', style: AppText.title),
                        subtitle: const Text('Sent once per occasion per year, to customers who agreed.', style: AppText.caption),
                      ),
                      if (_wa['enabled'] == true) ...[
                        Row(children: [
                          Expanded(
                              child: TextField(
                                  controller: _c('wa.time', _wa['time'] ?? '10:00'),
                                  decoration: InputDecoration(labelText: tr('Time (India, HH:MM)')))),
                          const SizedBox(width: 10),
                          Expanded(
                              child: TextField(
                                  controller: _c('wa.before', _wa['daysBefore']),
                                  keyboardType: TextInputType.number,
                                  decoration: InputDecoration(labelText: tr('Days before')))),
                        ]),
                        const SizedBox(height: 8),
                        TextField(
                            controller: _c('wa.bmsg', _wa['birthdayMessage']),
                            maxLines: 3,
                            decoration: InputDecoration(labelText: tr('Birthday message'))),
                        const SizedBox(height: 8),
                        TextField(
                            controller: _c('wa.amsg', _wa['anniversaryMessage']),
                            maxLines: 3,
                            decoration: InputDecoration(labelText: tr('Anniversary message'))),
                        const SizedBox(height: 4),
                        const Text('You can use {name} {property} {offer} {date} {validity}', style: AppText.caption),
                        TextButton.icon(
                            onPressed: _test, icon: const Icon(Icons.send_rounded), label: const Text('Send a test')),
                      ],
                    ]),
                  ),
                  if (_error != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 8),
                      child: Text(_error!, style: const TextStyle(color: AppColors.error)),
                    ),
                  const SizedBox(height: 12),
                  FilledButton(
                    style: FilledButton.styleFrom(backgroundColor: _pink),
                    onPressed: _busy ? null : _save,
                    child: Text(_busy ? 'Saving…' : 'Save settings'),
                  ),
                ]),
        ),
      );
}
