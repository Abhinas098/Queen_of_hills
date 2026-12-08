import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/data/restaurant_repository.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../shared/widgets/fields.dart';
import '../../auth/auth_state.dart';
import '../../../shared/widgets/app_sheet.dart';

/// One report, flattened to the table the server renders as PDF / Excel
/// (`POST /whatsapp/send-report(-email)` → `{title, subtitle, columns, rows, totalsRow, format}`).
/// Same table the CSV export builds, so what is sent matches what is exported.
class ReportTable {
  final String title;
  final String subtitle;
  final List<String> headers;
  final List<List<Object?>> rows;
  final List<Object?>? totals;
  /// Per-column align / width, when the report mirrors a web column list. Without it, align is
  /// inferred from the cells.
  final List<({String align, int width})>? layout;
  const ReportTable({
    required this.title,
    required this.subtitle,
    required this.headers,
    required this.rows,
    this.totals,
    this.layout,
  });

  static bool _numeric(Object? v) {
    final s = (v ?? '').toString().trim();
    return s.isNotEmpty && double.tryParse(s.replaceAll(',', '')) != null;
  }

  /// Server payload. Column keys are positional (`c0`, `c1`, …); a column whose every
  /// non-empty cell is a number is right-aligned, like the web report exports.
  Map<String, dynamic> toPayload(String format) {
    final columns = <Map<String, dynamic>>[];
    for (var i = 0; i < headers.length; i++) {
      final cells = [for (final r in rows) if (i < r.length) r[i]]
          .where((c) => (c ?? '').toString().trim().isNotEmpty)
          .toList();
      final right = cells.isNotEmpty && cells.every(_numeric);
      final l = layout != null && i < layout!.length ? layout![i] : null;
      columns.add({
        'key': 'c$i',
        'header': headers[i],
        if (l != null) ...{'align': l.align, 'width': l.width} else if (right) 'align': 'right',
      });
    }
    Map<String, dynamic> keyed(List<Object?> r) => {
          for (var i = 0; i < headers.length; i++)
            // numbers stay numbers so Excel cells are numeric (web sends them the same way)
            'c$i': i >= r.length ? '' : (r[i] is num ? r[i] : (r[i] ?? '').toString()),
        };
    return {
      'title': title,
      'subtitle': subtitle,
      'columns': columns,
      'rows': [for (final r in rows) keyed(r)],
      if (totals != null) 'totalsRow': keyed(totals!),
      'format': format,
    };
  }
}

/// Tenant switches that turn report sending on (web `ReportExportSendButton`): absent when both off.
bool reportSendEnabled(Map<String, dynamic> pc) =>
    pc['whatsappReportEnabled'] == true || pc['emailReportEnabled'] == true;

/// Custom sender for reports that use their own endpoint (Daily Sales →
/// `/whatsapp/send-daily-sales(-email)`). Returns the raw server response.
typedef ReportSender = Future<Map<String, dynamic>> Function(String channel, String format);

int _sentCount(Map<String, dynamic> res) {
  final r = res['results'];
  if (r is List) return r.where((e) => e is Map && e['status'] == 'sent').length;
  final s = res['sent'];
  return s is num ? s.toInt() : -1;
}

/// Web `ReportExportSendButton` dialog: PDF / Excel, then "Send via WhatsApp" and "Send via
/// Email", each showing its own recipients under it when ticked. WhatsApp lists every saved
/// recipient (ticked = active, saved on the server and shared with web); Email lists the active
/// ones that have an email address.
Future<void> showReportSendSheet(
  BuildContext context,
  WidgetRef ref, {
  required String title,
  ReportTable? table,
  ReportSender? sender,
}) async {
  assert(table != null || sender != null);
  final pc = ref.read(currentUserProvider)?.printConfig ?? const {};
  final waOn = pc['whatsappReportEnabled'] == true;
  final emailOn = pc['emailReportEnabled'] == true;
  if (!waOn && !emailOn) return;
  if (table != null && table.rows.isEmpty) {
    showAppSnack(context, 'Nothing to send.', error: true);
    return;
  }
  final repo = ref.read(restaurantRepoProvider);

  await showAppSheet(
    context: context,
    showDragHandle: true,
    builder: (_) => ReportSendBody(
      title: title,
      waOn: waOn,
      emailOn: emailOn,
      repo: repo,
      table: table,
      sender: sender,
    ),
  );
}

class ReportSendBody extends StatefulWidget {
  final String title;
  final bool waOn;
  final bool emailOn;
  final RestaurantRepository repo;
  final ReportTable? table;
  final ReportSender? sender;
  const ReportSendBody({
    super.key,
    required this.title,
    required this.waOn,
    required this.emailOn,
    required this.repo,
    this.table,
    this.sender,
  });

  @override
  State<ReportSendBody> createState() => _ReportSendBodyState();
}

class _ReportSendBodyState extends State<ReportSendBody> {
  String _format = 'pdf';
  late bool _wa = widget.waOn;
  bool _email = false;
  bool _busy = false;
  bool _loading = true;
  bool _loadFailed = false;
  List<Map<String, dynamic>> _recipients = [];
  bool _adding = false;
  bool _saving = false;
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _mail = TextEditingController();

