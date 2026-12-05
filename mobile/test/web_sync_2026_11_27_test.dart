import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/billing/on_account.dart';
import 'package:serveops_restaurant/core/billing/room_service_amount.dart';
import 'package:serveops_restaurant/core/data/restaurant_repository.dart';
import 'package:serveops_restaurant/features/auth/auth_state.dart';
import 'package:serveops_restaurant/features/auth/data/app_user.dart';
import 'package:serveops_restaurant/features/dashboard/dashboard_logic.dart';
import 'package:serveops_restaurant/features/kitchen/data/ops_models.dart';
import 'package:serveops_restaurant/features/masters/presentation/masters_screen.dart';
import 'package:serveops_restaurant/features/menu/station_routing.dart';
import 'package:serveops_restaurant/features/orders/data/order_models.dart';
import 'package:serveops_restaurant/features/reports/data/bill_rules.dart';
import 'package:serveops_restaurant/features/reports/data/report_columns.dart';
import 'package:serveops_restaurant/features/reports/presentation/settle_sheet.dart';
import 'package:serveops_restaurant/features/staff/staff_roles.dart';
import 'package:serveops_restaurant/features/tables/data/table_models.dart';
import 'package:serveops_restaurant/features/tables/presentation/table_ops_menu.dart';

AppUser _user(String role, {Set<String> permissions = const {}, List<String> modules = const []}) => AppUser(
    id: 'u', name: role, role: role, permissions: permissions, modules: modules,
    printConfig: const {'einvoiceEnabled': true});

PosTransaction _bill(Map<String, dynamic> extra) => PosTransaction.fromJson({
      'txId': 't1',
      'billNo': 'B1',
      'amount': 500,
      'paymentMethod': 'cash',
      ...extra,
    });

class _Repo implements RestaurantRepository {
  final List<Map<String, dynamic>> rows;
  final saved = <Map<String, dynamic>>[];
  _Repo(this.rows);
  @override
  Future<List<Map<String, dynamic>>> masterEntries(String group) async => rows;
  @override
  Future<void> saveMasterEntry(String group, {String? id, required Map<String, dynamic> body}) async =>
      saved.add(body);
  @override
  dynamic noSuchMethod(Invocation i) => throw UnimplementedError('${i.memberName}');
}

