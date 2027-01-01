/* Abby's sheet (Dec 31): "build an updating spreadsheet with graphs on google drive for my wife to look at and question. Then Perch
   will update it daily in the morning to indicate our buckets."
   A small script inside the Google Sheet asks here every hour, with its own key. The phone leaves a kit whenever the budget changes
   (src/lib/sheet-board.ts); the bank's copy is already here; so the numbers are worked out with no phone open. What Abby types in
   the blue column comes back the same way, buzzes his phone, and waits for his answer.
   The key opens only this: the numbers on the sheet, and leaving a question. It can't change the budget or reach the bank. */
import { boardOf, clean, type Ask, type SheetInfo } from "../src/lib/sheet-layout";
import { kitFrom, numbersOf, type Kit, type SheetTxn } from "../src/lib/sheet-board";
import type { BankAccount, BankItem } from "../src/lib/bank";
import { heardAt } from "../src/lib/budget-rows";
import { b64uEncode } from "./webpush";

const TZ = "America/Los_Angeles";
export const KIT_MAX = 400_000;
const HOUR = 3600e3, DAY = 24 * HOUR;
/** Today, where he lives. */
const DAYS = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }), TIME = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "numeric", hourCycle: "h23" });
export const dayOf = (now: number) => DAYS.format(now);
/** A question at night waits for seven in the morning. */
export function askBuzzAt(now: number): number {
  const at = (t: number) => { const p = Object.fromEntries(TIME.formatToParts(t).map((x) => [x.type, x.value])); return Number(p.hour) * 60 + Number(p.minute); };
  const m = at(now); if (m >= 6 * 60 + 30 && m < 21 * 60) return now;
  return now + ((7 * 60 - m + 1440) % 1440) * 60_000;
}

interface Meta { get(k: string): string | null; set(k: string, v: string): void }
/** The Durable Object's own SQLite. */
interface Sql { exec(query: string, ...values: unknown[]): { toArray(): Record<string, unknown>[]; one(): Record<string, unknown> } }

/** The sheet's side of the Bank object: its key, the kit, and the questions. */
export class SheetDesk {
  constructor(private sql: Sql, private meta: Meta) {
    sql.exec("CREATE TABLE IF NOT EXISTS asks (id TEXT PRIMARY KEY, k TEXT NOT NULL, label TEXT, q TEXT NOT NULL, at INTEGER NOT NULL, a TEXT, a_at INTEGER, off INTEGER NOT NULL DEFAULT 0)");
  }
  private bump(k: string) { this.meta.set(k, String(Number(this.meta.get(k) || 0) + 1)); }

  /** Turn it on (or get the same key again: copying the script twice mustn't stop the first one). */
  on(fresh = false): string {
    let key = this.meta.get("sheet_key") || "";
    if (!key || fresh) { key = "sk_" + b64uEncode(crypto.getRandomValues(new Uint8Array(32))); this.meta.set("sheet_key", key); this.meta.set("sheet_at", "0"); this.meta.set("sheet_err", ""); }
    return key;
  }
  off(): void { this.meta.set("sheet_key", ""); }
  options(o: { purchases?: unknown }): void { if (typeof o.purchases === "boolean") { this.meta.set("sheet_buys", o.purchases ? "1" : "0"); this.bump("sheet_v"); } }

  /** The phone's kit. An older one (a Mac that slept for a week) never replaces a newer one. */
  kit(text: string): { ok: boolean; kept?: boolean } {
    let k: Kit;
    try { k = JSON.parse(text) as Kit; } catch { return { ok: false }; }
    if (k?.v !== 1 || typeof k.rev !== "string" || !Array.isArray(k.envelopes) || !Array.isArray(k.placed)) return { ok: false };
    const rev = this.meta.get("kit_rev") || "", had = this.meta.get("kit");
    if (had && k.rev < rev) return { ok: true, kept: false };
    if (had !== text) { this.meta.set("kit", text); this.meta.set("kit_rev", k.rev); this.bump("sheet_v"); }
    return { ok: true, kept: true };
  }

