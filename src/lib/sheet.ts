/* Abby's sheet, from the phone's side (Dec 31). Whenever the budget changes, a fresh kit goes to the helper (sheet-board.ts), so
   the Google Sheet keeps itself up to date with no phone open. Her questions come back with the bank's status, on every sync. */
import { db, nowISO } from "./db";
import { bankBehind, helperCall, pullBank, refreshStatus, useBank, type BankStatus } from "./bank";
import { fromRows } from "./budget-rows";
import { kitOf } from "./sheet-board";
import { clean, type Ask, type SheetInfo } from "./sheet-layout";
import { CLOUD } from "./supabase";
import { today } from "./time";

export type { Ask, SheetInfo };
/** The sheet as this phone last heard. Null: this helper has no sheet yet (or the bank hasn't been asked). */
export function useSheet(): { info: SheetInfo | null; ready: boolean } { const b = useBank(); return { info: b.status?.sheet ?? null, ready: b.ready }; }
/** The questions still waiting for him, the oldest first. */
export const waitingAsks = (i: SheetInfo | null | undefined): Ask[] => (i?.asks ?? []).filter((a) => !a.a).sort((a, b) => a.at - b.at);

const mark = (s: string) => { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (a * 33) ^ c; b = (b * 31 + c) | 0; } return `${s.length}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`; };
let timer = 0, going: Promise<boolean> | null = null;
/** Something changed: send the kit once it settles. */
export function kitSoon(ms = 2500): void { if (!CLOUD || typeof window === "undefined") return; window.clearTimeout(timer); timer = window.setTimeout(() => void sendKit().catch(() => undefined), ms); }
/** Pack the kit and send it, if the sheet is on and the kit isn't the one it has. */
export async function sendKit(force = false): Promise<boolean> {
  while (going) await going.catch(() => false);
  going = (async () => {
    const status = (await db.bank.get("status"))?.data as BankStatus | undefined;
    if (!status?.sheet?.on) return false;
    if (await bankBehind(status)) await pullBank(); // a kit packed without the purchases would call every one of them unsorted
    const rows = await db.budget.toArray();
    if (!rows.some((r) => r.kind === "envelope" && !r.deleted_at)) return false;
    const text = JSON.stringify(kitOf(rows, fromRows(rows, status), await db.txns.toArray(), today())), is = mark(text), had = (await db.bank.get("kit"))?.data;
    if (!force && had === is && status.sheet.kit) return false;
    await helperCall("/api/sheet/kit", text);
    await db.bank.put({ key: "kit", data: is, updated_at: nowISO() });
    return true;
  })();
  try { return await going; } finally { going = null; }
}

/** Turn it on, and get the script for the Google Sheet (the same key each time, so copying again never stops the first one). */
export async function sheetSetUp(): Promise<string> {
  const { key } = await helperCall<{ key: string }>("/api/sheet/on");
  await refreshStatus();
  void sendKit(true).catch(() => undefined);
  const { sheetScript } = await import("./sheet-script");
  return sheetScript(key, location.origin);
}
export async function sheetStop(): Promise<void> { await helperCall("/api/sheet/off"); await refreshStatus(); }
export async function sheetPurchases(on: boolean): Promise<void> { await helperCall("/api/sheet/options", { purchases: on }); await refreshStatus(); }
/** His answer (or none again: undo). It shows on the sheet at its next look, within the hour. */
export async function answerAsk(id: string, a: string): Promise<void> {
  await helperCall("/api/sheet/answer", { id, a: clean(a) });
  await refreshStatus();
}
