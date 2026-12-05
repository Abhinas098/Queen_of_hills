import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../menu/data/menu_models.dart';
import '../auth/auth_state.dart';
import 'happy_hour.dart';

/// Display name of one alternate-price entry. Server shape is
/// {category, price} with the name populated as `categoryName`;
/// a flat `label` is also accepted (older/test payloads).
String rateOptionLabel(Map r) =>
    ((r['categoryName'] ?? r['label']) ?? '').toString();

/// One editable line in the order-taking cart.
class CartLine {
  final MenuItem item;
  final double qty;
  final String notes;
  final bool isOpenItem;
  final double openPrice;
  /// Print station chosen for an Open Item (web OpenItemDialog "Print Station").
  final String kotStationId;
  /// Web parity: UOM + rate-tier chosen at order time (sweet-shop / rateOptions).
  final String selectedUom;
  final double uomFactor;
  final String rateLabel;
  /// Floor below which qty cannot be reduced (already sent to kitchen).
  /// Web blocks with "Use Cancel Item…" — see setQty/dec guards.
  final double minQty;
  /// Price saved on the order (a portion / rate / open line keeps it when edited).
  final double? fixedPrice;
  final String status;
  /// Happy Hour fields of a saved offer line (see happy_hour.dart); empty for a normal line. An
  /// offer line keeps its saved price and is never merged with a normal line of the same dish.
  final Map<String, dynamic> happyHour;
  const CartLine(
      {required this.item,
      this.qty = 1,
      this.notes = '',
      this.isOpenItem = false,
      this.openPrice = 0,
      this.kotStationId = '',
      this.selectedUom = '',
      this.uomFactor = 1,
      this.rateLabel = '',
      this.minQty = 0,
      this.fixedPrice,
      this.status = '',
      this.happyHour = const {}});

  bool get isHappyHourLine => isHappyHour(happyHour);
  bool get isFreeUnit => hhIsFree(happyHour);

  /// Web `orderLineKey`: the same dish in another unit or at another rate is its own line, and so is
  /// an offer line (per offer set and offer price).
  String get key => '${item.id}${selectedUom.isEmpty ? '' : '_$selectedUom'}${rateLabel.isEmpty ? '' : '_$rateLabel'}'
      '${happyHourKeySuffix(happyHour, fixedPrice ?? 0)}';

  double get unitPrice {
    if (fixedPrice != null) return fixedPrice!;
    var p = isOpenItem ? openPrice : item.price;
    // Rate-tier override (web rateOptions): match label to alternate price.
    // Server shape is {category, price} with the name populated as `categoryName`;
    // accept a flat `label` too (older/test payloads).
    if (!isOpenItem && rateLabel.isNotEmpty) {
      for (final r in item.rateOptions) {
        if (rateOptionLabel(r) == rateLabel) {
          final v = double.tryParse((r['price'] ?? '').toString()) ?? 0;
          if (v > 0) p = v;
          break;
        }
      }
    }
    if (uomFactor > 0 && uomFactor != 1) p = p * uomFactor;
    return p;
  }
  double get total => unitPrice * qty;

  CartLine copyWith(
          {double? qty,
          String? notes,
          double? openPrice,
          String? selectedUom,
          double? uomFactor,
          String? rateLabel,
          double? minQty}) =>
      CartLine(
          item: item,
          qty: qty ?? this.qty,
          notes: notes ?? this.notes,
          isOpenItem: isOpenItem,
          openPrice: openPrice ?? this.openPrice,
          kotStationId: kotStationId,
          selectedUom: selectedUom ?? this.selectedUom,
          uomFactor: uomFactor ?? this.uomFactor,
          rateLabel: rateLabel ?? this.rateLabel,
          minQty: minQty ?? this.minQty,
          fixedPrice: fixedPrice,
          status: status,
          happyHour: happyHour);
}

