import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/auth/permissions.dart';
import 'package:serveops_restaurant/features/auth/auth_state.dart';
import 'package:serveops_restaurant/features/auth/data/app_user.dart';
import 'package:serveops_restaurant/features/online_orders/data/online_order_models.dart';
import 'package:serveops_restaurant/features/online_orders/data/online_orders_repository.dart';
import 'package:serveops_restaurant/features/online_orders/presentation/online_order_alert.dart';

// The shape the server answers with (server/controller/onlineOrderController.js `present()`).
Map<String, dynamic> _row({String id = 'o1', String source = 'Zomato', String stage = 'new'}) => {
      'id': id,
      'orderNo': 'ONL/0001',
      'source': source,
      'externalId': '5551234567',
      'fulfilment': 'delivery',
      'paymentMode': 'prepaid',
      'receivedAt': DateTime.now().toIso8601String(),
      'stage': stage,
      'platformManaged': true,
      'platform': {
        'vendor': source.toLowerCase(),
        'state': 'NEW',
        'action': {'kind': 'accept', 'state': 'sent', 'error': ''},
        'attention': '',
      },
      'unmatchedItems': 1,
      'taxByPlatform': true,
      'total': 500,
      'items': [
        {'id': 'l1', 'name': 'Paneer Butter Masala', 'quantity': 2, 'unitPrice': 250, 'notes': '', 'unmatched': false},
        {'id': 'l2', 'name': 'Mystery Dish', 'quantity': 1, 'unitPrice': 0, 'notes': '', 'unmatched': true},
      ],
    };

class _FakeRepo implements OnlineOrdersRepository {
  List<OnlineOrder> waiting;
  final accepted = <String>[];
  final rejected = <String>[];
  _FakeRepo(this.waiting);

  @override
  Future<({List<OnlineOrder> orders, int defaultPrepMinutes})> pending() async => (orders: List.of(waiting), defaultPrepMinutes: 20);

  @override
  Future<ActionResult> accept(String id, int prepMinutes) async {
    accepted.add('$id:$prepMinutes');
    waiting = waiting.where((o) => o.id != id).toList();
    return const ActionResult();
  }

  @override
  Future<void> reject(String id, String reason, {bool confirmPartnerApp = false}) async {
    rejected.add('$id:$reason:$confirmPartnerApp');
    waiting = waiting.where((o) => o.id != id).toList();
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

AppUser _user({bool flag = true, bool permit = true}) => AppUser(
      id: 'u1',
      name: 'Cashier',
      role: 'cashier',
      permissions: {if (permit) Permits.onlineOrders},
      printConfig: {if (flag) TenantFlags.onlineOrders: true},
      modules: const ['restaurant', 'takeaway'],
    );

Widget _app(_FakeRepo repo, AppUser user) => ProviderScope(
      overrides: [
        currentUserProvider.overrideWithValue(user),
        onlineOrdersRepoProvider.overrideWithValue(repo),
      ],
      child: MaterialApp(
        builder: (context, child) => OnlineOrderAlert(child: child!),
        home: const Scaffold(body: Center(child: Text('home'))),
      ),
    );

Future<void> _settle(WidgetTester t) async {
  await t.pump();
  await t.pump(const Duration(milliseconds: 100));
}

void main() {
  test('reads the server shape', () {
    final o = OnlineOrder.fromJson(_row());
    expect(o.orderNo, 'ONL/0001');
    expect(o.items.length, 2);
    expect(o.unmatchedItems, 1);
    expect(o.items[1].unmatched, isTrue);
    expect(o.actionInFlight, isTrue);
    expect(o.taxByPlatform, isTrue);
    expect(o.total, 500);
  });

  test('gate: needs the switch AND the permission', () {
    final g = gateForPath('/online-orders')!;
    expect(_user().allows(g), isTrue);
    expect(_user(flag: false).allows(g), isFalse);
    expect(_user(permit: false).allows(g), isFalse);
  });

  testWidgets('a waiting order shows the alert; Accept sends the ready-in time and clears it', (t) async {
    final repo = _FakeRepo([OnlineOrder.fromJson(_row())]);
    await t.pumpWidget(_app(repo, _user()));
    await _settle(t);

    expect(find.text('New online order'), findsOneWidget);
    expect(find.text('Paneer Butter Masala'), findsOneWidget);

    await t.tap(find.text('30 min'));
    await t.pump();
    await t.tap(find.text('Accept'));
    await _settle(t);
    await t.pump(const Duration(milliseconds: 300));

    expect(repo.accepted, ['o1:30']);
    expect(find.text('New online order'), findsNothing);
    expect(find.textContaining('accepted'), findsOneWidget);
    await t.pump(const Duration(seconds: 10)); // let the notice timer finish
  });

  testWidgets('Swiggy reject asks to confirm the partner app first', (t) async {
    final repo = _FakeRepo([OnlineOrder.fromJson(_row(source: 'Swiggy'))]);
    await t.pumpWidget(_app(repo, _user()));
    await _settle(t);

    await t.tap(find.text('Reject'));
    await t.pump();
    await t.tap(find.text('Kitchen is too busy'));
    await t.pump();
    expect(repo.rejected, isEmpty);
    expect(find.textContaining('Swiggy partner app'), findsOneWidget);

    await t.tap(find.text('Yes, I rejected it'));
    await _settle(t);
    expect(repo.rejected, ['o1:Kitchen is too busy:true']);
    await t.pump(const Duration(seconds: 10));
  });

  testWidgets('no alert (and no server calls) when the company has Online Orders off', (t) async {
    final repo = _FakeRepo([OnlineOrder.fromJson(_row())]);
    await t.pumpWidget(_app(repo, _user(flag: false)));
    await _settle(t);
    expect(find.text('New online order'), findsNothing);
    expect(find.text('home'), findsOneWidget);
  });
}
