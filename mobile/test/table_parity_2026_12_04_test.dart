import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/data/restaurant_repository.dart';
import 'package:serveops_restaurant/core/network/api_client.dart';
import 'package:serveops_restaurant/core/network/api_exception.dart';
import 'package:serveops_restaurant/core/print/merge_bill_lines.dart';
import 'package:serveops_restaurant/features/menu/data/menu_models.dart';
import 'package:serveops_restaurant/features/tables/cart_controller.dart';
import 'package:serveops_restaurant/features/tables/happy_hour_cart.dart';
import 'package:serveops_restaurant/features/tables/happy_hour_state.dart';

/// Phone table screens brought level with the web (4 Dec 2026).
void main() {
  const beer = MenuItem(id: 'm1', name: 'Beer', category: 'bar', categoryLabel: 'Bar', price: 200);
  const offer = {'offerId': 'o1', 'name': 'BOGO'};
  final paidHh = <String, dynamic>{
    'happyHourOffers': [offer],
    'regularPrice': 200,
    'happyHourBuyGet': {...offer, 'buyQty': 1, 'getQty': 1, 'scope': 'table', 'paidPrice': 200, 'free': false},
  };
  final running = [
    {
      '_id': 'o1',
      'offerType': 'buy-get',
      'buyQty': 1,
      'getQty': 1,
      'categories': ['bar'],
      'items': const [],
    }
  ];
  CartState cartOf(List<CartLine> lines) => CartState(lines: {for (final l in lines) l.key: l});
  final quoted = {hhVariantKey('m1', '', ''): (unitPrice: 200.0, hh: paidHh)};
  CartLine claim([double qty = 1]) => CartLine(item: beer, qty: qty, fixedPrice: 0, happyHour: freeClaimOf(paidHh));

  group('Happy Hour on unsent items', () {
    test('only new units of covered dishes are quoted, and notes ask nothing new', () {
      final cart = cartOf([const CartLine(item: beer, qty: 3, minQty: 2, fixedPrice: 200)]);
      final body = hhQuoteBody(cart, channel: 'dine-in', offered: {'m1'}, graceOn: false, offers: running)!;
      expect(body, contains('"quantity":1.0'));
      expect(hhQuoteBody(cart, channel: 'dine-in', offered: const {}, graceOn: false, offers: running), isNull);
      final noted = cartOf([const CartLine(item: beer, qty: 3, minQty: 2, fixedPrice: 200, notes: 'cold')]);
      expect(hhQuoteBody(noted, channel: 'dine-in', offered: {'m1'}, graceOn: false, offers: running), body);
    });

    test('a Buy 1 Get 1 beer offers its free one before the KOT is sent', () {
      final view = happyHourCartView(cartOf([const CartLine(item: beer)]), quoted, const []);
      expect(view.subtotal, 200);
      expect(freeUnitHints(view.counted, running).values.single.free, 1);
    });

    test('the claimed free unit costs nothing and the hint goes away', () {
      final view = happyHourCartView(cartOf([const CartLine(item: beer), claim()]), quoted, const []);
      expect(view.subtotal, 200);
      expect(view.lines.values.last.free, isTrue);
      expect(freeUnitHints(view.counted, running), isEmpty);
    });

    test('a claim the paid units no longer earn is shown as charged', () {
      final view = happyHourCartView(cartOf([claim()]), quoted, const []);
      expect(view.subtotal, 200);
      expect(view.lines.values.single.chargedUnits, 1);
      expect(view.lines.values.single.note, contains('Free not earned'));
    });

    test('a paid beer from an earlier KOT earns a free one in this KOT', () {
      final sent = <HhCountLine>[(itemId: 'm1', rateLabel: '', selectedUom: '', qty: 1, cancelled: false, hh: paidHh)];
      final view = happyHourCartView(cartOf([claim()]), const {}, sent);
      expect(view.subtotal, 0);
    });

    test('Edit KOT prices only the added units', () {
      final cart = cartOf([const CartLine(item: beer, qty: 3, minQty: 2, fixedPrice: 200)]);
      final half = {hhVariantKey('m1', '', ''): (unitPrice: 100.0, hh: paidHh)};
      final line = happyHourCartView(cart, half, const []).lines.values.single;
      expect(line.total, 500);
      expect(line.splitNewUnits, 1);
    });

    test('the payload keeps the normal price', () {
      final cart = cartOf([const CartLine(item: beer)]);
      happyHourCartView(cart, quoted, const []);
      expect(cart.toPayload().single['unitPrice'], 200);
      expect(cart.toPayload().single.containsKey('happyHourOffers'), isFalse);
    });

    test('the rate picker preview follows the web', () {
      final offers = [
        {
          'offerType': 'percent',
          'percent': 25,
          'categories': ['bar'],
          'items': const [],
        },
        ...running,
      ];
      final p = happyHourPreview(offers, item: beer, price: 200)!;
      expect(p.offerPrice, 150);
      expect(p.buyGetText, 'Buy 1 Get 1');
      expect(happyHourPreview(const [], item: beer, price: 200), isNull);
    });
  });

  group('bill lines (web mergeBillLines)', () {
    Map<String, dynamic> line(double qty, {double price = 100, String id = 'm1'}) =>
        {'itemId': id, 'name': 'Dal', 'quantity': qty, 'price': price, 'lineTotal': price * qty};

    test('the same sale of several KOTs is one line; another price stays apart', () {
      final out = mergeBillLines([line(1), line(2), line(1, price: 80)]);
      expect(out, hasLength(2));
      expect(out.first['quantity'], 3);
      expect(out.first['lineTotal'], 300);
    });

    test('the input lines are not changed', () {
      final a = line(1);
      mergeBillLines([a, line(2)]);
      expect(a['quantity'], 1);
    });
  });

  group('sign-in errors', () {
    DioException reply(int status, Object? data) {
      final options = RequestOptions(path: '/api/v1/auth/login');
      return DioException(
          requestOptions: options,
          type: DioExceptionType.badResponse,
          response: Response(requestOptions: options, statusCode: status, data: data));
    }

    test('a wrong password says so and does not count as an ended session', () {
      expect(errorMessage(reply(401, {'message': 'Invalid email/phone or password'})), 'Invalid email/phone or password');
      expect(ApiClient.endsSession('/api/v1/auth/login'), isFalse);
      expect(ApiClient.endsSession('/api/v1/pos/transactions/1/einvoice'), isFalse);
      expect(ApiClient.endsSession('/api/v1/orders'), isTrue);
    });

    test('a server error page or a technical message is never shown', () {
      expect(errorMessage(reply(502, '<html>Bad Gateway</html>')), contains('server is not responding'));
      expect(errorMessage(reply(404, null)), 'Something went wrong. Please try again.');
    });
  });

  test('a channel zone order gets a dine-in kitchen ticket', () {
    expect(RestaurantRepository.ticketBody({'orderType': 'rooftop'})['orderType'], 'dine-in');
    expect(RestaurantRepository.ticketBody({'orderType': 'bar'})['orderType'], 'bar');
  });
}
