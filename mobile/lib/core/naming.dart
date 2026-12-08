import 'package:flutter/material.dart';

/// Web terminology — the ONE place visible words and status styles live.
/// Source of truth: the web Restaurant module (see restaurant-doc/07-web-naming-and-workflow.md).
/// Rule: never type a label in a screen if it exists here; never invent a status name.
abstract final class L {
  // ── Navigation (web menu: restaurantManagement.js) ──────────────────────────────────────────
  static const pos = 'POS';
  static const quickBill = 'Quick Bill';
  static const takeAway = 'Take Away';
  static const kitchen = 'Kitchen';
  static const table = 'Table';
  static const order = 'Order';
  static const menuItem = 'Menu Item';
  static const inventory = 'Inventory';
  static const master = 'Master';
  static const staff = 'Staff';
  static const printAgentSettings = 'Print Agent Settings';
  static const restaurantReport = 'Restaurant Report';

  // ── Table floor (FloorOperationsHeader / TableCard) ─────────────────────────────────────────
  static const floorOperations = 'Floor Operations';
  static const liveFeed = 'Live Feed';
  static const diningRoom = 'Dining Room';
  static const barCounter = 'Bar Counter';
  static const create = 'Create';
  static const all = 'All';
  static const addKot = 'Add KOT';
  static const tableOps = 'Table Ops';
  static const markAsCleaned = 'Mark as Cleaned';
  static const markAvailable = 'Mark Available';
  static const editTable = 'Edit Table';
  static const deleteTable = 'Delete Table';
  static const undoBillPrinted = 'Undo Bill Printed';
  static const reserveTable = 'Reserve Table';
  static const addNewReservation = 'Add New Reservation';
  static const liveSummary = 'Live Summary';
  static const estimatedBill = 'Estimated Bill';
  static const activeKots = 'Active KOTs';
  static const activeItems = 'Active Items';
  static const seatedGuests = 'Seated Guests';
  static const diningDuration = 'Dining Duration';
  static const assignedSteward = 'Assigned Steward';
  static const noTablesFound = 'No tables found in this section';
  static const loadingTables = 'Loading tables…';

  // ── Table Operations menu (TableOperationsMenuDialog) ───────────────────────────────────────
  static const kitchenKotControls = 'Kitchen & KOT Controls';
  static const editKot = 'Edit KOT';
  static const printKot = 'Print KOT';
  static const cancelKot = 'Cancel KOT';
  static const tableReAllocation = 'Table Re-Allocation';
  static const transferKot = 'Transfer KOT';
  static const transferKotHint = 'Move specific orders to another table';
  static const transferTable = 'Transfer Table';
  static const transferTableHint = 'Shift guests & table physical status';
  static const settlementPayment = 'Settlement & Payment';
  static const splitBill = 'Split Bill';
  static const splitBillHint = 'By people / items';
  static const mergeBill = 'Merge Bill';
  static const mergeBillHint = 'Combine tables';
  static const makeBill = 'Make Bill';
  static const makeBillHint = 'Settle check';
  static const settleBill = 'Settle Bill';
  static const settleBillHint = 'Bill printed · take payment';
  static const closeActions = 'Close Actions';
  static const activeBill = 'Active Bill';
  static const noActiveBill = 'No Active Bill';

  // ── Order panel (OrderPanel) ────────────────────────────────────────────────────────────────
  static const orderItems = 'Order Items';
  static const activeOrder = 'Active Order';
  static const billingSummary = 'Billing Summary';
  static const subtotal = 'Subtotal';
  static const discount = 'Discount';
  static const grandTotal = 'Grand Total';
  static const confirmation = 'Confirmation';
  static const kotPrint = 'KOT Print';
  static const kotConfirmed = 'KOT Confirmed';
  static const kotPending = 'KOT Pending';
  static const disc = 'Disc';
  static const bill = 'Bill';
  static const processPayment = 'Process Payment';
  static const kotConfirmation = 'KOT Confirmation';
  static const reviewBeforeSending = 'REVIEW BEFORE SENDING';
  static const kotWillBeSaved = 'The following KOT will be saved';
  static const okaySendKot = 'Okay, Send KOT';
  static const searchMenu = 'Search menu...';
  static const openItem = 'Open Item';
  static const addItem = 'Add Item';
  static const copyKot = 'Copy KOT';
  static const specialInstruction = 'Special Instruction';
  static const pax = 'Pax';
  static const selectWaiter = 'Select Waiter';
  static const changeWaiter = 'Change waiter';
  static const dineIn = 'Dine-in';
  static const bar = 'Bar';
  static const takeAwayType = 'Take Away';
  static const delivery = 'Delivery';
  static const roomService = 'Room Service';
  static const markAsNonChargeable = 'Mark as Non-Chargeable';
  static const guestDetails = 'Guest Details';
  static const customerDetails = 'Customer Details';
  static const enterPax = 'Enter Pax';
  static const continueToKot = 'Continue to KOT';
  static const paxRequired = 'Pax is required before sending KOT — enter it above and try again.';
  static const cancelThisItem = 'Cancel this item';
  static const transferThisItem = 'Transfer this item to another table';
  static const splitHint = 'Split the bill by people or per item';
  static const billHint = 'Preview the bill before payment';

