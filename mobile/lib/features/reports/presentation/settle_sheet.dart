import '../../../core/i18n/material.dart';
import '../../../shared/widgets/cheque_photo_field.dart';
import '../../../core/naming.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';

/// Web "Settle Now" dialog: no method is pre-selected (staff must choose), Cheque and Bank Transfer
/// need their reference details (the server rejects them without), UPI / Card references are
/// optional, HO Advance is a plain ledger tag, and a pending bill can be settled across several
/// methods (Split, whose legs also accept HO Advance).
/// Pops with the request body for `PATCH /pos/transactions/:id/settle`, or null when dismissed.
class SettleSheet extends StatefulWidget {
  const SettleSheet({
    super.key,
    required this.billNo,
    required this.amount,
    this.paymentDate,
    this.cardUpiMandatory = false,
    this.roomLeg = false,
  });
  final String billNo;
  final double amount;
  /// Web "Payment Date" (2026-10-22): defaults to the business date; sent as `paymentDate`
  /// (server applies it to a genuine BTC / split-BTC settlement). Null = field absent.
  final String? paymentDate;
  /// printConfig.cardUpiDetailsMandatory — Card No. / UPI Transaction ID become required.
  final bool cardUpiMandatory;
  /// A split bill's room-posted leg: web hides Split and Payment Date for it.
  final bool roomLeg;

  @override
  State<SettleSheet> createState() => _SettleSheetState();
}

class _SettleSheetState extends State<SettleSheet> {
  static const _methods = [
    'cash', 'card', 'upi', 'banktransfer', 'check', 'hoadvance'
  ];
  static const _legMethods = [
    'cash', 'card', 'upi', 'banktransfer', 'hoadvance'
  ];

  String _method = '';
  bool _split = false;
  String? _error;

  String _chequeImg = '';
  final _chequeNo = TextEditingController();
  final _chequeDate = TextEditingController();
  final _chequeBank = TextEditingController();
  final _bankName = TextEditingController();
  final _utr = TextEditingController();
  final _upiTxn = TextEditingController();
  final _cardNo = TextEditingController();
  final _cardUtr = TextEditingController();
  String _upiApp = '';
  late final _payDate = TextEditingController(text: widget.paymentDate ?? '');
  static const _upiApps = ['PhonePe', 'Google Pay', 'Paytm', 'BHIM UPI', 'Amazon Pay', 'Other'];
  final _legs = <_SettleLeg>[];

  @override
  void initState() {
    super.initState();
    _legs.add(_SettleLeg('cash'));
    _legs.add(_SettleLeg('card'));
  }

  /// Web "+ Add Split": a new leg on a method not used yet (a method may appear only once).
  void _addLeg() {
    final used = {for (final l in _legs) l.method};
    final free = _legMethods.where((m) => !used.contains(m));
    if (free.isEmpty) return;
    setState(() {
      _legs.add(_SettleLeg(free.first));
      _error = null;
    });
  }

  void _removeLeg(int i) {
    setState(() {
      _legs.removeAt(i).dispose();
      _autoFilled.clear();
      _error = null;
    });
  }

  @override
  void dispose() {
    for (final c in [_chequeNo, _chequeDate, _chequeBank, _bankName, _utr, _upiTxn, _cardNo, _cardUtr, _payDate]) {
      c.dispose();
    }
    for (final l in _legs) {
      l.dispose();
    }
    super.dispose();
  }

  double get _legTotal => _legs.fold(0.0, (s, l) => s + (double.tryParse(l.amount.text) ?? 0));

  /// Legs filled in by the sheet (not typed) — cleared again when another amount is edited so a
  /// different split can be entered freely (same behaviour as the Process Payment sheet / web).
  final Set<int> _autoFilled = {};

  /// After an amount is typed, if exactly ONE leg is still empty it gets the remaining balance.
  void _onLegAmountChanged(int idx) {
    for (final i in _autoFilled) {
      if (i != idx && i < _legs.length) _legs[i].amount.clear();
    }
    _autoFilled.clear();
    final empty = [
      for (var i = 0; i < _legs.length; i++)
        if (_legs[i].amount.text.trim().isEmpty) i
    ];
    if (empty.length == 1) {
      final others = _legs.asMap().entries
          .where((e) => e.key != empty.first)
          .fold(0.0, (s, e) => s + (double.tryParse(e.value.amount.text) ?? 0));
      final remaining = double.parse((widget.amount - others).toStringAsFixed(2));
      if (remaining > 0) {
        _legs[empty.first].amount.text = remaining.toStringAsFixed(2);
        _autoFilled.add(empty.first);
      }
    }
    setState(() => _error = null);
  }

