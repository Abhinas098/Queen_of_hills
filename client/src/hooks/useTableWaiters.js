import { useEffect, useState } from 'react';

import { fetchTableWaiters } from '../api/restaurant';

const NONE = { waiters: [], me: null };

// The waiters a table can be given to, and which one the logged-in person is (`me`). Read again each
// time `enabled` turns on, so a dialog shows who is on duty now. A failed read leaves the list empty.
export default function useTableWaiters(enabled = true) {
  const [data, setData] = useState(NONE);

  useEffect(() => {
    if (!enabled) return undefined;
    let current = true;
    fetchTableWaiters()
      .then((next) => current && setData(next))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [enabled]);

  return data;
}