  // ── Payment dialog (ProcessPaymentDialog) ───────────────────────────────────────────────────
  static const stepBillReview = 'Bill Review';
  static const stepCustomerDetails = 'Customer Details';
  static const stepPayment = 'Payment';
  static const estimatedBillTitle = 'Estimated Bill';
  static const netPayable = 'Net Payable';
  static const serviceCharge = 'Service Charge';
  static const roundOff = 'Round Off';
  static const overallDiscount = 'Overall Discount';
  static const perItem = 'Per Item';
  static const discountType = 'Discount Type';
  static const general = 'General';
  static const staffDiscount = 'Staff';
  static const promotional = 'Promotional';
  static const reasonForDiscount = 'Reason for Discount *';
  static const billNo = 'Bill No';
  static const companyBill = 'Company Bill';
  static const generateGstInvoice = 'Generate GST invoice';
  static const finalBill = 'Final Bill';
  static const billSequence = 'Bill Sequence';
  static const dine = 'Dine';
  static const whiteBill = 'White Bill';
  static const ncNonChargeable = 'NC — Non-Chargeable';
  static const printFinalBill = 'Print Final Bill';
  static const reprintFinalBill = 'Reprint Final Bill';
  static const estimateBill = 'Estimate Bill';
  static const billSummary = 'Bill Summary';
  static const paymentMethod = 'Payment Method';
  static const splitPayment = 'Split Payment';
  static const splitPaymentHint = 'Collect from multiple sources';
  static const cash = 'Cash';
  static const card = 'Card';
  static const upi = 'UPI';
  static const bankTransfer = 'Bank Transfer';
  static const hoAdvance = 'HO Advance';
  static const btcPayLater = 'BTC — Pay Later';
  static const postToRoom = 'Post to Room';
  static const cashReceived = 'Cash Received';
  static const settlementPending = 'Settlement Pending';
  static const process = 'Process';
  static const back = 'Back';
  static const next = 'Next';
  static const cancel = 'Cancel';
  static const done = 'Done';
  static const save = 'Save';
  static const remove = 'Remove';

  // ── Status words ────────────────────────────────────────────────────────────────────────────
  static const draft = 'Draft';
  static const placed = 'Placed';
  static const pending = 'Pending';
  static const cooking = 'Cooking';
  static const ready = 'Ready';
  static const completed = 'Completed';
  static const served = 'Served';
  static const cancelled = 'Cancelled';
}

// ── Status vocabulary ─────────────────────────────────────────────────────────────────────────

/// Order status as the web Order Management page labels it (Order.jsx getStatusConfig).
/// NOTE the web calls the `served` state "Completed". `preparing` is NOT a valid status.
String orderStatusLabel(String status) {
  switch (status.toLowerCase()) {
    case 'ordering':
      return L.draft;
    case 'selected':
      return L.placed;
    case 'pending':
      return L.pending;
    case 'cooking':
      return L.cooking;
    case 'ready':
      return L.ready;
    case 'served':
    case 'completed':
      return L.completed;
    case 'cancelled':
      return L.cancelled;
  }
  return status.isEmpty ? '—' : status[0].toUpperCase() + status.substring(1);
}

/// Kitchen-ticket status as the Kitchen Display labels it (CookingStationCard: Cooking / Ready / Served).
String kotStatusLabel(String status) {
  switch (status.toLowerCase()) {
    case 'cooking':
      return L.cooking;
    case 'ready':
      return L.ready;
    case 'served':
      return L.served;
    case 'cancelled':
      return L.cancelled;
  }
  return status.isEmpty ? '—' : status[0].toUpperCase() + status.substring(1);
}

/// The only status values the server accepts for a kitchen ticket / order status change from the
/// Orders and Kitchen screens (Order.jsx status dropdown: cooking, ready, served).
const kotFlow = ['cooking', 'ready', 'served'];

