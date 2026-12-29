/* Little chirps (Dec 26), made on the spot: no sound files. Off until he turns them on (Settings → Look). They follow the
   phone's silent switch, and never play over music for long. */
import { focusNow } from "./focus";
import type { Joy } from "./joy";

let ctx: AudioContext | null = null;
function ready(): AudioContext | null {
  try {
    ctx ??= new (window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (ctx.state !== "running") void ctx.resume();
    return ctx;
  } catch { return null; }
}
/** One bird note: a quick slide from one pitch to another. */
function note(c: AudioContext, at: number, from: number, to: number, len: number, vol: number) {
  const o = c.createOscillator(), g = c.createGain();
  o.type = "sine"; o.frequency.setValueAtTime(from, at); o.frequency.exponentialRampToValueAtTime(to, at + len * 0.7);
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  o.connect(g).connect(c.destination); o.start(at); o.stop(at + len + 0.02);
}
/** [when, from, to, how long, how loud] */
export const SONG: Partial<Record<Joy, [number, number, number, number, number][]>> = {
  done: [[0, 2100, 2900, 0.09, 0.1], [0.1, 2600, 3500, 0.11, 0.12]],
  ring: [[0, 2000, 2700, 0.09, 0.1], [0.11, 2400, 3200, 0.09, 0.11], [0.23, 3000, 3900, 0.16, 0.12]],
  closed: [[0, 1900, 2500, 0.12, 0.1], [0.16, 2300, 3000, 0.12, 0.11], [0.32, 2800, 3600, 0.14, 0.12], [0.52, 2500, 2100, 0.3, 0.09]],
  treasure: [[0, 2400, 3200, 0.08, 0.1], [0.09, 2800, 3700, 0.08, 0.11], [0.18, 3200, 4200, 0.2, 0.12]],
  undone: [[0, 2500, 1900, 0.12, 0.07]],
};
export function chirp(j: Joy, force = false): void {
  if (!force && !focusNow().sounds) return;
  const s = SONG[j], c = s && ready(); if (!s || !c) return;
  const t = c.currentTime + 0.01; for (const [at, a, b, len, vol] of s) note(c, t + at, a, b, len, vol);
}
