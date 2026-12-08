import 'dart:convert';
import '../../../core/auth/permissions.dart';

class AppUser {
  final String id;
  final String name;
  final String email;
  final String phone;
  final String role;
  final String? empId;
  final bool active;
  final Set<String> permissions;
  final Map<String, dynamic> printConfig;
  final List<String> modules;
  /// Tenant this session belongs to — derived by the SERVER from the JWT. Kept for
  /// diagnostics/consistency checks only; the app never sends it back.
  final String tenantId;

  const AppUser({
    required this.id,
    required this.name,
    this.email = '',
    this.phone = '',
    required this.role,
    this.empId,
    this.active = true,
    this.permissions = const {},
    this.printConfig = const {},
    this.modules = const [],
    this.tenantId = '',
  });

  bool get superAdmin => isSuperAdmin(role);

  /// A floor-only login: it takes, prints and cancels KOTs at the tables and gets nothing else.
  /// The only permission is `table`. `kitchen` does not count against it, because the server asks
  /// for it before it accepts a KOT; neither does Online Orders while the tenant switch is off.
  /// Any other permission gives the normal app.
  bool get tableOnly =>
      !superAdmin &&
      permissions.contains(Permits.table) &&
      permissions.every((p) =>
          p == Permits.table ||
          p == Permits.kitchen ||
          // Answering a guest at the table is floor work.
          p == Permits.qrOrders ||
          (p == Permits.onlineOrders && !flag(TenantFlags.onlineOrders)));

  bool can(String key) {
    if (superAdmin) return true;
    return permissions.contains(key);
  }

  /// Tenant plan includes this module. An empty module list (older servers) means
  /// "unknown" -> do not hide anything; the server's requireModule stays the real guard.
  bool hasModule(String m) => modules.isEmpty || modules.contains(m);

  bool hasAnyModule(List<String> ms) => ms.isEmpty || modules.isEmpty || ms.any(modules.contains);

  /// A Super Admin per-tenant switch (a boolean in `printConfig`) is on.
  bool flag(String key) => printConfig[key] == true;

  /// Permission AND module AND tenant switches — the single visibility rule for nav items and routes.
  bool allows(Gate g) =>
      (!tableOnly || g.permits.isEmpty || g.permits.contains(Permits.table) || g.permits.contains(Permits.qrOrders)) &&
      (g.permits.isEmpty || canAny(g.permits)) &&
      hasAnyModule(g.modules) &&
      g.flags.every(flag);

  bool canAny(List<String> keys) {
    if (superAdmin) return true;
    return keys.any(permissions.contains);
  }

  factory AppUser.fromJson(Map<String, dynamic> j) {
    final ac = j['accessControl'];
    final perms = <String>{};
    if (ac is Map) {
      final keys = ac['allowedKeys'];
      if (keys is List) {
        // The server's effective permission set for THIS user (utils/accessControl.js).
        perms.addAll(keys.whereType<String>());
      } else {
        // Fallback only: `permissions` is the whole CATALOG with per-permission allowedRoles —
        // adding every key (as this used to) granted every screen to every role. Keep only the
        // entries this user's role is allowed for.
        final role = normalizeRole((j['role'] ?? '').toString());
        final catalog = ac['permissions'];
        if (catalog is List) {
          for (final p in catalog) {
            if (p is String) {
              perms.add(p);
            } else if (p is Map && p['key'] is String) {
              final allowed = p['allowedRoles'];
              if (allowed is List &&
                  allowed.map((r) => normalizeRole(r.toString())).contains(role)) {
                perms.add(p['key'] as String);
              }
            }
          }
        }
      }
    }
    // Some tenants embed permission keys directly on user doc.
    final direct = j['permissions'];
    if (direct is List) perms.addAll(direct.whereType<String>());

    return AppUser(
      id: (j['_id'] ?? j['id'] ?? '').toString(),
      name: (j['name'] ?? 'Staff').toString(),
      email: (j['email'] ?? '').toString(),
      phone: (j['phone'] ?? '').toString(),
      role: (j['role'] ?? '').toString(),
      empId: j['empId']?.toString(),
      active: j['active'] != false,
      permissions: perms,
      printConfig: j['printConfig'] is Map
          ? Map<String, dynamic>.from(j['printConfig'] as Map)
          : const {},
      modules: j['modules'] is List
          ? (j['modules'] as List).map((e) => e.toString()).toList()
          : const [],
      tenantId: (j['tenantId'] ?? '').toString(),
    );
  }

  Map<String, dynamic> toJson() => {
        '_id': id,
        'name': name,
        'email': email,
        'phone': phone,
        'role': role,
        'empId': empId,
        'active': active,
        'permissions': permissions.toList(),
        'printConfig': printConfig,
        'modules': modules,
        'tenantId': tenantId,
      };

  String encode() => jsonEncode(toJson());
  static AppUser? decode(String? raw) {
    if (raw == null || raw.isEmpty) return null;
    try {
      final m = jsonDecode(raw);
      if (m is Map<String, dynamic>) return AppUser.fromJson(m);
      if (m is Map) return AppUser.fromJson(Map<String, dynamic>.from(m));
    } catch (_) {}
    return null;
  }
}
