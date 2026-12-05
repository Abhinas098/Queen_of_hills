/// Keeps the last answer while its inputs are unchanged. For lists the screen derives from loaded
/// data (filter, sort, counts): `build` and `itemBuilder` ask for them far more often than they
/// change. Lists are compared by identity, everything else with `==`, so replace a list instead of
/// editing it in place.
class Memo<T> {
  List<Object?>? _inputs;
  late T _value;

  T call(List<Object?> inputs, T Function() compute) {
    final last = _inputs;
    if (last != null && last.length == inputs.length) {
      var same = true;
      for (var i = 0; same && i < inputs.length; i++) {
        same = last[i] == inputs[i];
      }
      if (same) return _value;
    }
    _value = compute();
    _inputs = inputs;
    return _value;
  }
}
