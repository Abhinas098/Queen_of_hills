// Whether category search is on, remembered on this browser. Storage can be blocked; search then
// simply starts off.
const KEY = 'serveops.pos.categorySearch';

export function readCategorySearch() {
  try {
    return window.localStorage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
}

export function saveCategorySearch(on) {
  try {
    if (on) window.localStorage.setItem(KEY, 'on');
    else window.localStorage.removeItem(KEY);
  } catch {
    // The mode still works until the page is closed.
  }
}
