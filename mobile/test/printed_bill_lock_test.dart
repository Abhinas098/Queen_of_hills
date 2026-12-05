import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/data/restaurant_repository.dart';
import 'package:serveops_restaurant/features/auth/auth_state.dart';
import 'package:serveops_restaurant/features/auth/data/app_user.dart';
import 'package:serveops_restaurant/features/menu/menu_state.dart';
import 'package:serveops_restaurant/features/orders/data/order_models.dart';
import 'package:serveops_restaurant/features/tables/data/table_models.dart';
import 'package:serveops_restaurant/features/tables/presentation/payment_sheet.dart';

/// Web: once a table's Final Bill is printed, anyone but a Super Admin gets Reprint + Payment only.
const _kot = RestaurantOrder(id: 'o1', orderNo: 'KOT-1', items: [
  OrderItem(id: 'a', itemId: 'm1', name: 'Dal Makhani', quantity: 1, unitPrice: 250),
]);

class _Repo implements RestaurantRepository {
  // The lookups the payment sheet starts when it opens.
  @override
  Future<List<Map<String, dynamic>>> companyMaster() async => [];
  @override
  Future<Map<String, dynamic>> businessDate() async => {};
  @override
  Future<List<Map<String, dynamic>>> saleTypeMasters() async => [];
  @override
  dynamic noSuchMethod(Invocation i) => throw UnimplementedError('${i.memberName}');
}

class _Menu extends MenuNotifier {
  _Menu(super.r);
  @override
  Future<void> load() async {}
}

Future<void> _open(WidgetTester t, String role) async {
  t.view.physicalSize = const Size(800, 2400);
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
  final repo = _Repo();
  await t.pumpWidget(ProviderScope(
    overrides: [
      restaurantRepoProvider.overrideWithValue(repo),
      menuProvider.overrideWith((ref) => _Menu(repo)),
      currentUserProvider.overrideWithValue(AppUser(
          id: 'u',
          name: role,
          role: role,
          modules: const ['restaurant'],
          permissions: const {'pos', 'table', 'restaurant-billing-settlement'},
          printConfig: const {'gstRegistered': true, 'whiteBillEnabled': true})),
    ],
    child: MaterialApp(
      home: Consumer(
        builder: (context, ref, _) => Scaffold(
          body: ElevatedButton(
            onPressed: () => showPaymentSheet(context, ref,
                table: const RestaurantTable(id: 't1', name: 'IN 3', status: 'Occupied', billPrinted: true),
                orders: const [_kot]),
            child: const Text('open'),
          ),
        ),
      ),
    ),
  ));
  await t.tap(find.text('open'));
  await t.pumpAndSettle();
}

void main() {
  testWidgets('cashier: resumes on Payment, can reprint, cannot step back to the bill', (t) async {
    await _open(t, 'cashier');
    expect(find.text('Payment Method'), findsOneWidget);
    expect(find.text('Reprint Final Bill'), findsOneWidget);
    expect(find.textContaining('reprint only'), findsOneWidget);
    // The step headings used to bypass the lock.
    await t.tap(find.text('Bill Review'));
    await t.pumpAndSettle();
    expect(find.text('Payment Method'), findsOneWidget);
    expect(find.text('Overall Discount'), findsNothing);
  });

  testWidgets('super admin: resumes on Payment but is not locked', (t) async {
    await _open(t, 'super-admin');
    expect(find.textContaining('reprint only'), findsNothing);
    await t.tap(find.text('Bill Review'));
    await t.pumpAndSettle();
    expect(find.text('Overall Discount'), findsOneWidget);
  });
}
