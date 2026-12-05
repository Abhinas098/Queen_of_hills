import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/data/restaurant_repository.dart';
import 'package:serveops_restaurant/features/auth/auth_state.dart';
import 'package:serveops_restaurant/features/auth/data/app_user.dart';
import 'package:serveops_restaurant/features/inventory/data/inventory_logic.dart';
import 'package:serveops_restaurant/features/inventory/presentation/inventory_screen.dart';

/// Restaurant inventory web ↔ mobile parity (2026-11-25). Row shapes are exactly what
/// restaurantInventoryLedgerController.js / receiptNoteController.js send.

final _store = <Map<String, dynamic>>[
  {
    'id': 'chicken|main store',
    'item': 'Chicken',
    'location': 'Main Store',
    'qty': 2500, // base unit (GM)
    'unit': 'GM',
    'date': '2026-11-20',
    'status': 'low',
    'party': 'ABC Traders',
    'itemType': 'Meat',
    'gstRate': 5,
    'rateExclGst': 0.2, // ₹ per GM  (= ₹200/KG)
    'rateInclGst': 0.21,
    'rateVaries': true,
  },
  {
    'id': 'chicken|cold kitchen',
    'item': 'Chicken',
    'location': 'Cold Kitchen',
    'qty': 500,
    'unit': 'GM',
    'date': '2026-11-21',
    'status': 'critical',
    'party': 'ABC Traders',
    'itemType': 'Meat',
    'gstRate': 5,
    'rateExclGst': 0.2,
    'rateInclGst': 0.21,
    'rateVaries': false,
  },
  {
    'id': 'rice|main store',
    'item': 'Basmati Rice',
    'location': 'Main Store',
    'qty': 12000,
    'unit': 'GM',
    'date': '2026-11-19',
    'status': null,
    'party': 'Grain House',
    'itemType': 'Grain',
    'gstRate': 0,
    'rateExclGst': 0.09,
    'rateInclGst': 0.09,
    'rateVaries': false,
  },
];

final _report = <Map<String, dynamic>>[
  {
    'item': 'Chicken',
    'unit': 'GM',
    'opening': 1000,
    'purchased': 3000,
    'allotted': 500,
    'issuedTo': 'Main Kitchen, Bar',
    'returnSpoilage': 500,
    'closing': 3000,
    'party': 'ABC Traders',
    'itemType': 'Meat',
    'gstRate': 5,
    'rateExclGst': 0.2,
    'rateInclGst': 0.21,
  },
];

final _receipts = <Map<String, dynamic>>[
  {
    '_id': 'r1',
    'voucherNumber': '001-26-27',
    'partyName': 'ABC Traders',
    'supplierInvoiceNumber': 'INV-9',
    'createdAt': '2026-11-20T06:30:00.000Z',
    'status': 'active',
    'interstate': false,
    'items': [
      {'itemName': 'Chicken', 'quantity': 3, 'unit': 'KG', 'rate': 200, 'gstRate': 5, 'totalAmount': 630}
    ],
    'subTotal': 600,
    'totalCgst': 15,
    'totalSgst': 15,
    'grandTotal': 630,
  },
  {
    '_id': 'r2',
    'voucherNumber': '002-26-27',
    'partyName': 'Grain House',
    'createdAt': '2026-11-19T06:30:00.000Z',
    'status': 'cancelled',
    'items': [
      {'itemName': 'Basmati Rice', 'quantity': 12, 'unit': 'KG', 'rate': 90, 'gstRate': 0}
    ],
    'grandTotal': 1080,
  },
];

class _FakeRepo implements RestaurantRepository {
  final Map<Symbol, dynamic Function(Invocation)> handlers;
  final calls = <String>[];
  _FakeRepo(this.handlers);
  @override
  dynamic noSuchMethod(Invocation i) {
    calls.add(i.memberName.toString());
    final h = handlers[i.memberName];
    if (h == null) throw UnimplementedError('${i.memberName}');
    return h(i);
  }
}

Future<List<Map<String, dynamic>>> _list(List<Map<String, dynamic>> l) async => l;

