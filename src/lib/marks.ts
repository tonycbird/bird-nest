/* Small "done for today" marks (the Morning, date day, Plan your week…). Read straight from localStorage, because a screen
   asks for them while it draws; and kept as a settings row each ("mark:morning"), so doing the Morning on the phone means
   the Mac doesn't ask again (Dec 26). */
import { liveQuery } from "dexie";
import { db } from "./db";
import { setSetting } from "./settings";

const LS = { morning: "nest:morning", devo: "nest:devo", dateday: "nest:dateday-done", week: "nest:week-planned", confirmed: "nest:confirmed", slotted: "nest:slotted", money: "nest:money-ask", closed: "nest:closed-ask" } as const;
export type Mark = keyof typeof LS;
const writing = new Map<string, number>();

export function getMark(m: Mark): string { try { return localStorage.getItem(LS[m]) ?? ""; } catch { return ""; } }
function keep(m: Mark, v: string) { try { if (v) localStorage.setItem(LS[m], v); else localStorage.removeItem(LS[m]); } catch { /* storage blocked */ } }
export function setMark(m: Mark, v: string): void {
  if (getMark(m) === v) return;
  keep(m, v);
  writing.set(m, (writing.get(m) ?? 0) + 1);
  void setSetting("mark:" + m, v).catch(() => undefined).finally(() => writing.set(m, (writing.get(m) ?? 1) - 1));
}
/** The latest, straight from the database (for work Perch does by itself, right after the other device's rows came in). */
export async function markNow(m: Mark): Promise<string> { return ((await db.settings.get("mark:" + m).catch(() => undefined))?.value as string | undefined) ?? getMark(m); }

let on = false;
export function startMarks(changed: () => void): void {
  if (on) return;
  on = true;
  liveQuery(() => db.settings.where("key").startsWith("mark:").toArray()).subscribe({
    next: (rows) => {
      let n = 0;
      for (const r of rows) { const m = r.key.slice(5) as Mark; if (m in LS && !writing.get(m) && typeof r.value === "string" && r.value !== getMark(m)) { keep(m, r.value); n++; } }
      if (n) changed();
    }, error: () => undefined });
}
