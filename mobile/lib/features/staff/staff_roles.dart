/// Web Staff.jsx designation handling: four built-in roles + Unassigned, plus every custom
/// designation from Designation Master. A role's stored value is the lower-cased name.
const builtInStaffRoles = <String, ({String label, String department})>{
  'manager': (label: 'Manager', department: 'Operations'),
  'cashier': (label: 'Cashier', department: 'Billing'),
  'waiter': (label: 'Waiter', department: 'Floor'),
  'chef': (label: 'Chef', department: 'Kitchen'),
  'unassigned': (label: 'Unassigned', department: 'Flexible Desk'),
};

String staffRoleKey(String role) => role.trim().toLowerCase();

String staffRoleLabel(String role) {
  final key = staffRoleKey(role);
  final builtIn = builtInStaffRoles[key];
  if (builtIn != null) return builtIn.label;
  if (key.isEmpty) return 'Unassigned';
  return role.trim().split(RegExp(r'\s+')).map((w) => w[0].toUpperCase() + w.substring(1)).join(' ');
}

/// Role keys in web order: built-ins, then custom designations, `unassigned` last. [current] (the
/// role a member already holds) is always included so editing them never changes it silently.
List<String> staffRoleKeys(List<Map<String, dynamic>> designations, {String? current}) {
  final custom = <String>{
    for (final d in designations)
      if (d['active'] != false) staffRoleKey((d['name'] ?? '').toString()),
    if (current != null) staffRoleKey(current),
  }..removeWhere((k) => k.isEmpty || builtInStaffRoles.containsKey(k));
  return [
    for (final k in builtInStaffRoles.keys)
      if (k != 'unassigned') k,
    ...custom,
    'unassigned',
  ];
}

String staffDefaultDepartment(String role) =>
    builtInStaffRoles[staffRoleKey(role)]?.department ?? 'Flexible Desk';
