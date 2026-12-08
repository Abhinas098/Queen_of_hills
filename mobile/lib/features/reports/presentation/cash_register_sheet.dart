import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/data/restaurant_repository.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../shared/widgets/fields.dart';

/// Web CashierReport "Cash Register" dialog: for ONE cashier (taken from the tapped report row —
/// the server keys records by the cashier's user id, never a typed name) and one business date,
/// set Opening Cash / Actual (closing) Cash and log Cash Paid Out entries.
class CashRegisterSheet extends ConsumerStatefulWidget {
  const CashRegisterSheet({
    super.key,
    required this.cashierId,
    required this.cashierName,
    required this.date,
    this.onSaved,
  });
  final String cashierId;
  final String cashierName;
  final DateTime date;
  final VoidCallback? onSaved;

  @override
  ConsumerState<CashRegisterSheet> createState() => _CashRegisterSheetState();
}

class _CashRegisterSheetState extends ConsumerState<CashRegisterSheet> {
  late DateTime _date = widget.date;
  final _opening = TextEditingController();
  final _actual = TextEditingController();
  final _paidAmount = TextEditingController();
  final _paidReason = TextEditingController();
  List<Map<String, dynamic>> _entries = [];
  bool _loading = true;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    for (final c in [_opening, _actual, _paidAmount, _paidReason]) {
      c.dispose();
    }
    super.dispose();
  }

  String get _dateStr =>
      '${_date.year}-${_date.month.toString().padLeft(2, '0')}-${_date.day.toString().padLeft(2, '0')}';

  String _num(dynamic v) {
    if (v == null) return '';
    final d = toDouble(v);
    return d == d.roundToDouble() ? d.toStringAsFixed(0) : d.toString();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final r = await ref
          .read(restaurantRepoProvider)
          .cashRecord(cashier: widget.cashierId, date: _dateStr);
      _opening.text = r == null ? '' : _num(r['openingCash']);
      _actual.text = r == null ? '' : _num(r['actualCash']);
      final e = r?['cashPaidOutEntries'];
      _entries = e is List ? [for (final x in e) if (x is Map) Map<String, dynamic>.from(x)] : [];
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _pickDate() async {
    final d = await showDatePicker(
        context: context,
        initialDate: _date,
        firstDate: DateTime(2023),
        lastDate: DateTime.now());
    if (d == null) return;
    _date = d;
    _load();
  }

  Future<void> _save() async {
    setState(() => _busy = true);
    try {
      await ref.read(restaurantRepoProvider).saveCashRecord({
        'cashier': widget.cashierId,
        'businessDate': _dateStr,
        'openingCash': double.tryParse(_opening.text.trim()) ?? 0,
        if (_actual.text.trim().isNotEmpty) 'actualCash': double.tryParse(_actual.text.trim()) ?? 0,
      });
      widget.onSaved?.call();
      if (mounted) showAppSnack(context, 'Cash record saved');
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _addPaidOut() async {
    final a = double.tryParse(_paidAmount.text.trim());
    if (a == null || a <= 0) {
      showAppSnack(context, 'Enter a paid-out amount greater than zero.', error: true);
      return;
    }
    setState(() => _busy = true);
    try {
      await ref.read(restaurantRepoProvider).addCashierPaidOut({
        'cashier': widget.cashierId,
        'businessDate': _dateStr,
        'amount': a,
        'reason': _paidReason.text.trim(),
      });
      _paidAmount.clear();
      _paidReason.clear();
      widget.onSaved?.call();
      await _load();
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Server timestamps are UTC ISO strings — show them in the device's local time.
  Widget? _when(dynamic raw) {
    final d = DateTime.tryParse((raw ?? '').toString())?.toLocal();
    if (d == null) return null;
    String two(int n) => n.toString().padLeft(2, '0');
    return Text('${d.year}-${two(d.month)}-${two(d.day)} ${two(d.hour)}:${two(d.minute)}');
  }

  Widget _label(String t) => Padding(
        padding: const EdgeInsets.only(bottom: 4),
        child: Text(t, style: AppText.caption.copyWith(fontWeight: FontWeight.w700)),
      );

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.of(context).viewInsets.bottom;
    return SafeArea(
      child: SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(20, 0, 20, 20 + bottom),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('Cash Register', style: AppText.h3),
          const SizedBox(height: 2),
          Text(widget.cashierName, style: AppText.bodySm.copyWith(color: AppColors.muted)),
          const SizedBox(height: 14),
          _label('Business Date *'),
          OutlinedButton.icon(
              onPressed: _pickDate,
              icon: const Icon(Icons.calendar_month_rounded, size: 18),
              label: Align(alignment: Alignment.centerLeft, child: Text(_dateStr))),
          const SizedBox(height: 14),
          if (_loading)
            const Padding(padding: EdgeInsets.symmetric(vertical: 28), child: Center(child: CircularProgressIndicator()))
          else ...[
            Row(children: [
              Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                _label('Opening Cash'),
                TextField(
                    controller: _opening,
                    keyboardType: const TextInputType.numberWithOptions(decimal: true),
                    decoration: const InputDecoration(isDense: true, prefixText: '₹ ')),
              ])),
              const SizedBox(width: 12),
              Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                _label('Actual (Closing) Cash'),
                TextField(
                    controller: _actual,
                    keyboardType: const TextInputType.numberWithOptions(decimal: true),
                    decoration: const InputDecoration(isDense: true, prefixText: '₹ ')),
              ])),
            ]),
            const SizedBox(height: 12),
            FilledButton(
                onPressed: _busy ? null : _save, child: const Text('Save Opening / Actual Cash')),
            const Divider(height: 28),
            Text('Cash Paid Out', style: AppText.title),
            const SizedBox(height: 8),
            Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
              Expanded(
                  flex: 4,
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    _label('Amount'),
                    TextField(
                        controller: _paidAmount,
                        keyboardType: const TextInputType.numberWithOptions(decimal: true),
                        decoration: const InputDecoration(isDense: true, prefixText: '₹ ')),
                  ])),
              const SizedBox(width: 10),
              Expanded(
                  flex: 5,
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    _label('Reason'),
                    TextField(controller: _paidReason, decoration: const InputDecoration(isDense: true)),
                  ])),
              const SizedBox(width: 6),
              IconButton.filled(
                  tooltip: tr('Add paid-out entry'),
                  onPressed: _busy ? null : _addPaidOut,
                  icon: const Icon(Icons.add_rounded)),
            ]),
            const SizedBox(height: 10),
            if (_entries.isEmpty)
              Text('No paid-out entries for this date',
                  style: AppText.caption.copyWith(color: AppColors.muted))
            else
              for (final e in _entries)
                ListTile(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  title: Text('${inr(toDouble(e['amount']))} — ${(e['reason'] ?? '').toString().isEmpty ? 'No reason given' : e['reason']}'),
                  subtitle: _when(e['at']),
                ),
          ],
        ]),
      ),
    );
  }
}
