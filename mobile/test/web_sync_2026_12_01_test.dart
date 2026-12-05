import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/core/auth/permissions.dart';
import 'package:serveops_restaurant/core/print/receipt_builder.dart';
import 'package:serveops_restaurant/core/print/section_bill.dart';
import 'package:serveops_restaurant/features/auth/data/app_user.dart';
import 'package:serveops_restaurant/features/happy_hour/happy_hour_form_logic.dart';
import 'package:serveops_restaurant/features/kitchen/data/ops_models.dart';
import 'package:serveops_restaurant/features/kitchen/kitchen_logic.dart';
import 'package:serveops_restaurant/features/menu/bar_menu_link.dart';
import 'package:serveops_restaurant/features/menu/data/menu_models.dart';
import 'package:serveops_restaurant/features/menu/menu_state.dart';
import 'package:serveops_restaurant/features/orders/data/order_models.dart';
import 'package:serveops_restaurant/features/reports/data/register_receipt.dart';
import 'package:serveops_restaurant/features/tables/cart_controller.dart';
import 'package:serveops_restaurant/features/tables/combo_kot.dart';
import 'package:serveops_restaurant/features/tables/happy_hour.dart';
import 'package:serveops_restaurant/features/tables/happy_hour_state.dart';

/// Web changes of 25 Nov – 30 Nov 2026 ported to mobile (see mobile/WEB_SYNC_2026-12-01.md).
void main() {
  group('Happy Hour order lines (web tables/utils.js)', () {
    final offerLine = {
      'name': 'Beer',
      'itemId': 'm1',
      'quantity': 2,
      'unitPrice': 120,
      'happyHourOffers': [
        {'offerId': 'o1', 'name': 'Evening'}
      ],
      'regularPrice': 150,
    };

    test('an offer line keeps its fields, a normal line has none (absent, not zeroed)', () {
      final it = OrderItem.fromJson(offerLine);
      expect(it.isHappyHourLine, isTrue);
      expect(it.normalUnitPrice, 150);
      expect(it.toPayload()['regularPrice'], 150);
      final plain = OrderItem.fromJson({'name': 'Dal', 'itemId': 'm2', 'quantity': 1, 'unitPrice': 200});
      expect(plain.isHappyHourLine, isFalse);
      expect(plain.toPayload().containsKey('happyHourOffers'), isFalse);
      expect(plain.toPayload().containsKey('regularPrice'), isFalse);
    });

    test('a line without a positive regular price is not an offer line (server happyHourFields)', () {
      expect(happyHourFieldsOf({...offerLine, 'regularPrice': 0}), isEmpty);
    });

    test('the bill keeps the offer price, a plain dish follows the menu price', () {
      final it = OrderItem.fromJson(offerLine);
      expect(tableLinePrice(it, {'m1': 999}), 120);
      final plain = OrderItem.fromJson({'name': 'Beer', 'itemId': 'm1', 'quantity': 1, 'unitPrice': 150});
      expect(tableLinePrice(plain, {'m1': 160}), 160);
    });

    test('note and savings match the web text', () {
      final hh = happyHourFieldsOf(offerLine);
      expect(happyHourNote(hh, 120), 'Happy Hour (normal Rs.150.00)');
      final free = {
        ...hh,
        'happyHourBuyGet': {'offerId': 'o1', 'buyQty': 1, 'getQty': 1, 'paidPrice': 150, 'free': true}
      };
      expect(happyHourNote(free, 0), 'Happy Hour FREE (normal Rs.150.00)');
      expect(receiptHappyHourSavings([offerLine]), 60); // (150 - 120) × 2
    });

    test('an offer line is its own cart line, never merged with the normal one', () {
      const item = MenuItem(id: 'm1', name: 'Beer', price: 150);
      final normal = const CartLine(item: item);
      final offer = CartLine(item: item, fixedPrice: 120, happyHour: happyHourFieldsOf(offerLine));
      expect(normal.key, isNot(offer.key));
      expect(offer.unitPrice, 120);
      expect(offer.key, contains('_hh_o1_120'));
    });

    test('thermal text prints the offer note and "You saved"', () {
      final cfg = billReceipt(
        tableName: 'T1',
        orderNo: 'K1',
        orderType: 'dine-in',
        items: [ReceiptItem(name: 'Beer', quantity: 2, price: 120, happyHour: happyHourFieldsOf(offerLine))],
        subtotal: 240,
        grandTotal: 240,
        grandTotalRounded: 240,
        roundOff: 0,
      );
      final text = receiptToText(cfg);
      expect(text, contains('Happy Hour (normal Rs.150.00)'));
      expect(text, contains('You saved (Happy Hour)'));
    });
  });

  group('Happy Hour on screen', () {
    final now = DateTime(2026, 12, 1, 19);
    final offers = [
      {
        '_id': 'o1',
        'offerType': 'buy-get',
        'buyQty': 2,
        'getQty': 1,
        'channels': ['dine-in'],
        'items': [
          {'menuItem': 'm1'}
        ],
        'endsAt': DateTime(2026, 12, 1, 21).toUtc().toIso8601String(),
      },
    ];
    const beer = MenuItem(id: 'm1', name: 'Beer', price: 150);

    test('running offers give badges only on their channel', () {
      final s = happyHourScreenFor(offers: offers, channel: 'dine-in', menu: [beer], off: false, graceOn: false, now: now);
      expect(s.running, isTrue);
      expect(s.labels['m1'], 'Buy 2 Get 1');
      expect(happyHourScreenFor(offers: offers, channel: 'take-away', menu: [beer], off: false, graceOn: false, now: now).running,
          isFalse);
      // Off for this order: the bar shows, no badges.
      expect(happyHourScreenFor(offers: offers, channel: 'dine-in', menu: [beer], off: true, graceOn: false, now: now).labels,
          isEmpty);
    });

    test('Buy 2 Get 1: 3 paid units earn 1 free unit, an added free unit uses it up', () {
      final terms = {'offerId': 'o1', 'buyQty': 2, 'getQty': 1, 'scope': 'table', 'paidPrice': 150, 'free': false};
      final paid = {'happyHourOffers': [{'offerId': 'o1', 'name': 'x'}], 'regularPrice': 150.0, 'happyHourBuyGet': terms};
      final hints = freeUnitHints([
        (itemId: 'm1', rateLabel: '', selectedUom: '', qty: 3, cancelled: false, hh: paid),
      ], offers);
      expect(hints.values.single.free, 1);
      final none = freeUnitHints([
        (itemId: 'm1', rateLabel: '', selectedUom: '', qty: 3, cancelled: false, hh: paid),
        (itemId: 'm1', rateLabel: '', selectedUom: '', qty: 1, cancelled: false, hh: freeClaimOf(paid)),
      ], offers);
      expect(none, isEmpty);
    });
  });

  group('Happy Hour offer form (web HappyHourOfferDialog findProblem)', () {
    HhForm base() => HhForm(
          name: 'Evening',
          startDate: '2026-12-01',
          endDate: '2026-12-31',
          slots: [(startTime: '18:00', endTime: '21:00')],
          channels: ['dine-in'],
          offerTypes: ['percent'],
          percent: '20',
          percentCategories: ['beer'],
        );
    const menu = [MenuItem(id: 'm1', name: 'Beer', category: 'beer', price: 150)];

    test('a complete offer has no problem and sends only the chosen type', () {
      expect(hhFormProblem(base(), menu), '');
      final rules = hhPayload(base())['rules'] as List;
      expect(rules.single['offerType'], 'percent');
    });

    test('slots may not overlap; one may run past midnight', () {
      expect(hhSlotProblem([(startTime: '22:00', endTime: '01:00'), (startTime: '00:30', endTime: '02:00')]),
          'Time slots cannot overlap');
      expect(hhSlotProblem([(startTime: '22:00', endTime: '01:00'), (startTime: '12:00', endTime: '15:00')]), '');
    });

    test('the same item in two types is refused', () {
      final f = base()
        ..offerTypes = ['percent', 'buy-get']
        ..buyGroups = [HhBuyGroup(itemIds: ['m1'])];
      expect(hhFormProblem(f, menu), startsWith('The same size is selected twice'));
    });

    test('the time rules the Super Admin turned off are not offered', () {
      expect(hhTimingModesFor({'happyHourRuleBillTimeEnabled': false}), ['kot', 'open-table']);
      expect(
          hhTimingModesFor({
            'happyHourRuleOrderTimeEnabled': false,
            'happyHourRuleOpenTableEnabled': false,
            'happyHourRuleBillTimeEnabled': false
          }),
          ['kot']);
    });
  });

  group('Section-wise Bill', () {
    test('two sections are rounded each on their own (web sectionRounding)', () {
      final r = sectionRounding([
        {'total': 100.4},
        {'total': 50.4},
      ], 0)!;
      expect(r.payable, 150); // 100 + 50, not round(150.8) = 151
      expect(sectionRounding([
        {'total': 10}
      ], 0), isNull);
    });

    test('amount in words (lakh / crore, paise)', () {
      expect(amountInWords(1160), 'One Thousand One Hundred Sixty');
      expect(amountInWords(150000.5), 'One Lakh Fifty Thousand and Fifty Paise');
    });
  });

  group('Kitchen Display', () {
    KitchenTicket t(String status, {String completedAt = ''}) => KitchenTicket(
          id: 't1',
          status: status,
          completedAt: completedAt,
          items: const [KotItem(id: 'a', name: 'Beer', itemId: 'bar1'), KotItem(id: 'b', name: 'Dal', itemId: 'food1')],
        );

    test('bar items are left out; a bar-only ticket disappears; "barbeque" is not bar', () {
      final cats = {'bar1': 'bar-beer', 'food1': 'barbeque'};
      final out = withoutBarItems([t('cooking')], (id) => cats[id] ?? '');
      expect(out.single.items.single.name, 'Dal');
      final onlyBar = withoutBarItems(
          [const KitchenTicket(id: 'x', items: [KotItem(id: 'a', name: 'Beer', itemId: 'bar1')])], (id) => cats[id] ?? '');
      expect(onlyBar, isEmpty);
    });

    test('a served card leaves 10 seconds after it was served', () {
      final served = DateTime(2026, 12, 1, 12);
      expect(servedGone(t('served'), served.add(const Duration(seconds: 9)), {'t1': served}), isFalse);
      expect(servedGone(t('served'), served.add(const Duration(seconds: 10)), {'t1': served}), isTrue);
      expect(servedGone(t('ready'), served.add(const Duration(days: 1)), {'t1': served}), isFalse);
    });
  });

  group('Bar Item menu link (web useBarMenuLink guessTake)', () {
    test('what one sale takes is read from the size name', () {
      expect(barGuessTake('30 ml', 750), (use: 'ml', qty: '30'));
      expect(barGuessTake('Full Bottle', 750), (use: 'bottle', qty: '1'));
      expect(barGuessTake('750 ml', 750), (use: 'bottle', qty: '1'));
      expect(barGuessTake('Half Bottle', 750), (use: 'ml', qty: ''));
    });
  });

  group('Combo KOT and Buy X Get Y KOT lines (web comboKot.js)', () {
    const naan = MenuItem(id: 'n', name: 'Naan', kotStationId: 's2');
    const combo = MenuItem(id: 'c', name: 'Thali', isCombo: true, comboItems: [
      {'menuItem': 'n', 'rateLabel': '', 'quantity': 2.0}
    ]);
    final byId = {'n': naan, 'c': combo};

    test('a combo is followed by its parts at their own station', () {
      final out = expandCombosForKot(
          [const ReceiptItem(name: 'Thali', quantity: 1, itemId: 'c', stationId: 's1')], byId, {});
      expect(out.map((i) => i.name), ['Thali', '+ Naan']);
      expect(out.last.quantity, 2);
      expect(out.last.stationId, 's2');
      expect(comboText('c', byId), '2× Naan');
    });

    test('paid and free units of one item print as one KOT line', () {
      final out = mergeKotLines(const [
        ReceiptItem(name: 'Beer', quantity: 2, itemId: 'b'),
        ReceiptItem(name: 'Beer', quantity: 1, itemId: 'b'),
      ]);
      expect(out.single.quantity, 3);
    });
  });

  group('Gates and labels', () {
    test('a tenant switch hides its route even with the permission', () {
      const on = AppUser(id: 'u', name: 'M', role: 'manager', permissions: {'happy-hour'}, modules: ['restaurant'],
          printConfig: {'happyHourEnabled': true});
      const off = AppUser(id: 'u', name: 'M', role: 'manager', permissions: {'happy-hour'}, modules: ['restaurant']);
      expect(on.allows(gateForPath('/happy-hour')!), isTrue);
      expect(off.allows(gateForPath('/happy-hour')!), isFalse);
      expect(off.allows(gateForPath('/reports/discount')!), isFalse);
    });

    test('the discount line is named for why it was given (web discountTitle)', () {
      expect(discountTitle(occasion: 'birthday'), 'Birthday Offer');
      expect(discountTitle(discountType: 'staff'), 'Staff Discount');
      expect(discountTitle(), 'Discount');
    });
  });
}
