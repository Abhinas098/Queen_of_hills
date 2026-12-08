import 'package:serveops_restaurant/core/config/server_endpoint.dart';
import 'package:dio/dio.dart';
import '../i18n/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:printing/printing.dart';
import '../../features/auth/auth_state.dart';
import '../../shared/widgets/fields.dart';
import '../theme/app_colors.dart';
import '../theme/app_text.dart';
import 'notice_slip.dart';
import 'print_service.dart';
import 'receipt_builder.dart';
import 'receipt_pdf.dart';
import 'receipt_pdf_a4.dart';
import '../../shared/widgets/app_sheet.dart';

/// Re-sends the receipt to the shop printer. Returns null on success or a short failure message.
typedef SendToPrinter = Future<String?> Function();

/// The no-printer fallback: a bottom sheet that shows the receipt on screen and lets staff
/// **Download** it (PDF), **Print** it (system print dialog — any printer / Save as PDF) or, when
/// the shop printer is configured, **Retry printer**. Always reachable, never blocks the order.
///
/// [failureMessage] is shown as a banner when the sheet opened because a print attempt failed.
Future<void> showReceiptPreview(
  BuildContext context,
  Map<String, dynamic> config, {
  Map<String, dynamic> restaurant = const {},
  String? failureMessage,
  SendToPrinter? sendToPrinter,
  bool startA4 = false,
  VoidCallback? onPrinted,
  bool printerFirst = false,
  /// More receipts shown, printed and downloaded together with [config] (split bills, KOTs).
  List<Map<String, dynamic>> also = const [],
}) {
  return showAppSheet<void>(
    context: context,
    showDragHandle: true,
    builder: (_) => _ReceiptSheet(
      config: config,
      restaurant: restaurant,
      failureMessage: failureMessage,
      sendToPrinter: sendToPrinter,
      startA4: startA4,
      onPrinted: onPrinted,
      printerFirst: printerFirst,
      also: also,
    ),
  );
}

/// Logo / review-QR bytes for an A4 bill. Server paths ("/uploads/…") are made absolute.
Future<Uint8List?> loadReceiptImage(BuildContext context, String url) async {
  if (url.startsWith('data:')) return Uri.parse(url).data?.contentAsBytes();
  var full = url;
  if (url.startsWith('/')) {
    full = '${ServerEndpoint.current}$url';
  }
  // A plain client: no auth token goes to whatever host the image is on.
  final res = await Dio(BaseOptions(
          connectTimeout: const Duration(seconds: 5), receiveTimeout: const Duration(seconds: 8)))
      .get<List<int>>(full, options: Options(responseType: ResponseType.bytes));
  return res.data == null ? null : Uint8List.fromList(res.data!);
}

/// Web Split Bill "Print as: A4" — every bill in one PDF, one system print dialog
/// (web printA4ReceiptsInBrowser). Throws when the device cannot open a print dialog.
Future<void> printA4Receipts(BuildContext context, List<Map<String, dynamic>> configs,
    {Map<String, dynamic> restaurant = const {}, String name = 'Split Bills'}) async {
  final bytes = await buildA4ReceiptsPdf(configs,
      restaurant: restaurant, loadImage: (u) => loadReceiptImage(context, u));
  await Printing.layoutPdf(name: name, onLayout: (_) async => bytes);
}

class _ReceiptSheet extends StatefulWidget {
  final Map<String, dynamic> config;
  final Map<String, dynamic> restaurant;
  final String? failureMessage;
  final SendToPrinter? sendToPrinter;
  final bool startA4;
  /// Fired after Print / Download / a successful printer retry (web: markTransactionFinalPrinted).
  final VoidCallback? onPrinted;
  /// Web BillReceiptDialog (Print Final Bill / White / NC): the sheet is the print step itself, so in
  /// Thermal mode its main **Print** button goes to the counter's printer ([sendToPrinter], the Print
  /// Agent); A4 uses the system print dialog (web: browser print). Off = the no-printer fallback.
  final bool printerFirst;
  final List<Map<String, dynamic>> also;
  const _ReceiptSheet(
      {required this.config,
      required this.restaurant,
      this.failureMessage,
      this.sendToPrinter,
      this.startA4 = false,
      this.onPrinted,
      this.printerFirst = false,
      this.also = const []});

  @override
  State<_ReceiptSheet> createState() => _ReceiptSheetState();
}

class _ReceiptSheetState extends State<_ReceiptSheet> {
  late final List<Map<String, dynamic>> _all = [widget.config, ...widget.also];
  bool get _many => _all.length > 1;
  late final List<String> _texts = [for (final c in _all) receiptToText(c, restaurant: widget.restaurant)];
  String get _text => _texts.join('\n\n');
  String? _failure;
  bool _sent = false;
  bool _retrying = false;
  bool _busy = false;
  late bool _a4 = widget.startA4;
  bool _twoCopies = false; // web "Print 2 copies" (every bill type, not offered for KOTs)

