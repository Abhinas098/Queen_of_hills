import 'dart:async';

import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/auth/permissions.dart';
import '../../../core/data/restaurant_repository.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../core/utils/format.dart';
import '../../../shared/widgets/app_sheet.dart';
import '../../../shared/widgets/fields.dart';
import '../../../shared/widgets/mobile_ui.dart';
import '../../../shared/widgets/states.dart';
import '../../auth/auth_state.dart';
import '../../menu/data/menu_models.dart';
import '../../tables/kot_print.dart';
import '../online_print.dart';
import '../data/online_order_models.dart';
import '../data/online_orders_repository.dart';
import '../online_orders_state.dart';
import 'online_order_widgets.dart';

enum _Tab { fresh, kitchen, ready, history }

/// Online Orders (Zomato / Swiggy). Same four tabs as the web page: New, In kitchen, Ready, History.
/// The server keeps everything in step, so what staff see here is what the web shows.
class OnlineOrdersScreen extends ConsumerStatefulWidget {
  const OnlineOrdersScreen({super.key});

  @override
  ConsumerState<OnlineOrdersScreen> createState() => _OnlineOrdersScreenState();
}

class _OnlineOrdersScreenState extends ConsumerState<OnlineOrdersScreen> {
  static const _pageSize = 30;

  _Tab _tab = _Tab.fresh;
  String _source = 'all';
  String _outcome = 'all';
  final _search = TextEditingController();
  final _scroll = ScrollController();
  Timer? _debounce;
  Timer? _auto;

  OnlineOrdersPage _active = const OnlineOrdersPage();
  OnlineOrdersPage _history = const OnlineOrdersPage();
  int _historyLimit = _pageSize;
  bool _loadingActive = true;
  bool _loadingHistory = false;
  bool _loadingMore = false;
  String? _error;
  final Set<String> _busy = {};

  // Only the newest answer of each list is shown (a slow search must not replace a newer one), and
  // the auto refresh waits while a request is still on its way.
  int _activeRequest = 0;
  int _historyRequest = 0;
  int _inFlight = 0;

  OnlineOrdersRepository get _repo => ref.read(onlineOrdersRepoProvider);

  @override
  void initState() {
    super.initState();
    _scroll.addListener(_onScroll);
    Future.microtask(_loadActive);
    // Quiet refresh so the page follows the kitchen and the platform without pulling.
    _auto = Timer.periodic(const Duration(seconds: 12), (_) {
      if (!mounted || _inFlight > 0) return;
      // Nothing to refresh while the app is not on screen.
      final life = WidgetsBinding.instance.lifecycleState;
      if (life != null && life != AppLifecycleState.resumed) return;
      if (_tab == _Tab.history) {
        _loadHistory(silent: true);
      } else {
        _loadActive(silent: true);
      }
    });
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _auto?.cancel();
    _search.dispose();
    _scroll.dispose();
    super.dispose();
  }

  void _onScroll() {
    if (_tab != _Tab.history || !_scroll.hasClients) return;
    if (_scroll.position.extentAfter < 400 && _history.hasMore && !_loadingMore && !_loadingHistory) {
      setState(() {
        _loadingMore = true;
        _historyLimit += _pageSize;
      });
      _loadHistory(silent: true).whenComplete(() {
        if (mounted) setState(() => _loadingMore = false);
      });
    }
  }

  Future<void> _loadActive({bool silent = false}) async {
    final request = ++_activeRequest;
    if (!silent) setState(() => _loadingActive = true);
    _inFlight++;
    try {
      final p = await _repo.orders(scope: 'active', q: _search.text, source: _source, limit: 100);
      if (!mounted || request != _activeRequest) return;
      setState(() {
        _active = p;
        _error = null;
        _loadingActive = false;
      });
    } catch (e) {
      if (!mounted || request != _activeRequest) return;
      setState(() {
        if (!silent) _error = errorMessage(e);
        _loadingActive = false;
      });
    } finally {
      _inFlight--;
    }
  }

