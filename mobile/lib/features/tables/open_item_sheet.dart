import '../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/naming.dart';
import '../../core/theme/app_text.dart';
import '../../shared/widgets/app_sheet.dart';
import '../../shared/widgets/fields.dart';
import '../menu/menu_state.dart';
import 'cart_controller.dart';

/// Open Item (web OpenItemDialog): something the guest wants that isn't on the menu.
void showOpenItemSheet(BuildContext context, WidgetRef ref, {required String orderType}) {
  final name = TextEditingController();
  final rate = TextEditingController();
  final qty = TextEditingController(text: '1');
  var type = orderType == 'bar' ? 'bar' : 'dine';
  String station = '';
  final stations = ref.read(menuProvider).stations;
  showAppSheet(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setS) => Padding(
        padding: EdgeInsets.fromLTRB(20, 12, 20, MediaQuery.of(ctx).viewInsets.bottom + 20),
        child: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            const Text(L.openItem, style: AppText.h2),
            const Text("Something the guest wants that isn't on the menu", style: AppText.caption),
            const SizedBox(height: 12),
            const FieldLabel('Item Belongs To *', padding: EdgeInsets.zero),
            const SizedBox(height: 4),
            SegmentedButton<String>(
              showSelectedIcon: false,
              segments: const [
                // Web OpenItemDialog labels — the toggle decides the tax the line is billed with.
                ButtonSegment(value: 'dine', label: Text('Dine-in (CGST + SGST)')),
                ButtonSegment(value: 'bar', label: Text('Bar (VAT)')),
              ],
              selected: {type},
              onSelectionChanged: (s) => setS(() => type = s.first),
            ),
            const SizedBox(height: 10),
            TextField(
                controller: name,
                textCapitalization: TextCapitalization.words,
                decoration: InputDecoration(labelText: tr('Item Name *'), hintText: tr('e.g. Chicken Sizzler'))),
            const SizedBox(height: 10),
            Row(children: [
              Expanded(
                  child: TextField(
                      controller: rate,
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                      decoration: InputDecoration(labelText: tr('Rate *'), hintText: '0.00'))),
              const SizedBox(width: 10),
              Expanded(
                  child: TextField(
                      controller: qty,
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                      decoration: InputDecoration(labelText: tr('Quantity *')))),
            ]),
            if (stations.isNotEmpty) ...[
              const SizedBox(height: 10),
              DropdownButtonFormField<String>(
                initialValue: station,
                decoration: InputDecoration(labelText: tr('Print Station'), helperText: tr('Which kitchen/bar printer this item goes to')),
                items: [
                  const DropdownMenuItem(value: '', child: Text('Default printer')),
                  for (final s in stations) DropdownMenuItem(value: s.id, child: Text(s.name)),
                ],
                onChanged: (v) => setS(() => station = v ?? ''),
              ),
            ],
            const SizedBox(height: 16),
            Row(children: [
              Expanded(child: OutlinedButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text(L.cancel))),
              const SizedBox(width: 10),
              Expanded(
                child: FilledButton(
                  onPressed: () {
                    final r = double.tryParse(rate.text) ?? 0;
                    final q = double.tryParse(qty.text) ?? 0;
                    if (name.text.trim().isEmpty || r <= 0 || q <= 0) {
                      showAppSnack(ctx, 'Item Name, Rate and Quantity are required', error: true);
                      return;
                    }
                    ref.read(cartProvider.notifier).addOpenItem(name.text.trim(), r,
                        category: type, qty: q, stationId: station);
                    Navigator.of(ctx).pop();
                  },
                  child: const Text('Add to Order'),
                ),
              ),
            ]),
          ]),
        ),
      ),
    ),
  );
}
