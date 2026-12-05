import '../../../core/auth/permissions.dart';
import '../../auth/data/app_user.dart';
import '../../kitchen/data/ops_models.dart';

/// Web BillingRegister row rules: which actions a bill offers to this user. One place, so the
/// register card, the BTC / Event / On Account reports and the bulk e-invoice button agree.
class BillRules {
  final PosTransaction tx;
  final AppUser? user;
  const BillRules(this.tx, this.user);

  /// Web `isSuperAdmin` (admin tier, excludes manager).
  bool get _admin => user == null || user!.superAdmin;
  bool get _manager => user != null && normalizeRole(user!.role) == 'manager';
  bool _can(String key) => user == null || user!.can(key);

  bool get _einvoiced => tx.einvoiceStatus == 'generated';
  bool get _einvoiceOn =>
      user?.printConfig['einvoiceEnabled'] == true && tx.gstin.isNotEmpty && !tx.isWhiteBill;

  /// Web `canEditBilling` (admin or manager), hidden once an e-invoice exists. A printed bill still
  /// opens for a manager — the edit sheet then offers payment re-tagging only.
  bool get canEdit => !tx.isWhiteBill && !_einvoiced && (_admin || _manager);

  /// Web Cancel Bill: `bill-cancel-access`; once the final bill is printed only an admin keeps it.
  bool get canVoid =>
      !tx.isWhiteBill && !_einvoiced && _can(Permits.billCancel) && (!tx.finalBillPrinted || _admin);

  /// A bill still tagged to a live room is settled from the Guest Account, not here.
  bool get heldByRoom =>
      tx.pending && tx.raw['postToRoom'] == true && (tx.raw['hotelBookingId'] ?? '').toString().isNotEmpty;

  /// A printed bill whose order is still open on the POS (web `heldByPos`, 2026-11-29): it is paid
  /// from the table so the table clears — the register shows "Complete in POS" instead of Settle.
  bool get heldByPos => tx.raw['heldByPos'] == true;

  bool get canSettle =>
      !tx.isWhiteBill && tx.pending && !heldByRoom && !heldByPos && _can(Permits.billingSettlement);

  /// Web Edit Bill "Discount" section (Tenant.billDiscountEditEnabled, 2026-11-27). The server also
  /// refuses provisional, room-collected, On Account, part-paid, e-invoiced and void bills.
  bool get canEditDiscount =>
      user?.printConfig['billDiscountEditEnabled'] == true &&
      !tx.isProvisional &&
      tx.paymentMethod != 'onaccount' &&
      !_einvoiced &&
      tx.status != 'void' &&
      (!tx.finalBillPrinted || _admin);

  /// Bar bills (and bar room service) never get an IRN (web `isBarBill`).
  static bool isBarBill(PosTransaction t) =>
      t.orderType == 'bar' || (t.orderType == 'room-service' && t.raw['roomServiceBillMode'] == 'bar');

  /// Web bulk "Generate E-Invoices": GST bill, not yet printed or filed, never a bar bill.
  static bool einvoiceBulkEligible(PosTransaction t) =>
      t.gstin.isNotEmpty &&
      !t.finalBillPrinted &&
      !t.isWhiteBill &&
      t.einvoiceStatus == 'none' &&
      !isBarBill(t);

  /// Web row action; after printing only an admin keeps it (web "More Actions" menu).
  bool get canGenerateEinvoice =>
      _einvoiceOn &&
      tx.einvoiceStatus == 'none' &&
      !isBarBill(tx) &&
      _can(Permits.einvoice) &&
      (!tx.finalBillPrinted || _admin);

  /// Web `canCancelEinvoice` = `bill-cancel-access`.
  bool get canCancelEinvoice => _einvoiceOn && _einvoiced && _can(Permits.billCancel);
}
