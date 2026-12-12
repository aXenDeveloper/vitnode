import React from "react";

const STORAGE_KEY = "vitnode.notifications.sound";
/** Notifications that land together chime once. */
const MIN_GAP_MS = 600;
const MASTER_GAIN = 0.35;

let context: AudioContext | null = null;
let lastPlayedAt = -Infinity;
const listeners = new Set<() => void>();

const readEnabled = () => {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);

  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
};

/** Whether this device chimes for new notifications. On by default. */
export const useNotificationSoundEnabled = () =>
  React.useSyncExternalStore(subscribe, readEnabled, () => true);

/** Turns the chime on or off for this browser, in every open tab. */
export const setNotificationSoundEnabled = (enabled: boolean) => {
  try {
    if (enabled) window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, "off");
  } catch {
    return;
  }
  listeners.forEach(listener => {
    listener();
  });
};

const getContext = () => {
  if (context) return context;
  if (typeof window.AudioContext !== "function") return null;
  context = new AudioContext();

  return context;
};

/** A decaying sine partial: `freq` glides down from `freq * bend`. */
const partial = (
  ctx: AudioContext,
  out: AudioNode,
  {
    at,
    bend = 1,
    decay,
    freq,
    gain,
  }: { at: number; bend?: number; decay: number; freq: number; gain: number },
) => {
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.frequency.setValueAtTime(freq * bend, at);
  osc.frequency.exponentialRampToValueAtTime(freq, at + 0.05);
  amp.gain.setValueAtTime(0, at);
  amp.gain.linearRampToValueAtTime(gain, at + 0.002);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + decay);
  osc.connect(amp).connect(out);
  osc.start(at);
  osc.stop(at + decay + 0.02);
};

/** The hammer's tick: a few milliseconds of band-passed noise. */
const click = (ctx: AudioContext, out: AudioNode, at: number) => {
  const length = Math.ceil(ctx.sampleRate * 0.01);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;

  const source = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const amp = ctx.createGain();
  source.buffer = buffer;
  filter.type = "bandpass";
  filter.frequency.value = 5000;
  filter.Q.value = 1.5;
  amp.gain.setValueAtTime(0.16, at);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + 0.006);
  source.connect(filter).connect(amp).connect(out);
  source.start(at);
};

/** A small bell struck once: G6 with bell overtones and a twin 5 Hz sharp. */
const strikeBell = (ctx: AudioContext) => {
  const at = ctx.currentTime + 0.01;
  const out = ctx.createGain();
  out.gain.value = MASTER_GAIN;
  out.connect(ctx.destination);

  click(ctx, out, at);
  partial(ctx, out, { at, bend: 1.004, decay: 0.48, freq: 1568, gain: 0.42 });
  partial(ctx, out, { at, decay: 0.2, freq: 1568 * 2.76, gain: 0.08 });
  partial(ctx, out, { at, decay: 0.1, freq: 1568 * 5.4, gain: 0.03 });
  // Beating against the fundamental, it gives a real bell's shimmer.
  partial(ctx, out, { at, decay: 0.45, freq: 1573, gain: 0.2 });
};

/**
 * Chimes once for a new notification. Silent when the user turned the sound
 * off, in background tabs (only the tab in front chimes), within a moment of
 * the last chime, and until the user has interacted with the page: browsers
 * keep audio locked until then.
 */
export const playNotificationSound = () => {
  if (!readEnabled() || document.visibilityState !== "visible") return;
  const now = performance.now();
  if (now - lastPlayedAt < MIN_GAP_MS) return;
  const ctx = getContext();
  if (ctx?.state !== "running") return;
  lastPlayedAt = now;
  strikeBell(ctx);
};

/** Plays the chime right away, for a press that turns the sound on. */
export const previewNotificationSound = () => {
  const ctx = getContext();
  if (!ctx) return;
  void ctx.resume().then(() => {
    lastPlayedAt = performance.now();
    strikeBell(ctx);
  });
};

/**
 * Unlocks audio on the user's first press or key, so a notification that
 * arrives later can chime. Mount once per signed-in page.
 */
export const useUnlockNotificationSound = () => {
  React.useEffect(() => {
    const unlock = () => {
      const ctx = getContext();
      if (!ctx) return;
      void ctx.resume().then(() => {
        window.removeEventListener("pointerdown", unlock);
        window.removeEventListener("keydown", unlock);
      });
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);

    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);
};