  asks(): Ask[] {
    return this.sql.exec("SELECT id, k, label, q, at, a, a_at FROM asks WHERE off = 0 ORDER BY at DESC LIMIT 60").toArray().map((r) => ({ id: String(r.id), k: String(r.k), label: String(r.label ?? ""), q: String(r.q), at: Number(r.at), a: (r.a as string | null) ?? null, a_at: r.a_at == null ? null : Number(r.a_at) }));
  }
  /** What's typed in the blue column. `now`: someone just typed it, so an emptied cell takes the question back. New ones are returned. */
  private heard(said: unknown, now: number, typed: boolean): Ask[] {
    const fresh: Ask[] = [];
    if (!Array.isArray(said)) return fresh;
    const today = Number(this.sql.exec("SELECT COUNT(*) AS n FROM asks WHERE at > ?", now - DAY).one().n) || 0;
    for (const row of said.slice(0, 200)) {
      if (!Array.isArray(row)) continue;
      const k = clean(row[0], 160), label = clean(row[1], 90), q = clean(row[2], 500);
      if (!/^(?:any$|[bit]:.)/.test(k)) continue;
      const last = this.sql.exec("SELECT id, q, a, off FROM asks WHERE k = ? ORDER BY at DESC, rowid DESC LIMIT 1", k).toArray()[0], open = last && !last.off ? last : null;
      if (!q) { if (typed && open) { this.sql.exec("UPDATE asks SET off = 1 WHERE k = ?", k); this.bump("sheet_v"); } continue; }
      if (last && String(last.q) === q && (open || !typed)) continue; // known already; or put away here and not yet off the sheet
      this.bump("sheet_v");
      if (open && !open.a) { this.sql.exec("UPDATE asks SET q = ?, label = ? WHERE id = ?", q, label, String(open.id)); continue; } // she's still wording it
      if (today + fresh.length >= 60) continue;
      this.sql.exec("UPDATE asks SET off = 1 WHERE k = ?", k);
      const a: Ask = { id: crypto.randomUUID().slice(0, 18), k, label, q, at: now, a: null, a_at: null };
      this.sql.exec("INSERT INTO asks (id, k, label, q, at) VALUES (?, ?, ?, ?, ?)", a.id, k, label, q, now);
      fresh.push(a);
    }
    return fresh;
  }
  answer(id: string, a: string, now: number): boolean {
    const had = this.sql.exec("SELECT id FROM asks WHERE id = ? AND off = 0", id).toArray()[0];
    if (!had) return false;
    const text = clean(a, 500);
    this.sql.exec("UPDATE asks SET a = ?, a_at = ? WHERE id = ?", text || null, text ? now : null, id);
    this.bump("sheet_v");
    return true;
  }

  info(): SheetInfo {
    return { on: !!this.meta.get("sheet_key"), at: Number(this.meta.get("sheet_at") || 0), err: this.meta.get("sheet_err") || "", purchases: this.meta.get("sheet_buys") !== "0", kit: !!this.meta.get("kit"), asks: this.asks() };
  }