  List<Map<String, dynamic>> get _active =>
      _recipients.where((r) => r['active'] != false).toList();
  List<Map<String, dynamic>> get _emailRecipients =>
      _active.where((r) => (r['email'] ?? '').toString().trim().isNotEmpty).toList();

  /// Web Send button rule: a ticked channel needs at least one recipient. If the list could not
  /// be loaded the server decides.
  bool get _canSend =>
      !_busy &&
      !_loading &&
      (_wa || _email) &&
      (_loadFailed ||
          ((!_wa || _active.isNotEmpty) && (!_email || _emailRecipients.isNotEmpty)));

  @override
  void initState() {
    super.initState();
    if (!widget.waOn) _email = widget.emailOn;
    _loadRecipients();
  }

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    _mail.dispose();
    super.dispose();
  }

  Future<void> _loadRecipients() async {
    try {
      final r = await widget.repo.whatsappRecipients();
      if (mounted) {
        setState(() {
          _recipients = r;
          _loadFailed = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loadFailed = true);
    }
    if (mounted) setState(() => _loading = false);
  }

  String _id(Map<String, dynamic> r) => (r['_id'] ?? r['id'] ?? '').toString();

  Future<void> _toggle(Map<String, dynamic> r, bool v) async {
    final id = _id(r);
    if (id.isEmpty) return;
    setState(() => r['active'] = v);
    try {
      await widget.repo.toggleWhatsappRecipient(id, v);
    } catch (e) {
      if (mounted) {
        setState(() => r['active'] = !v);
        showAppSnack(context, errorMessage(e), error: true);
      }
    }
  }

  Future<void> _delete(Map<String, dynamic> r) async {
    final id = _id(r);
    if (id.isEmpty) return;
    try {
      await widget.repo.deleteWhatsappRecipient(id);
      await _loadRecipients();
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    }
  }

  Future<void> _addRecipient() async {
    final name = _name.text.trim();
    // Country code is kept (web: "+919876543210"); only spaces / dashes are dropped.
    final phone = _phone.text.replaceAll(RegExp(r'[^0-9+]'), '');
    final mail = _mail.text.trim();
    if (name.isEmpty || phone.replaceAll('+', '').length < 10) {
      showAppSnack(context, 'Enter a name and a phone number with country code.', error: true);
      return;
    }
    if (mail.isNotEmpty && !mail.contains('@')) {
      showAppSnack(context, 'Enter a valid email address.', error: true);
      return;
    }
    setState(() => _saving = true);
    try {
      await widget.repo.addWhatsappRecipient(name: name, phone: phone, email: mail);
      _name.clear();
      _phone.clear();
      _mail.clear();
      if (mounted) setState(() => _adding = false);
      await _loadRecipients();
    } catch (e) {
      if (mounted) showAppSnack(context, errorMessage(e), error: true);
    }
    if (mounted) setState(() => _saving = false);
  }

  Future<Map<String, dynamic>> _sendOne(String channel) {
    if (widget.sender != null) return widget.sender!(channel, _format);
    final payload = widget.table!.toPayload(_format);
    return channel == 'whatsapp'
        ? widget.repo.sendReportWhatsapp(payload)
        : widget.repo.sendReportEmail(payload);
  }

  Future<void> _send() async {
    setState(() => _busy = true);
    final notes = <String>[];
    var failed = false;
    for (final ch in [if (_wa) 'whatsapp', if (_email) 'email']) {
      final label = ch == 'whatsapp' ? 'WhatsApp' : 'Email';
      try {
        final res = await _sendOne(ch);
        final n = _sentCount(res);
        notes.add(n < 0 ? '$label sent' : '$label sent to $n recipient(s)');
      } catch (e) {
        failed = true;
        notes.add('$label failed — ${errorMessage(e)}');
      }
    }
    if (!mounted) return;
    setState(() => _busy = false);
    // Snack first: after pop this context is gone.
    showAppSnack(context, notes.join(' · '), error: failed);
    if (!failed) Navigator.of(context).pop();
  }

  Widget _labelled(String label, Widget field) => Padding(
        padding: const EdgeInsets.only(bottom: 8),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(label, style: AppText.caption.copyWith(fontWeight: FontWeight.w700)),
          const SizedBox(height: 4),
          field,
        ]),
      );

  Widget _panel(List<Widget> children) => Container(
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.fromLTRB(12, 6, 6, 6),
        decoration: BoxDecoration(
          border: Border.all(color: AppColors.lineSoft),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Material(
          type: MaterialType.transparency,
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: children),
        ),
      );

  Widget _loadingOrError() => _loading
      ? const Padding(
          padding: EdgeInsets.all(12), child: Center(child: CircularProgressIndicator()))
      : Row(children: [
          const Expanded(child: Text('Could not load recipients.', style: AppText.caption)),
          TextButton(
              onPressed: () {
                setState(() => _loading = true);
                _loadRecipients();
              },
              child: const Text('Retry')),
        ]);

  /// Web WhatsApp section: count, + Add, every recipient with its tick and remove button.
  Widget _manageRecipients() => _panel([
        Row(children: [
          Expanded(
              child: Text('RECIPIENTS (${_active.length} active)', style: AppText.label)),
          TextButton.icon(
              onPressed: () => setState(() => _adding = !_adding),
              icon: Icon(_adding ? Icons.close_rounded : Icons.person_add_alt_rounded, size: 18),
              label: Text(_adding ? 'Close' : 'Add')),
        ]),
        if (_adding)
          Padding(
            padding: const EdgeInsets.only(right: 6),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              _labelled('Name *',
                  TextField(key: const Key('recipient-name'), controller: _name)),
              _labelled(
                  'Phone (with country code) *',
                  TextField(
                      key: const Key('recipient-phone'),
                      controller: _phone,
                      keyboardType: TextInputType.phone,
                      decoration: const InputDecoration(hintText: '+919876543210'))),
              _labelled(
                  'Email (optional)',
                  TextField(
                      key: const Key('recipient-email'),
                      controller: _mail,
                      keyboardType: TextInputType.emailAddress)),
              Align(
                alignment: Alignment.centerRight,
                child: FilledButton.tonal(
                    onPressed: _saving ? null : _addRecipient,
                    child: Text(_saving ? 'Saving…' : 'Save recipient')),
              ),
            ]),
          ),
        if (_loading || _loadFailed)
          _loadingOrError()
        else if (_recipients.isEmpty)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 8),
            child: Text('No recipients yet. Tap Add above.', style: AppText.caption),
          )
        else
          for (final r in _recipients)
            Row(children: [
              Expanded(
                child: CheckboxListTile(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  controlAffinity: ListTileControlAffinity.leading,
                  value: r['active'] != false,
                  onChanged: _busy ? null : (v) => _toggle(r, v ?? false),
                  title: Text((r['name'] ?? '').toString()),
                  subtitle: Text(
                      [r['phone'], r['email']]
                          .where((x) => (x ?? '').toString().isNotEmpty)
                          .join(' · '),
                      style: AppText.caption.copyWith(color: AppColors.muted)),
                ),
              ),
              IconButton(
                  tooltip: tr('Remove ${r['name'] ?? 'recipient'}'),
                  icon: const Icon(Icons.close_rounded, size: 18, color: AppColors.muted),
                  onPressed: _busy ? null : () => _delete(r)),
            ]),
      ]);

  /// Web Email section: only the active recipients that have an email.
  Widget _emailList() => _panel([
        if (_loading || _loadFailed)
          _loadingOrError()
        else if (_emailRecipients.isEmpty)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 8),
            child: Text(
                'No active recipients have an email address. Add one in the WhatsApp section above.',
                style: AppText.caption),
          )
        else
          for (final r in _emailRecipients)
            ListTile(
              dense: true,
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.email_outlined, size: 18),
              title: Text((r['name'] ?? '').toString()),
              subtitle: Text((r['email'] ?? '').toString(), style: AppText.caption),
            ),
      ]);

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 0, 20, MediaQuery.of(context).viewInsets.bottom + 16),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Text('Export / Send Report', style: AppText.h3),
          const SizedBox(height: 2),
          Text(widget.title, style: AppText.caption),
          const SizedBox(height: 10),
          Flexible(
            child: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text('FORMAT', style: AppText.label),
                  Wrap(spacing: 8, children: [
                    for (final f in ['pdf', 'excel'])
                      ChoiceChip(
                        label: Text(f == 'pdf' ? 'PDF' : 'Excel'),
                        selected: _format == f,
                        onSelected: (_) => setState(() => _format = f),
                      ),
                  ]),
                  const SizedBox(height: 4),
                  if (widget.waOn) ...[
                    CheckboxListTile(
                      contentPadding: EdgeInsets.zero,
                      controlAffinity: ListTileControlAffinity.leading,
                      value: _wa,
                      onChanged: (v) => setState(() => _wa = v ?? false),
                      title: const Text('Send via WhatsApp'),
                    ),
                    if (_wa) _manageRecipients(),
                  ],
                  if (widget.emailOn) ...[
                    CheckboxListTile(
                      contentPadding: EdgeInsets.zero,
                      controlAffinity: ListTileControlAffinity.leading,
                      value: _email,
                      onChanged: (v) => setState(() => _email = v ?? false),
                      title: const Text('Send via Email'),
                    ),
                    // Email-only tenants have no WhatsApp section, so manage recipients here.
                    if (_email && !widget.waOn) _manageRecipients(),
                    if (_email) _emailList(),
                  ],
                ],
              ),
            ),
          ),
          const SizedBox(height: 8),
          FilledButton.icon(
            onPressed: _canSend ? _send : null,
            icon: const Icon(Icons.send_rounded),
            label: Text(_busy ? 'Sending…' : 'Send'),
          ),
        ],
      ),
    );
  }
}
