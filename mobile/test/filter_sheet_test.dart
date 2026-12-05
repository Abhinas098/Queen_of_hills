import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serveops_restaurant/shared/widgets/filter_sheet.dart';
import 'package:serveops_restaurant/shared/widgets/mobile_ui.dart';

class _Host extends StatefulWidget {
  const _Host();
  @override
  State<_Host> createState() => _HostState();
}

class _HostState extends State<_Host> {
  final _search = TextEditingController();
  String _status = 'All';
  String _area = 'All';

  static const _rows = [
    ('Available', 'Hall'),
    ('Available', 'Hall'),
    ('Occupied', 'Hall'),
    ('Occupied', 'Terrace'),
    ('Cleaning', 'Terrace'),
  ];

  bool _ok(({String s, String a}) r, {String? skip}) =>
      (skip == 'status' || _status == 'All' || r.s == _status) && (skip == 'area' || _area == 'All' || r.a == _area);

  Iterable<({String s, String a})> get _all => [for (final r in _rows) (s: r.$1, a: r.$2)];
  int _n(String skip, bool Function(({String s, String a})) t) => _all.where((r) => _ok(r, skip: skip) && t(r)).length;

  List<FilterGroup> _groups() => [
        FilterGroup(
          id: 'status',
          title: 'Status',
          selected: {_status},
          onSelect: (v) => setState(() => _status = v),
          onClear: () => setState(() => _status = 'All'),
          options: [
            FilterPillItem(value: 'All', label: 'All', count: _n('status', (_) => true)),
            FilterPillItem(value: 'Available', label: 'Available', count: _n('status', (r) => r.s == 'Available')),
            FilterPillItem(value: 'Occupied', label: 'Occupied', count: _n('status', (r) => r.s == 'Occupied')),
          ],
        ),
        FilterGroup(
          id: 'area',
          title: 'Area',
          selected: {_area},
          onSelect: (v) => setState(() => _area = v),
          onClear: () => setState(() => _area = 'All'),
          options: [
            FilterPillItem(value: 'All', label: 'All areas', count: _n('area', (_) => true)),
            FilterPillItem(value: 'Hall', label: 'Hall', count: _n('area', (r) => r.a == 'Hall')),
            FilterPillItem(value: 'Terrace', label: 'Terrace', count: _n('area', (r) => r.a == 'Terrace')),
          ],
        ),
      ];

  @override
  Widget build(BuildContext context) => MaterialApp(
        home: Scaffold(
          body: SearchFilterBar(
            controller: _search,
            hint: 'Search table…',
            groupsBuilder: _groups,
            resultLabel: () => 'Show ${_all.where((r) => _ok(r)).length} tables',
          ),
        ),
      );
}

void main() {
  testWidgets('filter button opens the sheet with live counts and shows active chips', (t) async {
    await t.pumpWidget(const _Host());
    expect(find.text('Search table…'), findsOneWidget);
    expect(find.byIcon(Icons.tune_rounded), findsOneWidget);

    await t.tap(find.byIcon(Icons.tune_rounded));
    await t.pumpAndSettle();
    expect(find.text('Filters'), findsOneWidget);
    expect(find.text('Show 5 tables'), findsOneWidget);

    // Pick "Occupied": area counts follow the status choice (Hall 1, Terrace 1).
    await t.tap(find.text('Occupied'));
    await t.pumpAndSettle();
    expect(find.text('Show 2 tables'), findsOneWidget);

    // Pick "Terrace" on top of it.
    await t.tap(find.text('Terrace'));
    await t.pumpAndSettle();
    expect(find.text('Show 1 tables'), findsOneWidget);

    // Confirm: sheet closes, the button carries a 2 badge, both filters show as removable chips.
    await t.tap(find.text('Show 1 tables'));
    await t.pumpAndSettle();
    expect(find.text('Filters'), findsNothing);
    expect(find.text('2'), findsOneWidget);
    expect(find.text('Occupied'), findsOneWidget);
    expect(find.text('Terrace'), findsOneWidget);

    // Removing a chip drops just that filter.
    await t.tap(find.text('Terrace'));
    await t.pumpAndSettle();
    expect(find.text('Terrace'), findsNothing);
    expect(find.text('1'), findsOneWidget);

    // "Clear all" empties everything and the badge disappears.
    await t.tap(find.text('Clear all'));
    await t.pumpAndSettle();
    expect(find.text('Occupied'), findsNothing);
    expect(find.text('Clear all'), findsNothing);
  });
}