  /** The sheet asks: here's what's typed on it, and what it drew last. Only draws again when something changed. */
  board(key: string, body: Record<string, unknown>, now: number): { status: number; text: string; fresh: Ask[] } {
    const mine = this.meta.get("sheet_key") || "";
    if (!mine || key.length !== mine.length || !same(key, mine)) return { status: 401, text: '{"ok":false,"why":"KEY"}', fresh: [] };
    const fresh = this.heard(body.said, now, body.now === true), done = now - 21 * DAY; // answered three weeks ago: tidied away
    if (this.sql.exec("SELECT id FROM asks WHERE off = 0 AND a_at IS NOT NULL AND a_at < ? LIMIT 1", done).toArray().length) { this.sql.exec("UPDATE asks SET off = 1 WHERE off = 0 AND a_at IS NOT NULL AND a_at < ?", done); this.bump("sheet_v"); }
    this.meta.set("sheet_at", String(now)); this.meta.set("sheet_err", clean(body.err, 200));
    const day = dayOf(now), accounts = this.sql.exec("SELECT account_id, item_id, name, mask, type, subtype, current, available, updated FROM accounts").toArray() as unknown as BankAccount[], items = this.sql.exec("SELECT item_id, last_sync FROM items").toArray().map((i) => ({ ...i, bank_at: Number(this.meta.get("bank_at:" + String(i.item_id)) || 0) })) as unknown as BankItem[];
    const quiet = !items.some((i) => now - heardAt(i) < 36 * HOUR);
    const stamp = [day, this.meta.get("sheet_v") || 0, this.meta.get("seq") || 0, quiet ? "old" : "new", accounts.map((a) => `${a.current}/${a.available}`).join()].join("|");
    if (body.now === true) return { status: 200, text: JSON.stringify({ ok: true, stamp: "" }), fresh }; // just the question: the sheet draws at its next look
    if (body.have === stamp) return { status: 200, text: JSON.stringify({ ok: true, stamp, same: true }), fresh };
    const kitText = this.meta.get("kit"), kit = kitText ? (JSON.parse(kitText) as Kit) : null;
    const txns = kit?.start ? (this.sql.exec("SELECT id, account_id, date, amount, name, merchant, pending, hint FROM txns WHERE removed = 0 AND date >= ?", kitFrom(kit)).toArray().map((t) => ({ id: String(t.id), account_id: String(t.account_id), date: String(t.date), month: String(t.date).slice(0, 7), amount: Number(t.amount), name: String(t.name ?? ""), merchant: String(t.merchant ?? ""), pending: !!t.pending, hint: String(t.hint ?? "") })) as SheetTxn[]) : [];
    const n = kit ? numbersOf(kit, txns, { accounts, items }, day, now) : null;
    return { status: 200, text: JSON.stringify({ ok: true, stamp, board: boardOf(n, this.asks(), { now, purchases: this.meta.get("sheet_buys") !== "0" }) }), fresh };
  }
}
/** Every character looked at, whatever the first difference. */
const same = (a: string, b: string) => { let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

/* ---------- the /api/sheet/* door ---------- */
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
/** What the Bank object offers this door. */
export interface SheetBank {
  claim(uid: string): Promise<boolean>;
  sheetOn(fresh?: boolean): Promise<string>; sheetOff(): Promise<void>; sheetOptions(o: { purchases?: unknown }): Promise<void>;
  sheetKit(text: string): Promise<{ ok: boolean; kept?: boolean }>; sheetAnswer(id: string, a: string): Promise<boolean>;
  sheetBoard(key: string, body: Record<string, unknown>): Promise<{ status: number; text: string; fresh: Ask[] }>;
}
export async function sheetFetch(req: Request, op: string, bank: SheetBank, who: () => Promise<string | null>, buzz: (asks: Ask[]) => Promise<void>): Promise<Response> {
  if (req.method !== "POST") return json({ ok: false, why: "POST_ONLY" }, 405);
  const raw = await req.text();
  if (raw.length > (op === "kit" ? KIT_MAX : 120_000)) return json({ ok: false, why: "TOO_BIG" }, 413);
  let body: Record<string, unknown> = {};
  if (op !== "kit") { try { const b = raw ? JSON.parse(raw) : {}; body = b && typeof b === "object" && !Array.isArray(b) ? b : {}; } catch { return json({ ok: false, why: "BAD_JSON" }, 400); } }
  if (op === "board") {
    const r = await bank.sheetBoard((req.headers.get("x-perch-key") || "").trim().slice(0, 100), body);
    if (r.fresh.length) await buzz(r.fresh).catch(() => undefined); // his phone is asleep or not set up: the question still waits in Perch
    return new Response(r.text, { status: r.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  }
  const uid = await who();
  if (!uid) return json({ ok: false, why: "SIGN_IN" }, 401);
  if (!(await bank.claim(uid))) return json({ ok: false, why: "NOT_YOURS" }, 403);
  if (op === "on") return json({ ok: true, key: await bank.sheetOn(body.fresh === true) });
  if (op === "off") { await bank.sheetOff(); return json({ ok: true }); }
  if (op === "options") { await bank.sheetOptions(body); return json({ ok: true }); }
  if (op === "kit") { const r = await bank.sheetKit(raw); return json(r, r.ok ? 200 : 400); }
  if (op === "answer") { const ok = await bank.sheetAnswer(clean(body.id, 40), String(body.a ?? "")); return json({ ok, ...(ok ? {} : { why: "GONE" }) }, ok ? 200 : 404); }
  return json({ ok: false, why: "NOT_FOUND" }, 404);
}
/** One buzz per question ("Abby asks", what about, and what), at a decent hour. */
export const askBuzzes = (asks: Ask[], now: number) => asks.slice(0, 5).map((a) => ({ id: `ask:${a.id}`, at: askBuzzAt(now), title: "Abby asks", body: `${a.k === "any" ? "" : a.label + ": "}${a.q}`.slice(0, 230), tag: `ask-${a.id}`.slice(0, 40), url: "/?open=asks" }));
