import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/billing/gstin_lookup.dart';
import '../../../core/data/restaurant_repository.dart';
import '../../../core/naming.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../core/utils/gstin.dart';
import '../../../shared/widgets/cheque_photo_field.dart';
import '../../../shared/widgets/fields.dart';
import '../../auth/auth_state.dart';
import '../../kitchen/data/ops_models.dart';
import 'remark_dialog.dart';

/// Web Billing Register **Edit** dialog (`handleEditSave` → `PATCH /pos/transactions/:id/edit-info`,
/// + `PATCH …/retag-room` for "Change Room"):
///  * guest / company / GST / billing address / state / state code / PIN (hidden after the Final
///    Bill is printed unless Super Admin — the server rejects those keys outright otherwise),
///  * Bill Date correction (reason mandatory when it changes),
///  * payment-method correction with its reference details — whole bill (Cash / Card / UPI /
///    Wallet / Cheque / Bank Transfer / HO Advance / BTC) or **Split** re-tagging (≥ 2 legs that
///    add up to the bill total, each leg with its own bank/UPI/card reference),
///  * Change Room (hotel module): move the bill to another checked-in guest, or "Not Applicable".
/// `paymentMethod` is only sent when it actually changed — same as web.
class BillEditSheet extends ConsumerStatefulWidget {
  final PosTransaction tx;
  final VoidCallback onSaved;
  const BillEditSheet({super.key, required this.tx, required this.onSaved});

  @override
  ConsumerState<BillEditSheet> createState() => _BillEditSheetState();
}

class _Leg {
  String method;
  final amount = TextEditingController();
  final bankName = TextEditingController();
  final utrId = TextEditingController();
  final upiTxn = TextEditingController();
  String upiApp = '';
  final cardNo = TextEditingController();
  final cardUtr = TextEditingController();
  _Leg(this.method);
  void dispose() {
    for (final c in [amount, bankName, utrId, upiTxn, cardNo, cardUtr]) {
      c.dispose();
    }
  }
}

class _BillEditSheetState extends ConsumerState<BillEditSheet> {
  static const _editablePm = ['cash', 'card', 'upi', 'wallet', 'check', 'banktransfer', 'hoadvance', 'btc'];
  static const _legPm = ['cash', 'card', 'upi', 'banktransfer', 'btc', 'hoadvance'];
  static const _upiApps = ['PhonePe', 'Google Pay', 'Paytm', 'BHIM UPI', 'Amazon Pay', 'Other'];

  late final PosTransaction tx = widget.tx;
  late final name = TextEditingController(text: tx.customerName);
  late final phone = TextEditingController(text: tx.customerPhone);
  late final company = TextEditingController(text: tx.companyName);
  late final gstin = TextEditingController(text: tx.gstin);
  /// Last GSTIN looked up, so editing other fields never re-fills over a manual correction.
  late String _gstFetched = tx.gstin.trim().toUpperCase();
  bool _gstBusy = false;
  late final address = TextEditingController(text: tx.billingAddress);
  late final state = TextEditingController(text: tx.billingState);
  late final stateCode = TextEditingController(text: tx.billingStateCode);
  late final pincode = TextEditingController(text: tx.billingPincode);
  late final bizDate = TextEditingController(text: _origBizDate);
  final reason = TextEditingController();

  // payment details (whole-bill)
  final chequeNo = TextEditingController();
  final chequeDate = TextEditingController();
  final chequeBank = TextEditingController();
  String chequeImg = '';
  final bankName = TextEditingController();
  final utrId = TextEditingController();
  final upiTxn = TextEditingController();
  String upiApp = '';
  final cardNo = TextEditingController();
  final cardUtr = TextEditingController();

  late String method;
  late bool isSplit;
  final legs = <_Leg>[];

  // room
  bool _roomsLoading = false;
  List<Map<String, dynamic>> _bookings = const [];
  String _roomId = ''; // '' = Not Applicable
  late final String _origRoomId = (tx.raw['hotelBookingId'] ?? '').toString();

  bool _busy = false;
  String? _error;

