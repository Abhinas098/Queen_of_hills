import '../../core/print/receipt_builder.dart';
import '../menu/data/menu_models.dart';

/// Combo items on a kitchen ticket — a port of the web tables/comboKot.js. Pure. The parts come from
/// the menu as it is now, so a reprint shows the combo's current parts.

typedef ComboPart = ({String name, String shortName, double quantity, String stationId});

/// The parts of one unit of a combo; [] for any other item (web `comboPartsOf`).
List<ComboPart> comboPartsOf(String itemId, Map<String, MenuItem> byId) {
  final combo = byId[itemId];
  if (combo == null || !combo.isCombo) return const [];
  return [
    for (final part in combo.comboItems)
      () {
        final item = byId[(part['menuItem'] ?? '').toString()];
        final rate = (part['rateLabel'] ?? '').toString();
        String withSize(String n) => rate.isEmpty ? n : '$n ($rate)';
        return (
          name: withSize(item?.name ?? 'Item no longer on the menu'),
          shortName: (item?.shortName ?? '').isEmpty ? '' : withSize(item!.shortName),
          quantity: (part['quantity'] is num ? (part['quantity'] as num).toDouble() : 1.0),
          stationId: item?.kotStationId ?? '',
        );
      }(),
  ];
}

/// "+ 2× Naan, 1× Dal" — the parts under a combo on the Kitchen Display (web comboTexts).
String comboText(String itemId, Map<String, MenuItem> byId) =>
    comboPartsOf(itemId, byId).map((p) => '${p.quantity == p.quantity.roundToDouble() ? p.quantity.toInt() : p.quantity}× ${p.name}').join(', ');

/// Web `mergeKotLines`: one ticket line for each thing to cook — lines the bill keeps apart only for
/// their price (Buy X Get Y paid and free units) are added together. A different size, unit, note,
/// station or status stays on its own line. [keyOf] gives a line's identity apart from quantity.
List<ReceiptItem> mergeKotLines(List<ReceiptItem> lines) {
  final merged = <String, ReceiptItem>{};
  for (final l in lines) {
    final key = [l.itemId, l.name, l.rateLabel, l.selectedUom, l.note, l.stationId].join('|');
    final found = merged[key];
    merged[key] = found == null
        ? l
        : ReceiptItem(
            name: found.name,
            quantity: ((found.quantity + l.quantity) * 1000).round() / 1000,
            price: found.price,
            note: found.note,
            shortName: found.shortName,
            hsn: found.hsn,
            stationId: found.stationId,
            stationName: found.stationName,
            stationPrinter: found.stationPrinter,
            selectedUom: found.selectedUom,
            rateLabel: found.rateLabel,
            itemId: found.itemId,
          );
  }
  return merged.values.toList();
}

/// Web `expandCombosForKot`: each combo line is followed by its parts ("+ Naan"), so every KOT printer
/// path shows them without knowing about combos. A part prints at its own item's station, else the
/// combo's; each station gets the combo name above its own parts.
List<ReceiptItem> expandCombosForKot(List<ReceiptItem> lines, Map<String, MenuItem> byId,
    Map<String, ({String name, String printer})> stations,
    {bool splitByStation = true}) {
  return [
    for (final line in lines)
      ...() {
        final parts = comboPartsOf(line.itemId, byId);
        if (parts.isEmpty) return [line];
        ReceiptItem partLine(ComboPart p, String stationId) => ReceiptItem(
              name: '+ ${p.name}',
              shortName: p.shortName.isEmpty ? '' : '+ ${p.shortName}',
              quantity: p.quantity * line.quantity,
              itemId: '${line.itemId}-part',
              stationId: stationId,
              stationName: stations[stationId]?.name ?? '',
              stationPrinter: stations[stationId]?.printer ?? '',
            );
        // One list (preview, a single ticket): the combo's name once, its parts at its station.
        if (!splitByStation) return [line, for (final p in parts) partLine(p, line.stationId)];
        final byStation = <String, List<ComboPart>>{};
        for (final p in parts) {
          final st = p.stationId.isNotEmpty ? p.stationId : line.stationId;
          (byStation[st] ??= []).add(p);
        }
        return [
          for (final e in byStation.entries) ...[
            ReceiptItem(
              name: line.name,
              shortName: line.shortName,
              quantity: line.quantity,
              price: line.price,
              note: line.note,
              itemId: line.itemId,
              stationId: e.key,
              stationName: stations[e.key]?.name ?? '',
              stationPrinter: stations[e.key]?.printer ?? '',
              selectedUom: line.selectedUom,
              rateLabel: line.rateLabel,
            ),
            for (final p in e.value) partLine(p, e.key),
          ]
        ];
      }(),
  ];
}