  Future<void> _loadHistory({bool silent = false}) async {
    final request = ++_historyRequest;
    if (!silent) setState(() => _loadingHistory = true);
    _inFlight++;
    try {
      final p = await _repo.orders(scope: 'done', q: _search.text, source: _source, outcome: _outcome, limit: _historyLimit);
      if (!mounted || request != _historyRequest) return;
      setState(() {
        _history = p;
        _error = null;
        _loadingHistory = false;
      });
    } catch (e) {
      if (!mounted || request != _historyRequest) return;
      setState(() {
        if (!silent) _error = errorMessage(e);
        _loadingHistory = false;
      });
    } finally {
      _inFlight--;
    }
  }

  Future<void> _refresh() async {
    await ref.read(onlineAlertProvider.notifier).refresh();
    if (_tab == _Tab.history) {
      await _loadHistory(silent: true);
    } else {
      await _loadActive(silent: true);
    }
  }

  void _setTab(_Tab t) {
    if (t == _tab) return;
    setState(() {
      _tab = t;
      _error = null;
    });
    if (_scroll.hasClients) _scroll.jumpTo(0);
    if (t == _Tab.history) {
      _historyLimit = _pageSize;
      _loadHistory();
    } else {
      _loadActive(silent: true);
    }
  }

  void _onSearch(String _) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 350), () {
      if (!mounted) return;
      _historyLimit = _pageSize;
      _tab == _Tab.history ? _loadHistory() : _loadActive();
    });
  }

  void _setSource(String s) {
    setState(() => _source = s);
    _historyLimit = _pageSize;
    _tab == _Tab.history ? _loadHistory() : _loadActive();
  }

  Future<void> _run(OnlineOrder o, Future<String?> Function() action, String done) async {
    if (_busy.contains(o.id)) return;
    setState(() => _busy.add(o.id));
    try {
      final warning = await action();
      if (!mounted) return;
      if (warning != null && warning.isNotEmpty) {
        showAppSnack(context, warning);
      } else {
        showAppSnack(context, done);
      }
      await _loadActive(silent: true);
    } catch (e) {
      if (mounted) {
        showAppSnack(context, errorMessage(e), error: true);
        _loadActive(silent: true);
      }
    } finally {
      if (mounted) setState(() => _busy.remove(o.id));
    }
  }

  Future<void> _markReady(OnlineOrder o) => _run(o, () async => (await _repo.markReady(o.id)).warning, '${o.orderNo} marked ready');

  Future<void> _cancel(OnlineOrder o) async {
    final c = TextEditingController();
    final reason = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Cancel this order'),
        content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('${o.source} · ${o.orderNo}', style: AppText.caption),
          const SizedBox(height: 10),
          TextField(controller: c, autofocus: true, decoration: InputDecoration(labelText: tr('Reason *'), hintText: tr('e.g. Customer asked to cancel'))),
          if (o.platformManaged) ...[
            const SizedBox(height: 10),
            Text('This does not cancel it on ${o.source}. Do that in the ${o.source} partner app too.', style: AppText.caption.copyWith(color: AppColors.warningDark, fontWeight: FontWeight.w700)),
          ],
        ]),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('Back')),
          FilledButton(
              style: FilledButton.styleFrom(backgroundColor: AppColors.error),
              onPressed: () => Navigator.of(ctx).pop(c.text.trim().isEmpty ? null : c.text.trim()),
              child: const Text('Cancel order')),
        ],
      ),
    );
    if (reason == null) return;
    final by = ref.read(currentUserProvider)?.name ?? '';
    await _run(o, () async {
      await _repo.cancel(o.id, reason, by);
      return null;
    }, '${o.orderNo} cancelled');
  }

  Future<void> _printKot(OnlineOrder o) async {
    if (_busy.contains(o.id)) return;
    setState(() => _busy.add(o.id));
    try {
      // Printers chosen for this restaurant ID: straight to them, with no preview.
      final direct = await ref.read(onlinePrinterProvider).reprintKot(o);
      if (!mounted) return;
      if (direct != null) {
        showAppSnack(context, direct);
        return;
      }
      final full = await _repo.fullOrder(o.id);
      if (!mounted) return;
      await printKotForOrder(context, ref, table: null, order: full, reprint: true);
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    } finally {
      if (mounted) setState(() => _busy.remove(o.id));
    }
  }

  Future<void> _call(String phone) async {
    final ok = await launchUrl(Uri(scheme: 'tel', path: phone));
    if (!ok && mounted) showAppSnack(context, 'Could not open the phone app.', error: true);
  }

  Future<void> _match(OnlineOrder o) async {
    final done = await showAppSheet<bool>(
      context: context,
      showDragHandle: true,
      builder: (_) => _MatchSheet(order: o),
    );
    if (done == true) {
      await ref.read(onlineAlertProvider.notifier).refresh();
      await _loadActive(silent: true);
    }
  }

  Future<void> _bill(OnlineOrder o) async {
    final billed = await showAppSheet<bool>(
      context: context,
      showDragHandle: true,
      builder: (_) => _BillSheet(order: o),
    );
    if (billed == true) await _loadActive(silent: true);
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(currentUserProvider);
    final canBill = user?.canAny([Permits.billingSettlement]) ?? false;
    final alert = ref.watch(onlineAlertProvider);
    // The list of waiting orders changed (new order, answered on another device): look again.
    ref.listen<int>(onlineAlertProvider.select((s) => s.version), (_, _) {
      if (_tab != _Tab.history) _loadActive(silent: true);
    });

    final fresh = alert.orders;
    final kitchen = _active.orders.where((o) => o.stage == 'preparing').toList();
    final ready = _active.orders.where((o) => o.stage == 'ready' || o.stage == 'dispatched').toList();
    final sources = {..._active.sources, ..._history.sources}.toList()..sort();

    final shown = switch (_tab) {
      _Tab.fresh => const <OnlineOrder>[],
      _Tab.kitchen => kitchen,
      _Tab.ready => ready,
      _Tab.history => _history.orders,
    };

    return Scaffold(
      backgroundColor: AppColors.canvas,
      appBar: AppBar(
        title: const Text('Online Orders'),
        actions: [
          IconButton(
            onPressed: () => ref.read(onlineAlertProvider.notifier).toggleMute(),
            icon: Icon(alert.muted ? Icons.volume_off_rounded : Icons.volume_up_rounded),
          ),
          IconButton(onPressed: _refresh, icon: const Icon(Icons.refresh_rounded)),
        ],
      ),
      body: Column(children: [
        SegmentTabs<_Tab>(
          selected: _tab,
          onSelect: _setTab,
          items: [
            SegmentTabItem(value: _Tab.fresh, label: 'New', count: fresh.length, tint: fresh.isNotEmpty ? AppColors.error : null),
            SegmentTabItem(value: _Tab.kitchen, label: 'Kitchen', count: _active.preparing),
            SegmentTabItem(value: _Tab.ready, label: 'Ready', count: _active.ready + _active.dispatched),
            const SegmentTabItem(value: _Tab.history, label: 'History'),
          ],
        ),
        if (_tab != _Tab.fresh)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 0),
            child: MobileSearchBar(controller: _search, hint: 'Search order, customer, phone or item', onChanged: _onSearch),
          ),
        if (_tab != _Tab.fresh && sources.length > 1)
          FilterPills<String>(
            selected: _source,
            onSelect: _setSource,
            items: [
              const FilterPillItem(value: 'all', label: 'All'),
              for (final s in sources) FilterPillItem(value: s, label: s),
            ],
          ),
        if (_tab == _Tab.history)
          FilterPills<String>(
            selected: _outcome,
            tone: PillTone.light,
            onSelect: (v) {
              setState(() => _outcome = v);
              _historyLimit = _pageSize;
              _loadHistory();
            },
            items: const [
              FilterPillItem(value: 'all', label: 'All'),
              FilterPillItem(value: 'billed', label: 'Billed'),
              FilterPillItem(value: 'cancelled', label: 'Cancelled'),
            ],
          ),
        Expanded(child: _body(shown, fresh, alert.defaultPrepMinutes, canBill)),
      ]),
    );
  }

  Widget _body(List<OnlineOrder> shown, List<OnlineOrder> fresh, int defaultPrep, bool canBill) {
    final loading = _tab == _Tab.history ? _loadingHistory && _history.orders.isEmpty : _loadingActive && _active.orders.isEmpty && _tab != _Tab.fresh;
    if (loading) return const ListSkeleton();
    if (_error != null && shown.isEmpty && _tab != _Tab.fresh) return ErrorState(message: _error!, onRefresh: _refresh);

    if (_tab == _Tab.fresh) {
      if (fresh.isEmpty) {
        return RefreshIndicator(
          onRefresh: _refresh,
          child: ListView(children: const [
            SizedBox(height: 60),
            EmptyState(icon: Icons.notifications_none_rounded, title: 'No new orders', subtitle: 'New Zomato and Swiggy orders ring here as soon as they arrive.'),
          ]),
        );
      }
      return RefreshIndicator(
        onRefresh: _refresh,
        child: ListView.separated(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
          itemCount: fresh.length,
          separatorBuilder: (_, _) => const SizedBox(height: 12),
          itemBuilder: (_, i) => _CardShell(
            child: AnswerCard(
              key: ValueKey(fresh[i].id),
              order: fresh[i],
              defaultPrepMinutes: defaultPrep,
              onAnswered: (m, {bool warning = false}) {
                if (mounted) showAppSnack(context, m);
              },
            ),
          ),
        ),
      );
    }

    if (shown.isEmpty) {
      final text = switch (_tab) {
        _Tab.kitchen => 'Nothing in the kitchen',
        _Tab.ready => 'Nothing ready',
        _ => 'No orders found',
      };
      return RefreshIndicator(
        onRefresh: _refresh,
        child: ListView(children: [
          const SizedBox(height: 60),
          EmptyState(icon: Icons.delivery_dining_rounded, title: text, subtitle: _search.text.isNotEmpty ? 'Try a different search.' : null),
        ]),
      );
    }

    return RefreshIndicator(
      onRefresh: _refresh,
      child: ListView.separated(
        controller: _scroll,
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
        itemCount: shown.length + (_tab == _Tab.history && (_loadingMore || _history.hasMore) ? 1 : 0),
        separatorBuilder: (_, _) => const SizedBox(height: 12),
        itemBuilder: (_, i) {
          if (i >= shown.length) {
            return const Padding(padding: EdgeInsets.all(16), child: Center(child: SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.4))));
          }
          final o = shown[i];
          return _OrderCard(
            order: o,
            busy: _busy.contains(o.id),
            canBill: canBill,
            onReady: () => _markReady(o),
            onBill: () => _bill(o),
            onKot: () => _printKot(o),
            onCancel: () => _cancel(o),
            onMatch: () => _match(o),
            onCall: o.customerPhone.isEmpty ? null : () => _call(o.customerPhone),
          );
        },
      ),
    );
  }
}