  // Discount (web EditBillDiscount + billDiscountForm.js, Tenant.billDiscountEditEnabled). The switch
  // starts on for a discounted bill; saving with it off removes the discount. The server works out
  // the saved amounts (subtotal, tax, round off).
  late bool _discOn = tx.discountAmount > 0;
  String _discMode = 'flat'; // flat | percent
  late final _discValue = TextEditingController(text: tx.discountAmount > 0 ? _num(tx.discountAmount) : '');
  late String _discType = () {
    final t = (tx.raw['discountType'] ?? 'general').toString();
    return const ['general', 'staff', 'promotional'].contains(t) ? t : 'general';
  }();
  final _discReason = TextEditingController();

  bool get _discountFeature => ref.read(currentUserProvider)?.printConfig['billDiscountEditEnabled'] == true;

  /// Web `discountLockReason`: why this bill's discount cannot be changed here ('' = it can).
  String get _discLock {
    final r = tx.raw;
    if (tx.isProvisional) return 'This bill is not paid yet. Change the discount on the payment screen.';
    if (r['postToRoom'] == true && r['settledViaHotel'] == true) return 'This bill has already been collected through the hotel.';
    if (tx.paymentMethod == 'room' && r['postToRoom'] != true) return 'This bill was settled with a room.';
    if (tx.splitPayments.any((l) => l['method'] == 'room')) return 'Part of this bill is posted to a room.';
    if (tx.paymentMethod == 'onaccount') return 'This bill was paid from an On Account balance.';
    return '';
  }

  static double _r2(double v) => (v * 100).round() / 100;

  /// Web `discountState`: the new discount, whether it changed, an input problem, and an estimate.
  ({double gross, double amount, bool changed, String problem, double newSubtotal, double? total}) get _disc {
    final old = tx.discountAmount;
    final gross = _r2(tx.subtotal + old);
    final value = _discOn ? (double.tryParse(_discValue.text.trim()) ?? 0) : 0.0;
    final amount = _r2(_discMode == 'percent' ? gross * value / 100 : value);
    final changed = _discLock.isEmpty && (amount - old).abs() > 0.005;
    final problem = value < 0 || amount > gross ? 'Discount cannot be more than the amount before discount' : '';
    final newSub = _r2((gross - amount).clamp(0, double.infinity).toDouble());
    final tax = tx.subtotal > 0 ? tx.taxAmount * newSub / tx.subtotal : null;
    return (
      gross: gross,
      amount: amount,
      changed: changed,
      problem: problem,
      newSubtotal: newSub,
      total: tax == null ? null : (newSub + tax + tx.serviceCharge).roundToDouble(),
    );
  }

  String get _origBizDate {
    if (tx.businessDate.isNotEmpty) return tx.businessDate.length >= 10 ? tx.businessDate.substring(0, 10) : tx.businessDate;
    final d = DateTime.tryParse(tx.createdAt);
    return d == null ? '' : dayStr(d.toLocal());
  }

  Map<String, dynamic> _rm(String k) =>
      tx.raw[k] is Map ? Map<String, dynamic>.from(tx.raw[k] as Map) : <String, dynamic>{};

