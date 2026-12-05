import { useEffect, useRef } from 'react';

// The dialog the order screen is in may still be opening.
const OPEN_DELAY_MS = 150;

const isTyping = (element) => Boolean(element) && (element.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(element.tagName));
// A dialog, menu or picker on top of the search box.
const isCovered = (input) => {
  const layers = [...document.querySelectorAll('.MuiDialog-root, .MuiPopover-root, .MuiDrawer-modal')];
  const top = layers[layers.length - 1];
  return Boolean(top) && !top.contains(input);
};

// Lets staff type in the menu search without clicking it: the box is focused when the order screen
// opens, and a letter or number typed anywhere else on it goes there too. Not on touch screens,
// where focusing would open the on-screen keyboard.
export default function useSearchFocus() {
  const inputRef = useRef(null);

  useEffect(() => {
    if (!window.matchMedia?.('(pointer: fine)').matches) return undefined;

    const focusSearch = () => {
      const input = inputRef.current;
      // Never takes the cursor out of another field, and skips a hidden copy of the list.
      if (!input || !input.offsetParent || isTyping(document.activeElement) || isCovered(input)) return;
      input.focus({ preventScroll: true });
    };
    const timer = window.setTimeout(focusSearch, OPEN_DELAY_MS);

    const handleKey = (event) => {
      // Space is left alone: it presses the focused button.
      if (event.ctrlKey || event.metaKey || event.altKey || event.key?.length !== 1 || event.key === ' ') return;
      // Focus moves during keydown, so this same letter is typed into the box.
      focusSearch();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', handleKey);
    };
  }, []);

  return inputRef;
}
