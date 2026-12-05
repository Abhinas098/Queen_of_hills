import 'dart:async';

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../theme/app_colors.dart';
import 'app_update.dart';
import 'update_installer.dart';

/// Opens the release link in the phone's browser: iOS (TestFlight / App Store), and the Android
/// fallback offered only after the in-app download has failed. Returns false when nothing opened.
Future<bool> openUpdateDownload(String url) async {
  final uri = Uri.tryParse(url);
  if (uri == null) return false;
  try {
    return await launchUrl(uri, mode: LaunchMode.externalApplication);
  } catch (_) {
    return false;
  }
}

/// Sits above the router (MaterialApp.router `builder`) for the whole life of the app, signed in or
/// not. Checks for a new build shortly after launch, when the app comes back to the screen and every
/// [_every] while it stays open, so an urgent release reaches a tablet that is never closed.
///  - optional update → a card at the bottom: Update now / Later. Later hides it only until the app is
///    next opened or brought back;
///  - required update (`minBuild`) → a full-screen notice that cannot be dismissed, because the
///    server no longer supports this build.
/// On Android the APK downloads inside the app. It never navigates or touches session state, so a
/// failed check changes nothing.
class UpdateWatcher extends StatefulWidget {
  final Widget child;

  /// Replaces the server check in tests.
  final Future<UpdateCheck> Function()? check;
  const UpdateWatcher({super.key, required this.child, this.check});

  @override
  State<UpdateWatcher> createState() => _UpdateWatcherState();
}

class _UpdateWatcherState extends State<UpdateWatcher> with WidgetsBindingObserver {
  static const _every = Duration(minutes: 10);
  static const _resumeGap = Duration(minutes: 1);
  UpdateCheck? _offer;
  DateTime? _lastCheck;
  Timer? _first;
  Timer? _periodic;
  bool _checking = false;
  bool _hidden = false; // "Later"
  bool _wasAway = false;

  UpdateInstaller get _installer => UpdateInstaller.instance;

  @override
  void initState() {
    super.initState();
    if (!AppUpdate.selfUpdateEnabled) return;
    WidgetsBinding.instance.addObserver(this);
    AppUpdate.requested.addListener(_onRequested);
    // A critical update seen earlier blocks at once, even offline; the server check follows.
    AppUpdate.rememberedRequired().then((c) {
      if (c != null && mounted) setState(() => _offer = c);
    });
    // Let the first screen settle before the network call.
    _first = Timer(const Duration(seconds: 3), _check);
    _periodic = Timer.periodic(_every, (_) {
      final s = WidgetsBinding.instance.lifecycleState;
      if (s == null || s == AppLifecycleState.resumed) _check();
    });
  }

  @override
  void dispose() {
    _first?.cancel();
    _periodic?.cancel();
    AppUpdate.requested.removeListener(_onRequested);
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState s) {
    if (s == AppLifecycleState.paused) _wasAway = true;
    if (s != AppLifecycleState.resumed) return;
    if (_wasAway) {
      _wasAway = false;
      if (_hidden) setState(() => _hidden = false);
    }
    final last = _lastCheck;
    // A required update must be re-checked on every return (it may have been installed / lifted).
    if (_offer?.mandatory == true || last == null || DateTime.now().difference(last) > _resumeGap) {
      _check();
    }
  }

  Future<void> _check() async {
    if (_checking || !mounted || _installer.state.value.busy) return;
    _checking = true;
    try {
      final r = await (widget.check ?? AppUpdate.check)();
      _lastCheck = DateTime.now();
      if (!mounted) return;
      if (r.error != null) return; // offline / server down: keep whatever is shown
      if (r.mandatory) {
        await AppUpdate.rememberRequired(r);
      } else {
        await AppUpdate.clearRequired(); // server lifted it, or this build already has it
      }
      if (!mounted) return;
      if (r.updateAvailable) {
        _show(r);
      } else {
        setState(() => _offer = null);
      }
    } finally {
      _checking = false;
    }
  }

  void _show(UpdateCheck r) {
    if (_offer?.release?.build != r.release!.build) {
      _installer.reset();
      _hidden = false;
    }
    setState(() => _offer = r);
  }