class CartState {
  final String? tableId;
  final String tableName;
  final String orderType; // dine-in | bar | take-away | delivery | room-service
  final int guests;
  final String waiterId;
  final String waiterName;
  final Map<String, CartLine> lines;
  final String? editingOrderId;
  /// Unified Sale Type picker (2026-11-23) — written as `channelType` on the order/bill.
  final String? channelType;
  final bool isEvent;

  const CartState(
      {this.tableId,
      this.tableName = '',
      this.orderType = 'dine-in',
      this.guests = 0,
      this.waiterId = '',
      this.waiterName = '',
      this.lines = const {},
      this.editingOrderId,
      this.channelType,
      this.isEvent = false});

  double get subtotal => lines.values.fold(0, (s, l) => s + l.total);
  int get count => lines.values.fold(0, (s, l) => s + (l.qty < 1 ? 1 : l.qty.toInt()));
  /// Total of one dish across all its units / rates (the menu card's "in cart").
  double qtyOf(String itemId) => lines.values.where((l) => l.item.id == itemId).fold(0, (s, l) => s + l.qty);
  bool get isEmpty => lines.isEmpty;

  List<Map<String, dynamic>> toPayload() => [
        for (final l in lines.values)
          {
            if (!l.isOpenItem) 'menuItem': l.item.id,
            'itemId': l.item.id,
            'name': l.item.name,
            if (l.item.shortName.isNotEmpty) 'shortName': l.item.shortName,
            'quantity': l.qty,
            'unitPrice': l.unitPrice,
            'notes': l.notes,
            'isOpenItem': l.isOpenItem,
            if (l.selectedUom.isNotEmpty) 'selectedUom': l.selectedUom,
            if (l.uomFactor != 1) 'uomFactor': l.uomFactor,
            if (l.rateLabel.isNotEmpty) 'rateLabel': l.rateLabel,
            if (l.status.isNotEmpty) 'status': l.status,
            if (l.isOpenItem && l.kotStationId.isNotEmpty) 'kotStation': l.kotStationId,
            // Menu category — lets the bill split bar vs food for VAT/GST (ignored by the server
            // for non-open items, which re-derive their category from the menu).
            if (l.item.category.isNotEmpty) 'category': l.item.category,
            if (l.item.prepTimeLabel.isNotEmpty)
              'prepTimeLabel': l.item.prepTimeLabel,
            // A saved offer line is sent back as it is (web happyHourFields); the server prices
            // only NEW units, so a normal line never carries these.
            ...l.happyHour,
          }
      ];
}

class CartNotifier extends StateNotifier<CartState> {
  CartNotifier() : super(const CartState());

  void start(
      {String? tableId,
      String tableName = '',
      String orderType = 'dine-in',
      String? editingOrderId,
      int guests = 0,
      String waiterId = '',
      String waiterName = '',
      List<CartLine> initial = const []}) {
    state = CartState(
        tableId: tableId,
        tableName: tableName,
        orderType: orderType,
        editingOrderId: editingOrderId,
        guests: guests,
        waiterId: waiterId,
        waiterName: waiterName,
        lines: _merged(const {}, initial));
  }

  void add(MenuItem item) {
    final lines = Map<String, CartLine>.from(state.lines);
    final cur = lines[item.id];
    lines[item.id] = cur == null
        ? CartLine(item: item)
        : cur.copyWith(qty: cur.qty + 1);
    state = _with(lines);
  }

  void addOpenItem(String name, double price,
      {String category = 'dine', double qty = 1, String stationId = ''}) {
    final fake = MenuItem(
        id: 'open-${DateTime.now().millisecondsSinceEpoch}',
        name: name,
        category: category,
        categoryLabel: 'Open Item',
        price: price);
    final lines = Map<String, CartLine>.from(state.lines);
    lines[fake.id] = CartLine(
        item: fake, qty: qty, isOpenItem: true, openPrice: price, kotStationId: stationId);
    state = _with(lines);
  }