class _CardShell extends StatelessWidget {
  final Widget child;
  final Color? edge;
  const _CardShell({required this.child, this.edge});
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: edge ?? AppColors.lineSoft),
          boxShadow: [BoxShadow(color: AppColors.shadow.withValues(alpha: 0.05), blurRadius: 14, offset: const Offset(0, 5))],
        ),
        child: child,
      );
}

const _stageLabel = {
  'preparing': ('In kitchen', AppColors.warning),
  'ready': ('Ready', AppColors.success),
  'dispatched': ('Out for delivery', AppColors.info),
  'billed': ('Billed', AppColors.successDark),
  'cancelled': ('Cancelled', AppColors.errorDark),
};

class _OrderCard extends StatefulWidget {
  final OnlineOrder order;
  final bool busy;
  final bool canBill;
  final VoidCallback onReady;
  final VoidCallback onBill;
  final VoidCallback onKot;
  final VoidCallback onCancel;
  final VoidCallback onMatch;
  final VoidCallback? onCall;
  const _OrderCard({
    required this.order,
    required this.busy,
    required this.canBill,
    required this.onReady,
    required this.onBill,
    required this.onKot,
    required this.onCancel,
    required this.onMatch,
    required this.onCall,
  });

  @override
  State<_OrderCard> createState() => _OrderCardState();
}

