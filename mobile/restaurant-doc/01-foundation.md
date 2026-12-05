# 01 · Foundation

Login, session, tenant context, permissions, networking, error handling, offline, and the **design rules every screen must follow**.

## 1. Features and actions

| Feature | Status | What the user can do / what it does |
|---|---|---|
| Sign in | ✅ | Phone or email + password. Wrong password shows the server's message; offline shows a network message |
| Full profile after sign-in | ✅ | App calls `GET /auth/me` right after login (login alone has no permissions or tenant switches). If it fails, sign-in fails cleanly |
| Session restore | ✅ | Splash while restoring; cached profile used if offline, refreshed from `/auth/me` |
| Session expiry | ✅ | Any 401 clears the session, returns to login and explains "Session expired" once |
| Sign out | ✅ | Clears token and profile; all cached data rebuilds for the next user |
| Remember login ID | ✅ | Only the ID (plain prefs); password is never stored |
| Offline banner | 🟡 | Red strip above the app when the device has no network |

## 2. Tenant / company context (do not break)

- The tenant is decided by the **server from the login token**. The app sends only `Authorization: Bearer …`.
- The app **never stores or sends `X-Tenant-ID`** (the server prefers that header over the token — a stale value would show another tenant's data). A legacy stored value is deleted on boot, login and logout.
- Every data provider (`restaurantRepoProvider`, `cartProvider`) depends on the signed-in user id, so changing user rebuilds floor, menu, kitchen and cart from scratch.
- No tenant IDs are hard-coded anywhere.

## 3. Permissions and tenant modules

Visibility rule = **permission AND module** (`Gate` in `lib/core/auth/permissions.dart`):

| Route | Permission (any of) | Tenant module (any of) |
|---|---|---|
| `/floor` | `table`, `pos` | `restaurant` |
| `/orders` | `order`, `table`, `pos` | `kitchen` |
| `/kitchen` | `kitchen` | `kitchen` |
| `/takeaway` | `order` | `takeaway` |
| `/menu` | `menu-management` | `restaurant`, `takeaway` |
| `/inventory` | `inventory` | `restaurant-inventory` |
| `/masters` | `menu-management` | `portion-control` |
| `/staff` | `staff` | `staff` |
| `/reports…` | `restaurant-report` | `reports` |

- The user's permissions are the server's `accessControl.allowedKeys` (e.g. a cashier = `pos, table, order`). A super admin bypasses permissions **but not the tenant plan**.
- The same rule drives the router (deep links bounce to Dashboard), bottom nav, More grid and dashboard quick actions.
- UI hiding is convenience only — the server remains the real guard.

## 4. API used here

| Call | Purpose |
|---|---|
| `POST /auth/login` | Sign in (`{contactValue, password, isMobile:true}`) |
| `GET /auth/me` | Full profile: permissions, `printConfig` (tenant switches), modules |
| `POST /auth/logout` | Best-effort sign-out |

Tenant switches the app reads from `printConfig`: `gstRegistered`, `vatRegistered`, `serviceChargeEnabled`, `serviceChargePercent`, `discountReasonMandatory`, `rateOptionsEnabled`.

## 5. Error handling

- `errorMessage(e)` (`core/network/api_exception.dart`) is the **only** way to show an error. Server messages pass through; parse/null/state errors become a friendly line.
- `main.dart` has a global guard: uncaught errors are swallowed in release, and a widget that throws shows a small "This section could not be displayed" card instead of Flutter's red/grey box.
- Every list screen has loading (skeleton), empty, error + retry states.
- **Never swallow an error silently** (`catch (_) {}`) on a write path. Show it, with Retry if it can be retried (see KOT retry).

## 5a. Known layout trap

The theme gives every `FilledButton` an **infinite minimum width**. Inside a `Row` this crashes layout ("BoxConstraints forces an infinite width"). Always add `style: FilledButton.styleFrom(minimumSize: const Size(64, 40))` to a button placed in a `Row`.

## 6. Pending in this area

See `06` → Foundation: token refresh, certificate pinning, remove cleartext HTTP for store release.

## 7. Design-system consistency rules (every screen)

Tokens live in `lib/core/theme/`. **No hard-coded colours, radii, paddings or fonts in screens.**

| Thing | Rule |
|---|---|
| Brand | Primary burnt-orange `AppColors.primary #FF6B35`; ink `#1E293B`; canvas `#F8FAFC`; font **Inter** |
| Spacing | `AppSpacing` (4 / 8 / 12 / 16 / 20 / 24 / 32); screen side padding 16 |
| Radius | Cards 16, buttons 14, chips fully round (`radiusLg/Md`) |
| Touch target | At least 48 (`AppSpacing.touchTarget`) |
| Text | `AppText.h1/h2/h3/title/body/bodySm/caption/label` only |
| Cards | White `Card`, 1px `AppColors.line` border, no heavy shadows. Most important info first, status chip top-right, primary action last |
| Status | Always `StatusChip(status)` — shows the **server's own status name**, never a renamed one |
| Veg / non-veg | `DietMark` |
| Section titles | `SectionHeader` |
| Loading | `ListSkeleton` / `CardSkeleton` — never a blank screen or lone spinner for a list |
| Empty / Error | `EmptyState` / `ErrorState(onRefresh)` |
| Messages | `showAppSnack(context, msg, error:)`; actionable failures use `actionLabel` + `onAction` |
| Confirm | `confirmDialog(...)` for any destructive action (`danger: true`) |
| Forms | Bottom sheet, `isScrollControlled`, keyboard-safe bottom padding, required fields marked `*`, submit button disabled/“Saving…” while busy (no double submit) |
| Money / dates | `inr()` / `inr0()`, `dayStr()`, `timeAgo()` from `core/utils/format.dart` |
| Navigation | `go_router`; detail screens push; Android back must always work; no dead ends |
| Motion | Short (`AppSpacing.fast/normal`), no decorative animation on long lists |
| Responsive | Test at 320 px wide: no horizontal scroll, buttons never clipped, text ellipsizes |