  @override
  void initState() {
    super.initState();
    final pm = tx.paymentMethod.toLowerCase();
    isSplit = pm == 'split';
    // Web falls back to NO selection (not Cash) when the current method isn't editable, so Save
    // untouched can never silently relabel the bill.
    method = _editablePm.contains(pm) ? pm : '';
    final ch = _rm('chequeDetails');
    chequeNo.text = (ch['chequeNo'] ?? '').toString();
    final cd = (ch['chequeDate'] ?? '').toString();
    chequeDate.text = cd.length >= 10 ? cd.substring(0, 10) : cd;
    chequeBank.text = (ch['bankName'] ?? '').toString();
    chequeImg = (ch['chequeImageUrl'] ?? '').toString();
    final bt = _rm('bankTransferDetails');
    bankName.text = (bt['bankName'] ?? '').toString();
    utrId.text = (bt['utrId'] ?? '').toString();
    final up = _rm('upiDetails');
    upiTxn.text = (up['transactionId'] ?? '').toString();
    upiApp = (up['app'] ?? '').toString();
    final cr = _rm('cardDetails');
    cardNo.text = (cr['cardNo'] ?? '').toString();
    cardUtr.text = (cr['utrId'] ?? '').toString();

    // Split re-tagging: start from the legs the bill already has, else Cash + Card.
    if (isSplit && tx.splitPayments.length >= 2) {
      for (final p in tx.splitPayments) {
        final m = (p['method'] ?? '').toString().toLowerCase();
        final l = _Leg(_legPm.contains(m) ? m : 'cash');
        l.amount.text = _num(p['amount']);
        l.bankName.text = (p['bankName'] ?? '').toString();
        l.utrId.text = (p['utrId'] ?? '').toString();
        l.upiTxn.text = (p['upiTransactionId'] ?? '').toString();
        l.upiApp = (p['upiApp'] ?? '').toString();
        l.cardNo.text = (p['cardNo'] ?? '').toString();
        l.cardUtr.text = (p['cardUtrId'] ?? '').toString();
        legs.add(l);
      }
    } else {
      legs.addAll([_Leg('cash'), _Leg('card')]);
    }
    _roomId = _origRoomId;
    if (_hasHotel) _loadRooms();
  }

  String _num(dynamic v) {
    final d = toDouble(v);
    return d == 0 ? '' : (d == d.roundToDouble() ? d.toStringAsFixed(0) : d.toString());
  }

  bool get _hasHotel => (ref.read(currentUserProvider)?.modules ?? const []).contains('hotel');

  Future<void> _loadRooms() async {
    setState(() => _roomsLoading = true);
    try {
      final b = await ref.read(restaurantRepoProvider).checkedInBookings();
      if (mounted) setState(() => _bookings = b);
    } catch (_) {
      // optional — leave the list empty, "Not Applicable" still works
    } finally {
      if (mounted) setState(() => _roomsLoading = false);
    }
  }

  @override
  void dispose() {
    for (final c in [
      name, phone, company, gstin, address, state, stateCode, pincode, bizDate, reason, chequeNo,
      chequeDate, chequeBank, bankName, utrId, upiTxn, cardNo, cardUtr, _discValue, _discReason
    ]) {
      c.dispose();
    }
    for (final l in legs) {
      l.dispose();
    }
    super.dispose();
  }

  String get _effectivePm => isSplit ? 'split' : method;

  double get _legTotal => legs.fold<double>(0, (s, l) => s + (double.tryParse(l.amount.text.trim()) ?? 0));