class _OrderCardState extends State<_OrderCard> {
  bool _open = false;

  @override
  Widget build(BuildContext context) {
    final o = widget.order;
    final stage = _stageLabel[o.stage] ?? (o.stage, AppColors.slate);
    final isOpen = o.stage == 'preparing' || o.stage == 'ready' || o.stage == 'dispatched';
    final note = actionNote(o);
    return _CardShell(
      edge: o.unmatchedItems > 0 && isOpen ? AppColors.warning.withValues(alpha: 0.6) : null,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          SourcePill(o.source),
          const SizedBox(width: 8),
          Expanded(child: Text(o.orderNo, style: AppText.title, overflow: TextOverflow.ellipsis)),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
            decoration: BoxDecoration(color: stage.$2.withValues(alpha: 0.13), borderRadius: BorderRadius.circular(99)),
            child: Text(stage.$1, style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: stage.$2)),
          ),
        ]),
        const SizedBox(height: 2),
        Text(
          [
            if (o.externalId.isNotEmpty) '${o.source} ${o.externalId}',
            ageOf(o.receivedAt),
            if (o.isTest) 'TEST',
          ].where((e) => e.isNotEmpty).join(' · '),
          style: AppText.caption,
        ),
        const SizedBox(height: 10),
        OrderLines(o, max: _open ? 100 : 3),
        if (o.items.length > 3)
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton(
              style: TextButton.styleFrom(padding: EdgeInsets.zero, minimumSize: const Size(0, 30), tapTargetSize: MaterialTapTargetSize.shrinkWrap),
              onPressed: () => setState(() => _open = !_open),
              child: Text(_open ? 'Show less' : 'Show all ${o.items.length} items'),
            ),
          ),
        if (o.customerName.isNotEmpty || o.address.isNotEmpty || o.instructions.isNotEmpty) ...[
          const SizedBox(height: 6),
          if (o.customerName.isNotEmpty || o.customerPhone.isNotEmpty)
            Row(children: [
              const Icon(Icons.person_outline_rounded, size: 16, color: AppColors.muted),
              const SizedBox(width: 5),
              Expanded(child: Text([o.customerName, o.customerPhone].where((e) => e.isNotEmpty).join(' · '), style: AppText.caption.copyWith(color: AppColors.slate))),
              if (widget.onCall != null && isOpen) IconButton(visualDensity: VisualDensity.compact, onPressed: widget.onCall, icon: const Icon(Icons.call_rounded, size: 20, color: AppColors.success)),
            ]),
          if (o.address.isNotEmpty)
            Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Icon(Icons.place_outlined, size: 16, color: AppColors.muted),
              const SizedBox(width: 5),
              Expanded(child: Text(o.address, style: AppText.caption.copyWith(color: AppColors.slate))),
            ]),
          if (o.instructions.isNotEmpty && !o.instructions.startsWith('Outlet:'))
            Padding(padding: const EdgeInsets.only(top: 2), child: Text('Note: ${o.instructions}', style: AppText.caption.copyWith(fontStyle: FontStyle.italic))),
        ],
        if (note != null && isOpen)
          Padding(padding: const EdgeInsets.only(top: 8), child: Text(note.text, style: AppText.caption.copyWith(color: note.color, fontWeight: FontWeight.w700))),
        if (o.attention.isNotEmpty && isOpen)
          Container(
            margin: const EdgeInsets.only(top: 8),
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(color: AppColors.warningSoft, borderRadius: BorderRadius.circular(10)),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Icon(Icons.warning_amber_rounded, size: 18, color: AppColors.warningDark),
              const SizedBox(width: 8),
              Expanded(child: Text(o.attention, style: AppText.caption.copyWith(color: AppColors.warningDark, fontWeight: FontWeight.w700))),
            ]),
          ),
        if (o.unmatchedItems > 0 && isOpen)
          Container(
            margin: const EdgeInsets.only(top: 8),
            padding: const EdgeInsets.fromLTRB(10, 6, 4, 6),
            decoration: BoxDecoration(color: AppColors.warningSoft, borderRadius: BorderRadius.circular(10)),
            child: Row(children: [
              Expanded(
                child: Text('${o.unmatchedItems} item${o.unmatchedItems == 1 ? ' is' : 's are'} not on your menu yet. Match ${o.unmatchedItems == 1 ? 'it' : 'them'} before billing.',
                    style: AppText.caption.copyWith(color: AppColors.warningDark, fontWeight: FontWeight.w700)),
              ),
              TextButton(onPressed: widget.onMatch, child: const Text('Match')),
            ]),
          ),
        const Divider(height: 22),
        Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(paymentLabel(o), style: AppText.caption.copyWith(fontWeight: FontWeight.w700)),
              if (o.taxByPlatform) Text('${o.source} pays the tax', style: AppText.caption),
              if (o.billNo.isNotEmpty) Text('Bill ${o.billNo}', style: AppText.caption.copyWith(color: AppColors.successDark, fontWeight: FontWeight.w800)),
            ]),
          ),
          o.unmatchedItems > 0 && isOpen ? Text('Price after matching', style: AppText.caption.copyWith(fontWeight: FontWeight.w800, color: AppColors.warningDark)) : Text(inr(o.billNo.isNotEmpty ? o.billTotal : o.total), style: AppText.title.copyWith(fontSize: 17)),
        ]),
        if (isOpen) ...[
          const SizedBox(height: 12),
          Row(children: [
            if (o.stage == 'preparing')
              Expanded(child: GradientButton(label: widget.busy ? 'Please wait…' : 'Mark ready', icon: Icons.done_all_rounded, tone: ActionTone.success, height: 46, onPressed: widget.busy ? null : widget.onReady))
            else if (widget.canBill)
              Expanded(child: GradientButton(label: 'Create bill', icon: Icons.receipt_long_rounded, height: 46, onPressed: widget.busy ? null : widget.onBill))
            else
              const Expanded(child: SizedBox.shrink()),
            const SizedBox(width: 8),
            SquareIconButton(icon: Icons.print_rounded, onTap: widget.onKot),
            PopupMenuButton<String>(
              icon: const Icon(Icons.more_vert_rounded),
              onSelected: (v) {
                if (v == 'cancel') widget.onCancel();
                if (v == 'match') widget.onMatch();
                if (v == 'bill') widget.onBill();
              },
              itemBuilder: (_) => [
                if (o.stage == 'preparing' && widget.canBill) const PopupMenuItem(value: 'bill', child: Text('Create bill now')),
                if (o.items.isNotEmpty) const PopupMenuItem(value: 'match', child: Text('Match items to menu')),
                const PopupMenuItem(value: 'cancel', child: Text('Cancel order', style: TextStyle(color: AppColors.error))),
              ],
            ),
          ]),
        ],
      ]),
    );
  }
}