  bool get _isKot {
    final t = (widget.config['receiptType'] ?? '').toString();
    return t == 'kot' || t == 'latest-kot';
  }

  @override
  void initState() {
    super.initState();
    _failure = widget.failureMessage;
  }

  /// Web "Print as: Thermal | A4" — same receipt config, two layouts.
  Future<Uint8List> _pdf() {
    final copies = _twoCopies ? 2 : 1;
    if (!_a4) {
      return buildReceiptsPdf(_all, restaurant: widget.restaurant, copies: copies, loadImage: _loadImage);
    }
    if (!_many) {
      return buildA4ReceiptPdf(widget.config,
          restaurant: widget.restaurant, copies: copies, loadImage: _loadImage);
    }
    return buildA4ReceiptsPdf([for (var i = 0; i < copies; i++) ..._all],
        restaurant: widget.restaurant, loadImage: _loadImage);
  }
  Future<Uint8List?> _loadImage(String url) => loadReceiptImage(context, url);

  String get _fileName {
    final name = _a4 ? receiptFileNameA4(widget.config) : receiptFileName(widget.config);
    return _many ? '${_all.length}-receipts_$name' : name;
  }

  /// Runs a PDF action; a failure (no print service on this device, share cancelled by the OS…)
  /// is reported in a snack instead of crashing the sheet.
  Future<void> _run(Future<void> Function() action, String errorPrefix) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await action();
    } catch (_) {
      if (mounted) showAppSnack(context, '$errorPrefix on this device. Use Copy instead.', error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _download() => _run(() async {
        final bytes = await _pdf();
        await Printing.sharePdf(bytes: bytes, filename: _fileName);
        widget.onPrinted?.call();
      }, 'Could not save the PDF');

  Future<void> _print() => _run(() async {
        final bytes = await _pdf();
        await Printing.layoutPdf(name: _fileName, onLayout: (_) async => bytes);
        widget.onPrinted?.call();
      }, 'Could not open the print dialog');

  Future<void> _retry() async {
    final send = widget.sendToPrinter;
    if (send == null || _retrying) return;
    setState(() => _retrying = true);
    var failed = await send();
    // No counter printer for this is not an error: open the phone's own print screen.
    if (failed == noPrinterSet) {
      if (mounted) setState(() => _retrying = false);
      await _print();
      return;
    }
    // Thermal "Print 2 copies": a second independent job = a second physical copy.
    if (failed == null && _twoCopies && !_isKot) failed = await send();
    if (!mounted) return;
    setState(() {
      _retrying = false;
      _sent = failed == null;
      _failure = failed;
    });
    if (failed == null) widget.onPrinted?.call();
  }

  /// The Print Logo picture for the on-screen paper (loaded once; null = none).
  late final Future<Uint8List?> _logoBytes = () async {
    final url = thermalLogoUrl(widget.restaurant);
    if (url.isEmpty) return null;
    try {
      return await loadReceiptImage(context, url);
    } catch (_) {
      return null;
    }
  }();

  Widget _logo() => FutureBuilder<Uint8List?>(
        future: _logoBytes,
        builder: (_, snap) => snap.data == null
            ? const SizedBox.shrink()
            : Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: Image.memory(snap.data!,
                    key: const Key('receipt-logo'),
                    height: 64,
                    width: 160,
                    fit: BoxFit.contain,
                    errorBuilder: (_, _, _) => const SizedBox.shrink()),
              ),
      );

  /// One slip of thermal paper. 42-column layout: scaled down on a narrow phone instead of wrapping,
  /// which would break the column alignment.
  Widget _paper(String text) => Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 380),
          child: Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 18),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(6),
              boxShadow: const [BoxShadow(color: Color(0x22000000), blurRadius: 12, offset: Offset(0, 4))],
            ),
            child: Column(children: [
              _logo(),
              FittedBox(
                fit: BoxFit.scaleDown,
                alignment: Alignment.topLeft,
                child: Text.untranslated(text,
                    softWrap: false,
                    style: const TextStyle(
                        fontFamily: 'monospace', fontSize: 12.5, height: 1.4, fontWeight: FontWeight.w700, color: AppColors.ink)),
              ),
            ]),
          ),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final title = _many ? '${receiptTitle(widget.config)} × ${_all.length}' : receiptTitle(widget.config);
    final showBanner = _sent || _failure != null;
    // Fixed-height sheet (92 % of the usable screen) so the receipt scrolls and the Print /
    // Download bar stays pinned at the bottom on every phone size.
    final height = (MediaQuery.sizeOf(context).height - MediaQuery.paddingOf(context).top) * 0.92;
    return SizedBox(
      height: height,
      child: Builder(builder: (ctx) => Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 8, 4),
          child: Row(children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(title, style: AppText.h3, maxLines: 1, overflow: TextOverflow.ellipsis),
                const Text('Receipt preview', style: AppText.caption),
              ]),
            ),
            // Thermal only: straight to the counter's printer (the Print Agent).
            if (widget.sendToPrinter != null && !_a4)
              IconButton(
                tooltip: tr('Send to thermal printer'),
                onPressed: _retrying ? null : _retry,
                icon: _retrying
                    ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                    : const Icon(Icons.local_printshop_rounded),
              ),
            IconButton(
              tooltip: tr('Copy'),
              icon: const Icon(Icons.copy_rounded),
              onPressed: () async {
                await Clipboard.setData(ClipboardData(text: _text));
                if (ctx.mounted) showAppSnack(ctx, 'Copied');
              },
            ),
            IconButton(
                tooltip: tr('Close'),
                icon: const Icon(Icons.close_rounded),
                onPressed: () => Navigator.of(ctx).pop()),
          ]),
        ),
        if (showBanner)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 4),
            child: _Banner(
              ok: _sent,
              message: _sent
                  ? 'Sent to the printer.'
                  : 'Printing did not finish — $_failure\nYou can still download or print this from here.',
              onRetry: widget.sendToPrinter == null || _sent ? null : _retry,
              retrying: _retrying,
            ),
          ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 2, 16, 6),
          // Wrap, not Row: Thermal | A4 + "2 copies" does not fit one line on a 320 px phone.
          child: Wrap(spacing: 10, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
            SegmentedButton<bool>(
              showSelectedIcon: false,
              style: const ButtonStyle(visualDensity: VisualDensity.compact),
              segments: const [
                ButtonSegment(value: false, label: Text('Thermal')),
                ButtonSegment(value: true, label: Text('A4')),
              ],
              selected: {_a4},
              onSelectionChanged: (v) => setState(() => _a4 = v.first),
            ),
            if (!_isKot)
              FilterChip(
                label: const Text('2 copies'),
                selected: _twoCopies,
                visualDensity: VisualDensity.compact,
                onSelected: (v) => setState(() => _twoCopies = v),
              ),
          ]),
        ),
        Expanded(
          child: _a4
              ? Container(
                  color: AppColors.canvasDeep,
                  child: PdfPreview(
                    key: ValueKey('a4-${widget.config.hashCode}-${_all.length}'),
                    build: (_) => _pdf(),
                    useActions: false,
                    canChangePageFormat: false,
                    canChangeOrientation: false,
                    canDebug: false,
                    pdfFileName: _fileName,
                    loadingWidget: const CircularProgressIndicator(),
                  ),
                )
              : Container(
                  width: double.infinity,
                  color: AppColors.canvasDeep,
                  child: SingleChildScrollView(
                    padding: const EdgeInsets.all(16),
                    child: Column(children: [
                      for (var i = 0; i < _texts.length; i++) ...[
                        if (_many)
                          Padding(
                            padding: EdgeInsets.only(top: i == 0 ? 0 : 16, bottom: 6),
                            child: Text('${i + 1} of ${_texts.length}',
                                style: AppText.caption.copyWith(fontWeight: FontWeight.w800)),
                          ),
                        _paper(_texts[i]),
                      ],
                    ]),
                  ),
                ),
        ),
        Container(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
          decoration: const BoxDecoration(
              color: Colors.white, border: Border(top: BorderSide(color: AppColors.line))),
          child: SafeArea(
            top: false,
            child: Row(children: [
              Expanded(
                child: OutlinedButton.icon(
                  // After a counter failure the banner keeps "Retry printer"; Print is then the phone's
                  // own print screen, as the banner says.
                  onPressed: _busy || _retrying
                      ? null
                      : (widget.printerFirst && !_a4 && widget.sendToPrinter != null && _failure == null
                          ? _retry
                          : _print),
                  icon: const Icon(Icons.print_rounded, size: 18),
                  label: const Text('Print'),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: FilledButton.icon(
                  onPressed: _busy ? null : _download,
                  icon: _busy
                      ? const SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                      : const Icon(Icons.download_rounded, size: 18),
                  label: const Text('Download'),
                ),
              ),
            ]),
          ),
        ),
      ])),
    );
  }
}

