# Agent Rules — ServeOps

These rules apply to every coding session. Follow them without exception.

---

## 1. Understand inter-module relationships before touching anything

Before writing a single line of code, read `project brain/brain.md` in full.
Identify every module that touches the feature being changed — models, controllers, routes, client components, Redux state, hooks, utility functions, and print paths.
A change that looks isolated (e.g. a flag on the tenant schema) almost always has downstream effects in billing, printing, auth responses, and UI dialogs.
Do not start coding until the full blast radius is mapped.

---

## 2. Make changes in every interrelated module — use grep to find them, not memory

Never rely on memory or assumptions to decide which files need changing. Memory is wrong. Grep is always right.

### The process — follow it for every feature or fix:

**Step 1 — Identify the artifact being changed.**
Name the thing: a field (`gstRegistered`), a function (`buildThermalReceiptHtml`), a prop (`cgstAmount`), a flag, a schema field. Be specific.

**Step 2 — Grep the entire codebase for every usage of that artifact.**
```
grep -r "artifactName" client/ server/
```
This is not optional. Run it before writing a single line of code. The grep output IS the blast radius. Every hit is a potential file that needs updating.

**Step 3 — For each hit, read the file and decide: does it need to change?**
Do not assume a file is fine without reading it. The answer must come from reading, not guessing. If it uses the artifact, ask: does this path correctly handle the new behaviour?

**Step 4 — If you change a function's signature or return shape, grep for every CALLER of that function.**
A changed function has callers. A changed prop has consumers. Grep for those too, and repeat Step 3 for each one.

**Step 5 — Do not stop until the grep list is exhausted.**
Only when every hit from Step 2 and Step 4 has been read and either updated or confirmed as unaffected may you move on.

### Why this works regardless of how many files exist

This rule does not enumerate files. It does not assume you know the codebase. It does not have a hardcoded checklist that will go stale. It works for 4 files, 14 files, or 40 files. It works for billing, auth, menu, staff, or any future module. It works in a session where the codebase has grown since the last time brain.md was updated.

The grep is the checklist. Run it first. Follow every hit. Declare done only when the list is empty.

---

## 3. Use established patterns — never introduce new ones without checking

Before importing a library or using a new hook/pattern, check how existing components solve the same problem.
Example: this codebase uses `useAuth()` to access `printConfig` — NOT `useSelector`. Introducing `useSelector` with an unverified store path caused a hard crash across multiple modules.
Always grep for how similar data is accessed elsewhere before writing new access patterns.

---

## 4. Write a comprehensive session summary after every significant change

After completing a feature or fix, create or update a summary file at:
`.claude/session-notes/YYYY-MM-DD-<feature>.md`

The summary must include:
- What was changed and why
- Every file touched, with a one-line description of the change
- Any new fields, flags, or API params introduced
- Known edge cases or things left out deliberately
- How to test the feature end-to-end

This ensures the next session starts with full context and no re-walkthrough is needed.

---

## 5. Update brain.md when adding new features

If a new field, module, flag, flow, or architectural pattern is introduced, update `project brain/brain.md` in the same session.
The brain file is the single source of truth for how this codebase works.
Stale brain documentation is worse than no documentation — it misleads future sessions.
Specifically update: schema sections, flow diagrams, cross-module dependency matrix, and any relevant architectural principles.

---

## 6. Run a sanity check before declaring work complete

After all changes are made, perform the following checks before telling the user the task is done:

- **Grep check**: search for the new field/flag/function across all relevant files to confirm it is wired end-to-end with no missing link
- **Crash path check**: for every component touched, verify that no new `undefined` access has been introduced (e.g. optional chaining on nullable state, correct Redux slice names, correct hook usage)
- **Backward compatibility check**: confirm that existing behaviour for unaffected tenants/modules is unchanged (e.g. new boolean flags default to `false` so old records behave as before)
- **Print path check**: if billing or printing is involved, grep for every renderer of the affected field (e.g. `cgstAmount`, `taxAmount`, `gstRegistered`) and confirm each hit is either gated correctly or confirmed as not needing a change — do not assume you already know which files are involved
- **Module isolation check**: confirm that a change in one tenant's config cannot affect another tenant

Only after passing all of the above checks report the work as complete.

---

## 7. Never assume a state path — verify it

When accessing Redux store state, always check the store configuration or grep for how other components access the same slice.
Never guess a state key like `state.account` — verify it from the store setup files before using it.
Prefer the established hook (`useAuth`, `useSelector` with a verified path, etc.) that the rest of the codebase already uses.

---

## 9. Form fields — static Typography label above TextField; colored gradient dialog header

### 9a. Field label pattern