// ── Match items ─────────────────────────────────────────────────────────────────────────────
class _MatchSheet extends ConsumerStatefulWidget {
  final OnlineOrder order;
  const _MatchSheet({required this.order});
  @override
  ConsumerState<_MatchSheet> createState() => _MatchSheetState();
}

class _MatchSheetState extends ConsumerState<_MatchSheet> {
  List<MenuItem>? _menu;
  String? _loadError;
  final Map<String, MenuItem> _chosen = {};
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    Future.microtask(() async {
      try {
        final m = await ref.read(restaurantRepoProvider).menuItems();
        if (mounted) setState(() => _menu = m.where((i) => i.available).toList());
      } catch (e) {
        if (mounted) setState(() => _loadError = errorMessage(e));
      }
    });
  }

  Future<void> _pick(OnlineOrderLine line) async {
    final menu = _menu;
    if (menu == null) return;
    final item = await showAppSheet<MenuItem>(
      context: context,
      showDragHandle: true,
      builder: (_) => _MenuPicker(menu: menu, title: line.name),
    );
    if (item != null && mounted) setState(() => _chosen[line.id] = item);
  }

  Future<void> _save() async {
    setState(() => _saving = true);
    try {
      await ref.read(onlineOrdersRepoProvider).matchItems(widget.order.id, [
        for (final e in _chosen.entries) {'lineId': e.key, 'menuItem': e.value.id},
      ]);
      if (!mounted) return;
      showAppSnack(context, 'Items matched');
      Navigator.of(context).pop(true);
    } catch (e) {
      if (mounted) {
        showAppSnack(context, errorMessage(e), error: true);
        setState(() => _saving = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final lines = widget.order.items.where((i) => i.unmatched).toList();
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 0, 16, 16 + MediaQuery.viewInsetsOf(context).bottom),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text('Match items to your menu', style: AppText.h3),
        const SizedBox(height: 4),
        Text('Each ${widget.order.source} item takes your menu name and price. It is remembered for next time.', style: AppText.caption),
        const SizedBox(height: 12),
        if (_loadError != null)
          Text(_loadError!, style: AppText.body.copyWith(color: AppColors.error))
        else if (_menu == null)
          const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator()))
        else if (lines.isEmpty)
          const Padding(padding: EdgeInsets.all(16), child: Text('Every item is already matched.'))
        else
          Flexible(
            child: ListView(shrinkWrap: true, children: [
              for (final l in lines)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text('${numQty(l.quantity)} × ${l.name}', style: AppText.body.copyWith(fontWeight: FontWeight.w700)),
                  subtitle: Text(_chosen[l.id] != null ? '→ ${_chosen[l.id]!.name} · ${inr(_chosen[l.id]!.price)}' : 'Tap to choose a menu item',
                      style: AppText.caption.copyWith(color: _chosen[l.id] != null ? AppColors.successDark : AppColors.warningDark, fontWeight: FontWeight.w700)),
                  trailing: const Icon(Icons.chevron_right_rounded),
                  onTap: () => _pick(l),
                ),
            ]),
          ),
        const SizedBox(height: 12),
        GradientButton(label: _saving ? 'Saving…' : 'Save', onPressed: _chosen.isEmpty || _saving ? null : _save),
      ]),
    );
  }
}

