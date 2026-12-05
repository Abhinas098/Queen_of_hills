import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/data/restaurant_repository.dart';
import 'package:serveops_restaurant/features/auth/auth_state.dart';
import 'package:serveops_restaurant/features/auth/data/app_user.dart';
import 'package:serveops_restaurant/features/kitchen/data/ops_models.dart';
import 'package:serveops_restaurant/features/reports/data/billing_export.dart';
import 'package:serveops_restaurant/features/reports/presentation/billing_register_screen.dart';
import 'package:serveops_restaurant/features/reports/presentation/generic_report_screen.dart';
import 'package:serveops_restaurant/features/reports/presentation/report_send_sheet.dart';

/// Web parity: ReportExportSendButton recipient sections + Billing Register row selection.

class _FakeRepo implements RestaurantRepository {
  final Map<Symbol, dynamic Function(Invocation)> handlers;
  final calls = <Symbol, List<Invocation>>{};
  _FakeRepo(this.handlers);
  @override
  dynamic noSuchMethod(Invocation i) {
    (calls[i.memberName] ??= []).add(i);
    final h = handlers[i.memberName];
    if (h == null) throw UnimplementedError('${i.memberName}');
    return h(i);
  }
}

const _user = AppUser(
  id: 'u1',
  name: 'Boss',
  role: 'Super Admin',
  permissions: {'restaurant-report'},
  modules: ['restaurant', 'reports'],
  tenantId: 'acme',
  printConfig: {'whatsappReportEnabled': true, 'emailReportEnabled': true},
);

List<Map<String, dynamic>> _recipients() => [
      {'_id': 'a', 'name': 'Asha', 'phone': '+919800000001', 'email': 'asha@x.in', 'active': true},
      {'_id': 'b', 'name': 'Bala', 'phone': '+919800000002', 'active': true},
      {'_id': 'c', 'name': 'Chitra', 'phone': '+919800000003', 'email': 'c@x.in', 'active': false},
    ];

Map<String, dynamic> _row(String id, double amount) => {
      'txId': id,
      'billNo': 'B-$id',
      'amount': amount,
      'subtotal': amount,
      'cash': amount,
      'paymentMethod': 'cash',
      'custName': 'Guest $id',
      'date': '2026-11-26T08:00:00.000Z',
      'businessDate': '2026-11-26',
      'settlementPending': 0,
    };

void _screen(WidgetTester t, {double w = 400, double h = 900}) {
  t.view.physicalSize = Size(w, h);
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
}

Future<void> _sheet(WidgetTester t, _FakeRepo repo) async {
  await t.pumpWidget(MaterialApp(
    home: Scaffold(
      body: ReportSendBody(
        title: 'Billing Register',
        waOn: true,
        emailOn: true,
        repo: repo,
        table: const ReportTable(title: 'T', subtitle: '', headers: ['A'], rows: [['x']]),
      ),
    ),
  ));
  await t.pumpAndSettle();
}

bool _sendEnabled(WidgetTester t) => t
    .widget<ButtonStyleButton>(find.ancestor(
        of: find.text('Send'), matching: find.bySubtype<ButtonStyleButton>()))
    .enabled;

