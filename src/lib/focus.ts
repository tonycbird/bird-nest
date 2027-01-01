/* Scheduling first (Dec 9, his words): "Lets streamline all focus onto scheduling, then when this is at a healthy
   level we will introduce budget / financials then grocery." Money and groceries are set aside: hidden from the app
   and from Claude's runs, nothing deleted. Settings → Coming later brings either one back when he's ready.
   Kept on this phone (like the buzz settings), so it's there before anything else loads. */
import { useSyncExternalStore } from "react";
import { db } from "./db";

/** money: the budget screens. grocery: the list. bills: bill reminders (Dec 10: on while Money waits). lighter: Morning, Study,
    Shutdown and Wind down without step lists (Dec 10, "only what's real"). */
/** extras (Dec 13, ROADMAP N6 cut pass): Body, What now, Ramble, Plan my day, Weekly review, Process inbox, Anytime,
    Someday and the extra task fields (contexts, energy, estimate, priority). Hidden, nothing deleted. */
/** bird: the wire on Today. sounds: small chirps when something gets done. aloud: Talk answers out loud (the speaker at the top of Talk). Off until he turns it on; the old robot's switch ("speak") is ignored. */
export interface Focus { money: boolean; grocery: boolean; bills: boolean; lighter: boolean; extras: boolean; bird: boolean; sounds: boolean; aloud: boolean } // true = shown / on
export const FOCUS_DEFAULTS: Focus = { money: false, grocery: false, bills: true, lighter: true, extras: false, bird: true, sounds: false, aloud: false };
const LS = "nest:focus", OFF = "nest:money-off"; // OFF: he turned Money off himself, on this device

function load(): Focus {
  try { return { ...FOCUS_DEFAULTS, ...(JSON.parse(localStorage.getItem(LS) || "null") as Partial<Focus> | null) }; }
  catch { return { ...FOCUS_DEFAULTS }; } // no storage (tests): set aside
}
let cur = load();
const subs = new Set<() => void>();
export const focusNow = () => cur;
export const moneyOn = () => cur.money;
export const groceryOn = () => cur.grocery;
export const extrasOn = () => cur.extras;
export function setFocus(p: Partial<Focus>): void {
  cur = { ...cur, ...p };
  try { localStorage.setItem(LS, JSON.stringify(cur)); if (p.money != null) { if (p.money) localStorage.removeItem(OFF); else localStorage.setItem(OFF, "1"); } } catch { /* storage blocked */ }
  subs.forEach((f) => f());
}
/** He started a month on his phone, so Money is on here too: his computer is where Abby's sheet gets set up (Dec 31). Not when he
    turned it off on this one. True when it just came on. */
export function moneyFollows(begun: boolean): boolean {
  let off = false; try { off = localStorage.getItem(OFF) === "1"; } catch { /* storage blocked */ }
  if (!begun || cur.money || off) return false;
  setFocus({ money: true }); return true;
}
export const onFocus = (cb: () => void) => { subs.add(cb); return () => { subs.delete(cb); }; };
export const useFocus = () => useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => cur, () => cur);

/** Bill reminders already on the River (today on) come off while Money waits. Only ones he hasn't started. */
export async function hideBillBlocks(today: string): Promise<number> {
  if (cur.money) return 0;
  const t = new Date().toISOString();
  let n = 0;
  for (const b of await db.blocks.where("day").aboveOrEqual(today).toArray()) {
    if (b.source_type !== "bill" || b.deleted_at || b.status !== "open") continue;
    await db.blocks.update(b.id, { deleted_at: t, updated_at: t });
    n++;
  }
  return n;
}
