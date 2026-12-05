import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/features/menu/menu_state.dart';

void main() {
  // Order lines from the server carry a BLANK category for catalog items, so the bill's bar (VAT) vs
  // dining (GST) split must be resolved through the menu catalog by itemId — otherwise a bar bill
  // was charged CGST/SGST instead of VAT.
  group('lineCategory', () {
    final byId = {'beer': 'bar beer', 'biryani': 'main course'};

    test('a category on the line wins', () {
      expect(lineCategory('beverages', 'beer', byId), 'beverages');
    });

    test('a blank line category falls back to the catalog category', () {
      expect(lineCategory('', 'beer', byId), 'bar beer');
      expect(lineCategory('', 'biryani', byId), 'main course');
    });

    test('an unknown item stays blank (treated as dining) instead of throwing', () {
      expect(lineCategory('', 'ghost', byId), '');
    });
  });
}
