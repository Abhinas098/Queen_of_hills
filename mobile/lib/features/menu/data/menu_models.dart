import '../../../core/billing/restaurant_tax.dart';
import '../../../core/utils/format.dart';

String _idOf(dynamic v) {
  if (v == null) return '';
  if (v is String) return v;
  if (v is Map) return (v['_id'] ?? v['id'] ?? '').toString();
  return v.toString();
}

class MenuItem {
  final String id;
  final String name;
  final String category;
  final String categoryLabel;
  final String subCategory;
  final String dietaryType;
  final double price;
  final bool available;
  final String image;
  final String imageAssetId;
  final String prepTimeLabel;
  final String hsn;
  final String unit;
  final String kotStation;
  final String? kotStationId;
  final String shortName;
  final String itemCode;
  final String description;
  final String uom;
  final bool allowDecimalQty;
  final List<Map<String, dynamic>> rateOptions;
  final List<Map<String, dynamic>> uomConversions;
  final Map<String, dynamic> portionControl;
  /// Bar Module (2026-11-23) — liquor items can auto-consume Stock Item stock
  /// through their rate option's stock link.
  final bool isLiquor;
  /// Effective-dated GST/VAT group (server recomputes bill tax from it).
  final String stockGroup;
  /// That group's rates, for the bill preview; null without a usable group.
  final StockTax? stockTax;
  /// Combo (Tenant.comboEnabled, 2026-11-26): one price made of other menu items —
  /// comboItems = [{menuItem, rateLabel?, quantity}]. Both absent on a normal item.
  final bool isCombo;
  final List<Map<String, dynamic>> comboItems;

  const MenuItem({
    required this.id,
    required this.name,
    this.category = '',
    this.categoryLabel = '',
    this.subCategory = '',
    this.dietaryType = 'veg',
    this.price = 0,
    this.available = true,
    this.image = '',
    this.imageAssetId = '',
    this.prepTimeLabel = '',
    this.hsn = '',
    this.unit = 'Nos',
    this.kotStation = '',
    this.kotStationId,
    this.shortName = '',
    this.itemCode = '',
    this.description = '',
    this.uom = '',
    this.allowDecimalQty = false,
    this.rateOptions = const [],
    this.uomConversions = const [],
    this.portionControl = const {},
    this.isLiquor = false,
    this.stockGroup = '',
    this.stockTax,
    this.isCombo = false,
    this.comboItems = const [],
  });

  bool get veg => dietaryType.toLowerCase() != 'non-veg';

  MenuItem copyWith({
    String? name,
    String? category,
    String? categoryLabel,
    String? subCategory,
    String? dietaryType,
    double? price,
    bool? available,
    String? image,
    String? imageAssetId,
    String? prepTimeLabel,
    String? hsn,
    String? unit,
    String? kotStation,
    String? kotStationId,
    String? shortName,
    String? itemCode,
    String? description,
    String? uom,
    bool? allowDecimalQty,
    List<Map<String, dynamic>>? rateOptions,
    List<Map<String, dynamic>>? uomConversions,
    Map<String, dynamic>? portionControl,
    bool? isLiquor,
    String? stockGroup,
  }) {
    return MenuItem(
      id: id,
      name: name ?? this.name,
      category: category ?? this.category,
      categoryLabel: categoryLabel ?? this.categoryLabel,
      subCategory: subCategory ?? this.subCategory,
      dietaryType: dietaryType ?? this.dietaryType,
      price: price ?? this.price,
      available: available ?? this.available,
      image: image ?? this.image,
      imageAssetId: imageAssetId ?? this.imageAssetId,
      prepTimeLabel: prepTimeLabel ?? this.prepTimeLabel,
      hsn: hsn ?? this.hsn,
      unit: unit ?? this.unit,
      kotStation: kotStation ?? this.kotStation,
      kotStationId: kotStationId ?? this.kotStationId,
      shortName: shortName ?? this.shortName,
      itemCode: itemCode ?? this.itemCode,
      description: description ?? this.description,
      uom: uom ?? this.uom,
      allowDecimalQty: allowDecimalQty ?? this.allowDecimalQty,
      rateOptions: rateOptions ?? this.rateOptions,
      uomConversions: uomConversions ?? this.uomConversions,
      portionControl: portionControl ?? this.portionControl,
      isLiquor: isLiquor ?? this.isLiquor,
      stockGroup: stockGroup ?? this.stockGroup,
      stockTax: stockGroup == null || stockGroup == this.stockGroup ? stockTax : null,
      isCombo: isCombo,
      comboItems: comboItems,
    );
  }