  Widget _field(String label, TextEditingController c,
      {TextInputType? type, String? hint, VoidCallback? onTap, bool readOnly = false}) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(label, style: AppText.caption.copyWith(fontWeight: FontWeight.w700)),
        const SizedBox(height: 4),
        TextField(
            controller: c,
            keyboardType: type,
            readOnly: readOnly,
            onTap: onTap,
            onChanged: (_) => setState(() => _error = null),
            decoration: InputDecoration(isDense: true, hintText: tr(hint))),
      ]),
    );
  }

  void _confirm() {
    if (_split) {
      final legs = [
        for (final l in _legs)
          if ((double.tryParse(l.amount.text) ?? 0) > 0) l.toJson()
      ];
      if (legs.length < 2) {
        return setState(() => _error = 'Split needs at least 2 payment methods with an amount.');
      }
      // Web + server (posController settleTransaction, 2026-11-26): no method twice.
      if (legs.map((l) => l['method']).toSet().length != legs.length) {
        return setState(() => _error = 'Each split leg must use a different payment method.');
      }
      if ((_legTotal - widget.amount).abs() > 1) {
        return setState(() => _error =
            'Split amounts must add up to ${inr(widget.amount)} (now ${inr(_legTotal)}).');
      }
      // Tenant.cardUpiDetailsMandatory applies to each part (server splitLegDetails.js, 2026-11-30).
      if (widget.cardUpiMandatory) {
        if (legs.any((l) => l['method'] == 'card' && (l['cardNo'] ?? '').toString().isEmpty)) {
          return setState(() => _error = 'Card No. is required for the card part of the split payment.');
        }
        if (legs.any((l) => l['method'] == 'upi' && (l['upiTransactionId'] ?? '').toString().isEmpty)) {
          return setState(() => _error = 'Transaction ID is required for the UPI part of the split payment.');
        }
      }
      Navigator.of(context).pop({
        'paymentMethod': 'split',
        'splitPayments': legs,
        if (_payDate.text.trim().isNotEmpty && !widget.roomLeg) 'paymentDate': _payDate.text.trim(),
      });
      return;
    }
    if (_method.isEmpty) return setState(() => _error = 'Choose how the customer paid.');
    final body = <String, dynamic>{'paymentMethod': _method};
    if (_method == 'check') {
      if (_chequeNo.text.trim().isEmpty ||
          _chequeDate.text.trim().isEmpty ||
          _chequeBank.text.trim().isEmpty) {
        return setState(() => _error = 'Cheque No., Cheque Date and Bank Name are required.');
      }
      body['chequeDetails'] = {
        'chequeNo': _chequeNo.text.trim(),
        'chequeDate': _chequeDate.text.trim(),
        'bankName': _chequeBank.text.trim(),
        if (_chequeImg.isNotEmpty) 'chequeImageUrl': _chequeImg,
      };
    } else if (_method == 'banktransfer') {
      if (_bankName.text.trim().isEmpty || _utr.text.trim().isEmpty) {
        return setState(() => _error = 'Bank Name and UTR ID are required for a bank transfer.');
      }
      body['bankTransferDetails'] = {'bankName': _bankName.text.trim(), 'utrId': _utr.text.trim()};
    } else if (_method == 'upi') {
      if (widget.cardUpiMandatory && _upiTxn.text.trim().isEmpty) {
        return setState(() => _error = 'UPI Transaction ID is required.');
      }
      if (_upiTxn.text.trim().isNotEmpty || _upiApp.isNotEmpty) {
        body['upiDetails'] = {'transactionId': _upiTxn.text.trim(), 'app': _upiApp};
      }
    } else if (_method == 'card') {
      if (widget.cardUpiMandatory && _cardNo.text.trim().isEmpty) {
        return setState(() => _error = 'Card No. is required.');
      }
      if (_cardNo.text.trim().isNotEmpty || _cardUtr.text.trim().isNotEmpty) {
        body['cardDetails'] = {'cardNo': _cardNo.text.trim(), 'utrId': _cardUtr.text.trim()};
      }
    }
    if (_payDate.text.trim().isNotEmpty && !widget.roomLeg) body['paymentDate'] = _payDate.text.trim();
    Navigator.of(context).pop(body);
  }

  Future<void> _pickPayDate() async {
    final now = DateTime.now();
    final cur = DateTime.tryParse(_payDate.text.trim()) ?? now;
    final d = await showDatePicker(
        context: context,
        initialDate: cur,
        firstDate: DateTime(now.year - 2),
        lastDate: DateTime(now.year + 1));
    if (d == null) return;
    setState(() => _payDate.text =
        '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}');
  }

  Future<void> _pickDate() async {
    final now = DateTime.now();
    final d = await showDatePicker(
        context: context,
        initialDate: now,
        firstDate: DateTime(now.year - 1),
        lastDate: DateTime(now.year + 1));
    if (d == null) return;
    setState(() {
      _chequeDate.text =
          '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
      _error = null;
    });
  }

  /// One split leg: method + amount, plus the optional UPI / Card references web captures per leg.
  Widget _legEditor(int i) {
    final leg = _legs[i];
    return Padding(
      key: ObjectKey(leg),
      padding: const EdgeInsets.only(bottom: 10),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          SizedBox(
            width: 134,
            child: DropdownButtonFormField<String>(
              key: ValueKey('leg$i-${leg.method}'),
              initialValue: leg.method,
              isDense: true,
              isExpanded: true,
              items: [
                for (final m in _legMethods)
                  DropdownMenuItem(value: m, child: Text(paymentMethodLabel(m)))
              ],
              onChanged: (v) => setState(() => leg.method = v ?? leg.method),
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: TextField(
              controller: leg.amount,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              onChanged: (_) => _onLegAmountChanged(i),
              decoration: InputDecoration(isDense: true, prefixText: '₹ ', hintText: tr('Amount ${i + 1}')),
            ),
          ),
          if (_legs.length > 2)
            IconButton(
                tooltip: tr('Remove leg ${i + 1}'),
                icon: const Icon(Icons.delete_outline_rounded, size: 18),
                onPressed: () => _removeLeg(i)),
        ]),
        if (leg.method == 'upi')
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Row(children: [
              Expanded(
                child: TextField(
                    controller: leg.upiTxn,
                    decoration: InputDecoration(
                        isDense: true,
                        hintText: tr(widget.cardUpiMandatory ? 'Transaction ID *' : 'Transaction ID (optional)'))),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: DropdownButtonFormField<String>(
                  key: ValueKey('app$i-${leg.upiApp}'),
                  initialValue: leg.upiApp,
                  isDense: true,
                  isExpanded: true,
                  items: [
                    const DropdownMenuItem(value: '', child: Text('Payment App')),
                    for (final a in _upiApps) DropdownMenuItem(value: a, child: Text(a)),
                  ],
                  onChanged: (v) => setState(() => leg.upiApp = v ?? ''),
                ),
              ),
            ]),
          ),
        if (leg.method == 'card')
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Row(children: [
              Expanded(
                child: TextField(
                    controller: leg.cardNo,
                    keyboardType: TextInputType.number,
                    decoration: InputDecoration(
                        isDense: true, hintText: tr(widget.cardUpiMandatory ? 'Card No. *' : 'Card No. (optional)'))),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: TextField(
                    controller: leg.cardUtr,
                    decoration: InputDecoration(isDense: true, hintText: tr('UTR ID (optional)'))),
              ),
            ]),
          ),
      ]),
    );
  }

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.of(context).viewInsets.bottom;
    final remaining = widget.amount - _legTotal;
    return SafeArea(
      child: SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(20, 0, 20, 20 + bottom),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('Settle ${widget.billNo} • ${inr(widget.amount)}', style: AppText.h3),
          const SizedBox(height: 12),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final m in _methods)
              ChoiceChip(
                  label: Text(paymentMethodLabel(m)),
                  selected: !_split && _method == m,
                  onSelected: (_) => setState(() {
                        _split = false;
                        _method = m;
                        _error = null;
                      })),
            if (!widget.roomLeg)
            ChoiceChip(
                label: const Text('Split Payment'),
                selected: _split,
                onSelected: (_) => setState(() {
                      _split = !_split;
                      _error = null;
                      // Autofill: divide the bill across both legs so staff
                      // only adjust the split instead of retyping the total.
                      if (_split &&
                          _legs.length >= 2 &&
                          _legs.every((l) =>
                              (double.tryParse(l.amount.text) ?? 0) ==
                              0)) {
                        final half =
                            (widget.amount / 2 * 100).round() / 100;
                        _legs[0].amount.text = half.toStringAsFixed(2);
                        _legs[1].amount.text =
                            (widget.amount - half).toStringAsFixed(2);
                        _autoFilled
                          ..clear()
                          ..addAll([0, 1]);
                      }
                    })),
          ]),
          const SizedBox(height: 14),
          if (_split) ...[
            for (var i = 0; i < _legs.length; i++) _legEditor(i),
            if (_legs.length < _legMethods.length)
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton.icon(
                    onPressed: _addLeg,
                    icon: const Icon(Icons.add_rounded, size: 18),
                    label: const Text('Add Split')),
              ),
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Text('Remaining ${inr(remaining)}',
                  style: AppText.bodySm.copyWith(
                      fontWeight: FontWeight.w700,
                      color: remaining.abs() <= 1 ? AppColors.successDark : AppColors.primaryDeep)),
            ),
          ] else if (_method == 'check') ...[
            _field('Cheque No. *', _chequeNo, type: TextInputType.number),
            _field('Cheque Date *', _chequeDate, hint: 'Pick a date', readOnly: true, onTap: _pickDate),
            _field('Bank Name *', _chequeBank),
            ChequePhotoField(url: _chequeImg, onChanged: (u) => setState(() => _chequeImg = u)),
          ] else if (_method == 'banktransfer') ...[
            _field('Bank Name *', _bankName),
            _field('UTR ID *', _utr),
          ] else if (_method == 'hoadvance')
            Container(
              margin: const EdgeInsets.only(bottom: 10),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: AppColors.primaryFaint,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: AppColors.lineSoft),
              ),
              child: const Row(children: [
                Icon(Icons.account_balance_rounded,
                    size: 18, color: AppColors.primaryDeep),
                SizedBox(width: 8),
                Expanded(
                  child: Text(
                      'Tagged against the HO advance ledger — no money changes hands at the counter.',
                      style: TextStyle(
                          fontSize: 12.5,
                          fontWeight: FontWeight.w600,
                          color: AppColors.slate,
                          height: 1.45)),
                ),
              ]),
            )
          else if (_method == 'upi') ...[
            _field(widget.cardUpiMandatory ? 'UPI Transaction ID *' : 'UPI Transaction ID (optional)', _upiTxn),
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Wrap(spacing: 6, children: [
                for (final a in _upiApps)
                  ChoiceChip(
                      label: Text(a),
                      selected: _upiApp == a,
                      onSelected: (v) => setState(() => _upiApp = v ? a : '')),
              ]),
            ),
          ] else if (_method == 'card') ...[
            _field(widget.cardUpiMandatory ? 'Card No. *' : 'Card No. (optional)', _cardNo, type: TextInputType.number),
            _field('Card UTR ID (optional)', _cardUtr),
          ],
          if (widget.paymentDate != null && !widget.roomLeg)
            _field('Payment Date', _payDate, hint: 'Pick a date', readOnly: true, onTap: _pickPayDate),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Text(_error!,
                  style: AppText.bodySm
                      .copyWith(color: AppColors.errorDark, fontWeight: FontWeight.w700)),
            ),
          FilledButton(onPressed: _confirm, child: const Text('Confirm settlement')),
        ]),
      ),
    );
  }
}

class _SettleLeg {
  _SettleLeg(this.method);
  String method;
  String upiApp = '';
  final amount = TextEditingController();
  final upiTxn = TextEditingController();
  final cardNo = TextEditingController();
  final cardUtr = TextEditingController();

  /// Web settle split leg: references go with their own method only.
  Map<String, dynamic> toJson() => {
        'method': method,
        'amount': double.parse(amount.text),
        if (method == 'upi' && upiTxn.text.trim().isNotEmpty) 'upiTransactionId': upiTxn.text.trim(),
        if (method == 'upi' && upiApp.isNotEmpty) 'upiApp': upiApp,
        if (method == 'card' && cardNo.text.trim().isNotEmpty) 'cardNo': cardNo.text.trim(),
        if (method == 'card' && cardUtr.text.trim().isNotEmpty) 'cardUtrId': cardUtr.text.trim(),
      };

  void dispose() {
    amount.dispose();
    upiTxn.dispose();
    cardNo.dispose();
    cardUtr.dispose();
  }
}
