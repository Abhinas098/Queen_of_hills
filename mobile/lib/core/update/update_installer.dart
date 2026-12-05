import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:ota_update/ota_update.dart';

import 'app_update.dart';

enum DownloadStage { idle, downloading, installing, failed }

class UpdateDownload {
  final DownloadStage stage;

  /// 0..1 while downloading; null until the size is known.
  final double? progress;
  final String? error;

  const UpdateDownload([this.stage = DownloadStage.idle, this.progress, this.error]);
  const UpdateDownload.failed(String message) : this(DownloadStage.failed, null, message);

  bool get busy => stage == DownloadStage.downloading;
}

/// Downloads an update APK inside the app and opens Android's installer (the person still taps
/// Install). The state lives here, not in a widget, so a download keeps running while screens change.
class UpdateInstaller {
  UpdateInstaller({Stream<OtaEvent> Function(AppRelease)? download, Future<void> Function()? stop})
      : _download = download ?? _otaDownload,
        _stop = stop ?? _otaStop;

  static UpdateInstaller instance = UpdateInstaller();

  /// Android only: iOS updates open the TestFlight / App Store link.
  static bool get supported => !kIsWeb && defaultTargetPlatform == TargetPlatform.android;

  final Stream<OtaEvent> Function(AppRelease) _download;
  final Future<void> Function() _stop;
  final state = ValueNotifier<UpdateDownload>(const UpdateDownload());
  StreamSubscription<OtaEvent>? _sub;

  static Stream<OtaEvent> _otaDownload(AppRelease r) => OtaUpdate().execute(
        r.url,
        destinationFilename: 'serveops-update-${r.build}.apk',
        sha256checksum: r.sha256.isEmpty ? null : r.sha256,
      );

  static Future<void> _otaStop() => OtaUpdate().cancel();

  /// Does nothing while a download is already running.
  void start(AppRelease release) {
    if (state.value.busy) return;
    _sub?.cancel();
    state.value = const UpdateDownload(DownloadStage.downloading);
    try {
      _sub = _download(release).listen(
        _onEvent,
        onError: (_) => state.value = const UpdateDownload.failed(_failedText),
      );
    } catch (_) {
      state.value = const UpdateDownload.failed(_failedText);
    }
  }

  Future<void> cancel() async {
    await _sub?.cancel();
    _sub = null;
    state.value = const UpdateDownload();
    try {
      await _stop();
    } catch (_) {
      // Nothing was running any more.
    }
  }

  /// Forgets a finished or failed attempt. A running download is left alone.
  void reset() {
    if (!state.value.busy) state.value = const UpdateDownload();
  }

  static const _failedText = 'Download failed. Check the internet and try again.';

  void _onEvent(OtaEvent e) {
    switch (e.status) {
      case OtaStatus.DOWNLOADING:
        final percent = double.tryParse(e.value ?? '');
        state.value = UpdateDownload(
            DownloadStage.downloading, percent == null ? null : percent.clamp(0, 100) / 100);
      case OtaStatus.INSTALLING:
      case OtaStatus.INSTALLATION_DONE:
        state.value = const UpdateDownload(DownloadStage.installing);
      case OtaStatus.PERMISSION_NOT_GRANTED_ERROR:
        state.value = const UpdateDownload.failed(
            'Allow “Install unknown apps” for ServeOps in Android settings, then try again.');
      case OtaStatus.CHECKSUM_ERROR:
        state.value = const UpdateDownload.failed('The downloaded file is damaged. Try again.');
      case OtaStatus.INSTALLATION_ERROR:
        state.value = const UpdateDownload.failed('Android could not install the update. Try again.');
      case OtaStatus.CANCELED:
        state.value = const UpdateDownload();
      case OtaStatus.ALREADY_RUNNING_ERROR:
      case OtaStatus.INTERNAL_ERROR:
      case OtaStatus.DOWNLOAD_ERROR:
        state.value = const UpdateDownload.failed(_failedText);
    }
  }
}
