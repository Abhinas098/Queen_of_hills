import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../core/config/server_endpoint.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_text.dart';
import '../../../shared/widgets/fields.dart';

/// Support PIN for the hidden Server Settings. It only keeps floor staff out of the screen — the
/// server still checks every login — and can be changed per build with
/// `--dart-define=SERVER_SETTINGS_PIN=…`.
const serverSettingsPin = String.fromEnvironment('SERVER_SETTINGS_PIN', defaultValue: '0450');

/// Asks for the support PIN, then opens [ServerSettingsScreen]. Returns true when the server changed.
Future<bool> openServerSettings(BuildContext context) async {
  final ctrl = TextEditingController();
  final ok = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: const Text('Support access'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('Enter the support PIN to change the server.', style: AppText.bodySm),
          const SizedBox(height: 12),
          TextField(
            controller: ctrl,
            autofocus: true,
            obscureText: true,
            keyboardType: TextInputType.number,
            inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(8)],
            decoration: const InputDecoration(hintText: 'PIN'),
            onSubmitted: (_) => Navigator.pop(ctx, ctrl.text == serverSettingsPin),
          ),
        ],
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
        FilledButton(
            onPressed: () => Navigator.pop(ctx, ctrl.text == serverSettingsPin), child: const Text('Open')),
      ],
    ),
  );
  WidgetsBinding.instance.addPostFrameCallback((_) => ctrl.dispose());
  if (ok != true) {
    if (ok == false && ctrl.text.isNotEmpty && context.mounted) {
      showAppSnack(context, 'Wrong PIN', error: true);
    }
    return false;
  }
  if (!context.mounted) return false;
  final changed = await Navigator.of(context).push<bool>(
    MaterialPageRoute(builder: (_) => const ServerSettingsScreen()),
  );
  return changed == true;
}

/// Hidden screen (login logo × 7 + support PIN): which ServeOps server this phone uses.
/// Only reachable while signed out, so a change can never mix two servers in one session.
class ServerSettingsScreen extends StatefulWidget {
  const ServerSettingsScreen({super.key});

  @override
  State<ServerSettingsScreen> createState() => _ServerSettingsScreenState();
}

class _ServerSettingsScreenState extends State<ServerSettingsScreen> {
  late final TextEditingController _url = TextEditingController(text: ServerEndpoint.current);
  bool _busy = false;
  String? _status;
  bool _statusOk = false;

  @override
  void dispose() {
    _url.dispose();
    super.dispose();
  }

  String get _typed {
    var t = _url.text.trim();
    if (t.isNotEmpty && !t.contains('://')) t = 'https://$t';
    return t.replaceAll(RegExp(r'/+$'), '');
  }

  Future<bool> _test() async {
    final url = _typed;
    final err = ServerEndpoint.validate(url);
    if (err != null) {
      setState(() {
        _status = err;
        _statusOk = false;
      });
      return false;
    }
    setState(() {
      _busy = true;
      _status = null;
    });
    final ok = await ServerEndpoint.probe(url);
    if (!mounted) return false;
    setState(() {
      _busy = false;
      _statusOk = ok;
      _status = ok ? 'Connected — this is a ServeOps server.' : 'No ServeOps server answered at $url';
    });
    return ok;
  }

  Future<void> _save() async {
    if (!await _test() || !mounted) return;
    await ServerEndpoint.set(_typed);
    if (!mounted) return;
    showAppSnack(context, 'Server saved. Sign in to continue.');
    Navigator.pop(context, true);
  }

  Future<void> _reset() async {
    await ServerEndpoint.set(null);
    if (!mounted) return;
    setState(() {
      _url.text = ServerEndpoint.current;
      _status = 'Back to the default server.';
      _statusOk = true;
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.canvas,
      appBar: AppBar(title: const Text('Server settings')),
      body: SafeArea(
        top: false,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(18, 16, 18, 32),
          children: [
            Text('Current server', style: AppText.caption),
            const SizedBox(height: 4),
            SelectableText(ServerEndpoint.current,
                style: const TextStyle(fontWeight: FontWeight.w700, color: AppColors.ink)),
            const SizedBox(height: 4),
            Text(
                ServerEndpoint.isOverridden
                    ? 'Changed on this phone (default: ${ServerEndpoint.buildDefault})'
                    : 'Default for this app version',
                style: AppText.caption),
            const SizedBox(height: 20),
            const FieldLabel('Server address'),
            TextField(
              controller: _url,
              keyboardType: TextInputType.url,
              autocorrect: false,
              enableSuggestions: false,
              decoration: const InputDecoration(hintText: 'https://errorpub.tallyaddons.in'),
              onChanged: (_) => setState(() => _status = null),
            ),
            if (_status != null) ...[
              const SizedBox(height: 10),
              Text(_status!,
                  style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      color: _statusOk ? AppColors.successDark : AppColors.errorDark)),
            ],
            const SizedBox(height: 18),
            Row(children: [
              Expanded(
                child: OutlinedButton(
                    onPressed: _busy ? null : _test, child: const Text('Test connection')),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: FilledButton(
                  onPressed: _busy ? null : _save,
                  child: _busy
                      ? const SizedBox(
                          width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                      : const Text('Save'),
                ),
              ),
            ]),
            if (ServerEndpoint.isOverridden) ...[
              const SizedBox(height: 10),
              TextButton(onPressed: _busy ? null : _reset, child: const Text('Use the default server')),
            ],
            const SizedBox(height: 24),
            Text(
              'Only change this when Softynex support asks you to. The phone saves the address and uses '
              'it for every sign-in until it is changed again. A server move can also reach every phone '
              'automatically through the app’s update check.',
              style: AppText.caption.copyWith(height: 1.45),
            ),
          ],
        ),
      ),
    );
  }
}
