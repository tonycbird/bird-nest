/* The helper's Bank object, small: the same SQL on a real SQLite, for the sheet's tests. */
// @ts-expect-error no node types in this project
import { DatabaseSync } from "node:sqlite";
import { SheetDesk } from "../../worker/sheet";
import type { SheetTxn } from "../../src/lib/sheet-board";

export function desk(bal = 1400, synced = 0) {
  const db = new DatabaseSync(":memory:"), kv = new Map<string, string>();
  const sql = { exec: (q: string, ...p: unknown[]) => { const st = db.prepare(q), rows = /^\s*select/i.test(q) ? st.all(...p) : (st.run(...p), []); return { toArray: () => rows, one: () => rows[0] }; } };
  sql.exec("CREATE TABLE items (item_id TEXT PRIMARY KEY, last_sync INTEGER)"); sql.exec("CREATE TABLE accounts (account_id TEXT, item_id TEXT, name TEXT, mask TEXT, type TEXT, subtype TEXT, current REAL, available REAL, updated INTEGER)");
  sql.exec("CREATE TABLE txns (id TEXT PRIMARY KEY, account_id TEXT, date TEXT, amount REAL, name TEXT, merchant TEXT, pending INTEGER, hint TEXT, removed INTEGER DEFAULT 0)");
  sql.exec("INSERT INTO items VALUES ('i', ?)", synced); sql.exec("INSERT INTO accounts VALUES ('joint', 'i', 'Joint Checking', '1', 'depository', 'checking', ?, ?, ?)", bal, bal, synced);
  const meta = { get: (k: string) => kv.get(k) ?? null, set: (k: string, v: string) => void kv.set(k, v) };
  let seq = 0;
  return {
    d: new SheetDesk(sql as never, meta), meta, sql,
    buy(...ts: SheetTxn[]) { for (const t of ts) sql.exec("INSERT OR REPLACE INTO txns (id, account_id, date, amount, name, merchant, pending, hint) VALUES (?,?,?,?,?,?,?,?)", t.id, t.account_id, t.date, t.amount, t.name, t.merchant, t.pending ? 1 : 0, t.hint); meta.set("seq", String(++seq)); },
    bank(balance: number, at: number) { sql.exec("UPDATE accounts SET current = ?, available = ?, updated = ?", balance, balance, at); sql.exec("UPDATE items SET last_sync = ?", at); },
  };
}
