/* Bills that can't slip (Dec 10): two days before a bill is due, and the morning it's due, the phone buzzes.
   A bill the bank shows paid (or he says "paid") stops buzzing. Planned on the phone's helper like the morning
   and shutdown buzzes, and planned again whenever the bank or the bills change. */
import { liveQuery } from "dexie";
import { db } from "./db";
import { dueBills, type DueBill } from "./budget";
import { fmtMoney } from "./money";
import { cancelBuzz, onPushPrefs, pushPrefs, scheduleBuzz, type Buzz } from "./push";
import { focusNow, onFocus } from "./focus";
import { today } from "./time";

const WD = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const dow = (day: string) => { const [y, m, d] = day.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay(); };
const at = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00`).getTime();
const minus = (day: string, n: number) => { const [y, m, d] = day.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d - n, 12)).toISOString().slice(0, 10); };

/** The buzzes for the coming week's unpaid bills (pure, for tests). */
export function billBuzzes(bills: DueBill[], now: number, day: string): Buzz[] {
  const out: Buzz[] = [];
  for (const b of bills) {
    if (b.paid || b.date < day) continue;
    const money = fmtMoney(b.amount, true);
    const pre = { id: `bill:${b.id}:${b.date}:pre`, at: at(minus(b.date, 2), "12:00"), title: `${b.name} · ${money} due ${WD[dow(b.date)]}`, body: "Perch marks it paid when the bank shows it.", tag: "bill", url: "/?open=bills", ttl: 3600 };
    const due = { id: `bill:${b.id}:${b.date}:day`, at: at(b.date, "08:00"), title: `${b.name} · ${money} due today`, body: "Already paid? Perch will see it in the bank.", tag: "bill", url: "/?open=bills", ttl: 3600 };
    for (const x of [pre, due]) if (x.at > now + 60_000) out.push(x);
  }
  return out.slice(0, 12);
}

const SIG = "nest:push:bill";
let busy = false, again = false;
export async function syncBills(force = false): Promise<void> {
  if (!pushPrefs().on) return;
  if (busy) { again = true; return; } // a change while one is going out: send again after
  busy = true;
  try {
    do {
      again = false;
      const items = focusNow().bills ? billBuzzes(await dueBills(today(), 9, 0), Date.now(), today()) : [];
      const sig = JSON.stringify(items.map((i) => [i.id, i.at]));
      let old = ""; try { old = localStorage.getItem(SIG) || ""; } catch { /* storage blocked */ }
      if (!force && sig === old) continue;
      const ok = items.length ? await scheduleBuzz(items, "bill:") : await cancelBuzz([], "bill:");
      if (ok) { try { localStorage.setItem(SIG, sig); } catch { /* storage blocked */ } }
      force = false;
    } while (again);
  } finally { busy = false; }
}

let started = false;
export function startBills(): void {
  if (started) return;
  started = true;
  let t = 0;
  const soon = () => { window.clearTimeout(t); t = window.setTimeout(() => void syncBills().catch(() => undefined), 1500); };
  // New purchases from the bank, a bill changed, his "paid": plan again.
  liveQuery(async () => `${await db.txns.count()}|${(await db.budget.toArray()).filter((r) => r.kind === "bill" || r.kind === "mark").map((r) => r.updated_at).join()}`)
    .subscribe({ next: soon, error: () => undefined });
  onPushPrefs(soon);
  onFocus(() => void syncBills(true).catch(() => undefined));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") soon(); });
}
