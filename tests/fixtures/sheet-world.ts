/* Bundled for the browser walk (tests/e2e/sheet.e2e.cjs): the helper's real door and desk, and the stand-in Google Sheet. */
import { desk } from "./desk";
import { google } from "./google";
import { sheetFetch, type SheetBank } from "../../worker/sheet";
import type { Ask } from "../../src/lib/sheet-layout";
import type { SheetTxn } from "../../src/lib/sheet-board";

export function world(balance: number, clock: () => number, txns: SheetTxn[]) {
  const D = desk(balance, clock() - 3600e3), buzzed: Ask[] = []; D.buy(...txns);
  const bank: SheetBank = { claim: async () => true, sheetOn: async (f) => D.d.on(f), sheetOff: async () => D.d.off(), sheetOptions: async (o) => D.d.options(o), sheetKit: async (t) => D.d.kit(t), sheetAnswer: async (id, a) => D.d.answer(id, a, clock()), sheetBoard: async (k, b) => D.d.board(k, b, clock()) };
  /** What a phone's call gets back, through the real door. */
  const door = async (op: string, body: string, auth: string) => { const r = await sheetFetch(new Request("https://x/api/sheet/" + op, { method: "POST", body: body || undefined }), op, bank, async () => (/^Bearer aaa\./.test(auth) ? "u1" : null), async (a) => { buzzed.push(...a); }); return { status: r.status, text: await r.text() }; };
  return { D, door, buzzed, sheet: (code: string) => google(code, (path, key, body) => { if (path !== "/api/sheet/board") throw new Error(path); const r = D.d.board(key, body, clock()); buzzed.push(...r.fresh); return r; }) };
}
