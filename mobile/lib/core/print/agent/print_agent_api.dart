/// The staff calls of the Print Agent (server /api/v1/printing). The phone only ever talks to our own
/// server; the server hands the jobs to the agent on the counter computer.
library;

import '../../network/api_client.dart';
import 'print_plan.dart';

class AgentJob {
  final String id;
  /// queued | claimed | sent | failed | unknown | expired
  final String status;
  final String error;
  const AgentJob({required this.id, required this.status, this.error = ''});

  factory AgentJob.fromJson(Object? j) {
    final m = j is Map ? j : const {};
    return AgentJob(id: '${m['id'] ?? ''}', status: '${m['status'] ?? 'queued'}', error: '${m['error'] ?? ''}');
  }
}

class PrintAgentApi {
  final ApiClient _api;
  PrintAgentApi(this._api);

  static const _base = '/api/v1/printing';

  static List<AgentJob> _jobs(dynamic json) => [for (final j in (json as List? ?? const [])) AgentJob.fromJson(j)];

  Future<PrintOverview> overview() => _api.get('$_base/overview', decode: PrintOverview.fromJson);

  /// Each job: {use, printerId, title, blocks, requestId}. The server queues one `requestId` only once,
  /// so sending the same job again after a lost answer does not print it twice.
  Future<List<AgentJob>> createJobs(String counterId, List<Map<String, dynamic>> jobs) =>
      _api.post('$_base/jobs', body: {'counterId': counterId, 'jobs': jobs}, decode: _jobs);

  Future<List<AgentJob>> status(List<String> ids) =>
      _api.get('$_base/jobs/status', query: {'ids': ids.join(',')}, decode: _jobs);

  /// A person asked again for a job that may have reached paper: the copy is marked REPRINT.
  Future<AgentJob> retry(String id) => _api.post('$_base/jobs/$id/retry', decode: AgentJob.fromJson);

  Future<AgentJob> test(String counterId, String printerId) =>
      _api.post('$_base/counters/$counterId/test', body: {'printerId': printerId}, decode: AgentJob.fromJson);
}
