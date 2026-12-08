import '../../../core/i18n/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/data/restaurant_repository.dart';
import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../../../shared/widgets/states.dart';

const transferBase = '/api/v1/inventory-transfer';

List<Map<String, dynamic>> transferMaps(dynamic j) =>
    j is List ? [for (final e in j) if (e is Map) Map<String, dynamic>.from(e)] : const [];

/// One list of the transfer pages: loads, refreshes, shows a skeleton / error / empty state. Only
/// the newest request may replace the rows.
mixin TransferListLoad<T extends ConsumerStatefulWidget> on ConsumerState<T> {
  List<Map<String, dynamic>> rows = const [];
  bool loading = true;
  String? error;

  ApiClient get api => ref.read(restaurantRepoProvider).api;

  Future<List<Map<String, dynamic>>> fetch();

  int _request = 0;

  Future<void> load() async {
    if (!mounted) return;
    final request = ++_request;
    setState(() {
      loading = true;
      error = null;
    });
    try {
      final r = await fetch();
      if (mounted && request == _request) {
        setState(() {
          rows = r;
          loading = false;
        });
      }
    } catch (e) {
      if (mounted && request == _request) {
        setState(() {
          error = errorMessage(e);
          loading = false;
        });
      }
    }
  }

  /// [list] is shown once something is loaded; it must scroll even when short, for pull to refresh.
  Widget loadBody(Widget Function() list, {required String empty}) => loading && rows.isEmpty
      ? const ListSkeleton()
      : error != null && rows.isEmpty
          ? ErrorState(message: error!, onRefresh: load)
          : RefreshIndicator(
              onRefresh: load,
              child: rows.isEmpty
                  ? ListView(
                      physics: const AlwaysScrollableScrollPhysics(),
                      children: [EmptyState(icon: Icons.move_to_inbox_rounded, title: empty)],
                    )
                  : list(),
            );
}