  /// Direct quantity edit ("Click to edit quantity"); 0 removes the line.
  /// Web parity: never shrink below sent/confirmed qty — use Cancel Item instead.
  /// Returns false when blocked by [minQty].
  bool setQty(String id, double qty) {
    final lines = Map<String, CartLine>.from(state.lines);
    final cur = lines[id];
    if (cur == null) return false;
    if (qty <= 0) {
      if (cur.minQty > 0) return false;
      lines.remove(id);
    } else {
      if (qty < cur.minQty) return false;
      lines[id] = cur.copyWith(qty: qty);
    }
    state = _with(lines);
    return true;
  }

  /// Copy KOT — add another KOT's lines to the cart (merging quantities for the same line).
  void addLines(Iterable<CartLine> more) => state = _with(_merged(state.lines, more));

  static Map<String, CartLine> _merged(Map<String, CartLine> into, Iterable<CartLine> more) {
    final lines = Map<String, CartLine>.from(into);
    for (final l in more) {
      final cur = lines[l.key];
      lines[l.key] = cur == null
          ? l
          : cur.copyWith(qty: cur.qty + l.qty, minQty: cur.minQty + l.minQty);
    }
    return lines;
  }

  /// A dish in a chosen unit or rate.
  void addVariant(MenuItem item,
          {double qty = 1, String selectedUom = '', double uomFactor = 1, String rateLabel = '', double? price}) =>
      addLines([
        CartLine(
            item: item,
            qty: qty,
            selectedUom: selectedUom,
            uomFactor: uomFactor,
            rateLabel: rateLabel,
            fixedPrice: price)
      ]);

  /// The menu card's minus button: the plain line first, else the last unit / rate added.
  void decItem(String itemId) {
    if (state.lines.containsKey(itemId)) return dec(itemId);
    final keys = [for (final e in state.lines.entries) if (e.value.item.id == itemId) e.key];
    if (keys.isNotEmpty) dec(keys.last);
  }

  void dec(String id) {
    final lines = Map<String, CartLine>.from(state.lines);
    final cur = lines[id];
    if (cur == null) return;
    if (cur.qty <= 1) {
      if (cur.minQty > 0) return;
      lines.remove(id);
    } else {
      final next = cur.qty - 1;
      if (next < cur.minQty) return;
      lines[id] = cur.copyWith(qty: next);
    }
    state = _with(lines);
  }

  void setNotes(String id, String notes) {
    final lines = Map<String, CartLine>.from(state.lines);
    final cur = lines[id];
    if (cur == null) return;
    lines[id] = cur.copyWith(notes: notes);
    state = _with(lines);
  }

  void remove(String id) {
    final lines = Map<String, CartLine>.from(state.lines)..remove(id);
    state = _with(lines);
  }

  void meta({
    int? guests,
    String? waiterId,
    String? waiterName,
    String? orderType,
    String? channelType,
    bool? isEvent,
  }) {
    state = CartState(
        tableId: state.tableId,
        tableName: state.tableName,
        orderType: orderType ?? state.orderType,
        guests: guests ?? state.guests,
        waiterId: waiterId ?? state.waiterId,
        waiterName: waiterName ?? state.waiterName,
        lines: state.lines,
        editingOrderId: state.editingOrderId,
        channelType: channelType ?? state.channelType,
        isEvent: isEvent ?? state.isEvent);
  }

  void clear() => state = const CartState();

  CartState _with(Map<String, CartLine> lines) => CartState(
      tableId: state.tableId,
      tableName: state.tableName,
      orderType: state.orderType,
      guests: state.guests,
      waiterId: state.waiterId,
      waiterName: state.waiterName,
      lines: lines,
      editingOrderId: state.editingOrderId,
      channelType: state.channelType,
      isEvent: state.isEvent);
}

final cartProvider = StateNotifierProvider<CartNotifier, CartState>((ref) {
  // Drop any half-built cart when the signed-in user changes.
  ref.watch(currentUserProvider.select((u) => u?.id));
  return CartNotifier();
});