  Widget _tf(String label, TextEditingController c,
      {TextInputType? type, int maxLines = 1, TextCapitalization cap = TextCapitalization.none, VoidCallback? onTap, bool readOnly = false}) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: TextField(
        controller: c,
        keyboardType: type,
        maxLines: maxLines,
        readOnly: readOnly,
        onTap: onTap,
        textCapitalization: cap,
        onChanged: (_) => setState(() {}),
        decoration: InputDecoration(labelText: tr(label)),
      ),
    );
  }

  /// Web GstinField auto-fill: company + billing address from a complete GSTIN.
  Future<void> _gstAutofill(String value) async {
    final g = value.trim().toUpperCase();
    if (!isValidGstin(g) || g == _gstFetched) return;
    _gstFetched = g;
    setState(() => _gstBusy = true);
    final found = await lookupGstin(ref.read(restaurantRepoProvider), g);
    if (!mounted) return;
    setState(() {
      _gstBusy = false;
      void put(TextEditingController c, String key) {
        final v = found[key];
        if (v != null) c.text = v;
      }

      put(company, 'company');
      put(address, 'address');
      put(state, 'state');
      put(stateCode, 'stateCode');
      put(pincode, 'pincode');
    });
  }

  Widget _gstinField() => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: TextField(
          controller: gstin,
          textCapitalization: TextCapitalization.characters,
          maxLength: 15,
          onChanged: (v) {
            setState(() {});
            _gstAutofill(v);
          },
          decoration: InputDecoration(
            labelText: tr('GSTIN'),
            counterText: '',
            suffixIcon: _gstBusy
                ? const Padding(
                    padding: EdgeInsets.all(12),
                    child: SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)))
                : (isValidGstin(gstin.text.trim().toUpperCase())
                    ? const Icon(Icons.check_circle_rounded, color: AppColors.successDark, size: 20)
                    : null),
          ),
        ),
      );

  Widget _head(String t) => Padding(
        padding: const EdgeInsets.only(top: 6, bottom: 8),
        child: Text(t, style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800, color: AppColors.slate)),
      );

  Future<void> _pickDate(TextEditingController c) async {
    final init = DateTime.tryParse(c.text) ?? DateTime.now();
    final d = await showDatePicker(
        context: context, initialDate: init, firstDate: DateTime(2020), lastDate: DateTime.now().add(const Duration(days: 365)));
    if (d != null) setState(() => c.text = dayStr(d));
  }

  Widget _upiAppPicker(String current, ValueChanged<String> on) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: DropdownButtonFormField<String>(
          initialValue: _upiApps.contains(current) ? current : null,
          isExpanded: true,
          decoration: InputDecoration(labelText: tr('UPI app (optional)')),
          items: [for (final a in _upiApps) DropdownMenuItem(value: a, child: Text(a))],
          onChanged: (v) => setState(() => on(v ?? '')),
        ),
      );

  List<Widget> _wholeDetails() {
    switch (method) {
      case 'check':
        return [
          _tf('Cheque No. *', chequeNo, type: TextInputType.number),
          _tf('Cheque Date *', chequeDate, readOnly: true, onTap: () => _pickDate(chequeDate)),
          _tf('Bank Name *', chequeBank, cap: TextCapitalization.words),
          ChequePhotoField(url: chequeImg, onChanged: (u) => setState(() => chequeImg = u)),
        ];
      case 'banktransfer':
        return [_tf('Bank Name *', bankName, cap: TextCapitalization.words), _tf('UTR ID *', utrId)];
      case 'upi':
        return [_upiAppPicker(upiApp, (v) => upiApp = v), _tf('Transaction ID', upiTxn)];
      case 'card':
        return [_tf('Card No. (last digits)', cardNo, type: TextInputType.number), _tf('UTR ID (optional)', cardUtr)];
    }
    return const [];
  }

  Widget _legEditor(int i) {
    final l = legs[i];
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
          color: Colors.white, borderRadius: BorderRadius.circular(12), border: Border.all(color: AppColors.lineSoft)),
      child: Column(children: [
        Row(children: [
          Expanded(
            flex: 5,
            child: DropdownButtonFormField<String>(
              initialValue: l.method,
              isExpanded: true,
              decoration: InputDecoration(labelText: tr('Method')),
              items: [for (final m in _legPm) DropdownMenuItem(value: m, child: Text(paymentMethodLabel(m)))],
              onChanged: (v) => setState(() => l.method = v ?? 'cash'),
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            flex: 4,
            child: TextField(
              controller: l.amount,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              onChanged: (_) => setState(() {}),
              decoration: InputDecoration(labelText: tr('Amount ₹')),
            ),
          ),
          if (legs.length > 2)
            IconButton(
                tooltip: tr('Remove leg'),
                icon: const Icon(Icons.close_rounded, size: 18),
                onPressed: () => setState(() => legs.removeAt(i).dispose())),
        ]),
        const SizedBox(height: 8),
        if (l.method == 'banktransfer') ...[
          TextField(controller: l.bankName, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: tr('Bank Name *'))),
          const SizedBox(height: 8),
          TextField(controller: l.utrId, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: tr('UTR ID *'))),
        ] else if (l.method == 'upi') ...[
          _upiAppPicker(l.upiApp, (v) => l.upiApp = v),
          TextField(controller: l.upiTxn, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: tr('Transaction ID'))),
        ] else if (l.method == 'card') ...[
          TextField(controller: l.cardNo, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: tr('Card No.'))),
          const SizedBox(height: 8),
          TextField(controller: l.cardUtr, decoration: InputDecoration(labelText: tr('UTR ID (optional)'))),
        ],
      ]),
    );
  }

  Future<void> _save() async {
    final pc = ref.read(currentUserProvider)?.printConfig ?? const <String, dynamic>{};
    final mandatory = pc['cardUpiDetailsMandatory'] == true;
    final eff = _effectivePm;
    final pmChanged = eff != tx.paymentMethod.toLowerCase();
    String? err;
    if (gstin.text.trim().isNotEmpty && !isValidGstin(gstin.text.trim())) err = 'GSTIN looks invalid (15 characters).';
    if (err == null && pmChanged && eff.isEmpty) err = 'Choose the payment method.';
    if (err == null && pmChanged && eff == 'check' && (chequeNo.text.trim().isEmpty || chequeDate.text.trim().isEmpty || chequeBank.text.trim().isEmpty)) {
      err = 'Cheque No., Date, and Bank Name are required for cheque payment';
    }
    if (err == null && pmChanged && eff == 'banktransfer' && (bankName.text.trim().isEmpty || utrId.text.trim().isEmpty)) {
      err = 'Bank Name and UTR ID are required for bank transfer payment';
    }
    if (err == null && pmChanged && mandatory && eff == 'card' && cardNo.text.trim().isEmpty) err = 'Card No. is required for card payment';
    if (err == null && pmChanged && mandatory && eff == 'upi' && upiTxn.text.trim().isEmpty) err = 'Transaction ID is required for UPI payment';
    if (err == null && pmChanged && eff == 'btc' && name.text.trim().isEmpty && company.text.trim().isEmpty) {
      err = 'Customer Name or Company Name is required for BTC';
    }
    if (err == null && pmChanged && eff == 'split') {
      final total = tx.total;
      if (legs.length < 2 || legs.any((l) => (double.tryParse(l.amount.text.trim()) ?? 0) <= 0)) {
        err = 'Add at least 2 valid split payment legs';
      } else if (legs.map((l) => l.method).toSet().length != legs.length) {
        // Web + server (posController updateTransactionInfo, 2026-11-26): no method twice.
        err = 'Each split leg must use a different payment method';
      } else if ((_legTotal - total).abs() > 1) {
        err = 'Split amounts (${inr(_legTotal)}) must add up to the bill total (${inr(total)})';
      } else if (legs.any((l) => l.method == 'banktransfer' && (l.bankName.text.trim().isEmpty || l.utrId.text.trim().isEmpty))) {
        err = 'Bank Name and UTR ID are required for a Bank Transfer split leg';
      } else if (mandatory && legs.any((l) => l.method == 'card' && l.cardNo.text.trim().isEmpty)) {
        err = 'Card No. is required for a Card split leg';
      } else if (mandatory && legs.any((l) => l.method == 'upi' && l.upiTxn.text.trim().isEmpty)) {
        err = 'Transaction ID is required for a UPI split leg';
      } else if (legs.any((l) => l.method == 'btc') && name.text.trim().isEmpty && company.text.trim().isEmpty) {
        err = 'Customer Name or Company Name is required for the BTC split leg';
      }
    }
    final dateChanged = bizDate.text.trim() != _origBizDate;
    if (err == null && dateChanged && reason.text.trim().isEmpty) err = 'A reason is required when changing the Bill Date';

    final user = ref.read(currentUserProvider);
    final role = (user?.role ?? '').toLowerCase().replaceAll('-', ' ');
    final isSuper = role == 'super admin' || role == 'admin';
    final canEditContent = !tx.finalBillPrinted || isSuper;

    final disc = _disc;
    final discChanged = _discountFeature && canEditContent && disc.changed;
    if (err == null && discChanged && disc.problem.isNotEmpty) err = disc.problem;
    if (err == null && discChanged && disc.amount > 0 && pc['discountReasonMandatory'] == true &&
        _discReason.text.trim().isEmpty) {
      err = 'Enter the discount reason';
    }
    if (err != null) {
      setState(() => _error = err);
      return;
    }

    // Remark popup (web handleEditSave): only when something changed and both switches are on.
    String? t(String v) => v.trim();
    final hasChanges = (canEditContent &&
            (t(name.text) != t(tx.customerName) ||
                t(phone.text) != t(tx.customerPhone) ||
                t(company.text) != t(tx.companyName) ||
                t(gstin.text).toString().toUpperCase() != t(tx.gstin).toString().toUpperCase() ||
                t(address.text) != t(tx.billingAddress) ||
                t(state.text) != t(tx.billingState) ||
                t(stateCode.text) != t(tx.billingStateCode) ||
                t(pincode.text) != t(tx.billingPincode))) ||
        dateChanged ||
        discChanged ||
        pmChanged ||
        (_hasHotel && _roomId != _origRoomId);
    String remark = '';
    if (hasChanges && billRemarkPopupOn(pc)) {
      final r = await askBillRemark(context, billNo: tx.billNo);
      if (r == null || !mounted) return;
      remark = r;
    }

    final payload = <String, dynamic>{
      if (canEditContent) ...{
        'custName': name.text.trim(),
        'customerPhone': phone.text.trim(),
        'companyName': company.text.trim(),
        'gstin': gstin.text.trim().toUpperCase(),
        'billingAddress': address.text.trim(),
        'billingState': state.text.trim(),
        'billingStateCode': stateCode.text.trim(),
        'billingPincode': pincode.text.trim(),
      },
      if (bizDate.text.trim().isNotEmpty) 'businessDate': bizDate.text.trim(),
      if (dateChanged) 'businessDateChangeReason': reason.text.trim(),
      // amount = the whole new discount before tax; the server recalculates the bill.
      if (discChanged) 'discount': {'amount': disc.amount, 'type': _discType, 'reason': _discReason.text.trim()},
      if (remark.isNotEmpty) 'editRemark': remark,
      if (pmChanged) ...{
        'paymentMethod': eff,
        if (eff == 'check')
          'chequeDetails': {
            'chequeNo': chequeNo.text.trim(),
            'chequeDate': chequeDate.text.trim(),
            'bankName': chequeBank.text.trim(),
            if (chequeImg.isNotEmpty) 'chequeImageUrl': chequeImg,
          },
        if (eff == 'banktransfer') 'bankTransferDetails': {'bankName': bankName.text.trim(), 'utrId': utrId.text.trim()},
        if (eff == 'upi') 'upiDetails': {'transactionId': upiTxn.text.trim(), 'app': upiApp},
        if (eff == 'card') 'cardDetails': {'cardNo': cardNo.text.trim(), 'utrId': cardUtr.text.trim()},
        if (eff == 'split')
          'splitPayments': [
            for (final l in legs)
              if ((double.tryParse(l.amount.text.trim()) ?? 0) > 0)
                {
                  'method': l.method,
                  'amount': double.tryParse(l.amount.text.trim()) ?? 0,
                  'bankName': l.bankName.text.trim(),
                  'utrId': l.utrId.text.trim(),
                  'upiTransactionId': l.upiTxn.text.trim(),
                  'upiApp': l.upiApp,
                  'cardNo': l.cardNo.text.trim(),
                  'cardUtrId': l.cardUtr.text.trim(),
                }
          ],
      },
    };

    setState(() {
      _busy = true;
      _error = null;
    });
    final repo = ref.read(restaurantRepoProvider);
    try {
      await repo.editBill(tx.id, payload);
      // "Change Room" — own endpoint, only when the selected room differs from the current tag.
      if (_hasHotel && _roomId != _origRoomId) {
        if (_roomId.isEmpty) {
          if (_origRoomId.isNotEmpty) {
            await repo.retagRoom(tx.id, {
              'hotelBookingId': '',
              'hotelRoomNumber': '',
              'hotelGuestName': '',
              'clearRoom': true,
            });
          }
        } else {
          final b = _bookings.firstWhere((x) => (x['_id'] ?? x['id'] ?? '').toString() == _roomId, orElse: () => {});
          final room = b['room'] is Map ? Map<String, dynamic>.from(b['room'] as Map) : <String, dynamic>{};
          await repo.retagRoom(tx.id, {
            'hotelBookingId': _roomId,
            'hotelRoomNumber': (room['roomNumber'] ?? '').toString(),
            'hotelGuestName': (b['guestName'] ?? '').toString(),
          });
        }
      }
      widget.onSaved();
      if (mounted) {
        showAppSnack(context, 'Bill details updated');
        // true = saved: the register then opens the Print Preview of the updated bill (web).
        Navigator.of(context).pop(true);
      }
    } catch (e) {
      if (mounted) setState(() => _error = errorMessage(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Web EditBillDiscount: a switch, then amount or %, type and (when changed) the reason.
  List<Widget> _discountSection() {
    final lock = _discLock;
    final d = _disc;
    final reasonReq = ref.read(currentUserProvider)?.printConfig['discountReasonMandatory'] == true;
    return [
      _head('Discount'),
      if (lock.isNotEmpty)
        Padding(padding: const EdgeInsets.only(bottom: 10), child: Text(lock, style: AppText.caption))
      else ...[
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          dense: true,
          value: _discOn,
          onChanged: (v) => setState(() => _discOn = v),
          title: Text(_discOn ? 'Discount on this bill' : 'No discount'),
          subtitle: Text('Before discount ${inr(d.gross)}', style: AppText.caption),
        ),
        if (_discOn) ...[
          SegmentedButton<String>(
            showSelectedIcon: false,
            segments: const [
              ButtonSegment(value: 'flat', label: Text('Amount ₹')),
              ButtonSegment(value: 'percent', label: Text('%')),
            ],
            selected: {_discMode},
            onSelectionChanged: (s) => setState(() => _discMode = s.first),
          ),
          const SizedBox(height: 10),
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: TextField(
              controller: _discValue,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              onChanged: (_) => setState(() {}),
              decoration: InputDecoration(
                  labelText: tr(_discMode == 'percent' ? 'Discount %' : 'Discount amount ₹'),
                  errorText: tr(d.problem.isEmpty ? null : d.problem)),
            ),
          ),
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: DropdownButtonFormField<String>(
              initialValue: _discType,
              decoration: InputDecoration(labelText: tr('Discount Type')),
              items: const [
                DropdownMenuItem(value: 'general', child: Text('General')),
                DropdownMenuItem(value: 'staff', child: Text('Staff')),
                DropdownMenuItem(value: 'promotional', child: Text('Promotional')),
              ],
              onChanged: (v) => setState(() => _discType = v ?? 'general'),
            ),
          ),
        ],
        if (d.changed)
          _tf('Discount Reason${reasonReq && d.amount > 0 ? ' *' : ''}', _discReason, cap: TextCapitalization.sentences),
        if (d.changed && d.total != null)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: Text(
                'New discount ${inr(d.amount)} · about ${inr(d.total)} after tax (the server works out the exact bill). '
                '${tx.paymentMethod == 'split' ? 'A split bill needs its parts entered again.' : ''}',
                style: AppText.caption.copyWith(color: AppColors.primaryDeep)),
          ),
      ],
    ];
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(currentUserProvider);
    final role = (user?.role ?? '').toLowerCase().replaceAll('-', ' ');
    final isSuper = role == 'super admin' || role == 'admin';
    final canEditContent = !tx.finalBillPrinted || isSuper;
    final dateChanged = bizDate.text.trim() != _origBizDate;
    final pmChanged = _effectivePm != tx.paymentMethod.toLowerCase();
    final bookingItems = <DropdownMenuItem<String>>[
      const DropdownMenuItem(value: '', child: Text('Not Applicable (no room)')),
      if (_origRoomId.isNotEmpty && !_bookings.any((b) => (b['_id'] ?? b['id'] ?? '').toString() == _origRoomId))
        DropdownMenuItem(value: _origRoomId, child: Text('Room ${tx.hotelRoomNumber} (current)')),
      for (final b in _bookings)
        DropdownMenuItem(
          value: (b['_id'] ?? b['id'] ?? '').toString(),
          child: Text(
              'Room ${(b['room'] is Map ? b['room']['roomNumber'] : '') ?? ''} · ${(b['guestName'] ?? '').toString()}',
              overflow: TextOverflow.ellipsis),
        ),
    ];
    return Padding(
      padding: EdgeInsets.only(left: 20, right: 20, top: 4, bottom: MediaQuery.of(context).viewInsets.bottom + 20),
      child: SingleChildScrollView(
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('Edit ${tx.billNo}', style: AppText.h2, textAlign: TextAlign.center),
          const Text('Guest, company, GST, payment and room corrections', style: AppText.caption, textAlign: TextAlign.center),
          const SizedBox(height: 12),
          if (tx.finalBillPrinted && !isSuper)
            Container(
              margin: const EdgeInsets.only(bottom: 10),
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(color: AppColors.warningSoft, borderRadius: BorderRadius.circular(10)),
              child: const Text('Final bill already printed — only the payment method, bill date and room can be corrected.',
                  style: AppText.caption),
            ),
          if (canEditContent) ...[
            _tf('Guest name', name, cap: TextCapitalization.words),
            _tf('Guest phone', phone, type: TextInputType.phone),
            _tf('Company name', company, cap: TextCapitalization.words),
            _gstinField(),
            _tf('Billing address', address, maxLines: 2),
            _tf('State', state),
            Row(children: [
              Expanded(child: _tf('State Code', stateCode, type: TextInputType.number)),
              const SizedBox(width: 10),
              Expanded(child: _tf('PIN Code', pincode, type: TextInputType.number)),
            ]),
          ],
          if (_discountFeature && canEditContent) ..._discountSection(),
          _head('Bill date'),
          _tf('Bill date', bizDate, readOnly: true, onTap: () => _pickDate(bizDate)),
          if (dateChanged) _tf('Reason for changing the bill date *', reason),
          _head('Payment method'),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final m in _editablePm)
              ChoiceChip(
                label: Text(paymentMethodLabel(m)),
                selected: !isSplit && method == m,
                onSelected: (_) => setState(() {
                  isSplit = false;
                  method = m;
                }),
              ),
            ChoiceChip(
              label: const Text('Split'),
              selected: isSplit,
              onSelected: (_) => setState(() => isSplit = true),
            ),
          ]),
          const SizedBox(height: 10),
          if (pmChanged && !isSplit) ..._wholeDetails(),
          if (isSplit && pmChanged) ...[
            for (var i = 0; i < legs.length; i++) _legEditor(i),
            Row(children: [
              TextButton.icon(
                  onPressed: () => setState(() => legs.add(_Leg('cash'))),
                  icon: const Icon(Icons.add_rounded, size: 18),
                  label: const Text('Add leg')),
              const Spacer(),
              Text('${inr(_legTotal)} / ${inr(tx.total)}',
                  style: TextStyle(
                      fontWeight: FontWeight.w800,
                      color: (_legTotal - tx.total).abs() <= 1 ? AppColors.successDark : AppColors.errorDark)),
            ]),
          ],
          if (_hasHotel) ...[
            _head('Change room'),
            if (_roomsLoading) const LinearProgressIndicator(minHeight: 2),
            DropdownButtonFormField<String>(
              initialValue: bookingItems.any((d) => d.value == _roomId) ? _roomId : '',
              isExpanded: true,
              decoration: InputDecoration(labelText: tr('Hotel room tag')),
              items: bookingItems,
              onChanged: (v) => setState(() => _roomId = v ?? ''),
            ),
          ],
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(top: 10),
              child: Text(_error!, style: const TextStyle(color: AppColors.error, fontWeight: FontWeight.w600)),
            ),
          const SizedBox(height: 14),
          FilledButton(onPressed: _busy ? null : _save, child: Text(_busy ? 'Saving…' : 'Save changes')),
        ]),
      ),
    );
  }
}
