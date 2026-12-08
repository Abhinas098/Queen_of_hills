import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/data/restaurant_repository.dart';
import 'package:serveops_restaurant/core/network/api_exception.dart';
import 'package:serveops_restaurant/core/print/agent/print_agent_api.dart';
import 'package:serveops_restaurant/core/print/agent/print_plan.dart';
import 'package:serveops_restaurant/core/print/notice_slip.dart';
import 'package:serveops_restaurant/core/print/print_service.dart';
import 'package:serveops_restaurant/core/print/print_ui.dart';
import 'package:serveops_restaurant/core/print/receipt_builder.dart';
import 'package:serveops_restaurant/features/auth/auth_state.dart';
import 'package:serveops_restaurant/features/auth/data/app_user.dart';
import 'package:serveops_restaurant/features/settings/presentation/settings_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

PrintCounter _counter({
  String id = 'c1',
  String name = 'Front',
  bool online = true,
  String receipt = 'p-bill',
  String kot = 'p-kitchen',
  Map<String, String> stations = const {'bar': 'p-bar'},
}) =>
    PrintCounter(
      id: id,
      name: name,
      online: online,
      receipt: receipt,
      kot: kot,
      stations: stations,
      printers: const [
        AgentPrinter(id: 'p-bill', name: 'Bill printer', connection: 'installed', target: 'POS-80'),
        AgentPrinter(id: 'p-kitchen', name: 'Kitchen printer', connection: 'lan', target: '192.168.1.60'),
        AgentPrinter(id: 'p-bar', name: 'Bar printer'),
      ],
    );

/// The server: remembers jobs by requestId like the real one, and lets a test decide their fate.
class _Server implements PrintAgentApi {
  List<PrintCounter> counters;
  _Server([List<PrintCounter>? counters]) : counters = counters ?? [_counter()];

  final created = <Map<String, dynamic>>[]; // every job actually queued
  final asked = <String>[]; // requestIds of every createJobs call
  final retried = <String>[];
  final _byRequest = <String, AgentJob>{};
  /// printerId → status the job gets ('sent' by default).
  final fate = <String, String>{};
  bool loseNextAnswer = false;
  var _n = 0;

  AgentJob _make(Map<String, dynamic> job) {
    created.add(job);
    final status = fate[job['printerId']] ?? 'sent';
    return AgentJob(id: 'j${++_n}', status: status, error: status == 'failed' ? 'Printer is off' : '');
  }

  @override
  Future<PrintOverview> overview() async => PrintOverview(counters: counters, stations: const {'bar': 'Bar'});

  @override
  Future<List<AgentJob>> createJobs(String counterId, List<Map<String, dynamic>> jobs) async {
    final out = <AgentJob>[];
    for (final job in jobs) {
      final key = '${job['requestId']}';
      asked.add(key);
      final old = _byRequest[key];
      out.add(old != null && old.status != 'failed' && old.status != 'expired' ? old : _byRequest[key] = _make(job));
    }
    if (loseNextAnswer) {
      loseNextAnswer = false;
      throw const ApiException('No internet connection. Please check your network.', network: true);
    }
    return out;
  }

  @override
  Future<List<AgentJob>> status(List<String> ids) async =>
      [for (final j in _byRequest.values) if (ids.contains(j.id)) j];

  @override
  Future<AgentJob> retry(String id) async {
    retried.add(id);
    return AgentJob(id: 'r$id', status: 'sent');
  }

  @override
  Future<AgentJob> test(String counterId, String printerId) async => AgentJob(id: 't1', status: fate[printerId] ?? 'sent');
}

PrintService _service(_Server server, {bool on = true}) => PrintService({'name': 'Demo Cafe', 'printAgentEnabled': on},
    api: server, tenantId: 'acme', pollEvery: const Duration(milliseconds: 4), maxWait: const Duration(milliseconds: 30));

Map<String, dynamic> _kot() => kotReceipt(tableName: 'T1', orderNo: 'ORD-T1/1', orderType: 'dine-in', items: const [
      ReceiptItem(name: 'Rice', quantity: 1),
      ReceiptItem(name: 'Beer', quantity: 2, stationId: 'bar', stationName: 'Bar'),
    ]);

