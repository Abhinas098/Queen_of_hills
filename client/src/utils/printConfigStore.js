// Plain-JS mirror of the current tenant's printConfig (company header for receipts).
//
// printConfig lives in JWTContext's React state (useAuth()), NOT in the Redux store —
// there is no "account" slice registered in store/reducer.js. Code that needs the
// company header outside a React component (e.g. thermal receipt builders) has no way
// to reach React Context, so JWTProvider mirrors printConfig here on every change and
// this module is read directly instead.
let current = null;

export function setPrintConfig(printConfig) {
  current = printConfig || null;
}

export function getPrintConfig() {
  return current;
}

let menu = [];

export function setPrintMenu(menuItems) {
  menu = menuItems || [];
}

export function getPrintMenu() {
  return menu;
}
