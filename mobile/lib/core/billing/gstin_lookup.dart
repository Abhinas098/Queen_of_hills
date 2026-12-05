import '../data/restaurant_repository.dart';
import '../utils/gstin.dart';

/// Web GstinField `onAutoFill`: look a complete GSTIN up (GST portal first, then the tenant's own
/// saved companies). Only the values actually found are returned, keyed `company`, `address`,
/// `state`, `stateCode`, `pincode`, `phone`; empty when nothing is known, so manual entry is kept.
Future<Map<String, String>> lookupGstin(RestaurantRepository repo, String gstin) async {
  final g = gstin.trim().toUpperCase();
  if (!isValidGstin(g)) return const {};
  Map<String, String> pick(Map<String, dynamic> d) {
    final out = <String, String>{};
    void put(String key, dynamic v) {
      final s = (v ?? '').toString().trim();
      if (s.isNotEmpty) out[key] = s;
    }

    put('company', d['tradeName'] ?? d['legalName'] ?? d['companyName']);
    put('address', d['address'] ?? d['billingAddress']);
    put('state', d['state'] ?? d['billingState']);
    put('stateCode', d['stateCode'] ?? d['billingStateCode']);
    put('pincode', d['pincode'] ?? d['billingPincode']);
    put('phone', d['phone'] ?? d['customerPhone']);
    return out;
  }

  try {
    final r = await repo.gstLookup(g);
    if (r['found'] != false) {
      final found = pick(r);
      if (found.containsKey('company')) return found;
    }
  } catch (_) {}
  try {
    final c = await repo.companyLookup(gstin: g);
    if (c['found'] == true) return pick(c);
  } catch (_) {}
  return const {};
}
