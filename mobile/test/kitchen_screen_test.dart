import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/data/restaurant_repository.dart';
import 'package:serveops_restaurant/features/auth/auth_state.dart';
import 'package:serveops_restaurant/features/kitchen/data/ops_models.dart';
import 'package:serveops_restaurant/features/kitchen/kitchen_state.dart';
import 'package:serveops_restaurant/features/kitchen/presentation/kitchen_screen.dart';

class _NoRepo implements RestaurantRepository {
  @override
  dynamic noSuchMethod(Invocation invocation) => throw UnimplementedError();
}

/// Kitchen state without a network: tickets are given, status changes are recorded.
class _FakeKitchen extends KitchenNotifier {
  final calls = <String>[];
  _FakeKitchen(List<KitchenTicket> tickets) : super(_NoRepo()) {
    state = KitchenState(tickets: tickets);
  }

  @override
  Future<void> load() async {}

  @override
  Future<void> setStatus(KitchenTicket t, String status) async {
    calls.add('${t.id}:$status');
    state = state.copyWith(tickets: [
      for (final x in state.tickets)
        x.id == t.id
            ? KitchenTicket(
                id: x.id,
                ticketNo: x.ticketNo,
                tableCode: x.tableCode,
                tableName: x.tableName,
                area: x.area,
                orderType: x.orderType,
                status: status,
                items: x.items,
                sentAt: x.sentAt,
                tableId: x.tableId)
            : x
    ]);
  }
}

KitchenTicket _ticket({
  String id = 't1',
  int sentMinutesAgo = 5,
  List<KotItem>? items,
  String status = 'cooking',
}) =>
    KitchenTicket(
      id: id,
      ticketNo: 'IN2/0001',
      tableCode: 'IN2',
      tableName: 'IN 2',
      area: 'Indoor',
      status: status,
      sentAt: DateTime.now().subtract(Duration(minutes: sentMinutesAgo)).toUtc().toIso8601String(),
      items: items ??
          const [
            KotItem(id: 'a', name: 'Butter Chicken', quantity: 1, prepTimeLabel: '10 mins'),
            KotItem(id: 'b', name: 'Cold Coffee', quantity: 2, prepTimeLabel: '3 mins'),
          ],
    );

Future<_FakeKitchen> _pump(WidgetTester tester, List<KitchenTicket> tickets, {double width = 390}) async {
  tester.view.physicalSize = Size(width, 900);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  // flutter_test draws text in the "Ahem" font (every glyph a full em wide), so rows that fit a real
  // phone overflow here. Overflow is checked visually on the emulator; these tests check behaviour.
  final original = FlutterError.onError;
  FlutterError.onError = (d) {
    if (d.toString().contains('overflowed')) return;
    original?.call(d);
  };
  addTearDown(() => FlutterError.onError = original);
  final fake = _FakeKitchen(tickets);
  await tester.pumpWidget(ProviderScope(
    overrides: [
      kitchenProvider.overrideWith((ref) => fake),
      currentUserProvider.overrideWith((ref) => null),
    ],
    child: const MaterialApp(home: KitchenScreen()),
  ));
  await tester.pump(const Duration(milliseconds: 100));
  return fake;
}

Future<void> _unmount(WidgetTester tester) async {
  await tester.pumpWidget(const SizedBox());
  await tester.pump(const Duration(milliseconds: 50));
}

/// An item line is a Text.rich ("2×  Name"), so find it by its plain text.
Finder _item(String name) =>
    find.byWidgetPredicate((w) => w is RichText && w.text.toPlainText().contains(name));

TextDecoration? _decoration(WidgetTester tester, String name) =>
    (tester.widget<RichText>(_item(name)).text as TextSpan).style?.decoration;

