import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/data/restaurant_repository.dart';
import 'package:serveops_restaurant/core/push/push_guard.dart';
import 'package:serveops_restaurant/features/auth/auth_state.dart';
import 'package:serveops_restaurant/features/auth/data/app_user.dart';
import 'package:serveops_restaurant/features/kitchen/data/ops_models.dart';
import 'package:serveops_restaurant/features/staff/presentation/staff_screen.dart';
import 'package:serveops_restaurant/features/tables/data/table_models.dart';
import 'package:serveops_restaurant/features/tables/floor_state.dart';
import 'package:serveops_restaurant/features/tables/presentation/floor_screen.dart';
import 'package:serveops_restaurant/features/tables/presentation/food_ready_alert.dart';
import 'package:serveops_restaurant/features/tables/waiters_state.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Waiter ↔ table assignment on the phone, the "food is ready" card and the push guard.
const _asha = TableWaiter('s1', 'Asha Rao');
const _ravi = TableWaiter('s2', 'Ravi');

const _tables = [
  RestaurantTable(id: 't1', name: 'IN 1', code: 'IN1', area: 'Indoor', assignedWaiters: [_asha]),
  RestaurantTable(id: 't2', name: 'IN 2', code: 'IN2', area: 'Indoor'),
];

class _Repo implements RestaurantRepository {
  final String me;
  final calls = <String, Map<String, dynamic>>{};
  _Repo({this.me = ''});

  @override
  Future<List<Map<String, dynamic>>> channelMasters() async => const [];
  @override
  Future<({List<TableWaiter> waiters, String me})> tableWaiters() async => (waiters: const [_asha, _ravi], me: me);
  @override
  Future<List<({String id, String tableName, String items})>> readyForMe() async =>
      [(id: 'k1', tableName: 'IN 1', items: '2 x Momo')];
  @override
  Future<List<RestaurantTable>> tables() async => _tables;
  @override
  Future<RestaurantTable> updateTable(String id, Map<String, dynamic> body) async {
    calls['updateTable'] = body;
    return _tables.firstWhere((t) => t.id == id);
  }

  @override
  Future<List<StaffMember>> staff({String? search, String? role}) async =>
      const [StaffMember(id: 's1', name: 'Asha Rao', role: 'waiter', phone: '9000000000', email: 'a@x.in', empId: 'EMP001')];
  @override
  Future<List<Map<String, dynamic>>> designations() async => const [];
  @override
  Future<StaffMember> updateStaff(String id, Map<String, dynamic> body) async {
    calls['updateStaff'] = body;
    return (await staff()).first;
  }

  @override
  dynamic noSuchMethod(Invocation i) => throw UnimplementedError('${i.memberName}');
}

class _Floor extends FloorNotifier {
  _Floor(super.repo) {
    state = const FloorState(tables: _tables);
  }
  @override
  Future<void> load() async {}
}

const _waiter = AppUser(id: 'u1', name: 'Asha', role: 'waiter', permissions: {'table'}, modules: ['restaurant']);
const _admin = AppUser(id: 'u2', name: 'Boss', role: 'super-admin', modules: ['restaurant', 'staff']);

Future<void> _pump(WidgetTester tester, Widget home, _Repo repo, AppUser user) async {
  tester.view.physicalSize = const Size(400, 2400);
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
      restaurantRepoProvider.overrideWithValue(repo),
      floorProvider.overrideWith((ref) => _Floor(repo)),
      currentUserProvider.overrideWithValue(user),
    ],
    child: MaterialApp(home: home),
  ));
  await tester.pumpAndSettle();
}