class _MenuPicker extends StatefulWidget {
  final List<MenuItem> menu;
  final String title;
  const _MenuPicker({required this.menu, required this.title});
  @override
  State<_MenuPicker> createState() => _MenuPickerState();
}

class _MenuPickerState extends State<_MenuPicker> {
  final _q = TextEditingController();
  late List<MenuItem> _rows = widget.menu;

  @override
  void dispose() {
    _q.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final h = MediaQuery.sizeOf(context).height * 0.7;
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 0, 16, 12 + MediaQuery.viewInsetsOf(context).bottom),
      child: SizedBox(
        height: h,
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('Choose for "${widget.title}"', style: AppText.h3, maxLines: 2, overflow: TextOverflow.ellipsis),
          const SizedBox(height: 10),
          MobileSearchBar(
            controller: _q,
            hint: 'Search your menu',
            onChanged: (v) {
              final t = v.trim().toLowerCase();
              setState(() => _rows = t.isEmpty ? widget.menu : widget.menu.where((m) => m.name.toLowerCase().contains(t)).toList());
            },
          ),
          const SizedBox(height: 8),
          Expanded(
            child: ListView.builder(
              itemCount: _rows.length,
              itemBuilder: (_, i) => ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(_rows[i].name, style: AppText.body.copyWith(fontWeight: FontWeight.w600)),
                trailing: Text(inr(_rows[i].price), style: AppText.title.copyWith(fontSize: 14)),
                onTap: () => Navigator.of(context).pop(_rows[i]),
              ),
            ),
          ),
        ]),
      ),
    );
  }
}