  /// "Check for updates" on the About screen.
  void _onRequested() {
    final r = AppUpdate.requested.value;
    if (r == null || !mounted) return;
    AppUpdate.requested.value = null;
    if (!r.updateAvailable) return;
    if (r.mandatory) AppUpdate.rememberRequired(r);
    _hidden = false;
    _show(r);
  }

  void _update() {
    final r = _offer?.release;
    if (r == null) return;
    if (UpdateInstaller.supported) {
      _installer.start(r);
    } else {
      _browser();
    }
  }

  Future<void> _browser() async {
    final r = _offer?.release;
    if (r == null) return;
    if (!await openUpdateDownload(r.url) && mounted) {
      ScaffoldMessenger.maybeOf(context)?.showSnackBar(
          SnackBar(content: Text('Could not open the download. Open ${r.url} in a browser.')));
    }
  }

  void _later() {
    _installer.reset();
    setState(() => _hidden = true);
  }

  @override
  Widget build(BuildContext context) {
    final offer = _offer;
    if (offer == null || (_hidden && !offer.mandatory)) return widget.child;
    final panel = ValueListenableBuilder<UpdateDownload>(
      valueListenable: _installer.state,
      builder: (context, download, _) => offer.mandatory
          ? _RequiredUpdate(check: offer, download: download, onUpdate: _update, onBrowser: _browser)
          : _UpdateCard(
              check: offer,
              download: download,
              onUpdate: _update,
              onBrowser: _browser,
              onLater: _later,
              onCancel: _installer.cancel),
    );
    return Stack(children: [
      widget.child,
      if (offer.mandatory)
        Positioned.fill(child: panel)
      else
        Positioned(
            left: 12, right: 12, bottom: 12 + MediaQuery.of(context).padding.bottom, child: panel),
    ]);
  }
}

/// What the download is doing, in words.
String _statusText(UpdateDownload d) => switch (d.stage) {
      DownloadStage.idle => '',
      DownloadStage.downloading =>
        d.progress == null ? 'Downloading…' : 'Downloading… ${(d.progress! * 100).round()}%',
      DownloadStage.installing => 'Downloaded. Tap Install on the Android screen.',
      DownloadStage.failed => d.error ?? 'Download failed.',
    };

class _UpdateCard extends StatelessWidget {
  final UpdateCheck check;
  final UpdateDownload download;
  final VoidCallback onUpdate;
  final VoidCallback onBrowser;
  final VoidCallback onLater;
  final VoidCallback onCancel;
  const _UpdateCard({
    required this.check,
    required this.download,
    required this.onUpdate,
    required this.onBrowser,
    required this.onLater,
    required this.onCancel,
  });

