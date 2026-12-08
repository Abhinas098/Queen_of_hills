import 'dart:async';
import 'dart:math';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../features/auth/auth_state.dart';
import '../config/server_endpoint.dart';
import '../network/api_client.dart';
import '../network/api_exception.dart';
import 'agent/agent_blocks.dart';
import 'agent/print_agent_api.dart';
import 'agent/print_plan.dart';
import 'notice_slip.dart';
import 'receipt_template.dart';

/// Message of a [PrintResult] that means "no counter printer takes this". It is not an error: the
/// receipt screen opens normally so the person can use the phone's print screen.
const noPrinterSet = '__no_printer_set__';

/// Outcome of a print attempt. [ok] means the counter reported it printed (or it is set not to print).
/// [maybePrinted] means we cannot tell yet whether it reached paper.
class PrintResult {
  final bool ok;
  final String message;
  final bool maybePrinted;
  /// Said instead of the usual "sent" line, e.g. a station set to "Do not print".
  final String note;
  /// The parts that still need paper (shown on the phone). Empty = the whole document, or nothing.
  final List<Map<String, dynamic>> rest;
  const PrintResult(this.ok, this.message, {this.maybePrinted = false, this.note = '', this.rest = const []});
}

/// Cancel / transfer slips: [rest] are the ones to print from the phone, [message] says why.
class SlipResult {
  final List<NoticeSlip> rest;
  final String message;
  const SlipResult({this.rest = const [], this.message = ''});
}

/// One job of an attempt, remembered until it is known to be printed.
class _Sent {
  final String requestId;
  String jobId = '';
  String status = '';
  String error = '';
  _Sent(this.requestId);

  bool get waiting => status == 'queued' || status == 'claimed';

  void apply(AgentJob job) {
    jobId = job.id;
    status = job.status;
    error = job.error;
  }
}

typedef _Job = ({String use, String printerId, String title, FutureOr<List<Block>> Function() blocks});

/// Printing from the phone, through the Softynex Print Agent — the same way the website prints.
///
/// With `Tenant.printAgentEnabled`, a bill or KOT goes to the printers of this phone's counter (chosen on
/// the web under Print Stations), a KOT split by kitchen station. Otherwise, or when the counter cannot
/// take it, [print] says so and the receipt screen offers the phone's own print screen and Download.
///
/// A failed print NEVER blocks the order, bill or KOT: callers show the message and open the receipt.
class PrintService {
  final Map<String, dynamic> _printConfig;
  final PrintAgentApi? _api;
  final String _tenantId;
  final Duration pollEvery;
  final Duration maxWait;
  PrintService(this._printConfig,
      {PrintAgentApi? api,
      String tenantId = '',
      this.pollEvery = const Duration(seconds: 1),
      this.maxWait = const Duration(seconds: 12)})
      : _api = api,
        _tenantId = tenantId;

  /// Jobs of a document that did not finish, kept with the document itself: Retry hands the same map
  /// back, so what already printed is not sent again. A new print of the same bill is a new map.
  static final _attempts = Expando<Map<String, _Sent>>();

  bool get agentEnabled => _api != null && _printConfig['printAgentEnabled'] == true;

  static const _noCounter =
      'No counter computer is connected to the Print Agent. Connect one on the website under Print Stations.';

  String get _choiceKey => 'serveops.printCounter.$_tenantId';

  Future<String> chosenCounter() async => (await SharedPreferences.getInstance()).getString(_choiceKey) ?? '';

  Future<void> chooseCounter(String id) async => (await SharedPreferences.getInstance()).setString(_choiceKey, id);

  Future<PrintOverview> overview() => _api!.overview();

  Future<({PrintCounter? counter, PrintOverview overview, String problem})> _target() async {
    const none = PrintOverview();
    if (!agentEnabled) return (counter: null, overview: none, problem: noPrinterSet);
    final PrintOverview seen;
    try {
      seen = await overview();
    } catch (e) {
      return (counter: null, overview: none, problem: errorMessage(e));
    }
    if (seen.paired.isEmpty) return (counter: null, overview: seen, problem: noPrinterSet);
    final counter = seen.counterFor(await chosenCounter());
    if (counter == null) {
      return (counter: null, overview: seen, problem: 'Choose the counter this phone prints to in Settings.');
    }
    if (!counter.online) {
      return (
        counter: null,
        overview: seen,
        problem: 'Counter "${counter.name}" is offline. Check the Print Agent on that computer.'
      );
    }
    return (counter: counter, overview: seen, problem: '');
  }

