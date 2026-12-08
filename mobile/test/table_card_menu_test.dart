import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/data/restaurant_repository.dart';
import 'package:serveops_restaurant/features/auth/auth_state.dart';
import 'package:serveops_restaurant/features/auth/data/app_user.dart';
import 'package:serveops_restaurant/features/tables/data/table_models.dart';
import 'package:serveops_restaurant/features/tables/floor_state.dart';
import 'package:serveops_restaurant/features/tables/presentation/floor_screen.dart';

/// Web TableCard ⋮ menu: Reserve / Edit / Delete are offered on EVERY status (Occupied and Bill Printed
/// included) for a user who may manage tables; "Undo Bill Printed" only for a Super Admin on a bill-printed
/// table; "Mark Available" only while Cleaning.
class _NoRepo implements RestaurantRepository {
  @override
  dynamic noSuchMethod(Invocation i) => throw UnimplementedError('${i.memberName}');
}

class _FakeFloor extends FloorNotifier {
  _FakeFloor(RestaurantTable t) : super(_NoRepo()) {
    state = FloorState(tables: [t]);
  }
}

const _superAdmin = AppUser(id: 'u1', name: 'Demo', role: 'super-admin');
const _staff = AppUser(id: 'u2', name: 'Waiter', role: 'waiter', permissions: {'table', 'pos'});

Future<void> _openMenu(WidgetTester tester, RestaurantTable t, {required bool compact, AppUser user = _superAdmin}) async {
  tester.view.physicalSize = const Size(900, 1600);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final original = FlutterError.onError;
  FlutterError.onError = (d) {
    if (d.toString().contains('overflowed')) return; // test font is wider than a phone's
    original?.call(d);
  };
  addTearDown(() => FlutterError.onError = original);
  await tester.pumpWidget(ProviderScope(
    overrides: [
      floorProvider.overrideWith((ref) => _FakeFloor(t)),
      currentUserProvider.overrideWithValue(user),
    ],
    child: MaterialApp(
      home: Scaffold(
        body: Center(
          child: SizedBox(width: compact ? 180 : 420, height: compact ? 236 : 190, child: TableCard(table: t, compact: compact)),
        ),
      ),
    ),
  ));
  await tester.tap(find.byTooltip('More'));
  await tester.pumpAndSettle();
}

void main() {
  for (final compact in [true, false]) {
    final layout = compact ? 'compact' : 'full';

    testWidgets('$layout card: a BILL PRINTED table offers Reserve, Edit, Delete and Undo (super admin)', (tester) async {
      await _openMenu(tester, const RestaurantTable(id: 't1', name: 'IN 10', status: 'Occupied', billPrinted: true, runningBill: 250), compact: compact);
      expect(find.text('Reserve Table'), findsOneWidget);
      expect(find.text('Edit Table'), findsOneWidget);
      expect(find.text('Delete Table'), findsOneWidget);
      expect(find.text('Undo Bill Printed'), findsOneWidget);
      expect(find.text('Mark Available'), findsNothing);
    });

    testWidgets('$layout card: a plain OCCUPIED table also offers Reserve, Edit and Delete (no Undo)', (tester) async {
      await _openMenu(tester, const RestaurantTable(id: 't2', name: 'IN 11', status: 'Occupied', runningBill: 500), compact: compact);
      expect(find.text('Reserve Table'), findsOneWidget);
      expect(find.text('Edit Table'), findsOneWidget);
      expect(find.text('Delete Table'), findsOneWidget);
      expect(find.text('Undo Bill Printed'), findsNothing);
    });

    testWidgets('$layout card: CLEANING offers Mark Available as well', (tester) async {
      await _openMenu(tester, const RestaurantTable(id: 't3', name: 'IN 7', status: 'Cleaning'), compact: compact);
      expect(find.text('Mark Available'), findsOneWidget);
      expect(find.text('Reserve Table'), findsOneWidget);
      expect(find.text('Delete Table'), findsOneWidget);
    });
  }

  test('split printed / bill printed flags follow the web card rules', () {
    const base = RestaurantTable(id: 'a', name: 'A', status: 'Occupied');
    RestaurantTable split(Map<String, dynamic> s, {String status = 'Occupied'}) =>
        RestaurantTable(id: 'a', name: 'A', status: status, hasSplitSession: true, splitSession: s);
    expect(base.isBillPrinted, isFalse);
    expect(const RestaurantTable(id: 'a', name: 'A', status: 'Occupied', billPrinted: true).isBillPrinted, isTrue);
    // a saved split session alone is "Split Bill", not printed
    expect(split({'printedIndices': []}).isSplitPrinted, isFalse);
    expect(split({'printedIndices': [0]}).isSplitPrinted, isTrue);
    expect(split({'paidIndices': [1]}).isSplitPrinted, isTrue);
    expect(split({'printedIndices': [0]}).isBillPrinted, isTrue); // → Settle Bill instead of Add KOT
    // only meaningful while the table is occupied
    expect(split({'printedIndices': [0]}, status: 'Available').isBillPrinted, isFalse);
  });

  testWidgets('a split-printed card shows "Split Bill Printed" and Settle Bill instead of Add KOT', (tester) async {
    tester.view.physicalSize = const Size(900, 1600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final original = FlutterError.onError;
    FlutterError.onError = (d) {
      if (d.toString().contains('overflowed')) return;
      original?.call(d);
    };
    addTearDown(() => FlutterError.onError = original);
    const t = RestaurantTable(
        id: 't6',
        name: 'IN 10',
        status: 'Occupied',
        runningBill: 1288,
        hasSplitSession: true,
        splitSession: {'printedIndices': [0]});
    await tester.pumpWidget(ProviderScope(
      overrides: [floorProvider.overrideWith((ref) => _FakeFloor(t)), currentUserProvider.overrideWithValue(_superAdmin)],
      child: const MaterialApp(home: Scaffold(body: Center(child: SizedBox(width: 420, height: 190, child: TableCard(table: t))))),
    ));
    expect(find.text('Split Bill Printed'), findsOneWidget);
    expect(find.text('Settle Bill'), findsOneWidget);
    expect(find.byTooltip('Table Ops'), findsOneWidget);
    expect(find.byTooltip('Add KOT'), findsNothing);
  });

  testWidgets('a staff user (no table-management role) cannot edit/delete but can still reserve', (tester) async {
    await _openMenu(tester, const RestaurantTable(id: 't4', name: 'IN 12', status: 'Occupied'), compact: false, user: _staff);
    expect(find.text('Reserve Table'), findsOneWidget);
    expect(find.text('Edit Table'), findsNothing);
    expect(find.text('Delete Table'), findsNothing);
  });

  testWidgets('an occupied table that already holds a reservation is labelled "Reservation"', (tester) async {
    await _openMenu(
        tester,
        const RestaurantTable(
            id: 't5', name: 'IN 13', status: 'Occupied', reservations: [TableReservation(id: 'r1', name: 'Asha', time: '19:30')]),
        compact: false);
    expect(find.text('Reservation'), findsOneWidget);
    expect(find.text('Reserve Table'), findsNothing);
  });
}