Map<String, dynamic> _bill() => billReceipt(
    tableName: 'T1',
    orderNo: 'ORD-T1/1',
    orderType: 'dine-in',
    items: const [ReceiptItem(name: 'Tea', quantity: 1, price: 30)],
    subtotal: 30,
    grandTotal: 30,
    grandTotalRounded: 30,
    roundOff: 0);

List<String> _itemsOf(Map<String, dynamic> c) => [for (final i in c['items'] as List) '${(i as Map)['name']}'];

class _Repo implements RestaurantRepository {
  @override
  dynamic noSuchMethod(Invocation i) => throw UnimplementedError('${i.memberName}');
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  test('switch off: nothing is asked of the server and the phone print screen is used', () async {
    final server = _Server();
    final r = await _service(server, on: false).print(_bill());
    expect([r.ok, r.message], [false, noPrinterSet]);
    expect(server.asked, isEmpty);
  });

  test('a bill goes to the receipt printer; a KOT is split by kitchen station', () async {
    final server = _Server();
    final svc = _service(server);
    expect((await svc.print(_bill())).ok, isTrue);
    expect((await svc.print(_kot())).ok, isTrue);
    expect([for (final j in server.created) '${j['use']} ${j['printerId']} ${j['title']}'],
        ['receipt p-bill Bill · T1', 'kot p-kitchen KOT · Other items · T1', 'kot p-bar KOT · Bar · T1']);
    expect(server.created.every((j) => (j['blocks'] as List).isNotEmpty), isTrue);
  });

  test('one station fails: only its ticket is left, and Retry sends only that', () async {
    final server = _Server()..fate['p-bar'] = 'failed';
    final svc = _service(server);
    final kot = _kot();
    final r = await svc.print(kot);
    expect([r.ok, r.message], [false, 'Printer is off']);
    expect(r.rest.map(_itemsOf), [
      ['Beer']
    ]);
    server.fate.clear();
    expect((await svc.print(kot)).ok, isTrue);
    expect([for (final j in server.created) j['printerId']], ['p-kitchen', 'p-bar', 'p-bar']);
  });

  test('the answer is lost: Retry uses the same request, so nothing prints twice', () async {
    final server = _Server()..loseNextAnswer = true;
    final svc = _service(server);
    final bill = _bill();
    final r = await svc.print(bill);
    expect([r.ok, r.maybePrinted], [false, true]);
    expect((await svc.print(bill)).ok, isTrue);
    expect(server.created, hasLength(1));
    expect(server.asked.toSet(), hasLength(1));
  });

  test('printed once, asked again: a new copy', () async {
    final server = _Server();
    final svc = _service(server);
    final bill = _bill();
    await svc.print(bill);
    await svc.print(bill);
    expect(server.created, hasLength(2));
  });

  test('still waiting: says so, and Retry does not queue it again', () async {
    final server = _Server()..fate['p-bill'] = 'queued';
    final svc = _service(server);
    final bill = _bill();
    final r = await svc.print(bill);
    expect([r.ok, r.maybePrinted], [false, true]);
    expect(r.message, contains('has not printed it yet'));
    await svc.print(bill);
    expect(server.created, hasLength(1));
  });

  test('not sure if it printed: Retry asks the server for a marked copy', () async {
    final server = _Server()..fate['p-bill'] = 'unknown';
    final svc = _service(server);
    final bill = _bill();
    expect((await svc.print(bill)).ok, isFalse);
    expect((await svc.print(bill)).ok, isTrue);
    expect(server.retried, ['j1']);
    expect(server.created, hasLength(1));
  });

  test('"2 copies" and Retry of several receipts: done ones are not repeated until all are done', () async {
    final server = _Server()..fate['p-kitchen'] = 'failed';
    final svc = _service(server);
    final send = retrySend(svc, [_bill(), _kot()]);
    expect(await send(), 'Printer is off');
    server.fate.clear();
    expect(await send(), isNull);
    expect([for (final j in server.created) j['printerId']], ['p-bill', 'p-kitchen', 'p-bar', 'p-kitchen']);
    expect(await send(), isNull); // the second copy: everything again
    expect(server.created, hasLength(7));
  });