class _Banner extends StatelessWidget {
  final bool ok;
  final String message;
  final VoidCallback? onRetry;
  final bool retrying;
  const _Banner({required this.ok, required this.message, this.onRetry, this.retrying = false});

  @override
  Widget build(BuildContext context) {
    final bg = ok ? AppColors.successSoft : AppColors.warningSoft;
    final fg = ok ? AppColors.successDark : AppColors.warningDark;
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 10, 8, 10),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(12)),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Padding(
          padding: const EdgeInsets.only(top: 1),
          child: Icon(ok ? Icons.check_circle_rounded : Icons.print_disabled_rounded,
              size: 18, color: fg),
        ),
        const SizedBox(width: 8),
        Expanded(
            child: Text(message,
                style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: fg, height: 1.3))),
        if (onRetry != null)
          TextButton(
            onPressed: retrying ? null : onRetry,
            style: TextButton.styleFrom(
                foregroundColor: fg,
                visualDensity: VisualDensity.compact,
                padding: const EdgeInsets.symmetric(horizontal: 8)),
            child: retrying
                ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2))
                : const Text('Retry printer'),
          ),
      ]),
    );
  }
}

/// What still needs paper after [r]: empty when the counter took all of it.
List<Map<String, dynamic>> _needsPaper(PrintResult r, Map<String, dynamic> config) =>
    r.rest.isNotEmpty ? r.rest : (r.ok ? const [] : [config]);

