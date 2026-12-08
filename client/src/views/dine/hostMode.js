import { useCallback } from 'react';

// Host mode hides every price on every phone at the table, so someone treating guests can let them
// choose freely. The restaurant's server holds it for the visit: a 4-digit PIN on another phone shows
// prices on that phone, and on the host's own phone it ends host mode for everyone.
export default function useHostMode(api, state, reload) {
  const start = useCallback(
    async (pin) => {
      await api.hostStart(pin);
      await reload();
    },
    [api, reload]
  );
  const unlock = useCallback(
    async (pin) => {
      await api.hostUnlock(pin);
      await reload();
    },
    [api, reload]
  );
  // Anyone who opens the table's page during host mode starts without prices.
  const inviteLink = `${window.location.origin}${window.location.pathname}`;
  return { on: Boolean(state?.on), hidden: Boolean(state?.hidden), role: state?.role || '', start, unlock, inviteLink };
}