void main() {
  testWidgets('an item whose prep time elapsed is struck through', (tester) async {
    await _pump(tester, [_ticket()]); // sent 5 min ago: Cold Coffee (3 min) prepared, Butter Chicken (10 min) not
    expect(_decoration(tester, 'Cold Coffee'), TextDecoration.lineThrough);
    expect(_decoration(tester, 'Butter Chicken'), isNot(TextDecoration.lineThrough));
    expect(find.textContaining('Dish Ready'), findsOneWidget);
    expect(find.textContaining('1/2'), findsOneWidget); // prepared progress
    await _unmount(tester);
  });

  testWidgets('marking the last item prepared moves the ticket to Ready by itself', (tester) async {
    final fake = await _pump(tester, [_ticket()]);
    await tester.tap(_item('Butter Chicken')); // manual done → every item prepared
    await tester.pump(const Duration(milliseconds: 1100)); // the 1-second heartbeat runs auto-advance
    await tester.pump(const Duration(milliseconds: 300));
    expect(fake.calls, ['t1:ready']);
    expect(find.text('Serve Table'), findsOneWidget);
    await _unmount(tester);
  });

  testWidgets('the big button advances the ticket: Dish Ready → Serve Table → Served', (tester) async {
    final fake = await _pump(tester, [
      _ticket(items: const [KotItem(id: 'a', name: 'Soup', prepTimeLabel: '60 mins')])
    ]);
    await tester.tap(find.textContaining('Dish Ready'));
    await tester.pump(const Duration(milliseconds: 400));
    expect(fake.calls, ['t1:ready']);
    await tester.tap(find.text('Serve Table'));
    await tester.pump(const Duration(milliseconds: 400));
    expect(fake.calls, ['t1:ready', 't1:served']);
    expect(find.textContaining('Dish Ready'), findsNothing);
    expect(find.text('Serve Table'), findsNothing);
    await _unmount(tester);
  });

  testWidgets('a cancelled item is shown cut with a Cancelled note and cannot block Ready', (tester) async {
    await _pump(tester, [
      _ticket(items: const [
        KotItem(id: 'a', name: 'Mojito', cancelled: true, prepTimeLabel: '10 mins'),
        KotItem(id: 'b', name: 'Beer', prepTimeLabel: '10 mins'),
      ])
    ]);
    expect(find.text('Cancelled'), findsOneWidget);
    expect(_decoration(tester, 'Mojito'), TextDecoration.lineThrough);
    expect(find.textContaining('0/1'), findsOneWidget); // the cancelled item is not counted
    await _unmount(tester);
  });

  testWidgets('phone: two cards per row, three lines each; a very narrow phone: one', (tester) async {
    final many = [
      for (var i = 1; i <= 5; i++) KotItem(id: 'i$i', name: 'Dish $i', prepTimeLabel: '30 mins'),
    ];
    final two = [_ticket(id: 'a', items: many), _ticket(id: 'b')];
    await _pump(tester, two, width: 390);
    final first = tester.getTopLeft(find.text('IN 2').first);
    final second = tester.getTopLeft(find.text('IN 2').last);
    expect(second.dy, first.dy);
    expect(second.dx, greaterThan(first.dx));
    expect(_item('Dish 3'), findsOneWidget);
    expect(_item('Dish 4'), findsNothing);
    await tester.tap(find.text('+2 more'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 600));
    expect(_item('Dish 5'), findsOneWidget); // in the ticket sheet
    await _unmount(tester);

    await _pump(tester, two, width: 320);
    expect(tester.getTopLeft(find.text('IN 2').last).dy, greaterThan(tester.getTopLeft(find.text('IN 2').first).dy));
    await _unmount(tester);
  });

  testWidgets('a cancelled line hidden behind "more" is called out', (tester) async {
    await _pump(tester, [
      _ticket(items: const [
        KotItem(id: 'a', name: 'One'),
        KotItem(id: 'b', name: 'Two'),
        KotItem(id: 'c', name: 'Three'),
        KotItem(id: 'd', name: 'Four', cancelled: true),
      ])
    ]);
    expect(find.text('+1 more · 1 cancelled'), findsOneWidget);
    await _unmount(tester);
  });

  testWidgets('status tabs show counts and filter the list', (tester) async {
    await _pump(tester, [
      _ticket(id: 'c', items: const [KotItem(id: 'x', name: 'Cooking Dish', prepTimeLabel: '60 mins')]),
      _ticket(id: 'r', status: 'ready', items: const [KotItem(id: 'y', name: 'Ready Dish', prepTimeLabel: '60 mins')]),
    ]);
    expect(_item('Cooking Dish'), findsOneWidget);
    expect(_item('Ready Dish'), findsOneWidget);
    await tester.tap(find.text('Ready').first); // the tab (the card's pill comes later in the tree)
    await tester.pump(const Duration(milliseconds: 300));
    expect(_item('Ready Dish'), findsOneWidget);
    expect(_item('Cooking Dish'), findsNothing);
    await _unmount(tester);
  });
}
