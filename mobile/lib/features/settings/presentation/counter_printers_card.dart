import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/auth/permissions.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/print/agent/print_plan.dart';
import '../../../core/print/print_service.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../shared/widgets/fields.dart';
import '../../auth/auth_state.dart';

/// Settings: the printers of the Print Agent counters. Shown only when the company has the Print Agent
/// switched on. Counters and "what each printer prints" are set up on the website (Print Stations); here
/// the phone sees them, picks the counter it prints to, and sends a test print.
class CounterPrintersCard extends ConsumerStatefulWidget {
  const CounterPrintersCard({super.key});

  @override
  ConsumerState<CounterPrintersCard> createState() => _CounterPrintersCardState();
}

class _CounterPrintersCardState extends ConsumerState<CounterPrintersCard> {
  PrintOverview? _overview;
  String _chosen = '';
  String? _error;
  bool _loading = false;
  String _testing = '';

  @override
  void initState() {
    super.initState();
    Future.microtask(_load);
  }

  Future<void> _load() async {
    if (!mounted || _loading) return;
    final svc = ref.read(printServiceProvider);
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final overview = await svc.overview();
      final chosen = await svc.chosenCounter();
      if (mounted) {
        setState(() {
          _overview = overview;
          _chosen = chosen;
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = errorMessage(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _choose(String id) async {
    await ref.read(printServiceProvider).chooseCounter(id);
    if (mounted) setState(() => _chosen = id);
  }

  Future<void> _test(PrintCounter counter, AgentPrinter printer) async {
    setState(() => _testing = printer.id);
    final r = await ref.read(printServiceProvider).testPrinter(counter, printer);
    if (!mounted) return;
    setState(() => _testing = '');
    showAppSnack(context, r.message, error: !r.ok);
  }

  /// What the website told this printer to print.
  String _uses(PrintCounter c, AgentPrinter p) => [
        if (c.receipt == p.id) 'Bills',
        if (c.kot == p.id) 'KOT (other items)',
        for (final e in c.stations.entries)
          if (e.value == p.id) 'KOT: ${_overview?.stations[e.key] ?? 'station'}',
      ].join(', ');

  @override
  Widget build(BuildContext context) {
    // The server lets the same people test as manage Print Stations.
    final canTest = ref.watch(currentUserProvider)?.can(Permits.menuManagement) ?? false;
    final overview = _overview;
    final paired = overview?.paired ?? const <PrintCounter>[];
    final mine = overview?.counterFor(_chosen);
    return Card(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        ListTile(
          leading: const Icon(Icons.print_rounded, color: AppColors.primaryDeep),
          title: const Text('Counter printers'),
          subtitle: const Text(
              'Bills and KOTs print on the printers of the counter computer. Set them up on the website under '
              'Restaurant Management → Print Stations.',
              style: AppText.caption),
          trailing: IconButton(
            tooltip: tr('Refresh printers'),
            onPressed: _loading ? null : _load,
            icon: const Icon(Icons.refresh_rounded),
          ),
        ),
        if (_loading) const LinearProgressIndicator(minHeight: 2),
        if (_error != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
            child: Text(_error!, style: AppText.caption.copyWith(color: AppColors.errorDark)),
          ),
        if (overview != null && paired.isEmpty)
          const Padding(
            padding: EdgeInsets.fromLTRB(16, 0, 16, 14),
            child: Text('No counter is connected yet. Until then the phone print screen opens.', style: AppText.caption),
          ),
        if (paired.length > 1)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text('This phone prints to', style: AppText.caption.copyWith(fontWeight: FontWeight.w700)),
              const SizedBox(height: 6),
              Wrap(spacing: 8, runSpacing: 4, children: [
                for (final c in paired)
                  ChoiceChip(label: Text(c.name), selected: mine?.id == c.id, onSelected: (_) => _choose(c.id)),
              ]),
              if (mine == null)
                Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Text('Choose a counter, or the phone print screen opens.',
                      style: AppText.caption.copyWith(color: AppColors.warningDark)),
                ),
            ]),
          ),
        for (final c in paired) ...[
          const Divider(height: 1),
          ListTile(
            dense: true,
            title: Text(c.name, style: const TextStyle(fontWeight: FontWeight.w700)),
            trailing: Text(c.online ? 'Online' : 'Offline',
                style: AppText.caption.copyWith(
                    fontWeight: FontWeight.w800, color: c.online ? AppColors.successDark : AppColors.errorDark)),
          ),
          if (c.printers.isEmpty)
            const Padding(
              padding: EdgeInsets.fromLTRB(16, 0, 16, 12),
              child: Text('No printers yet. Add them in the Print Agent app on the counter.', style: AppText.caption),
            ),
          for (final p in c.printers)
            ListTile(
              dense: true,
              title: Text(p.label),
              subtitle: Text(
                  [
                    [p.connection, p.target].where((s) => s.isNotEmpty).join(' · '),
                    _uses(c, p).isEmpty ? 'Nothing set to print here' : _uses(c, p),
                  ].where((s) => s.isNotEmpty).join('\n'),
                  style: AppText.caption),
              trailing: canTest
                  ? TextButton(
                      onPressed: c.online && _testing.isEmpty ? () => _test(c, p) : null,
                      child: Text(_testing == p.id ? 'Printing…' : 'Test print'),
                    )
                  : null,
            ),
        ],
      ]),
    );
  }
}
