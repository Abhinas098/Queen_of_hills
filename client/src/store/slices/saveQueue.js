// One save at a time per key, always of the latest state. Fast edits are collected for a moment;
// edits made while a save is on its way go out together as soon as it returns, so an older request
// can never arrive after a newer one.
export default function createSaveQueue({ delay = 250 } = {}) {
  const lanes = new Map(); // key -> { next, timer, running }

  const start = (key) => {
    const lane = lanes.get(key);
    if (!lane) return Promise.resolve(true);
    clearTimeout(lane.timer);
    if (lane.running || !lane.next) return lane.running || Promise.resolve(true);

    lane.running = (async () => {
      let saved = true;
      while (saved && lane.next) {
        const send = lane.next;
        lane.next = null;
        saved = await Promise.resolve()
          .then(send)
          .catch(() => false);
      }
      // After a failure the later edits were built on the failed one, so they go with it.
      lanes.delete(key);
      return saved;
    })();
    return lane.running;
  };

  return {
    // `send` must read what to save when it runs, and resolve false when the save failed.
    push(key, send) {
      const lane = lanes.get(key) || {};
      lanes.set(key, lane);
      lane.next = send;
      clearTimeout(lane.timer);
      lane.timer = setTimeout(() => start(key), delay);
    },

    // Sends at once and resolves when everything queued is saved. False if a save failed.
    flush(key) {
      const keys = key ? [key] : [...lanes.keys()];
      return Promise.all(keys.map(start)).then((results) => results.every(Boolean));
    },

    // Forgets what has not been sent yet and waits for what is already on its way.
    async drop(key) {
      const lane = lanes.get(key);
      if (!lane) return;
      clearTimeout(lane.timer);
      lane.next = null;
      if (lane.running) await lane.running;
      else lanes.delete(key);
    },

    pending: () => lanes.size > 0
  };
}