// ── Create bill ─────────────────────────────────────────────────────────────────────────────
class _BillSheet extends ConsumerStatefulWidget {
  final OnlineOrder order;
  const _BillSheet({required this.order});
  @override
  ConsumerState<_BillSheet> createState() => _BillSheetState();
}

class _BillSheetState extends ConsumerState<_BillSheet> {
  OnlineBillPreview? _preview;
  String? _error;
  String _method = 'cash';
  bool _saving = false;
  ({String billNo, double total})? _done;
  bool _directBill = false;
  String _printNote = '';
  bool _printing = false;

  Future<void> _printBill(OnlinePrinter printer, String billNo, {bool auto = false}) async {
    if (mounted) {
      setState(() {
        _printing = true;
        _printNote = 'Printing the bill…';
      });
    }
    final note = await printer.bill(widget.order, billNo, auto: auto);
    if (mounted) {
      setState(() {
        _printing = false;
        _printNote = note;
      });
    }
  }

  @override
  void initState() {
    super.initState();
    Future.microtask(() async {
      try {
        final p = await ref.read(onlineOrdersRepoProvider).billPreview(widget.order.id);
        if (mounted) setState(() => _preview = p);
      } catch (e) {
        if (mounted) setState(() => _error = errorMessage(e));
      }
    });
  }