/// The Retry button for [configs]: sends those the counter has not printed yet; once all are done, asking
/// again ("2 copies") prints them all afresh.
SendToPrinter retrySend(PrintService svc, List<Map<String, dynamic>> configs) {
  var pending = [...configs];
  return () async {
    if (pending.isEmpty) pending = [...configs];
    var phoneLeft = false;
    while (pending.isNotEmpty) {
      final r = await svc.print(pending.first);
      // No counter printer: the reason when the Print Agent is on, else the phone print screen opens.
      if (!r.ok) return r.message == noPrinterSet && r.note.isNotEmpty ? r.note : r.message;
      phoneLeft = phoneLeft || r.rest.isNotEmpty;
      pending.removeAt(0);
    }
    return phoneLeft ? 'Part of this has no counter printer. Use Print for it.' : null;
  };
}

/// Print several receipts or kitchen tickets. Whatever the counter did not take opens in ONE preview, so
/// every one is visible and can be printed / downloaded together (one preview per bill showed only the
/// first). After the first failure the rest are not tried one wait at a time — Retry sends them all.
/// Never throws and never blocks the caller's work.
Future<void> printReceiptsWithFeedback(
  BuildContext context,
  WidgetRef ref,
  List<Map<String, dynamic>> configs, {
  String okMessage = 'Sent to printer',
}) async {
  if (configs.isEmpty) return;
  // Captured now: the sheet outlives the widget that called us, and `ref` must not be used then.
  final restaurant = ref.read(currentUserProvider)?.printConfig ?? const <String, dynamic>{};
  final svc = ref.read(printServiceProvider);
  final unsent = <Map<String, dynamic>>[];
  final onPhone = <Map<String, dynamic>>[];
  String? why;
  var note = '';
  for (final config in configs) {
    if (why != null) {
      unsent.add(config);
      onPhone.add(config);
      continue;
    }
    final r = await svc.print(config);
    if (!r.ok) {
      why = r.message;
      unsent.add(config);
    }
    if (r.note.isNotEmpty) note = r.note;
    onPhone.addAll(_needsPaper(r, config));
  }
  if (!context.mounted) return;
  if (onPhone.isEmpty) {
    showAppSnack(context, note.isEmpty ? okMessage : note);
    return;
  }
  await showReceiptPreview(context, onPhone.first,
      also: onPhone.sublist(1),
      restaurant: restaurant,
      // A counter with no printer for part of it says so (note), instead of a silent preview.
      failureMessage: why != null && why != noPrinterSet ? why : (note.isEmpty ? null : note),
      sendToPrinter: unsent.isEmpty ? null : retrySend(svc, unsent));
}

/// Print any receipt (bill / estimate / paid / KOT). Success → snack. Otherwise the on-screen receipt
/// sheet opens straight away (Download / Print / Retry printer) instead of a dismissible snack.
Future<void> printReceiptWithFeedback(
  BuildContext context,
  WidgetRef ref,
  Map<String, dynamic> config, {
  String okMessage = 'Sent to printer',
}) =>
    printReceiptsWithFeedback(context, ref, [config], okMessage: okMessage);

/// Cancel / transfer slips: to the counter's printers, else the phone's print screen. Never throws — a
/// slip is supplementary, it must not block the cancel or transfer that already succeeded.
Future<void> printSlips(BuildContext context, PrintService svc, List<NoticeSlip> slips,
    {String restaurantName = ''}) async {
  final r = await svc.printSlips(slips);
  if (r.message.isNotEmpty && context.mounted) showAppSnack(context, 'Slip: ${r.message}', error: true);
  await printNoticeSlips(r.rest, restaurantName: restaurantName);
}
