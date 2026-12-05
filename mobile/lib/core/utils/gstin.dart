/// GSTIN validation (web: utils isValidGstin) — standard 15-character GSTIN, plus the UIN form
/// issued to embassies/UN bodies (the server's validator accepts both).
bool isValidGstin(String value) {
  final v = value.trim().toUpperCase();
  if (v.length != 15) return false;
  final gstin = RegExp(r'^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$');
  final uin = RegExp(r'^\d{4}[A-Z]{3}\d{5}[UO]N[0-9A-Z]$');
  return gstin.hasMatch(v) || uin.hasMatch(v);
}
