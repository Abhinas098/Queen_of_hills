import 'data/ops_models.dart';

/// Kitchen Display rules, ported 1:1 from the web `CookingStationCard` / `EditTicketDialog`
/// (client/src/views/restaurant/kitchen). Pure functions so they can be unit-tested.

/// Web `parsePrepSeconds`: "20m" / "12 min" / "15 mins" → seconds; a bare number is minutes;
/// blank or unparsable → 20 minutes.
int prepSeconds(String label) {
  final s = label.trim();
  if (s.isEmpty) return 20 * 60;
  final m = RegExp(r'(\d+)\s*m', caseSensitive: false).firstMatch(s);
  if (m != null) return int.parse(m.group(1)!) * 60;
  final lead = RegExp(r'^\d+').stringMatch(s);
  final n = lead == null ? null : int.tryParse(lead);
  return n == null ? 20 * 60 : n * 60;
}

/// "Est. …" / "… prep" tag text (web: `item.prepTime || '20m'`).
String prepTagLabel(KotItem i) => i.prepTimeLabel.trim().isEmpty ? '20m' : i.prepTimeLabel.trim();

/// Seconds since the ticket was sent (never negative).
int elapsedSeconds(String sentAt, DateTime now) {
  final d = DateTime.tryParse(sentAt);
  if (d == null) return 0;
  final s = now.difference(d.toLocal()).inSeconds;
  return s < 0 ? 0 : s;
}

/// Web `formatElapsed`: `3h 5m` · `12m 40s` · `38s`.
String formatElapsed(int sec) {
  final h = sec ~/ 3600;
  final m = (sec % 3600) ~/ 60;
  final s = sec % 60;
  if (h > 0) return '${h}h ${m}m';
  if (m > 0) return '${m}m ${s}s';
  return '${s}s';
}

/// Key of one item on one ticket (manual "done" marks live in memory, keyed by this).
String itemKey(KitchenTicket t, KotItem i) => '${t.id}:${i.id}';

/// An item counts as prepared when the kitchen marked it done, or its prep time has elapsed
/// since the ticket was sent (web: `item.done || elapsedSec >= prepSec`).
bool itemPrepared(KitchenTicket t, KotItem i, DateTime now, Set<String> manualDone) =>
    i.done || manualDone.contains(itemKey(t, i)) || elapsedSeconds(t.sentAt, now) >= prepSeconds(i.prepTimeLabel);

/// Web kitchen/barItems.js `isBarCategory`: "bar" must be a word of its own, so "Barbeque" still
/// reaches the kitchen ("bar", "bar-beer" are bar).
bool isBarWordCategory(String category) => RegExp(r'(^|[^a-z])bar([^a-z]|$)', caseSensitive: false).hasMatch(category);

/// Web Kitchen.jsx with separate BOT on (Tenant.botEnabled): drinks are the bar's work, so their lines
/// are left out, and a ticket with only drinks is not shown.
List<KitchenTicket> withoutBotItems(List<KitchenTicket> tickets) => [
      for (final t in tickets)
        if (t.items.every((i) => !i.bot))
          t
        else if (t.items.any((i) => !i.bot))
          t.withItems([for (final i in t.items) if (!i.bot) i])
    ];

/// Web `withoutBarItems` (Tenant.barItemsHiddenFromKdsEnabled): tickets without their bar items; a
/// ticket with only bar items is left out. Only the screen changes — the saved ticket stays whole.
/// [categoryOf] maps a ticket line's item id to its category (menu, else the Open Item's own line).
List<KitchenTicket> withoutBarItems(List<KitchenTicket> tickets, String Function(String itemId) categoryOf) => [
      for (final t in tickets)
        if (t.items.every((i) => !isBarWordCategory(categoryOf(i.itemId))))
          t
        else if (t.items.any((i) => !isBarWordCategory(categoryOf(i.itemId))))
          t.withItems([for (final i in t.items) if (!isBarWordCategory(categoryOf(i.itemId))) i])
    ];

/// Web Kitchen.jsx SERVED_VISIBLE_MS: a served card stays 10 s (from the tap on this screen, else
/// `completedAt`), then it is hidden from the KDS for everyone. Nothing is deleted.
const servedVisible = Duration(seconds: 10);

DateTime servedTimeOf(KitchenTicket t, Map<String, DateTime> servedHere) =>
    servedHere[t.id] ?? DateTime.tryParse(t.completedAt)?.toLocal() ?? DateTime.fromMillisecondsSinceEpoch(0);

bool servedGone(KitchenTicket t, DateTime now, Map<String, DateTime> servedHere) =>
    t.status == 'served' && !now.isBefore(servedTimeOf(t, servedHere).add(servedVisible));

/// Every non-cancelled item prepared (web `allItemsPrepared`) — a cooking ticket then moves to Ready.
bool allItemsPrepared(KitchenTicket t, DateTime now, Set<String> manualDone) =>
    t.items.isNotEmpty && t.items.every((i) => i.cancelled || itemPrepared(t, i, now, manualDone));
