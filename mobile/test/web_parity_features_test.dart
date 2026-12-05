import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/data/restaurant_repository.dart';
import 'package:serveops_restaurant/core/print/receipt_builder.dart';
import 'package:serveops_restaurant/core/print/receipt_pdf_a4.dart';
import 'package:serveops_restaurant/features/auth/auth_state.dart';
import 'package:serveops_restaurant/features/auth/data/app_user.dart';
import 'package:serveops_restaurant/features/menu/data/menu_models.dart';
import 'package:serveops_restaurant/features/menu/menu_state.dart';
import 'package:serveops_restaurant/features/orders/data/order_models.dart';
import 'package:serveops_restaurant/features/tables/data/table_models.dart';
import 'package:serveops_restaurant/features/tables/presentation/table_ops_menu.dart';
import 'package:serveops_restaurant/features/tables/presentation/table_order_screen.dart';

const _user = AppUser(id: 'u1', name: 'Cashier', role: 'Super Admin', modules: ['restaurant'], tenantId: 'acme');

/// 1×1 PNG.
final _png = base64Decode(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGM4YaMBAAL8AS3/gzpXAAAAAElFTkSuQmCC');

/// Right header, damaged pixel data — only fails when decoded.
final _damaged = Uint8List.fromList([..._png.sublist(0, 41), ...List.filled(12, 7), ..._png.sublist(53)]);

class _Repo implements RestaurantRepository {
  @override
  Future<List<RestaurantTable>> tables() async => [const RestaurantTable(id: 't1', name: 'IN 6')];
  @override
  Future<List<RestaurantOrder>> activeOrders() async => [];
  @override
  Future<List<RestaurantOrder>> tableOrders(String tableId) async => [];
  @override
  dynamic noSuchMethod(Invocation i) => throw UnimplementedError('${i.memberName}');
}

class _Menu extends MenuNotifier {
  _Menu(RestaurantRepository r, List<MenuItem> items) : super(r) {
    state = MenuState(items: items);
  }
  @override
  Future<void> load() async {}
}

Widget _app(Widget home, {List<MenuItem> menu = const []}) {
  final repo = _Repo();
  return ProviderScope(
    overrides: [
      restaurantRepoProvider.overrideWithValue(repo),
      currentUserProvider.overrideWithValue(_user),
      menuProvider.overrideWith((ref) => _Menu(repo, menu)),
    ],
    child: MaterialApp(home: home),
  );
}

void _screen(WidgetTester t, Size size) {
  t.view.physicalSize = size;
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
}

void main() {
  group('A4 bill: logo and QR codes (web buildA4PageHtml)', () {
    const restaurant = {
      'name': 'Cafe',
      'logo': '/uploads/logo.png',
      'a4LogoEnabled': true,
      'paymentQrEnabled': true,
      'paymentUpiId': 'cafe@upi',
      'reviewQrEnabled': true,
      'reviewQrImage': '/uploads/review.png',
      'reviewQrLinkEnabled': true,
      'reviewQrLink': 'https://example.com/review',
    };
    Map<String, dynamic> bill({bool paid = false}) => billReceipt(
        tableName: 'IN 6',
        orderNo: 'K1',
        orderType: 'dine-in',
        items: const [ReceiptItem(name: 'Tea', quantity: 1, price: 100)],
        subtotal: 100,
        grandTotal: 100,
        grandTotalRounded: 100,
        roundOff: 0,
        isPaid: paid);

    Future<({int bytes, List<String> loaded})> build(Map<String, dynamic> c, Map<String, dynamic> r) async {
      final loaded = <String>[];
      final pdf = await buildA4ReceiptPdf(c, restaurant: r, loadImage: (url) async {
        loaded.add(url);
        return Uint8List.fromList(_png);
      });
      return (bytes: pdf.length, loaded: loaded);
    }

    test('unpaid: logo + payment QR, no review QR', () async {
      final on = await build(bill(), restaurant);
      expect(on.loaded, ['/uploads/logo.png']);
      final noQr = await build(bill(), {...restaurant, 'paymentQrEnabled': false});
      expect(on.bytes, greaterThan(noQr.bytes)); // the payment QR is drawn
    });

    test('paid: review image and review link, no payment QR', () async {
      final paid = await build(bill(paid: true), restaurant);
      expect(paid.loaded, ['/uploads/logo.png', '/uploads/review.png']);
      final noLink = await build(bill(paid: true), {...restaurant, 'reviewQrLinkEnabled': false});
      expect(paid.bytes, greaterThan(noLink.bytes));
    });

    test('switches off → nothing is fetched; every logo position and a failing image still build', () async {
      expect((await build(bill(paid: true), {'name': 'Cafe', 'logo': '/x.png'})).loaded, isEmpty);
      for (final pos in ['left', 'center', 'right']) {
        expect((await build(bill(), {...restaurant, 'a4LogoPosition': pos})).bytes, greaterThan(500));
      }
      final broken = await buildA4ReceiptPdf(bill(), restaurant: restaurant, loadImage: (_) async => throw 'offline');
      expect(broken.length, greaterThan(500));
      final damaged = await buildA4ReceiptPdf(bill(), restaurant: restaurant, loadImage: (_) async => _damaged);
      expect(damaged.length, greaterThan(500)); // the bill still prints, without the image
    });
  });

  for (final size in const [Size(320, 640), Size(390, 844), Size(844, 390)]) {
    testWidgets('Visual Photo view switches the order menu to cards without overflow ($size)', (t) async {
      _screen(t, size);
      await t.pumpWidget(_app(const TableOrderScreen(tableId: 't1'), menu: const [
        MenuItem(id: 'm1', name: 'Paneer Butter Masala Special', price: 1250, image: 'https://x.invalid/a.png', description: 'Rich'),
        MenuItem(id: 'm2', name: 'Dal', price: 200),
      ]));
      await t.pumpAndSettle();
      await t.tap(find.byTooltip('Visual Photo'));
      await t.pump();
      await t.pump(const Duration(milliseconds: 300));
      expect(find.byType(SliverGrid), findsOneWidget);
      expect(find.byTooltip('List view'), findsOneWidget);
      await t.ensureVisible(find.text('ADD').first);
      await t.pump();
      await t.tap(find.text('ADD').first);
      await t.pump(const Duration(milliseconds: 300));
      expect(find.byIcon(Icons.remove_rounded), findsWidgets); // stepper after adding
      expect(t.takeException(), isNull);
    });
  }

  testWidgets('no photo toggle when no dish has a photo', (t) async {
    _screen(t, const Size(390, 844));
    await t.pumpWidget(
        _app(const TableOrderScreen(tableId: 't1'), menu: const [MenuItem(id: 'm2', name: 'Dal', price: 200)]));
    await t.pumpAndSettle();
    expect(find.byTooltip('Visual Photo'), findsNothing);
  });

  testWidgets('Cancel KOT items: Select All Items / Deselect All', (t) async {
    _screen(t, const Size(390, 844));
    const order = RestaurantOrder(id: 'o1', orderNo: 'K1', items: [
      OrderItem(id: 'a', itemId: 'm1', name: 'Paneer', quantity: 1, unitPrice: 300),
      OrderItem(id: 'b', itemId: 'm2', name: 'Dal', quantity: 1, unitPrice: 200),
    ]);
    await t.pumpWidget(_app(Consumer(
        builder: (context, ref, _) => Scaffold(
              body: TextButton(
                  onPressed: () => showItemVoidSheet(
                      context, ref, const RestaurantTable(id: 't1', name: 'IN 6'), order, const [order], () {}),
                  child: const Text('open')),
            ))));
    await t.tap(find.text('open'));
    await t.pumpAndSettle();
    bool allTicked(bool v) => t.widgetList<CheckboxListTile>(find.byType(CheckboxListTile)).every((c) => c.value == v);
    await t.tap(find.text('Select All Items'));
    await t.pumpAndSettle();
    expect(allTicked(true), isTrue);
    await t.tap(find.text('Deselect All'));
    await t.pumpAndSettle();
    expect(allTicked(false), isTrue);
  });
}
