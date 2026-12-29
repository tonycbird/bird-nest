/* One kitchen timer (Dec 26): "25 minute timer". It counts down on Today, rings there, and buzzes the lock screen when Buzz
   is on. Kept as a settings row, so it survives closing the app and shows on his other device. */
import { setSetting, useSetting } from "./settings";
import { db } from "./db";
import { cancelBuzz, pushPrefs, scheduleBuzz } from "./push";

export interface Timer { at: number; mins: number; what: string }
export const useTimer = () => useSetting<Timer | null>("timer", null);
export const timerNow = async () => ((await db.settings.get("timer"))?.value as Timer | null | undefined) ?? null;
/** "24:59", "1:04:59" */
export function left(ms: number): string { const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? `${h}:${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}` : `${m}:${String(s % 60).padStart(2, "0")}`; }
export async function startTimer(mins: number, what = ""): Promise<{ timer: Timer; buzz: boolean; undo: () => Promise<void> }> {
  const was = await timerNow(), timer: Timer = { at: Date.now() + mins * 60_000, mins, what };
  await setSetting("timer", timer);
  const id = `timer:${timer.at}`;
  const buzz = pushPrefs().on && (await scheduleBuzz([{ id, at: timer.at, title: what ? `Time's up: ${what}` : "Time's up", body: `${mins} ${mins === 1 ? "minute" : "minutes"}.`, tag: "timer", url: "/?open=today", ttl: 300 }], "timer:").catch(() => false));
  return { timer, buzz, undo: async () => { await setSetting("timer", was && was.at > Date.now() ? was : null); if (buzz) await cancelBuzz([], "timer:").catch(() => false); } };
}
export async function stopTimer(): Promise<void> { await setSetting("timer", null); if (pushPrefs().on) await cancelBuzz([], "timer:").catch(() => false); }