/// Colours used by the web for the same states.
class StatusStyle {
  final Color bg;
  final Color fg;
  final Color border;
  const StatusStyle(this.bg, this.fg, [this.border = Colors.transparent]);
}

/// Table status chip (tables/components/StatusChip.jsx). Display-only overrides win over the real
/// status exactly like web: Split Bill Printed > Split Bill > Bill Printed.
({String label, StatusStyle style}) tableStatusStyle(String status,
    {bool billPrinted = false, bool hasSplitSession = false, bool isSplitPrinted = false}) {
  var s = status;
  if (isSplitPrinted && status == 'Occupied') {
    s = 'Split Bill Printed';
  } else if (hasSplitSession && status == 'Occupied') {
    s = 'Split Bill';
  } else if (billPrinted && status == 'Occupied') {
    s = 'Bill Printed';
  }
  switch (s) {
    case 'Available':
      return (label: s, style: const StatusStyle(Color(0xFFDCFCE7), Color(0xFF166534)));
    case 'Occupied':
      return (label: s, style: const StatusStyle(Color(0xFFFEE2E2), Color(0xFFB91C1C)));
    case 'Reserved':
      return (label: s, style: const StatusStyle(Color(0xFFFEF3C7), Color(0xFFB45309)));
    case 'Cleaning':
      return (label: s, style: const StatusStyle(Color(0xFFE2E8F0), Color(0xFF475569)));
    case 'Bill Printed':
      return (label: s, style: const StatusStyle(Color(0xFFE0E7FF), Color(0xFF3730A3)));
    case 'Split Bill Printed':
      return (label: s, style: const StatusStyle(Color(0xFFFEF3C7), Color(0xFF92400E)));
    case 'Split Bill':
      return (label: s, style: const StatusStyle(Color(0xFFFFEDD5), Color(0xFFC2410C)));
  }
  return (label: s, style: const StatusStyle(Color(0xFFE2E8F0), Color(0xFF475569)));
}

/// Order / KOT status palette (Order.jsx getStatusConfig).
StatusStyle orderStatusStyle(String status) {
  switch (status.toLowerCase()) {
    case 'ordering':
      return const StatusStyle(Color(0xFFF8FAFC), Color(0xFF64748B), Color(0xFFE2E8F0));
    case 'selected':
      return const StatusStyle(Color(0xFFF5F3FF), Color(0xFF7C3AED), Color(0xFFDDD6FE));
    case 'pending':
      return const StatusStyle(Color(0xFFFFFBEB), Color(0xFFD97706), Color(0xFFFDE68A));
    case 'cooking':
      return const StatusStyle(Color(0xFFFFF1EE), Color(0xFFDE5A3D), Color(0xFFFCDCD5));
    case 'ready':
      return const StatusStyle(Color(0xFFF0FDF4), Color(0xFF16A34A), Color(0xFFBBF7D0));
    case 'served':
    case 'completed':
      return const StatusStyle(Color(0xFFF0FDFA), Color(0xFF0F766E), Color(0xFF99F6E4));
    case 'cancelled':
      return const StatusStyle(Color(0xFFFEF2F2), Color(0xFFB91C1C), Color(0xFFFECACA));
  }
  return const StatusStyle(Color(0xFFF1F5F9), Color(0xFF475569), Color(0xFFE2E8F0));
}

/// Order-type display names (OrderPanel order-type switch).
String orderTypeLabel(String type) {
  switch (type) {
    case 'dine-in':
      return L.dineIn;
    case 'bar':
      return L.bar;
    case 'take-away':
      return L.takeAwayType;
    case 'delivery':
      return L.delivery;
    case 'room-service':
      return L.roomService;
  }
  return type;
}

/// Payment-method display names (ProcessPaymentDialog PAYMENT_METHODS + register columns).
String paymentMethodLabel(String m) {
  switch (m.toLowerCase()) {
    case 'cash':
      return L.cash;
    case 'card':
      return L.card;
    case 'upi':
      return L.upi;
    case 'banktransfer':
      return L.bankTransfer;
    case 'btc':
      return L.btcPayLater;
    case 'hoadvance':
      return L.hoAdvance;
    case 'room':
    case 'post-to-room':
      return L.postToRoom;
    case 'split':
      return 'Split';
    case 'check':
    case 'cheque':
      return 'Cheque';
    case 'wallet':
      return 'Wallet';
  }
  return m;
}
