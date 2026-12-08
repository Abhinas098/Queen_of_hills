import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/data/restaurant_repository.dart';
import 'package:serveops_restaurant/features/auth/auth_state.dart';
import 'package:serveops_restaurant/features/auth/data/app_user.dart';
import 'package:serveops_restaurant/features/kitchen/data/ops_models.dart';
import 'package:serveops_restaurant/features/reports/presentation/billing_register_screen.dart';
import 'package:serveops_restaurant/shared/widgets/mobile_ui.dart';

/// 2026-11-25 UI pass: summary amounts never break mid-number (StatStrip re-flows instead) and
/// list-card footers are one compact action row (CardActionBar), not three tall stacked rows.

class _Repo implements RestaurantRepository {
  @override
  dynamic noSuchMethod(Invocation i) => throw UnimplementedError('${i.memberName}');
}

const _user = AppUser(
  id: 'u1',
  name: 'Boss',
  role: 'Super Admin',
  permissions: {'restaurant-report', 'bill-cancel-access', 'restaurant-billing-settlement'},
  modules: ['restaurant', 'reports'],
  tenantId: 'acme',
  printConfig: {'whatsappBillEnabled': true},
);

Widget _host(Widget child, {double textScale = 1.0}) => ProviderScope(
      overrides: [
        restaurantRepoProvider.overrideWithValue(_Repo()),
        currentUserProvider.overrideWithValue(_user),
      ],
      child: MaterialApp(
        home: MediaQuery(
          data: MediaQueryData(size: const Size(360, 800), textScaler: TextScaler.linear(textScale)),
          child: Scaffold(
            backgroundColor: Colors.black,
            body: Padding(padding: const EdgeInsets.all(16), child: SingleChildScrollView(child: child)),
          ),
        ),
      ),
    );

void _phone(WidgetTester t) {
  t.view.physicalSize = const Size(360, 800);
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
}

const _five = [
  StatItem('₹59,245', 'Cash'),
  StatItem('₹1,19,956', 'Card'),
  StatItem('₹30,472', 'UPI'),
  StatItem('₹0', 'BTC'),
  StatItem('₹10,730', 'HO Adv'),
];

double _rows(WidgetTester t) =>
    {for (final e in find.text('Cash').evaluate().followedBy(find.text('HO Adv').evaluate()))
      (e.renderObject as RenderBox).localToGlobal(Offset.zero).dy}.length.toDouble();

void main() {
  testWidgets('small amounts stay on a single row', (t) async {
    // The test font (Ahem) draws every glyph as a full em square — far wider than a phone font —
    // so give it tablet width to check the "everything fits → one row" path.
    t.view.physicalSize = const Size(900, 800);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(_host(const StatStrip(items: [
      StatItem('₹5', 'Cash'),
      StatItem('₹0', 'Card'),
      StatItem('₹0', 'UPI'),
      StatItem('₹0', 'BTC'),
      StatItem('₹10', 'HO Adv'),
    ])));
    expect(_rows(t), 1); // Cash and HO Adv on the same line
    expect(t.takeException(), isNull);
  });

  testWidgets('large amounts re-flow to a second row instead of breaking the number', (t) async {
    _phone(t);
    await t.pumpWidget(_host(const StatStrip(items: _five), textScale: 1.3));
    expect(_rows(t), 2); // HO Adv moved below
    // every value is one line — "₹1,19,956" is never split
    for (final v in _five) {
      final text = t.widget<Text>(find.text(v.value));
      expect(text.maxLines, 1, reason: v.value);
    }
    final card = t.renderObject<RenderBox>(find.text('₹1,19,956'));
    expect(card.size.height, lessThan(40));
    expect(t.takeException(), isNull);
  });

  testWidgets('bill card footer is one compact row: Print, WhatsApp, Email and no Void', (t) async {
    _phone(t);
    final raw = jsonDecode(File('test/fixtures/billing_register.json').readAsStringSync());
    final list = raw is List ? raw : (raw['data'] as List);
    final tx = PosTransaction.fromJson(Map<String, dynamic>.from(list.first as Map));
    await t.pumpWidget(_host(BillCard(tx: tx, onChanged: () {}), textScale: 1.3));
    await t.pumpAndSettle();
    for (final l in ['Print', 'WhatsApp', 'Email']) {
      expect(find.text(l), findsOneWidget, reason: l);
    }
    expect(find.text('Print / Preview'), findsNothing);
    expect(find.text('Void'), findsNothing); // a bill cannot be voided from the phone
    // Footer pills are 36 px class, not 48+ px stacked theme buttons.
    final print = t.getSize(find.ancestor(of: find.text('Print'), matching: find.byType(CardAction)));
    expect(print.height, lessThanOrEqualTo(44));
    final card = t.getSize(find.byType(Card));
    expect(card.height, lessThan(330)); // was ~520 px at this font size
    expect(t.takeException(), isNull);
  });
}