_FakeRepo _repo() => _FakeRepo({
      #receiptNotes: (_) => _list(_receipts),
      #storeStock: (_) => _list(_store),
      #allotments: (_) => _list([
            {
              '_id': 'a1',
              'itemName': 'Chicken',
              'unit': 'KG',
              'quantity': 1,
              'rate': 200,
              'gstRate': 5,
              'fromLocation': 'Main Store',
              'toLocation': 'Main Kitchen',
              'date': '2026-11-21T08:00:00.000Z',
              'type': 'allotment',
            }
          ]),
      #consumption: (_) => _list([
            {
              '_id': 'c1',
              'itemName': 'Chicken',
              'unit': 'GM',
              'quantity': 250,
              'fromLocation': 'Main Kitchen',
              'mealPeriod': 'Lunch',
              'chef': 'Ravi',
              'auto': true,
              'date': '2026-11-21T09:00:00.000Z',
              'type': 'consumption',
            }
          ]),
      #returnSpoilage: (_) => _list([]),
      #ledgerReport: (_) => _list(_report),
      #receiptParties: (_) => _list([]),
      #masters: (_) => _list([]),
      #ingredientRates: (_) => _list([
            {'itemName': 'Chicken', 'avgRate': 200}
          ]),
    });

const _ledgerUser = AppUser(
  id: 'u1',
  name: 'Boss',
  role: 'Super Admin',
  permissions: {'inventory'},
  modules: ['restaurant', 'restaurant-inventory', 'restaurant-inventory-ledger'],
  tenantId: 'demo',
);

const _plainUser = AppUser(
  id: 'u2',
  name: 'Boss',
  role: 'Super Admin',
  permissions: {'inventory'},
  modules: ['restaurant', 'restaurant-inventory'],
  tenantId: 'chai',
);

Widget _app(_FakeRepo repo, AppUser user) => ProviderScope(
      overrides: [
        restaurantRepoProvider.overrideWithValue(repo),
        currentUserProvider.overrideWithValue(user),
      ],
      child: const MaterialApp(home: InventoryScreen()),
    );

void _screen(WidgetTester t, {double w = 800, double h = 1600}) {
  t.view.physicalSize = Size(w, h);
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
}