void main() {
  group('Billing Register row rules (web BillingRegister)', () {
    final manager = _user('manager', permissions: {'bill-cancel-access', 'restaurant-billing-settlement'});
    final cashier = _user('cashier', permissions: {'bill-cancel-access', 'restaurant-billing-settlement'});
    final admin = _user('super-admin');

    test('only admin and manager may edit; an e-invoiced bill cannot be edited or voided', () {
      expect(BillRules(_bill({}), manager).canEdit, isTrue);
      expect(BillRules(_bill({}), cashier).canEdit, isFalse);
      final filed = _bill({'einvoiceStatus': 'generated', 'gstin': '29ABCDE1234F1Z5'});
      expect(BillRules(filed, admin).canEdit, isFalse);
      expect(BillRules(filed, admin).canVoid, isFalse);
      expect(BillRules(filed, admin).canCancelEinvoice, isTrue);
    });

    test('after the final bill is printed only an admin can cancel it', () {
      final printed = _bill({'finalBillPrinted': true});
      expect(BillRules(printed, manager).canVoid, isFalse);
      expect(BillRules(printed, admin).canVoid, isTrue);
      expect(BillRules(_bill({}), manager).canVoid, isTrue);
    });

    test('a bill still tagged to a room is settled from the Guest Account, not here', () {
      final held = _bill({'settlementPending': 500, 'postToRoom': true, 'hotelBookingId': 'bk1'});
      expect(BillRules(held, admin).heldByRoom, isTrue);
      expect(BillRules(held, admin).canSettle, isFalse);
      final untagged = _bill({'settlementPending': 500, 'postToRoom': true, 'hotelBookingId': ''});
      expect(BillRules(untagged, admin).canSettle, isTrue);
    });
  });

  test('On Account: money tendered tops the account up; balance + tendered must cover the bill', () {
    // Tendering more than the balance is a top-up (it used to be rejected).
    final topUp = onAccountPreview(balance: 0, tendered: 800, total: 500);
    expect(topUp.sufficient, isTrue);
    expect(topUp.balanceAfter, 300);
    expect(topUp.message, contains('added to the account as new credit'));
    final drawn = onAccountPreview(balance: 400, tendered: 150, total: 500);
    expect(drawn.sufficient, isTrue);
    expect(drawn.message, contains('drawn from the existing balance'));
    // A shortfall used to go through to the server.
    final short = onAccountPreview(balance: 100, tendered: 150, total: 500);
    expect(short.sufficient, isFalse);
    expect(short.message, startsWith('Short by ₹250.00'));
  });

  test('a custom designation stays selected when its member is edited', () {
    expect(staffRoleKeys(const [], current: 'Head Waiter'), contains('head waiter'));
    expect(staffRoleKeys([{'name': 'Captain'}]), ['manager', 'cashier', 'waiter', 'chef', 'captain', 'unassigned']);
    expect(staffRoleLabel('head waiter'), 'Head Waiter');
  });

  test('a Stock Group routes to one station only', () {
    final groups = [
      {'_id': 'a', 'name': 'Food', 'kotStation': 's1'},
      {'_id': 'b', 'name': 'Bar', 'kotStation': {'_id': 's2'}},
      {'_id': 'c', 'name': 'Bakery'},
    ];
    expect(groupsAvailableFor(groups, 's1').map(groupId), ['a', 'c']);
    expect(groupsAvailableFor(groups, '').map(groupId), ['c']);
    final diff = stationGroupDiff(groupsRoutedTo(groups, 's1'), {'c'});
    expect(diff.assign, ['c']);
    expect(diff.clear, ['a']);
  });

  test("Today's takings include running orders on occupied tables only", () {
    final now = DateTime(2026, 11, 27, 14);
    RestaurantOrder order(String id, String table, String status) => RestaurantOrder.fromJson({
          '_id': id,
          'table': table,
          'status': status,
          'createdAt': DateTime(2026, 11, 27, 13).toIso8601String(),
          'items': [
            {'itemId': 'm1', 'name': 'Tea', 'quantity': 2, 'unitPrice': 40},
          ],
        });
    final tables = [
      RestaurantTable.fromJson({'_id': 'T1', 'status': 'Occupied'}),
      RestaurantTable.fromJson({'_id': 'T2', 'status': 'Cleaning'}),
    ];
    final live = liveRunningAmount(
        [order('1', 'T1', 'pending'), order('2', 'T1', 'completed'), order('3', 'T2', 'pending')],
        tables, const {'m1': 50},
        now: now);
    expect(live, 100); // current menu price × qty, only the first order
  });

  test('Room Service row amount includes tax (bar at VAT, dining at GST), only when registered', () {
    expect(roomServiceAmount(subtotal: 1000, barSubtotal: 400, gstRegistered: true, vatRegistered: true).total, 1070);
    expect(roomServiceAmount(subtotal: 1000, barSubtotal: 400, gstRegistered: false, vatRegistered: false).total, 1000);
  });

  test('a table cannot be reserved within 2h of another booking on the same date', () {
    const booked = [TableReservation(id: 'r1', name: 'Asha', time: '07:30 PM', date: '2026-11-28')];
    // The time parser had lost its backslashes, so no clash was ever found.
    expect(reservationConflict(booked, const TimeOfDay(hour: 20, minute: 0), '2026-11-28')?.error, isTrue);
    expect(reservationConflict(booked, const TimeOfDay(hour: 22, minute: 0), '2026-11-28')?.error, isFalse);
    expect(reservationConflict(booked, const TimeOfDay(hour: 20, minute: 0), '2026-11-29'), isNull);
  });

  test('Excise export has the web FL-3 columns and litres only for ML items', () {
    final x = webReportExport('excise-report', [
      {'item': 'Old Monk', 'unit': 'ML', 'opening': 5000, 'purchased': 2000, 'allotted': 1000, 'closing': 6000},
      {'item': 'Beer', 'unit': 'PCS', 'opening': 10, 'purchased': 0, 'allotted': 2, 'closing': 8},
    ])!;
    expect(x.headers, contains('Receipts (BL)'));
    expect(x.rows[0][4], '2.000 BL');
    expect(x.rows[1][4], '—');
    expect(x.totals!.last, '6.000 BL');
  });

  testWidgets('settle split captures per-leg card references and can add a leg', (t) async {
    t.view.physicalSize = const Size(900, 1800);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    Map<String, dynamic>? body;
    await t.pumpWidget(MaterialApp(
      home: Builder(
        builder: (context) => Scaffold(
          body: TextButton(
            onPressed: () async {
              body = await Navigator.of(context).push<Map<String, dynamic>>(
                  MaterialPageRoute(builder: (_) => const Scaffold(body: SettleSheet(billNo: 'B1', amount: 300))));
            },
            child: const Text('open'),
          ),
        ),
      ),
    ));
    await t.tap(find.text('open'));
    await t.pumpAndSettle();
    await t.tap(find.text('Split Payment'));
    await t.pump();
    await t.enterText(find.widgetWithText(TextField, 'Card No. (optional)'), '4321');
    await t.tap(find.text('Add Split'));
    await t.pump();
    expect(find.byTooltip('Remove leg 3'), findsOneWidget);
    await t.tap(find.byTooltip('Remove leg 3'));
    await t.pump();
    await t.tap(find.text('Confirm settlement'));
    await t.pumpAndSettle();
    final legs = (body!['splitPayments'] as List).cast<Map>();
    expect(legs[1], containsPair('cardNo', '4321'));
    expect(legs[0].containsKey('cardNo'), isFalse);
  });

  testWidgets('a new channel has individual tables by default and its switch moves', (t) async {
    t.view.physicalSize = const Size(900, 1800);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    final repo = _Repo([
      {'_id': 'c1', 'name': 'Dine In', 'key': 'dine-in', 'anyTable': false},
    ]);
    await t.pumpWidget(ProviderScope(
      overrides: [
        restaurantRepoProvider.overrideWithValue(repo),
        currentUserProvider.overrideWithValue(_user('super-admin')),
      ],
      child: const MaterialApp(home: MasterListScreen(group: 'channels')),
    ));
    await t.pumpAndSettle();
    expect(find.byTooltip('Delete Channel'), findsNothing); // Dine In can never be removed
    await t.tap(find.byTooltip('Add Channel'));
    await t.pumpAndSettle();
    final sw = find.widgetWithText(SwitchListTile, 'Individual Table');
    expect(t.widget<SwitchListTile>(sw).value, isTrue);
    await t.tap(sw);
    await t.pump();
    expect(t.widget<SwitchListTile>(sw).value, isFalse); // used to stay stuck
    await t.enterText(find.widgetWithText(TextField, 'Name *'), 'Poolside');
    await t.tap(find.text('Save'));
    await t.pumpAndSettle();
    expect(repo.saved.single, containsPair('anyTable', true));
  });
}