  factory MenuItem.fromJson(Map<String, dynamic> j) {
    String img = '';
    img = (j['primaryImageUrl'] ?? j['imageUrl'] ?? j['image'] ?? '').toString();
    String assetId = '';
    if (img.isEmpty && j['images'] is List) {
      final images = j['images'] as List;
      Map? primary;
      for (final e in images) {
        if (e is Map && e['isPrimary'] == true) {
          primary = e;
          break;
        }
      }
      primary ??= images.isNotEmpty && images.first is Map ? images.first as Map : null;
      img = (primary?['url'] ??
              (primary?['asset'] is Map ? primary?['asset']['source']?['secureUrl'] ?? primary?['asset']['source']?['url'] : null) ??
              '')
          .toString();
      final a = primary?['assetId'] ?? primary?['asset']?['_id'] ?? primary?['asset']?['id'];
      if (a != null) assetId = a.toString();
    }
    String prep = (j['prepTimeLabel'] ?? '').toString();
    if (prep.isEmpty) {
      final m = toDouble(j['prepTimeMinutes']);
      if (m > 0) prep = '${m.toInt()} min';
    }
    dynamic station = j['kotStation'];
    List<Map<String, dynamic>> uomConvs = const [];
    if (j['uomConversions'] is List) {
      uomConvs = [
        for (final c in j['uomConversions'] as List)
          if (c is Map)
            {
              'label': (c['label'] ?? '').toString(),
              'factor': toDouble(c['factor']),
            }
      ];
    }
    return MenuItem(
      id: (j['_id'] ?? j['id'] ?? '').toString(),
      name: (j['name'] ?? '').toString(),
      category: (j['category'] ?? '').toString(),
      categoryLabel: (j['categoryLabel'] ?? j['category'] ?? '').toString(),
      subCategory: (j['subCategory'] ?? '').toString(),
      dietaryType: (j['dietaryType'] ?? 'veg').toString(),
      price: toDouble(j['price']),
      available: j['available'] != false &&
          (j['status']?.toString() != 'out-of-stock'),
      image: img,
      imageAssetId: assetId,
      prepTimeLabel: prep,
      hsn: (j['hsn'] ?? '').toString(),
      unit: (j['unit'] ?? j['uom'] ?? 'Nos').toString(),
      kotStation: station is Map
          ? (station['name'] ?? '').toString()
          : (station ?? '').toString(),
      kotStationId: station is Map
          ? _idOf(station)
          : (station == null || station.toString().isEmpty ? null : station.toString()),
      shortName: (j['shortName'] ?? '').toString(),
      itemCode: (j['itemCode'] ?? '').toString(),
      description: (j['description'] ?? '').toString(),
      uom: (j['uom'] ?? '').toString(),
      allowDecimalQty: j['allowDecimalQty'] == true,
      rateOptions: [
        if (j['rateOptions'] is List)
          for (final r in j['rateOptions'] as List)
            if (r is Map) {
              'category': _idOf(r['category']),
              'categoryName': (r['category'] is Map ? (r['category']['name'] ?? '') : '').toString(),
              'price': toDouble(r['price']),
              // Bar Module: each sold rate tier can link a Stock Item + qty to consume.
              'stockItem': r['stockItem'] is Map
                  ? _idOf(r['stockItem'])
                  : (r['stockItem'] ?? '').toString(),
              'stockItemName': r['stockItem'] is Map
                  ? (r['stockItem']['name'] ?? '').toString()
                  : '',
              'consumeQty': toDouble(r['consumeQty']),
            }
      ],
      uomConversions: uomConvs,
      portionControl: j['portionControl'] is Map
          ? Map<String, dynamic>.from(j['portionControl'] as Map)
          : const {},
      isLiquor: j['isLiquor'] == true,
      // The Stock Group's ID (what the edit form's picker and the server expect), never its name.
      stockGroup: j['stockGroup'] is Map
          ? (j['stockGroup']['_id'] ?? j['stockGroup']['id'] ?? '').toString()
          : (j['stockGroup'] ?? '').toString(),
      stockTax: StockTax.fromJson(j['stockGroup']),
      isCombo: j['isCombo'] == true,
      comboItems: [
        if (j['comboItems'] is List)
          for (final c in j['comboItems'] as List)
            if (c is Map)
              {
                'menuItem': _idOf(c['menuItem']),
                'rateLabel': (c['rateLabel'] ?? '').toString(),
                'quantity': toDouble(c['quantity'], 1),
              }
      ],
    );
  }
}

class PrintStation {
  final String id;
  final String name;
  final String printerName;
  /// Menu category slugs whose items print here (web "Categories in this station"). The server
  /// stamps the station on those items.
  final List<String> categories;
  const PrintStation({required this.id, required this.name, this.printerName = '', this.categories = const []});
  factory PrintStation.fromJson(Map<String, dynamic> j) => PrintStation(
      id: (j['_id'] ?? j['id'] ?? '').toString(),
      name: (j['name'] ?? '').toString(),
      printerName: (j['printerName'] ?? '').toString(),
      categories: [for (final c in (j['categories'] is List ? j['categories'] as List : const [])) '$c']);
}

class RateCategory {
  final String id;
  final String name;
  const RateCategory({required this.id, required this.name});
  factory RateCategory.fromJson(Map<String, dynamic> j) => RateCategory(
      id: (j['_id'] ?? j['id'] ?? '').toString(),
      name: (j['name'] ?? '').toString());
}