void main() {
  testWidgets('each ticked channel lists its own recipients under it', (t) async {
    _screen(t, h: 1400);
    final repo = _FakeRepo({#whatsappRecipients: (_) async => _recipients()});
    await _sheet(t, repo);

    // WhatsApp starts ticked: every saved recipient, active ones pre-ticked.
    expect(find.text('RECIPIENTS (2 active)'), findsOneWidget);
    expect(find.text('Chitra'), findsOneWidget);
    expect(find.byIcon(Icons.email_outlined), findsNothing);

    // Ticking Email adds only the active recipients that have an email.
    await t.tap(find.text('Send via Email'));
    await t.pumpAndSettle();
    expect(find.byIcon(Icons.email_outlined), findsOneWidget);
    expect(find.text('asha@x.in'), findsOneWidget);
    expect(find.text('c@x.in'), findsNothing);
    expect(_sendEnabled(t), isTrue);
    expect(t.takeException(), isNull);
  });

  testWidgets('Send is disabled when the ticked channel has nobody to receive', (t) async {
    _screen(t);
    final repo = _FakeRepo({
      #whatsappRecipients: (_) async => [
            {'_id': 'b', 'name': 'Bala', 'phone': '+919800000002', 'active': true}
          ],
    });
    await _sheet(t, repo);
    expect(_sendEnabled(t), isTrue);
    await t.ensureVisible(find.text('Send via Email'));
    await t.tap(find.text('Send via Email'));
    await t.pumpAndSettle();
    expect(find.textContaining('No active recipients have an email'), findsOneWidget);
    expect(_sendEnabled(t), isFalse);
    expect(t.takeException(), isNull);
  });

  testWidgets('add recipient keeps the country code', (t) async {
    _screen(t);
    final repo = _FakeRepo({
      #whatsappRecipients: (_) async => <Map<String, dynamic>>[],
      #addWhatsappRecipient: (_) async {},
    });
    await _sheet(t, repo);
    await t.tap(find.text('Add'));
    await t.pumpAndSettle();
    await t.enterText(find.byKey(const Key('recipient-name')), 'Dev');
    await t.enterText(find.byKey(const Key('recipient-phone')), '+91 98765-43210');
    await t.ensureVisible(find.text('Save recipient'));
    await t.tap(find.text('Save recipient'));
    await t.pumpAndSettle();
    expect(repo.calls[#addWhatsappRecipient]!.single.namedArguments[#phone], '+919876543210');
  });

  test('export columns and totals follow the web register', () {
    final x = billingExport(
        [PosTransaction.fromJson(_row('1', 100)), PosTransaction.fromJson(_row('2', 50))]);
    expect(billingExportHeaders.length, 24);
    expect(x.rows.first.length, 24);
    expect(x.totals.length, 24);
    final col = billingExportHeaders.indexOf;
    expect(x.rows.first[col('S.No')], 1);
    expect(x.rows.first[col('Date')], '26/11/2026');
    expect(x.rows.first[col('Payment Method')], 'CASH');
    expect(x.totals[col('Company')], 'TOTAL');
    expect(x.totals[col('Amount')], 150);
    expect(x.totals[col('Cash')], 150);
  });

  for (final kind in ['register', 'btc-report']) {
    testWidgets('$kind: Send takes only the ticked bills', (t) async {
      _screen(t);
      final rows = [_row('1', 100), _row('2', 50)];
      final repo = _FakeRepo({
        #billingRegister: (_) async => [for (final r in rows) PosTransaction.fromJson(r)],
        #billingRegisterRows: (_) async => rows,
        #whatsappRecipients: (_) async => _recipients(),
        #sendReportWhatsapp: (_) async => <String, dynamic>{'results': []},
      });
      await t.pumpWidget(ProviderScope(
        overrides: [
          restaurantRepoProvider.overrideWithValue(repo),
          currentUserProvider.overrideWithValue(_user),
        ],
        child: MaterialApp(
            home: kind == 'register'
                ? const BillingRegisterScreen()
                : GenericReportScreen(kind: kind)),
      ));
      await t.pumpAndSettle();

      // nothing ticked → no sheet
      await t.tap(find.byTooltip('Send report'));
      await t.pump();
      expect(find.text('Export / Send Report'), findsNothing);
      expect(find.textContaining('Tick the bills first'), findsOneWidget);
      await t.pumpAndSettle(const Duration(seconds: 5));

      expect(find.text('Select all (2)'), findsOneWidget);
      await t.tap(find.byType(Checkbox).at(1)); // first bill
      await t.pumpAndSettle();
      expect(find.text('1 of 2 selected'), findsOneWidget);

      await t.tap(find.byTooltip('Send report'));
      await t.pumpAndSettle();
      await t.tap(find.text('Send'));
      await t.pumpAndSettle();
      final payload = repo.calls[#sendReportWhatsapp]!.single.positionalArguments.single as Map;
      final sent = payload['rows'] as List;
      expect(sent.length, 1);
      expect((sent.single as Map)['c1'], 'B-1');
      expect(t.takeException(), isNull);
      await t.pump(const Duration(seconds: 5)); // let the "sent" toast timer finish
      await t.pumpAndSettle();
    });
  }
}
