/* Small good moments (Dec 26): something got done, a ring closed, the day closed. One place says so; the bird, the sounds
   and the sparkle listen. */
export type Joy = "done" | "undone" | "ring" | "closed" | "treasure" | "hello" | "send";
const subs = new Set<(j: Joy) => void>();
export const onJoy = (f: (j: Joy) => void): (() => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function joy(j: Joy): void { for (const f of subs) { try { f(j); } catch { /* a bird never stops the work */ } } }
/** He's asked his phone for less movement. */
export const still = (): boolean => { try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return true; } };