Never use the `label` prop on `TextField` in form dialogs. MUI's floating label animates in/out of the border notch and causes visual confusion.

**Always use a static `Typography` above the field:**

```jsx
<Stack spacing={0.75}>
  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary' }}>Room No. *</Typography>
  <TextField fullWidth value={form.roomNumber} onChange={...}
    sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
</Stack>
```

`InputLabelProps={{ shrink: true }}` is still required for `type="date"` / `type="time"` fields only.

### 9b. Dialog header pattern

All Add/Edit dialogs in this project use a colored gradient header. Structure:

```jsx
<Dialog fullWidth maxWidth="sm" PaperProps={{ sx: { borderRadius: 4, overflow: 'hidden' } }}>
  <DialogTitle sx={{ p: 0 }}>
    <Box sx={{ background: 'linear-gradient(135deg, #START 0%, #END 100%)', px: 3, py: 2.5 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Stack direction="row" spacing={2} alignItems="center">
          <Box sx={{ width: 48, height: 48, borderRadius: 2.5, bgcolor: 'rgba(255,255,255,0.15)', display: 'grid', placeItems: 'center' }}>
            <ModuleIcon sx={{ fontSize: 26, color: '#fff' }} />
          </Box>
          <Box>
            <Typography sx={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>Title</Typography>
            <Typography sx={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', mt: 0.3 }}>Subtitle</Typography>
          </Box>
        </Stack>
        <IconButton size="small" onClick={onClose}
          sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.12)', borderRadius: 2, '&:hover': { bgcolor: 'rgba(255,255,255,0.22)' } }}>
          <CloseRoundedIcon fontSize="small" />
        </IconButton>
      </Stack>
    </Box>
  </DialogTitle>
  <DialogContent sx={{ p: 3, bgcolor: 'grey.50' }}>
    {/* form fields */}
  </DialogContent>
  <DialogActions sx={{ px: 3, py: 2, bgcolor: '#fff', borderTop: '1px solid', borderColor: 'divider' }}>
    <Button color="secondary" sx={{ borderRadius: 2 }}>Cancel</Button>
    <Button variant="contained"
      sx={{ borderRadius: 2, px: 3, background: 'linear-gradient(135deg, #START 0%, #END 100%)', '&.Mui-disabled': { background: 'rgba(0,0,0,0.12)' } }}>
      Save
    </Button>
  </DialogActions>
</Dialog>
```

Pick a gradient color that matches the module context (see brain.md §12 for the hotel color table).

---

## 8. Features that do not apply must be absent — not zeroed out