  /// Sends one receipt (bill, estimate, paid receipt or KOT) to the counter's printer(s).
  Future<PrintResult> print(Map<String, dynamic> config) async {
    final t = await _target();
    final counter = t.counter;
    // With the switch on, say why it is not going to the counter: on a phone the print screen
    // alone rarely reaches a receipt printer, so a silent fallback looks like "printing is broken".
    if (counter == null) return PrintResult(false, t.problem, note: agentEnabled && t.problem == noPrinterSet ? _noCounter : '');
    final plan = planReceipt(config, counter, t.overview.stations);
    final missing = plan.unrouted.isEmpty
        ? ''
        : 'Counter "${counter.name}" has no printer set for ${plan.unrouted.join(', ')}. '
            'Set it on the website under Print Stations.';
    if (plan.jobs.isEmpty && plan.skipped.isEmpty) return PrintResult(false, noPrinterSet, note: missing);
    final skipped = plan.skipped.isEmpty ? '' : 'Not printed (set to "Do not print"): ${plan.skipped.join(', ')}';
    final note = [skipped, missing].where((s) => s.isNotEmpty).join('\n');
    if (plan.jobs.isEmpty) return PrintResult(true, skipped, note: note, rest: plan.leftover);

    final attempt = _attempts[config] ??= <String, _Sent>{};
    final outcome = await _send(counter, [
      for (final j in plan.jobs)
        (
          use: j.use,
          printerId: j.printerId,
          title: j.title,
          blocks: () => _blocksFor(j.config),
        )
    ], attempt);
    if (outcome.unsent.isEmpty) {
      _attempts[config] = null;
      return PrintResult(true, '', note: note, rest: plan.leftover);
    }
    return PrintResult(false, outcome.message,
        maybePrinted: outcome.maybePrinted,
        rest: [for (final i in outcome.unsent) plan.jobs[i].config, ...plan.leftover]);
  }

  /// An online order's ticket or bill, to the printers chosen for its restaurant ID. Sent even when the
  /// counter looks offline, so the answer says what happened. With a [requestKey] (automatic prints) the
  /// server queues it only once, whichever device asks.
  Future<PrintResult> printOnline(Map<String, dynamic> config, PrintOverview seen, OnlineRule rule,
      {String requestKey = ''}) async {
    PrintCounter? counter;
    for (final c in seen.paired) {
      if (c.id == rule.counter) counter = c;
    }
    counter ??= seen.counterFor(await chosenCounter());
    if (counter == null) {
      return PrintResult(false,
          seen.paired.isEmpty ? noPrinterSet : 'Choose the counter this phone prints to in Settings.');
    }
    final plan = planOnline(config, counter, rule, seen.stations);
    if (plan.jobs.isEmpty) {
      return plan.leftover.isEmpty ? const PrintResult(true, '') : const PrintResult(false, noPrinterSet);
    }
    final attempt = <String, _Sent>{
      if (requestKey.isNotEmpty)
        for (var i = 0; i < plan.jobs.length; i++)
          '${plan.jobs[i].printerId}|${plan.jobs[i].use}|$i': _Sent('$requestKey-$i'),
    };
    final outcome = await _send(counter, [
      for (final j in plan.jobs) (use: j.use, printerId: j.printerId, title: j.title, blocks: () => _blocksFor(j.config))
    ], attempt);
    return PrintResult(outcome.unsent.isEmpty, outcome.message,
        maybePrinted: outcome.maybePrinted, rest: plan.leftover);
  }

  /// The receipt's blocks, with a Small or Large logo redrawn to that size.
  Future<List<Block>> _blocksFor(Map<String, dynamic> config) =>
      fitLogos(receiptBlocks(config, restaurant: _printConfig, serverUrl: ServerEndpoint.current));

  /// A cancel or transfer slip goes where the item's own kitchen ticket went.
  Future<SlipResult> printSlips(List<NoticeSlip> slips) async {
    if (slips.isEmpty) return const SlipResult();
    final t = await _target();
    final counter = t.counter;
    if (counter == null) return SlipResult(rest: slips, message: t.problem == noPrinterSet ? '' : t.problem);
    final taken = <NoticeSlip>[], jobs = <_Job>[], rest = <NoticeSlip>[];
    for (final slip in slips) {
      final target = kitchenTarget(counter, slip.stationId);
      if (target.off) continue;
      final printer = target.printer;
      if (printer == null) {
        rest.add(slip);
        continue;
      }
      taken.add(slip);
      jobs.add((
        use: 'slip',
        printerId: printer.id,
        title: '${slip.stamp == 'ITEM CANCELLED' ? 'Cancel' : 'Transfer'} slip · ${slip.itemName}',
        blocks: () => slipBlocks(slip, restaurantName: '${_printConfig['name'] ?? ''}'),
      ));
    }
    if (jobs.isEmpty) return SlipResult(rest: rest);
    final outcome = await _send(counter, jobs, <String, _Sent>{});
    // One that may still print is only reported: printing it from the phone too could double it.
    if (!outcome.maybePrinted) rest.addAll([for (final i in outcome.unsent) taken[i]]);
    return SlipResult(rest: rest, message: outcome.message);
  }

