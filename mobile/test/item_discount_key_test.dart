import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/print/receipt_template.dart';

void main() {
  test('saved item discounts use the same line key as the website (itemDiscountDraft.js)', () {
    ({String orderNo, String itemId, String name, String rateLabel, String uom, double price}) line(double price) =>
        (orderNo: 'K1', itemId: 'a1', name: 'Tea', rateLabel: '', uom: '', price: price);
    expect(itemDiscountKeys([line(100), line(100), line(99.5)]), [
      '["K1","a1","Tea","","",100]#0',
      '["K1","a1","Tea","","",100]#1',
      '["K1","a1","Tea","","",99.5]#0',
    ]);
  });
}