/// Guest Details entered in the order panel (web CreateOrderDialog) — carried into the payment dialog.
class GuestDetails {
  final String name;
  final String phone;
  final String address;
  final bool isCompany;
  final String company;
  final String gstin;
  final String state;
  final String stateCode;
  final String pincode;
  final String notes;
  const GuestDetails(
      {this.name = '',
      this.phone = '',
      this.address = '',
      this.isCompany = false,
      this.company = '',
      this.gstin = '',
      this.state = '',
      this.stateCode = '',
      this.pincode = '',
      this.notes = ''});
}

/// Per-table guest details (cleared with the user, like the cart).
final guestDetailsProvider =
    StateProvider.family<GuestDetails?, String>((ref, tableId) {
  ref.watch(currentUserProvider.select((u) => u?.id));
  return null;
});

/// Discount applied from the order panel's "Disc" button, per table (type: percent | flat).
final appliedDiscountProvider =
    StateProvider.family<({String type, double value})?, String>((ref, tableId) {
  ref.watch(currentUserProvider.select((u) => u?.id));
  return null;
});

/// "NC" tag from the order panel (web `ncTag`): this table's bill is to be closed as Non-Chargeable.
/// The reason is optional in the web, so an empty string is a valid tag; null = not tagged. Payment
/// then offers NC straight away with this reason instead of asking again.
final ncTagProvider = StateProvider.family<({String reason})?, String>((ref, tableId) {
  ref.watch(currentUserProvider.select((u) => u?.id));
  return null;
});

/// "Post to Room" / "In-House Guest" tag from the order panel (web `postedRoom`). [chargeToRoom]
/// true = bill goes to the room folio; false = guest pays now, room recorded for their history.
final roomTagProvider =
    StateProvider.family<({Map<String, dynamic> booking, bool chargeToRoom})?, String>((ref, tableId) {
  ref.watch(currentUserProvider.select((u) => u?.id));
  return null;
});

/// "Staff Discount" toggle from the order panel (web `staffDiscountApplied`).
final staffDiscountTagProvider = StateProvider.family<bool, String>((ref, tableId) {
  ref.watch(currentUserProvider.select((u) => u?.id));
  return false;
});

/// Forget what the order panel / payment sheet kept in memory for [tableId] once its bill is settled
/// (discount, guest details, note, NC tag). Without this the NEXT customer seated at the same table
/// inherited the previous bill's discount, name and phone. Takes a [ProviderContainer] (not a `ref`)
/// because the caller's widget may already be gone by the time the checkout request returns.
void clearTableSession(ProviderContainer container, String tableId) {
  container.read(ncTagProvider(tableId).notifier).state = null;
  container.read(roomTagProvider(tableId).notifier).state = null;
  container.read(staffDiscountTagProvider(tableId).notifier).state = false;
  container.read(appliedDiscountProvider(tableId).notifier).state = null;
  container.read(guestDetailsProvider(tableId).notifier).state = null;
  container.read(orderNoteProvider(tableId).notifier).state = '';
}

/// Order-level note (web OrderPanel notes box) — printed on KOT + carried to bill.
final orderNoteProvider =
    StateProvider.family<String, String>((ref, tableId) {
  ref.watch(currentUserProvider.select((u) => u?.id));
  return '';
});

/// Print-slip toggles (web parity, default on). Light bools only — no extra prints
/// unless staff leaves them on.
final printTransferSlipProvider = StateProvider<bool>((ref) => true);
final printCancelNoticeProvider = StateProvider<bool>((ref) => true);

/// Checkout draft shared between the payment sheet steps.
class CheckoutDraft {
  final String billNo;
  final double discount;
  final String discountType; // percent | flat
  final String paymentMethod;
  final String customerName;
  final String customerPhone;
  final String companyName;
  final String gstin;
  final String address;
  const CheckoutDraft(
      {this.billNo = '',
      this.discount = 0,
      this.discountType = 'flat',
      this.paymentMethod = 'cash',
      this.customerName = '',
      this.customerPhone = '',
      this.companyName = '',
      this.gstin = '',
      this.address = ''});
}
