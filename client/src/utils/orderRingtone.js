// Ringtone for new online orders (2026-12-02). Synthesised with the Web Audio API, so there is no
// audio file to download or host, and it works offline. It repeats until stopRinging() is called.
//
// Browsers only let a page make sound after the user has touched it once (autoplay policy), so
// unlockAudio() must be called from a click/tap/key handler. isAudioReady() tells the caller
// whether sound will actually come out, so the alert can show a "tap to enable sound" prompt.

const STYLE_KEY = 'onlineOrderSoundStyle';
const VOLUME_KEY = 'onlineOrderSoundVolume';

export const SOUND_STYLES = [
  { id: 'ring', label: 'Phone ring (treeng-treeng)' },
  { id: 'bell', label: 'Service bell' },
  { id: 'chime', label: 'Soft chime' }
];

// Length of one repeat of each sound, in seconds (silence at the end included).
const CYCLE_SECONDS = { ring: 3, bell: 2.6, chime: 2.4 };

let audioContext = null;
let loopTimer = null;
let master = null;
let ringing = false;

function getContext() {
  if (typeof window === 'undefined') return null;
  if (!audioContext) {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    audioContext = new Ctor();
  }
  return audioContext;
}

export function getSoundStyle() {
  try {
    const saved = localStorage.getItem(STYLE_KEY);
    return SOUND_STYLES.some((s) => s.id === saved) ? saved : 'ring';
  } catch (e) {
    return 'ring';
  }
}

export function setSoundStyle(style) {
  try {
    localStorage.setItem(STYLE_KEY, SOUND_STYLES.some((s) => s.id === style) ? style : 'ring');
  } catch (e) {
    /* storage unavailable: the default is used */
  }
}

export function getSoundVolume() {
  try {
    const saved = Number(localStorage.getItem(VOLUME_KEY));
    return Number.isFinite(saved) && saved >= 0.1 && saved <= 1 ? saved : 0.8;
  } catch (e) {
    return 0.8;
  }
}

export function setSoundVolume(volume) {
  try {
    localStorage.setItem(VOLUME_KEY, String(Math.min(1, Math.max(0.1, Number(volume) || 0.8))));
  } catch (e) {
    /* storage unavailable: the default is used */
  }
}

// Call from a user gesture. Resolves to true when sound can play.
export async function unlockAudio() {
  const ctx = getContext();
  if (!ctx) return false;
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch (e) {
      return false;
    }
  }
  return ctx.state === 'running';
}

export function isAudioReady() {
  return Boolean(audioContext) && audioContext.state === 'running';
}

// One strike of a bell-like partial set: fast attack, exponential decay.
function strike(ctx, out, when, frequencies, seconds, level) {
  frequencies.forEach(([freq, weight]) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, when);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(level * weight, when + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + seconds);
    osc.connect(gain);
    gain.connect(out);
    osc.start(when);
    osc.stop(when + seconds + 0.05);
  });
}

// "Treeeng ... treeeng": two bursts of two tones with a fast 25 Hz flutter, like a desk phone.
function ringBurst(ctx, out, when, seconds, level) {
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, when);
  amp.gain.exponentialRampToValueAtTime(level, when + 0.015);
  amp.gain.setValueAtTime(level, when + seconds - 0.05);
  amp.gain.exponentialRampToValueAtTime(0.0001, when + seconds);
  amp.connect(out);

  const flutter = ctx.createGain();
  flutter.gain.value = 0.5;
  const lfo = ctx.createOscillator();
  const lfoDepth = ctx.createGain();
  lfo.frequency.value = 25;
  lfoDepth.gain.value = 0.5;
  lfo.connect(lfoDepth);
  lfoDepth.connect(flutter.gain);
  flutter.connect(amp);

  [1180, 1560].forEach((freq) => {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    osc.connect(flutter);
    osc.start(when);
    osc.stop(when + seconds + 0.05);
  });
  lfo.start(when);
  lfo.stop(when + seconds + 0.05);
}

