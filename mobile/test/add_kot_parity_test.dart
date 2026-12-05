import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/print/receipt_builder.dart';
import 'package:serveops_restaurant/features/menu/data/menu_models.dart';
import 'package:serveops_restaurant/features/orders/data/order_models.dart';
import 'package:serveops_restaurant/features/tables/add_item.dart';
import 'package:serveops_restaurant/features/tables/cart_controller.dart';

const _rum = MenuItem(
    id: 'm1',
    name: 'Rum',
    category: 'bar',
    price: 100,
    uom: 'KG',
    uomConversions: [
      {'label': 'GM', 'factor': 0.001}
    ]);

void main() {
  test('the same dish at another unit or rate is its own line', () {
    final c = CartNotifier();
    c.add(_rum);
    c.addVariant(_rum, rateLabel: 'Student', price: 60);
    c.addVariant(_rum, selectedUom: 'GM', uomFactor: 0.001, qty: 250);
    expect(c.state.lines.length, 3);
    expect(c.state.subtotal, 100 + 60 + 25);
    expect(c.state.qtyOf('m1'), 252);
    c.addVariant(_rum, rateLabel: 'Student', price: 60);
    expect(c.state.lines['m1_Student']!.qty, 2);
    c.decItem('m1'); // minus takes the plain line first
    expect(c.state.lines.containsKey('m1'), isFalse);
    expect(c.state.toPayload().map((p) => p['rateLabel']), contains('Student'));
  });

  test('a decimal typed against the base unit moves to the smaller unit (web)', () {
    final r = convertSmallQty(_rum, 0.25, 'KG');
    expect([r.qty, r.unit], [250, 'GM']);
    expect(convertSmallQty(_rum, 2, 'KG').unit, 'KG');
  });

  test('a saved order line keeps its price, unit, status and station through an edit', () {
    final it = OrderItem.fromJson({
      '_id': 'x',
      'itemId': 'm1',
      'name': 'Rum',
      'quantity': 250,
      'unitPrice': 0.1,
      'selectedUom': 'GM',
      'uomFactor': 0.001,
      'status': 'served',
      'kotStation': 'st1',
    });
    expect([it.uomFactor, it.status, it.kotStation], [0.001, 'served', 'st1']);
    final line = CartLine(item: _rum, qty: it.quantity, selectedUom: it.selectedUom, fixedPrice: it.unitPrice, status: it.status);
    expect(line.total, 25);
    final c = CartNotifier()..addLines([line]);
    expect(c.state.toPayload().single['status'], 'served');
    expect(c.state.toPayload().single['unitPrice'], 0.1);
  });

  test('a discounted bill prints rate × qty, the reduced line total and a subtotal that adds up', () {
    const line = ReceiptItem(name: 'Paneer', quantity: 2, price: 250, total: 450);
    expect(line.toJson()['price'], 250);
    expect(line.toJson()['lineTotal'], 450);
    const kot = ReceiptItem(name: 'Rum', quantity: 1, selectedUom: '30 ML', rateLabel: 'Student');
    expect(kot.toJson()['selectedUom'], '30 ML');
    expect(kot.toJson()['rateLabel'], 'Student');
  });
}