  Future<void> _create() async {
    setState(() {
      _saving = true;
      _error = null;
    });
    // Taken now: the bill still prints if this sheet is closed straight away.
    final printer = ref.read(onlinePrinterProvider);
    try {
      final r = await ref.read(onlineOrdersRepoProvider).settle(widget.order.id, _method);
      if (mounted) setState(() => _done = r);
      if (r.billNo.isEmpty) return;
      final choice = await printer.billChoice(widget.order);
      if (mounted) setState(() => _directBill = choice.direct);
      if (choice.auto) await _printBill(printer, r.billNo, auto: true);
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = errorMessage(e);
          _saving = false;
        });
      }
    }
  }

  Widget _row(String label, String value, {bool bold = false}) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 3),
        child: Row(children: [
          Expanded(child: Text(label, style: bold ? AppText.title : AppText.body)),
          Text(value, style: bold ? AppText.title.copyWith(fontSize: 18) : AppText.body.copyWith(fontWeight: FontWeight.w700)),
        ]),
      );

  @override
  Widget build(BuildContext context) {
    final o = widget.order;
    final p = _preview;
    if (_done != null) {
      return Padding(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          const Icon(Icons.check_circle_rounded, size: 56, color: AppColors.success),
          const SizedBox(height: 8),
          Text('Bill created', style: AppText.h3),
          const SizedBox(height: 4),
          Text('${_done!.billNo.isEmpty ? o.orderNo : 'Bill ${_done!.billNo}'} · ${inr(_done!.total)}', style: AppText.body),
          const SizedBox(height: 4),
          Text(_printNote.isNotEmpty ? _printNote : 'You can print it from the Billing register.',
              style: AppText.caption, textAlign: TextAlign.center),
          if (_directBill) ...[
            const SizedBox(height: 8),
            OutlinedButton.icon(
              onPressed: _printing ? null : () => _printBill(ref.read(onlinePrinterProvider), _done!.billNo),
              icon: const Icon(Icons.print_rounded, size: 18),
              label: const Text('Print bill'),
            ),
          ],
          const SizedBox(height: 16),
          GradientButton(label: 'Done', onPressed: () => Navigator.of(context).pop(true)),
        ]),
      );
    }
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [SourcePill(o.source), const SizedBox(width: 8), Expanded(child: Text('Create bill · ${o.orderNo}', style: AppText.h3))]),
        const SizedBox(height: 12),
        if (p == null && _error == null)
          const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator()))
        else if (p != null) ...[
          _row('Items', inr(p.subtotal)),
          if (p.showTax) _row('Tax', inr(p.tax)),
          if (p.roundOff != 0) _row('Round off', inr(p.roundOff)),
          const Divider(),
          _row('Total', inr(p.total), bold: true),
          if (p.taxByPlatform) Padding(padding: const EdgeInsets.only(top: 6), child: Text('${o.source} pays the tax on this order, so none is added.', style: AppText.caption)),
          const SizedBox(height: 12),
          if (p.paymentMode == 'prepaid')
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(color: AppColors.infoSoft, borderRadius: BorderRadius.circular(12)),
              child: Text('Already paid on ${o.source}. It is recorded as money received from ${o.source}.', style: AppText.body.copyWith(color: AppColors.info, fontWeight: FontWeight.w600)),
            )
          else ...[
            Text('How was it paid?', style: AppText.caption.copyWith(fontWeight: FontWeight.w800)),
            const SizedBox(height: 6),
            Wrap(spacing: 8, children: [
              for (final m in const [('cash', 'Cash'), ('upi', 'UPI'), ('card', 'Card')])
                ChoiceChip(
                  label: Text(m.$2),
                  selected: _method == m.$1,
                  onSelected: _saving ? null : (_) => setState(() => _method = m.$1),
                  selectedColor: AppColors.primarySoft,
                ),
            ]),
          ],
        ],
        if (_error != null) Padding(padding: const EdgeInsets.only(top: 10), child: Text(_error!, style: AppText.body.copyWith(color: AppColors.error, fontWeight: FontWeight.w700))),
        const SizedBox(height: 14),
        GradientButton(
          label: _saving ? 'Creating…' : (p == null ? 'Create bill' : 'Create bill · ${inr(p.total)}'),
          icon: Icons.receipt_long_rounded,
          onPressed: p == null || _saving || p.unmatchedItems > 0 ? null : _create,
        ),
        if (p != null && p.unmatchedItems > 0)
          Padding(padding: const EdgeInsets.only(top: 8), child: Text('Match every item to your menu first.', style: AppText.caption.copyWith(color: AppColors.warningDark, fontWeight: FontWeight.w700))),
      ]),
    );
  }
}
