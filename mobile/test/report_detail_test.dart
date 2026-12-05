import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/data/restaurant_repository.dart';
import 'package:serveops_restaurant/features/reports/presentation/generic_report_screen.dart';

class _FakeReports implements RestaurantRepository {
  @override
  dynamic noSuchMethod(Invocation invocation) {
    if (invocation.memberName == #waiterReport) {
      return Future.value([
        {
          'waiterName': '',
          'totalKot': 3,
          'totalBills': 1,
          'cancelledKot': 0,
          'cancelledBills': 0,
          'discountGiven': 0,
          'complimentaryBills': 0,
          'grossSale': 253,
          'gst': 13,
          'netSale': 240,
          'cash': 240,
          'card': 0,
          'upi': 0,
          'bankTransfer': 0,
          'btc': 0,
          'hoAdvance': 0,
          'other': 0,
          'itemWise': [
            {
              'name': 'Fresh Lime Soda',
              'qty': 3,
              'rate': 80,
              'gross': 240,
              'discount': 0,
              'net': 240,
            },
          ],
        },
      ]);
    }
    if (invocation.memberName == #repeatCustomers) {
      return Future.value({
        'rows': [
          {
            'name': 'Amit',
            'mobile': '9000000001',
            'visitCount': 2,
            'firstVisit': '2026-10-01',
            'lastVisit': '2026-10-03',
            'totalBills': 2,
            'totalSales': 500,
            'totalDiscount': 0,
            'avgBillValue': 250,
            'visits': [
              {
                'date': '2026-10-01',
                'billNo': 'B1',
                'tableNo': 'IN 1',
                'waiter': 'Ravi',
                'amount': 200,
                'paymentMode': 'cash',
              },
              {
                'date': '2026-10-03',
                'billNo': 'B2',
                'tableNo': 'IN 2',
                'waiter': 'Ravi',
                'amount': 300,
                'paymentMode': 'upi',
              },
            ],
          },
        ],
        'summary': {
          'totalCustomers': 1,
          'repeatedCustomers': 1,
          'totalVisitsByRepeated': 2,
          'totalSalesFromRepeated': 500,
        },
      });
    }
    if (invocation.memberName == #kotRegister) {
      return Future.value([
        {
          'orderId': 'o1',
          'kotNo': 'IN1/0001',
          'ticketNo': 'IN1/0001',
          'status': 'cancelled',
          'date': '2026-10-03T10:00:00',
          'departureTime': '2026-10-03T10:05:00',
          'tableName': 'IN 1',
          'particulars': 'Butter Chicken ×2',
          'amount': 700,
          'editLog': [
            {
              'summary': 'Order cancelled — wrong table',
              'by': 'Manager',
              'at': '2026-10-03T10:05:00',
            },
          ],
        },
      ]);
    }
    throw UnimplementedError('${invocation.memberName}');
  }
}

void main() {
  testWidgets('waiter row opens item-wise sheet with item rows',
      (t) async {
    await t.pumpWidget(ProviderScope(
      overrides: [
        restaurantRepoProvider.overrideWithValue(_FakeReports()),
      ],
      child: const MaterialApp(
        home: GenericReportScreen(kind: 'waiter-report'),
      ),
    ));
    await t.pumpAndSettle();
    expect(find.text('Unassigned'), findsOneWidget);
    await t.tap(find.text('Unassigned'));
    await t.pumpAndSettle();
    expect(find.text('Fresh Lime Soda'), findsWidgets);
    expect(find.textContaining('Qty 3'), findsOneWidget);
  });

  testWidgets('repeat row opens visit history sheet', (t) async {
    await t.pumpWidget(ProviderScope(
      overrides: [
        restaurantRepoProvider.overrideWithValue(_FakeReports()),
      ],
      child: const MaterialApp(
        home: GenericReportScreen(kind: 'repeat-customer-report'),
      ),
    ));
    await t.pumpAndSettle();
    expect(find.text('Amit'), findsOneWidget);
    await t.tap(find.text('Amit'));
    await t.pumpAndSettle();
    expect(find.textContaining('B1'), findsOneWidget);
    expect(find.textContaining('B2'), findsOneWidget);
  });

  testWidgets('cancelled KOT row opens audit log sheet', (t) async {
    await t.pumpWidget(ProviderScope(
      overrides: [
        restaurantRepoProvider.overrideWithValue(_FakeReports()),
      ],
      child: const MaterialApp(
        home: GenericReportScreen(kind: 'cancelled-kot'),
      ),
    ));
    await t.pumpAndSettle();
    expect(find.textContaining('IN1/0001'), findsWidgets);
    await t.tap(find.textContaining('IN1/0001').first);
    await t.pumpAndSettle();
    expect(find.textContaining('wrong table'), findsOneWidget);
    expect(find.text('Manual edit'), findsOneWidget);
  });
}