When a feature does not apply to a given entity (e.g. GST for a non-registered company, a module not in a tenant's plan), remove it entirely from calculations, UI, and output. Do not compute it, set it to zero, and then conditionally hide it.

**Wrong approach — zero and hide:**
- Calculate `taxAmount = 0` when not registered
- Then show/hide the row based on `taxAmount > 0`

This is wrong because: zero and absent are not the same thing. A non-registered company's bill must not contain GST rows at all — not even as `Rs.0.00`. Showing zeroed rows implies the entity is subject to that feature, which may be legally or functionally incorrect. And hiding based on a computed zero is fragile — the computed value can be non-zero in edge cases, causing the row to leak through.

**Correct approach — exclude entirely:**
- If the feature does not apply, skip the calculation entirely
- Do not render the UI section at all
- Do not include the field in the print output or API payload

For a registered company GST calculates and shows normally. For a non-registered company there is no GST section anywhere — not in the dialog, not on the thermal receipt, not in the printed invoice.

**This applies to any future conditional feature:**
- A module not in a tenant's plan → its UI, routes, and API responses should not exist for that tenant, not return empty data
- A payment method not available for a plan → remove it from the options, do not show it disabled
- An optional invoice section → either it is there with real data, or it is not there at all

---

## 10. Every UI component must be fully responsive — mobile first

**This is a non-negotiable project standard.** Every dialog, page, and component must work correctly on mobile viewports (≥ 320 px) without horizontal scroll, clipped buttons, or overflowing text.

### Mandatory patterns:

**Dialogs on mobile:**
- Always use `fullScreen={isMobile}` (via `useMediaQuery(theme.breakpoints.down('sm'))`) so dialogs fill the screen on phones.
- Set `borderRadius: isMobile ? 0 : 4` on `PaperProps` to match fullscreen expectation.
- Reduce `DialogContent` padding: `p: { xs: 2, sm: 3 }`.
- Reduce `DialogActions` padding: `px: { xs: 2, sm: 3 }`.

**Dialog footer (DialogActions) with chips + buttons:**
- Never put info chips and action buttons in a single `direction="row" justifyContent="space-between"` — they will collide on narrow screens.
- Always split into two vertical `Stack` rows: chips row first (conditionally rendered), buttons row second (`justifyContent="flex-end"`).
- Buttons row must use `flexWrap="wrap"` so it never overflows.

**Grid layouts:**
- Always specify both `xs` and `sm` (or larger) breakpoints on every `Grid size` prop. Never leave a grid item without an `xs` value.
- Default to `xs: 12` (full width) and narrow on `sm` / `md`.

**Text and chips in headers:**
- Subtitle / meta-chip rows must use `flexWrap: 'wrap'` so they wrap rather than overflow.

**Imports needed:**
```js
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
// In component:
const theme    = useTheme();
const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
```

Apply these patterns to every new dialog or page. When touching an existing component, fix any responsiveness issues found in scope.

---

## 11. `useEffect` must come AFTER every derived constant it references

React functional components use `const` for derived values (`const isRoomService = orderType === 'room-service'`). Unlike `useState` / `useRef` hooks (which are hoisted by React's runtime), plain `const` declarations obey JavaScript's Temporal Dead Zone — any code that runs before the declaration (including a `useEffect` callback that fires on mount) will throw:

```
ReferenceError: Cannot access 'isRoomService' before initialization
```

**Rule:** When adding a `useEffect` to an existing component, always place it **after** every `const` / `let` / computed value it reads. Never place a `useEffect` in the state-declaration block at the top if it references derived constants declared further down.

**Example (wrong — causes ReferenceError):**
```js
const [open, setOpen] = useState(false);
const autoOpened = useRef(false);

useEffect(() => {
  if (isRoomService && ...) { ... }   // ← isRoomService not yet declared!
}, [isRoomService]);

// ... many lines later ...
const isRoomService = orderType === 'room-service';  // TDZ violation above
```

**Example (correct):**
```js
const [open, setOpen] = useState(false);
const autoOpened = useRef(false);

// ... all useState/useRef hooks first ...

const isRoomService = orderType === 'room-service';  // declare first

useEffect(() => {
  if (isRoomService && ...) { ... }   // ← safe: declared above
}, [isRoomService]);
```

This applies to ALL derived constants: `isRoomService`, `isDineInOrder`, `showTableSection`, `hasHotelModule`, etc. If a `useEffect` needs one of them, the `useEffect` must live below its declaration in the file.

---

## 12. Folio vs Checkout — two modes for the same restaurant bills endpoint

`GET /api/v1/hotel/bookings/:id/restaurant-bills` serves two callers with different filter needs:

| Caller | Query param | Filter | Purpose |
|---|---|---|---|
| `HotelBillingDialog` (checkout) | *(none)* | `postToRoom: true, settledViaHotel: false` | Only pending room-posted bills to include in hotel checkout |
| `HotelGuestAccountDialog` (folio) | `?folio=true` | `status: { $ne: "void" }` only | Complete history for display — includes UPI/cash paid bills, BTC, everything |

When adding new callers to this endpoint, explicitly choose which mode is correct:
- Use **folio=true** for display/history purposes (guest account, reporting)
- Use **default** (no param) for billing/checkout purposes (only collectable amounts)

Never pass `folio=true` to the billing checkout dialog — it would surface already-paid bills and inflate the checkout total.

---

## 13. Delete throwaway scripts the moment their task is done — do not wait to be told

Any script created purely to answer a one-off question during a session (a `_tmp_*` / `check_*` / `debug_*` file used to inspect data, verify a hypothesis, or print diagnostic output) must be deleted as soon as its output has been read and used. Do not leave it "just in case" and do not wait for the user to notice and ask.

**Rule of thumb — two categories:**

- **Throwaway/diagnostic script** (a root-level or ad-hoc file like `_tmp_check_*.js` / `check_*.js` / `debug_*.js`, created only to inspect data or verify a hypothesis mid-session, never meant to be committed): delete it in the same turn you finish reading its output. No exceptions, no asking.
- **One-time migration/audit/backfill script that lives in `server/scripts/`** (e.g. `backfill*.js`, `audit*.js`, `test*Sandbox.js`): this is a DIFFERENT category — established repo convention (see `2026-08-18-banquet-tally-sync.md`, precedent set by `backfillBusinessDate.js`) is to keep these PERMANENTLY as historical record, even after they've run and been verified. Do NOT delete these once run — leave them in `server/scripts/` indefinitely. Only ever delete one of these if the user explicitly asks to remove it.

At the end of every session, before declaring work complete, scan `git status` for untracked scratch files matching the throwaway pattern and remove them without prompting.