function scheduleCycle(ctx, out, style, now) {
  if (style === 'bell') {
    const partials = [
      [880, 1],
      [1760, 0.5],
      [2217, 0.35],
      [3160, 0.2]
    ];
    strike(ctx, out, now, partials, 1.3, 0.5);
    strike(ctx, out, now + 0.55, partials, 1.3, 0.5);
    return;
  }
  if (style === 'chime') {
    strike(
      ctx,
      out,
      now,
      [
        [784, 1],
        [1568, 0.3]
      ],
      0.9,
      0.55
    );
    strike(
      ctx,
      out,
      now + 0.4,
      [
        [1047, 1],
        [2094, 0.3]
      ],
      1.1,
      0.55
    );
    strike(
      ctx,
      out,
      now + 0.8,
      [
        [1319, 1],
        [2638, 0.3]
      ],
      1.3,
      0.55
    );
    return;
  }
  ringBurst(ctx, out, now, 0.8, 0.55);
  ringBurst(ctx, out, now + 1.05, 0.8, 0.55);
}

function playOnce(style, volume) {
  const ctx = getContext();
  if (!ctx || ctx.state !== 'running') return false;
  if (!master) {
    master = ctx.createGain();
    master.connect(ctx.destination);
  }
  master.gain.cancelScheduledValues(ctx.currentTime);
  master.gain.setValueAtTime(volume, ctx.currentTime);
  scheduleCycle(ctx, master, style, ctx.currentTime + 0.02);
  return true;
}

// Several tabs of the same browser would all ring at once. One tab at a time holds a short
// "ringer" lease in localStorage; the others stay silent, and take over if that tab closes.
const TAB_ID = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const LEASE_KEY = 'onlineOrderRingerTab';
const LEASE_MS = 4500;

function holdsRingerLease() {
  try {
    const now = Date.now();
    const current = JSON.parse(localStorage.getItem(LEASE_KEY) || 'null');
    if (!current || current.id === TAB_ID || now - current.at > LEASE_MS) {
      localStorage.setItem(LEASE_KEY, JSON.stringify({ id: TAB_ID, at: now }));
      return true;
    }
    return false;
  } catch (e) {
    return true; // storage blocked: ring rather than stay silent
  }
}

function releaseRingerLease() {
  try {
    const current = JSON.parse(localStorage.getItem(LEASE_KEY) || 'null');
    if (current?.id === TAB_ID) localStorage.removeItem(LEASE_KEY);
  } catch (e) {
    /* nothing to release */
  }
}

// Rings now and then again every cycle until stopRinging(). Safe to call repeatedly.
export function startRinging() {
  if (ringing) return;
  ringing = true;
  const tick = () => {
    if (!ringing) return;
    if (holdsRingerLease()) playOnce(getSoundStyle(), getSoundVolume());
    loopTimer = window.setTimeout(tick, (CYCLE_SECONDS[getSoundStyle()] || 3) * 1000);
  };
  tick();
}

export function stopRinging() {
  ringing = false;
  if (loopTimer) window.clearTimeout(loopTimer);
  loopTimer = null;
  releaseRingerLease();
  if (master && audioContext) {
    master.gain.cancelScheduledValues(audioContext.currentTime);
    master.gain.setTargetAtTime(0, audioContext.currentTime, 0.02);
  }
}

export function isRinging() {
  return ringing;
}

// Plays one cycle of the chosen sound (settings page "Test sound").
export async function previewSound(style, volume) {
  const ready = await unlockAudio();
  if (!ready) return false;
  return playOnce(style || getSoundStyle(), volume || getSoundVolume());
}

// "Open the KOT print screen as soon as I accept an order" — a per-device choice (a counter tablet turns it
// on, a manager's phone leaves it off). Browsers cannot print silently, so this opens the print preview.
const AUTO_KOT_KEY = 'onlineOrderAutoKot';

export function getAutoKot() {
  try {
    return localStorage.getItem(AUTO_KOT_KEY) === '1';
  } catch (e) {
    return false;
  }
}

export function setAutoKot(on) {
  try {
    localStorage.setItem(AUTO_KOT_KEY, on ? '1' : '0');
  } catch (e) {
    /* storage unavailable: stays off */
  }
}