  test('offline counter, no printer for bills, several counters', () async {
    final server = _Server([_counter(online: false)]);
    expect((await _service(server).print(_bill())).message, contains('is offline'));
    server.counters = [_counter(receipt: '')];
    expect((await _service(server).print(_bill())).message, noPrinterSet);
    server.counters = [_counter(), _counter(id: 'c2', name: 'Back')];
    final svc = _service(server);
    expect((await svc.print(_bill())).message, contains('Choose the counter'));
    await svc.chooseCounter('c2');
    expect((await svc.print(_bill())).ok, isTrue);
    expect(server.created, hasLength(1));
  });

  test('with the switch on, a print that falls back to the phone says why', () async {
    final off = await _service(_Server([_counter(receipt: '')]), on: false).print(_bill());
    expect([off.message, off.note], [noPrinterSet, '']);

    final noBill = await _service(_Server([_counter(receipt: '')])).print(_bill());
    expect(noBill.message, noPrinterSet);
    expect(noBill.note, 'Counter "Front" has no printer set for bills. Set it on the website under Print Stations.');
    expect(await retrySend(_service(_Server([_counter(receipt: '')])), [_bill()])(), noBill.note);

    final none = await _service(_Server([])).print(_bill());
    expect(none.message, noPrinterSet);
    expect(none.note, contains('No counter computer is connected'));

    // Bar has its printer; the other items have none: Bar prints, the rest is left with the reason.
    final server = _Server([_counter(kot: '')]);
    final part = await _service(server).print(_kot());
    expect(part.ok, isTrue);
    expect(part.note, contains('no printer set for KOT (other items)'));
    expect([for (final j in server.created) j['printerId']], ['p-bar']);
    expect(_itemsOf(part.rest.single), ['Rice']);
  });

  test('slips follow the item\'s station; "Do not print" drops them; the rest go to the phone', () async {
    final server = _Server([_counter(kot: '', stations: const {'bar': 'p-bar', 'tandoor': 'off'})]);
    NoticeSlip slip(String name, String station) =>
        cancelledItemSlip(itemName: name, quantity: 1, tableName: 'T1', stationId: station);
    final r = await _service(server).printSlips([slip('Beer', 'bar'), slip('Naan', 'tandoor'), slip('Rice', '')]);
    expect([for (final j in server.created) '${j['use']} ${j['printerId']} ${j['title']}'],
        ['slip p-bar Cancel slip · Beer']);
    expect([for (final s in r.rest) s.itemName], ['Rice']);
    expect(r.message, '');
  });

  group('Settings', () {
    Future<void> open(WidgetTester t, _Server server, {required bool on}) async {
      t.view.physicalSize = const Size(320, 1400);
      t.view.devicePixelRatio = 1;
      addTearDown(t.view.reset);
      final user = AppUser(
          id: 'u1', name: 'Boss', role: 'Super Admin', modules: const ['restaurant'], tenantId: 'acme', printConfig: {'printAgentEnabled': on});
      await t.pumpWidget(ProviderScope(
        overrides: [
          currentUserProvider.overrideWithValue(user),
          restaurantRepoProvider.overrideWithValue(_Repo()),
          printServiceProvider.overrideWithValue(_service(server, on: on)),
        ],
        child: const MaterialApp(home: SettingsScreen()),
      ));
      await t.pumpAndSettle();
    }

    testWidgets('shows the counter\'s printers and picks the phone\'s counter', (t) async {
      final server = _Server([_counter(), _counter(id: 'c2', name: 'Back', online: false)]);
      await open(t, server, on: true);
      expect(find.text('Counter printers'), findsOneWidget);
      expect(find.text('Kitchen printer'), findsNWidgets(2));
      expect(find.textContaining('KOT: Bar'), findsNWidgets(2));
      expect(find.text('Choose a counter, or the phone print screen opens.'), findsOneWidget);
      await t.tap(find.widgetWithText(ChoiceChip, 'Front'));
      await t.pumpAndSettle();
      expect((await SharedPreferences.getInstance()).getString('serveops.printCounter.acme'), 'c1');
      expect(t.takeException(), isNull);
    });

    testWidgets('no printing section without the company switch', (t) async {
      await open(t, _Server(), on: false);
      expect(find.text('Counter printers'), findsNothing);
      expect(find.text('PRINTING'), findsNothing);
    });
  });
}
