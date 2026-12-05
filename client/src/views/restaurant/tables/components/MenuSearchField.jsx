import PropTypes from 'prop-types';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import TextField from '@mui/material/TextField';

// How long typing has to pause before the menu is filtered.
const SEARCH_DELAY_MS = 200;

// Holds the typed text itself, so a keystroke re-renders only this box and not the whole POS screen.
// `value` is the search the screen is filtered by; a change to it or to `resetKey` replaces the text.
export default function MenuSearchField({ value, resetKey, onSearch, ...fieldProps }) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState({ value, resetKey });
  const timerRef = useRef(null);
  const sentRef = useRef(value);

  const onSearchRef = useRef(onSearch);
  useLayoutEffect(() => {
    onSearchRef.current = onSearch;
  });

  if (seen.value !== value || seen.resetKey !== resetKey) {
    setSeen({ value, resetKey });
    // Our own search coming back must not overwrite what has been typed since.
    if (seen.resetKey !== resetKey || value !== sentRef.current) setText(value);
  }

  // A search still waiting to be sent is dropped when the screen replaces the text, or on close.
  useEffect(() => () => window.clearTimeout(timerRef.current), [resetKey]);
  useEffect(() => {
    if (value !== sentRef.current) {
      window.clearTimeout(timerRef.current);
      sentRef.current = value;
    }
  }, [value]);

  const send = (next) => {
    sentRef.current = next;
    onSearchRef.current(next);
  };

  const handleChange = (event) => {
    const next = event.target.value;
    setText(next);
    window.clearTimeout(timerRef.current);
    // Clearing the box shows the full menu at once.
    if (!next) send(next);
    else timerRef.current = window.setTimeout(() => send(next), SEARCH_DELAY_MS);
  };

  return <TextField {...fieldProps} value={text} onChange={handleChange} />;
}

MenuSearchField.propTypes = {
  value: PropTypes.string.isRequired,
  resetKey: PropTypes.oneOfType([PropTypes.string, PropTypes.bool]),
  onSearch: PropTypes.func.isRequired
};