void main() {
  group('inventory_logic (web helper ports)', () {
    test('convertRateUnit: ₹0.2/GM → ₹200/KG, and back', () {
      expect(convertRateUnit(0.2, 'GM', 'KG'), 200);
      expect(convertRateUnit(200, 'KG', 'GM'), 0.2);
      expect(convertRateUnit(5, 'PCS', 'PCS'), 5);
      expect(convertRateUnit(0.05, 'ML', 'L'), 50);
    });

    test('totalValue is null (not 0) when the row has no purchase rate', () {
      expect(totalValue(2500, 0.2), 500);
      expect(totalValue(2500, null), isNull);
    });

    test('autoAmount is unit-aware and the stored rate is amount / qty', () {
      final m = _store.first;
      expect(autoAmount(m, 'KG', 1), 200); // 1 KG at ₹0.2/GM
      expect(autoAmount(m, 'GM', 500), 100);
      expect(autoAmount(null, 'KG', 1), isNull);
      expect(rateFromAmount('200', 1), 200);
      expect(rateFromAmount('', 3), 0);
      expect(rateFromAmount('100', 3), 33.333333);
    });

    test('store grouping / summary helpers match web', () {
      final g = groupRowsByItem(_store);
      expect(g.map((e) => e.key), ['Chicken', 'Basmati Rice']);
      expect(g.first.value.length, 2);
      expect(worstStatus(g.first.value), 'critical');
      expect(worstStatus([_store[2]]), isNull);
      expect(summarizeQty(g.first.value), '3 kg');
      expect(groupValue(g.first.value, 'rateExclGst'), 600);
      expect(storeMatch(_store, ' chicken ', 'MAIN STORE')?['id'], 'chicken|main store');
    });

    test('splitIssuedTo + reportRange', () {
      expect(splitIssuedTo('Main Kitchen, Bar, Bar'), ['Main Kitchen', 'Bar']);
      final wed = DateTime(2026, 11, 25, 9);
      expect(reportRange('Today', wed, '', ''), (from: '2026-11-25', to: '2026-11-25'));
      expect(reportRange('This Week', wed, '', ''), (from: '2026-11-23', to: '2026-11-25'));
      expect(reportRange('This Month', wed, '', ''), (from: '2026-11-01', to: '2026-11-25'));
      expect(reportRange('Custom Range', wed, '2026-01-01', ''), (from: '2026-01-01', to: ''));
    });

    test('receiptLine matches server buildComputedItemsAndTotals', () {
      final intra = receiptLine(3, 200, 0, 5, false);
      expect([intra.amount, intra.cgst, intra.sgst, intra.igst, intra.total], [600, 15, 15, 0, 630]);
      final inter = receiptLine(3, 200, 50, 18, true);
      expect([inter.amount, inter.igst, inter.total], [550, 99, 649]);
    });
  });

  group('InventoryScreen', () {
    testWidgets('ledger tenant: Store shows real item names, SI qty, value and status', (t) async {
      _screen(t);
      await t.pumpWidget(_app(_repo(), _ledgerUser));
      await t.pumpAndSettle();
      await t.tap(find.text('Store'));
      await t.pumpAndSettle();
      expect(find.text('Chicken'), findsOneWidget); // grouped: 2 locations → 1 row
      expect(find.text('Basmati Rice'), findsOneWidget);
      expect(find.text('12 kg'), findsOneWidget); // 12000 GM → 12 kg
      expect(find.text('Critical'), findsOneWidget); // worst of low + critical
      expect(find.textContaining('2 locations • 3 kg'), findsOneWidget);
      expect(find.textContaining('₹600.00'), findsWidgets); // 3000 GM × ₹0.2
      expect(find.text('Total Value Excl. GST'), findsOneWidget);
      expect(find.text('—'), findsNothing);
      expect(t.takeException(), isNull);
    });

    testWidgets('ledger tenant: Reports shows opening / purchased / closing + closing value', (t) async {
      _screen(t);
      await t.pumpWidget(_app(_repo(), _ledgerUser));
      await t.pumpAndSettle();
      await t.tap(find.text('Reports'));
      await t.pumpAndSettle();
      expect(find.text('Opening'), findsOneWidget);
      expect(find.text('1 kg'), findsOneWidget); // opening 1000 GM
      expect(find.text('3 kg'), findsNWidgets(2)); // purchased + closing
      expect(find.text('Issued to: Main Kitchen, Bar'), findsOneWidget);
      expect(find.textContaining('Closing value ₹600.00'), findsOneWidget);
      expect(t.takeException(), isNull);
    });

    testWidgets('ledger tenant: Activity shows allotment amount and recipe source', (t) async {
      _screen(t);
      await t.pumpWidget(_app(_repo(), _ledgerUser));
      await t.pumpAndSettle();
      await t.tap(find.text('Activity'));
      await t.pumpAndSettle();
      // All three sub-tabs are visible up front — nothing hidden below a scroll.
      expect(find.text('Allotment'), findsOneWidget);
      expect(find.text('Consumption'), findsOneWidget);
      expect(find.text('Return / Spoilage'), findsOneWidget);
      expect(find.textContaining('Main Store → Main Kitchen'), findsOneWidget);
      expect(find.textContaining('₹200.00 + GST 5% = ₹210.00'), findsOneWidget);
      expect(find.textContaining('Recipe'), findsNothing); // consumption list not shown yet
      await t.tap(find.text('Consumption'));
      await t.pumpAndSettle();
      expect(find.textContaining('Recipe'), findsOneWidget);
      expect(find.textContaining('Main Store → Main Kitchen'), findsNothing);
      await t.tap(find.text('Return / Spoilage'));
      await t.pumpAndSettle();
      expect(find.text('No returns or spoilage in this range.'), findsOneWidget);
      expect(find.text('Record Return / Spoilage'), findsOneWidget);
      expect(t.takeException(), isNull);
    });

    testWidgets('purchase: cancelled voucher is flagged, totals + count shown', (t) async {
      _screen(t);
      await t.pumpWidget(_app(_repo(), _ledgerUser));
      await t.pumpAndSettle();
      expect(find.text('CANCELLED'), findsOneWidget);
      expect(find.text('2 Vouchers'), findsOneWidget);
      expect(find.textContaining('Supplier Inv: INV-9'), findsOneWidget);
      await t.tap(find.text('002-26-27'));
      await t.pumpAndSettle();
      expect(find.text('Cancel voucher'), findsNothing); // no edit/cancel on a cancelled note
      expect(find.text('Edit'), findsNothing);
      expect(t.takeException(), isNull);
    });

    testWidgets('non-ledger tenant: Purchase only, ledger endpoints never called', (t) async {
      _screen(t);
      final repo = _repo();
      await t.pumpWidget(_app(repo, _plainUser));
      await t.pumpAndSettle();
      expect(find.byType(TabBar), findsNothing);
      expect(find.text('001-26-27'), findsOneWidget);
      for (final m in ['storeStock', 'allotments', 'consumption', 'returnSpoilage', 'ledgerReport']) {
        expect(repo.calls.any((c) => c.contains('"$m"')), isFalse, reason: m);
      }
      expect(t.takeException(), isNull);
    });

    testWidgets('Allot dialog auto-fills a unit-aware total and saves rate = amount / qty', (t) async {
      _screen(t);
      Map<String, dynamic>? sent;
      final repo = _repo()
        ..handlers[#createAllotment] = (i) async {
          sent = Map<String, dynamic>.from(i.positionalArguments.first as Map);
        };
      await t.pumpWidget(_app(repo, _ledgerUser));
      await t.pumpAndSettle();
      await t.tap(find.text('Activity'));
      await t.pumpAndSettle();
      await t.tap(find.text('Allot to Section'));
      await t.pumpAndSettle();
      await t.enterText(find.widgetWithText(TextField, 'Type or select item name'), 'Chicken');
      await t.enterText(find.widgetWithText(TextField, 'Type from store location'), 'Main Store');
      await t.enterText(find.widgetWithText(TextField, 'Type section'), 'Main Kitchen');
      await t.enterText(find.widgetWithText(TextField, '0'), '500'); // unit auto-set to GM
      await t.pumpAndSettle();
      expect(find.text('100'), findsOneWidget); // 500 GM × ₹0.2/GM
      expect(find.text('₹105.00'), findsOneWidget); // incl. 5% GST (auto-filled)
      expect(find.textContaining('purchased at more than one rate'), findsOneWidget);
      await t.tap(find.widgetWithText(FilledButton, 'Allot to Section'));
      await t.pumpAndSettle();
      expect(sent, isNotNull);
      expect(sent!['unit'], 'GM');
      expect(sent!['quantity'], 500);
      expect(sent!['rate'], 0.2);
      expect(sent!['gstRate'], 5);
      expect(sent!.containsKey('amount'), isFalse); // server never read it
      expect(t.takeException(), isNull);
      await t.pump(const Duration(seconds: 5)); // let the success toast's timer expire
    });

    testWidgets('Allotment: GST % filter narrows the list (web "All Rates")', (t) async {
      _screen(t);
      final repo = _repo()
        ..handlers[#allotments] = (_) => _list([
              {'_id': 'a1', 'itemName': 'Chicken', 'unit': 'KG', 'quantity': 1, 'rate': 200, 'gstRate': 5, 'fromLocation': 'Main Store', 'toLocation': 'Main Kitchen', 'date': '2026-11-21T08:00:00.000Z'},
              {'_id': 'a2', 'itemName': 'Cola', 'unit': 'PCS', 'quantity': 2, 'rate': 50, 'gstRate': 18, 'fromLocation': 'Main Store', 'toLocation': 'Bar', 'date': '2026-11-21T08:00:00.000Z'},
            ]);
      await t.pumpWidget(_app(repo, _ledgerUser));
      await t.pumpAndSettle();
      await t.tap(find.text('Activity'));
      await t.pumpAndSettle();
      expect(find.textContaining('Main Store → Main Kitchen'), findsOneWidget);
      expect(find.textContaining('Main Store → Bar'), findsOneWidget);
      await t.tap(find.byTooltip('GST rate'));
      await t.pumpAndSettle();
      await t.tap(find.text('18%'));
      await t.pumpAndSettle();
      expect(find.text('GST 18%'), findsOneWidget);
      expect(find.textContaining('Main Store → Main Kitchen'), findsNothing);
      expect(find.textContaining('Main Store → Bar'), findsOneWidget);
      await t.ensureVisible(find.byTooltip('Clear filters')); // the filter row scrolls sideways
      await t.pumpAndSettle();
      await t.tap(find.byTooltip('Clear filters'));
      await t.pumpAndSettle();
      expect(find.textContaining('Main Store → Main Kitchen'), findsOneWidget);
      expect(t.takeException(), isNull);
    });

    testWidgets('no overflow at 320 px on every tab', (t) async {
      _screen(t, w: 320, h: 1400);
      await t.pumpWidget(_app(_repo(), _ledgerUser));
      await t.pumpAndSettle();
      expect(t.takeException(), isNull);
      for (final tab in ['Store', 'Activity', 'Reports']) {
        await t.tap(find.text(tab));
        await t.pumpAndSettle();
        expect(t.takeException(), isNull, reason: tab);
        if (tab == 'Activity') {
          for (final sub in ['Consumption', 'Return / Spoilage', 'Allotment']) {
            await t.tap(find.text(sub));
            await t.pumpAndSettle();
            expect(t.takeException(), isNull, reason: sub);
          }
        }
      }
    });
  });
}