void main() {
  test('a table reads its waiters from names or bare ids', () {
    final t = RestaurantTable.fromJson({
      '_id': 't1',
      'name': 'IN 1',
      'assignedWaiters': [
        {'_id': 's1', 'name': 'Asha Rao'},
        's2',
      ],
    });
    expect(t.looksAfter('s1'), isTrue);
    expect(t.looksAfter('s2'), isTrue);
    expect(t.waiterLabel, 'Asha');
    expect(const RestaurantTable(id: 'a', name: 'A', assignedWaiters: [_asha, _ravi]).waiterLabel, 'Asha +1');
    expect(RestaurantTable.fromJson({'_id': 'x', 'name': 'X'}).assignedWaiters, isEmpty);
  });

  test('push guard: an old push is stale, and the same one rings once', () async {
    SharedPreferences.setMockInitialValues({});
    final now = DateTime(2026, 12, 8, 12);
    String ago(int minutes) => '${now.subtract(Duration(minutes: minutes)).millisecondsSinceEpoch}';
    expect(PushGuard.isStale(ago(5), now: now), isFalse);
    expect(PushGuard.isStale(ago(45), now: now), isTrue);
    expect(PushGuard.isStale(null, now: now), isFalse);
    expect(await PushGuard.firstTime('ready-1'), isTrue);
    expect(await PushGuard.firstTime('ready-1'), isFalse);
    expect(await PushGuard.firstTime(''), isTrue);
  });

  testWidgets('a waiter starts on their own tables and can switch to all', (tester) async {
    await _pump(tester, const FloorScreen(), _Repo(me: 's1'), _waiter);
    expect(find.text('My tables (1)'), findsOneWidget);
    expect(find.text('IN 1'), findsOneWidget);
    expect(find.text('IN 2'), findsNothing);
    // The counts follow the tables on screen, not the whole restaurant.
    expect(find.textContaining('0/1 occupied'), findsOneWidget);
    await tester.tap(find.text('All tables (2)'));
    await tester.pumpAndSettle();
    expect(find.text('IN 2'), findsOneWidget);
    expect(find.textContaining('0/2 occupied'), findsOneWidget);
  });

  testWidgets('a waiter with no tables sees every table', (tester) async {
    await _pump(tester, const FloorScreen(), _Repo(me: 's2'), _waiter);
    expect(find.textContaining('No tables are assigned to you'), findsOneWidget);
    expect(find.text('IN 1'), findsOneWidget);
    expect(find.text('IN 2'), findsOneWidget);
  });

  testWidgets('edit table: waiters are sent only when changed', (tester) async {
    final repo = _Repo();
    Future<void> open() async {
      await _pump(
          tester,
          Scaffold(
              body: Consumer(
                  builder: (context, ref, _) =>
                      TextButton(onPressed: () => showTableEditor(context, ref, _tables.first), child: const Text('open')))),
          repo,
          _admin);
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
    }

    await open();
    await tester.tap(find.text('Save Changes'));
    await tester.pumpAndSettle();
    expect(repo.calls['updateTable']!.containsKey('assignedWaiters'), isFalse);

    await tester.pumpWidget(const SizedBox());
    await open();
    await tester.tap(find.widgetWithText(FilterChip, 'Ravi'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Save Changes'));
    await tester.pumpAndSettle();
    expect(repo.calls['updateTable']!['assignedWaiters'], unorderedEquals(['s1', 's2']));
    await tester.pump(const Duration(seconds: 5)); // let the "updated" message finish
  });

  testWidgets('staff form: a waiter can be given tables', (tester) async {
    final repo = _Repo();
    await _pump(tester, const StaffScreen(), repo, _admin);
    await tester.tap(find.byTooltip('Edit Asha Rao'));
    await tester.pumpAndSettle();
    expect(tester.widget<FilterChip>(find.widgetWithText(FilterChip, 'IN 1')).selected, isTrue);
    await tester.ensureVisible(find.widgetWithText(FilterChip, 'IN 2'));
    await tester.tap(find.widgetWithText(FilterChip, 'IN 2'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Save Staff Member'));
    await tester.tap(find.text('Save Staff Member'));
    await tester.pumpAndSettle();
    expect(repo.calls['updateStaff']!['tableIds'], unorderedEquals(['t1', 't2']));
  });

  testWidgets('food ready: the waiter sees the card and can close it', (tester) async {
    await _pump(tester, const FoodReadyAlert(child: Scaffold()), _Repo(me: 's1'), _waiter);
    expect(find.text('IN 1: food is ready'), findsOneWidget);
    expect(find.text('2 x Momo'), findsOneWidget);
    await tester.tap(find.byIcon(Icons.close_rounded));
    await tester.pumpAndSettle();
    expect(find.text('IN 1: food is ready'), findsNothing);
    // Ends the 30 second refresh timer with the screen.
    await tester.pumpWidget(const SizedBox());
  });

  test('food ready is only asked for by a waiter', () {
    for (final user in [_admin, const AppUser(id: 'c', name: 'C', role: 'cashier', permissions: {'table'})]) {
      final c = ProviderContainer(overrides: [
        restaurantRepoProvider.overrideWithValue(_Repo()),
        currentUserProvider.overrideWithValue(user),
      ]);
      expect(c.read(readyFoodProvider.notifier).enabled, isFalse);
      c.dispose();
    }
  });
}
