import { useEffect, useRef } from 'react';

// How long after Ctrl + K the L still counts.
const WAIT_MS = 1500;

// Calls onToggle for Ctrl + K then L (Cmd on a Mac). The browser's own use of those keys is stopped
// only for this chord, so Ctrl + L on its own still goes to the address bar.
export default function useCategorySearchKey(onToggle) {
  // The latest callback, so the listener is added only once.
  const toggle = useRef(onToggle);
  toggle.current = onToggle;

  useEffect(() => {
    let pressedK = 0;
    const handleKey = (event) => {
      const key = String(event.key || '').toLowerCase();
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) {
        if (key !== 'control' && key !== 'meta') pressedK = 0;
        return;
      }
      if (key === 'k') {
        event.preventDefault();
        pressedK = Date.now();
      } else if (key === 'l' && Date.now() - pressedK < WAIT_MS) {
        event.preventDefault();
        pressedK = 0;
        // Holding the keys down must not switch it on and off again and again.
        if (!event.repeat) toggle.current();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, []);
}
