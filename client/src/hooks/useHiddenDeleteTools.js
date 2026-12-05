import { useEffect, useState } from 'react';

const SEQUENCE = ['KeyD', 'KeyL', 'KeyT'];

// "Delete Items" and "Trash" of an import dialog stay hidden until Ctrl+Shift+Alt is held and D, L, T
// are typed; typing it again hides them. Closing the dialog (`open` false) hides them too. This only
// keeps them out of the way: who may delete is still decided by the server.
export default function useHiddenDeleteTools(open) {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    let typed = 0;
    const onKeyDown = (event) => {
      if (/^(Control|Shift|Alt|Meta)/.test(event.code)) return;
      if (!(event.ctrlKey && event.shiftKey && event.altKey)) {
        typed = 0;
        return;
      }
      event.preventDefault();
      if (event.repeat) return;
      // The key position is read, because Alt can change the character.
      if (event.code === SEQUENCE[typed]) typed += 1;
      else typed = event.code === SEQUENCE[0] ? 1 : 0;
      if (typed === SEQUENCE.length) {
        typed = 0;
        setShown((value) => !value);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      setShown(false);
    };
  }, [open]);

  return shown;
}