  @override
  Widget build(BuildContext context) {
    final r = check.release!;
    final stage = download.stage;
    Widget quiet(String label, VoidCallback onTap) => TextButton(
        onPressed: onTap, child: Text(label, style: const TextStyle(color: Color(0xFFCFC4B6))));
    Widget main(String label) => FilledButton(
        style: FilledButton.styleFrom(backgroundColor: AppColors.primary),
        onPressed: onUpdate,
        child: Text(label));
    return Material(
      color: AppColors.ink,
      elevation: 10,
      borderRadius: BorderRadius.circular(18),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 14, 10, 10),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(children: [
              const Icon(Icons.system_update_rounded, color: AppColors.peach, size: 22),
              const SizedBox(width: 10),
              Expanded(
                child: Text('Update available · v${r.version}',
                    style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 15)),
              ),
            ]),
            if (r.notes.isNotEmpty) ...[
              const SizedBox(height: 6),
              Text(r.notes.take(3).map((n) => '• $n').join('\n'),
                  maxLines: 4,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(color: Color(0xFFE9DFD3), fontSize: 12.5, height: 1.35)),
            ],
            if (stage != DownloadStage.idle) ...[
              const SizedBox(height: 10),
              if (download.busy) ...[
                Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: LinearProgressIndicator(
                      value: download.progress, color: AppColors.primary, backgroundColor: Colors.white24),
                ),
                const SizedBox(height: 6),
              ],
              Text(_statusText(download),
                  style: const TextStyle(color: Colors.white, fontSize: 12.5, height: 1.35)),
            ],
            const SizedBox(height: 4),
            SizedBox(
              width: double.infinity,
              child: Wrap(
                alignment: WrapAlignment.end,
                crossAxisAlignment: WrapCrossAlignment.center,
                spacing: 4,
                children: switch (stage) {
                  DownloadStage.idle => [quiet('Later', onLater), main('Update now')],
                  DownloadStage.downloading => [quiet('Cancel', onCancel)],
                  DownloadStage.installing => [quiet('Later', onLater), main('Install again')],
                  DownloadStage.failed => [
                      quiet('Later', onLater),
                      quiet('Use browser', onBrowser),
                      main('Retry')
                    ],
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _RequiredUpdate extends StatelessWidget {
  final UpdateCheck check;
  final UpdateDownload download;
  final VoidCallback onUpdate;
  final VoidCallback onBrowser;
  const _RequiredUpdate(
      {required this.check, required this.download, required this.onUpdate, required this.onBrowser});

  @override
  Widget build(BuildContext context) {
    final r = check.release!;
    final failed = download.stage == DownloadStage.failed;
    final label = switch (download.stage) {
      DownloadStage.idle => 'Update now',
      DownloadStage.downloading => 'Downloading…',
      DownloadStage.installing => 'Install again',
      DownloadStage.failed => 'Retry',
    };
    return PopScope(
      canPop: false,
      child: Material(
        color: AppColors.canvas,
        child: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(28),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    width: 72,
                    height: 72,
                    decoration: BoxDecoration(color: AppColors.primarySoft, borderRadius: BorderRadius.circular(22)),
                    child: const Icon(Icons.system_update_rounded, color: AppColors.primaryDeep, size: 36),
                  ),
                  const SizedBox(height: 18),
                  const Text('Please update ServeOps',
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: AppColors.ink)),
                  const SizedBox(height: 8),
                  Text(
                    'This version (${check.currentVersion}) is no longer supported. Install v${r.version} '
                    'to keep taking orders and printing bills.',
                    textAlign: TextAlign.center,
                    style: const TextStyle(fontSize: 14, color: AppColors.slate, height: 1.45),
                  ),
                  if (r.notes.isNotEmpty) ...[
                    const SizedBox(height: 14),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: AppColors.lineSoft)),
                      child: Text(r.notes.map((n) => '• $n').join('\n'),
                          style: const TextStyle(fontSize: 13, color: AppColors.slate, height: 1.45)),
                    ),
                  ],
                  const SizedBox(height: 22),
                  if (download.stage != DownloadStage.idle) ...[
                    if (download.busy) ...[
                      LinearProgressIndicator(value: download.progress),
                      const SizedBox(height: 8),
                    ],
                    Text(_statusText(download),
                        textAlign: TextAlign.center,
                        style: TextStyle(
                            fontSize: 13,
                            color: failed ? AppColors.errorDark : AppColors.slate,
                            height: 1.4)),
                    const SizedBox(height: 14),
                  ],
                  SizedBox(
                    width: double.infinity,
                    height: 52,
                    child: FilledButton.icon(
                      style: FilledButton.styleFrom(backgroundColor: AppColors.ink),
                      onPressed: download.busy ? null : onUpdate,
                      icon: const Icon(Icons.download_rounded),
                      label: Text(label),
                    ),
                  ),
                  // Without this a phone whose download keeps failing would be locked out.
                  if (failed) TextButton(onPressed: onBrowser, child: const Text('Download in browser instead')),
                  const SizedBox(height: 10),
                  Text(
                    UpdateInstaller.supported
                        ? 'The update downloads inside the app, then Android asks you to tap Install. The first '
                            'time, allow installs from ServeOps. Your data stays on the server.'
                        : 'The update opens in the App Store or TestFlight. Your data stays on the server.',
                    textAlign: TextAlign.center,
                    style: const TextStyle(fontSize: 12, color: AppColors.muted, height: 1.4),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
