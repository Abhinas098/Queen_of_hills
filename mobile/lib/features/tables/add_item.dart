import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/theme/app_text.dart';
import '../../core/utils/format.dart';
import '../auth/auth_state.dart';
import '../menu/data/menu_models.dart';
import 'cart_controller.dart';
import 'happy_hour_state.dart';
import 'presentation/happy_hour_widgets.dart';
import '../../shared/widgets/app_sheet.dart';

/// Tapping a dish, with the web's rules (RestaurantTablesPOSModule.jsx `handleActiveAddItem`):
///  1. UOM item (tenant has item UOM on, or sweet shop) → Quantity + Unit dialog.
///  2. Item with rate options (tenant has rate options on) → "Normal" or a named rate.
///  3. Otherwise add one straight away.
/// [offers] are the Happy Hour offers applying on this screen; the rate picker shows their price.
void addMenuItem(BuildContext context, WidgetRef ref, MenuItem item,
    {List<Map<String, dynamic>> offers = const []}) {
  final user = ref.read(currentUserProvider);
  final pc = user?.printConfig ?? const <String, dynamic>{};
  final uomOn = (user?.modules ?? const []).contains('sweet-shop') || pc['itemUomEnabled'] == true;
  if (uomOn && item.uom.isNotEmpty) {
    _uomDialog(context, ref, item);
    return;
  }
  final rates = [for (final r in item.rateOptions) if (rateOptionLabel(r).isNotEmpty) r];
  if (pc['rateOptionsEnabled'] == true && rates.isNotEmpty) {
    final hideNormal = pc['hideNormalPriceWithRateOptionsEnabled'] == true;
    // Web addItemAtRate shortcut (2026-11-30): with the normal price hidden and exactly ONE rate,
    // there is nothing to choose — add it at that rate (a second tap raises the same line).
    if (hideNormal && rates.length == 1) {
      ref.read(cartProvider.notifier).addVariant(item,
          rateLabel: rateOptionLabel(rates.first), price: toDouble(rates.first['price']));
      return;
    }
    _rateDialog(context, ref, item, rates, hideNormal: hideNormal, offers: offers);
    return;
  }
  ref.read(cartProvider.notifier).add(item);
}

double _factorOf(MenuItem item, String unit) {
  for (final c in item.uomConversions) {
    if ((c['label'] ?? '').toString() == unit) {
      final f = toDouble(c['factor']);
      return f > 0 ? f : 1;
    }
  }
  return 1;
}

/// Web auto-convert: a decimal typed against the base unit moves to the first alternate unit
/// (0.250 KG → 250 GM).
({double qty, String unit}) convertSmallQty(MenuItem item, double qty, String unit) {
  if (qty > 0 && qty < 1 && unit == item.uom) {
    for (final c in item.uomConversions) {
      final label = (c['label'] ?? '').toString();
      final f = toDouble(c['factor']);
      if (label.isNotEmpty && f > 0) return (qty: double.parse((qty / f).toStringAsFixed(6)), unit: label);
    }
  }
  return (qty: qty, unit: unit);
}

void _uomDialog(BuildContext context, WidgetRef ref, MenuItem item) {
  final units = <String>[
    item.uom,
    for (final c in item.uomConversions)
      if ((c['label'] ?? '').toString().isNotEmpty) c['label'].toString(),
  ];
  // Web opens on the first alternate unit (GM, a peg size…) — the faster choice at the counter.
  var unit = units.length > 1 ? units[1] : item.uom;
  final qty = TextEditingController(text: '1');
  showDialog(
    context: context,
    builder: (ctx) => StatefulBuilder(builder: (ctx, setS) {
      final n = double.tryParse(qty.text) ?? 0;
      void confirm() {
        if (n <= 0) return;
        final c = convertSmallQty(item, n, unit);
        ref.read(cartProvider.notifier).addVariant(item,
            qty: c.qty, selectedUom: c.unit, uomFactor: c.unit == item.uom ? 1 : _factorOf(item, c.unit));
        Navigator.of(ctx).pop();
      }

      final factor = unit == item.uom ? 1.0 : _factorOf(item, unit);
      return AlertDialog(
        title: Text(item.name),
        content: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Row(children: [
              Expanded(
                child: TextField(
                  controller: qty,
                  autofocus: true,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  onChanged: (_) => setS(() {}),
                  onSubmitted: (_) => confirm(),
                  decoration: const InputDecoration(labelText: 'Quantity'),
                ),
              ),
              const SizedBox(width: 10),
              DropdownButton<String>(
                value: unit,
                items: [for (final u in units) DropdownMenuItem(value: u, child: Text(u))],
                onChanged: (v) => setS(() => unit = v ?? unit),
              ),
            ]),
            const SizedBox(height: 10),
            Text('Amount ${inr(item.price * factor * n)}', style: AppText.title),
          ]),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('Cancel')),
          FilledButton(
              style: FilledButton.styleFrom(minimumSize: const Size(88, 44)),
              onPressed: n > 0 ? confirm : null,
              child: const Text('Add')),
        ],
      );
    }),
  );
}

void _rateDialog(BuildContext context, WidgetRef ref, MenuItem item, List<Map<String, dynamic>> rates,
    {required bool hideNormal, required List<Map<String, dynamic>> offers}) {
  Widget priceOf(double price, [String rateLabel = '']) => HappyHourRatePrice(
      price: price, offer: happyHourPreview(offers, item: item, rateLabel: rateLabel, price: price));
  void pick(BuildContext ctx, Map<String, dynamic>? r) {
    final notifier = ref.read(cartProvider.notifier);
    if (r == null) {
      notifier.add(item);
    } else {
      notifier.addVariant(item, rateLabel: rateOptionLabel(r), price: toDouble(r['price']));
    }
    Navigator.of(ctx).pop();
  }

  showAppSheet(
    context: context,
    builder: (ctx) => SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(20, 12, 20, 24),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(item.name, style: AppText.h3),
        const SizedBox(height: 8),
        // "Hide normal price" tenants never offer the base price (it is not a real price for them).
        if (!hideNormal)
          ListTile(title: const Text('Normal'), trailing: priceOf(item.price), onTap: () => pick(ctx, null)),
        for (final r in rates)
          ListTile(
              title: Text(rateOptionLabel(r)),
              trailing: priceOf(toDouble(r['price']), rateOptionLabel(r)),
              onTap: () => pick(ctx, r)),
      ]),
    ),
  );
}