  /// Settings > "Test print".
  Future<PrintResult> testPrinter(PrintCounter counter, AgentPrinter printer) async {
    try {
      final sent = _Sent('')..apply(await _api!.test(counter.id, printer.id));
      await _follow([sent]);
      if (sent.status == 'sent') return PrintResult(true, 'Test printed on ${printer.label}.');
      return PrintResult(false, _why(sent, counter), maybePrinted: sent.waiting || sent.status == 'unknown');
    } catch (e) {
      return PrintResult(false, errorMessage(e));
    }
  }

  Future<({List<int> unsent, String message, bool maybePrinted})> _send(
      PrintCounter counter, List<_Job> jobs, Map<String, _Sent> attempt) async {
    final sent = [
      for (var i = 0; i < jobs.length; i++) attempt['${jobs[i].printerId}|${jobs[i].use}|$i'] ??= _Sent(_newRequestId())
    ];
    List<int> unprinted() => [for (var i = 0; i < sent.length; i++) if (sent[i].status != 'sent') i];
    try {
      final create = <int>[];
      for (final i in unprinted()) {
        // "Not sure if it printed": the person asked again, so the copy is marked REPRINT.
        if (sent[i].status == 'unknown' && sent[i].jobId.isNotEmpty) {
          sent[i].apply(await _api!.retry(sent[i].jobId));
        } else {
          create.add(i);
        }
      }
      if (create.isNotEmpty) {
        final drawn = <int, List<Block>>{for (final i in create) i: await jobs[i].blocks()};
        final made = await _api!.createJobs(counter.id, [
          for (final i in create)
            {
              'use': jobs[i].use,
              'printerId': jobs[i].printerId,
              'title': jobs[i].title,
              'blocks': drawn[i],
              'requestId': sent[i].requestId,
            }
        ]);
        for (var k = 0; k < create.length && k < made.length; k++) {
          sent[create[k]].apply(made[k]);
        }
      }
    } catch (e) {
      // No answer from the server: it may have the job. The same requestId makes Retry safe.
      return (unsent: unprinted(), message: errorMessage(e), maybePrinted: e is ApiException && e.statusCode == null);
    }
    await _follow(sent);
    final left = unprinted();
    if (left.isEmpty) return (unsent: left, message: '', maybePrinted: false);
    final first = sent[left.first];
    return (
      unsent: left,
      message: _why(first, counter),
      maybePrinted: left.any((i) => sent[i].waiting || sent[i].status == 'unknown'),
    );
  }

  /// Asks until every job has an answer, or [maxWait] has passed.
  Future<void> _follow(List<_Sent> sent) async {
    final clock = Stopwatch()..start();
    var wait = pollEvery ~/ 2;
    while (sent.any((s) => s.waiting) && clock.elapsed < maxWait) {
      await Future<void>.delayed(wait);
      wait = pollEvery;
      try {
        final now = {for (final j in await _api!.status([for (final s in sent) if (s.waiting) s.jobId])) j.id: j};
        for (final s in sent) {
          final job = now[s.jobId];
          if (job != null) s.apply(job);
        }
      } catch (_) {
        // A missed check is not a failed print; ask again.
      }
    }
  }

  String _why(_Sent s, PrintCounter counter) {
    if (s.waiting) {
      return 'Counter "${counter.name}" has not printed it yet. Check the printer. Retry will not print it twice.';
    }
    if (s.error.isNotEmpty) return s.error;
    return 'The printer did not take it.';
  }

  static final _random = Random.secure();
  static String _newRequestId() =>
      [for (var i = 0; i < 16; i++) _random.nextInt(256).toRadixString(16).padLeft(2, '0')].join();
}

final printServiceProvider = Provider<PrintService>((ref) {
  final cfg = ref.watch(currentUserProvider.select((u) => u?.printConfig)) ?? const <String, dynamic>{};
  final tenantId = ref.watch(currentUserProvider.select((u) => u?.tenantId)) ?? '';
  return PrintService(cfg, api: PrintAgentApi(ref.watch(apiClientProvider)), tenantId: tenantId);
});
