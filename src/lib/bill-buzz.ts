/* Bills that can't slip (Dec 10): two days before a bill is due, and the morning it's due, the phone buzzes.
   A bill the bank shows paid (or he says "paid") stops buzzing. Planned on the phone's helper like the morning
   and shutdown buzzes, and planned again whenever the bank or the bills change. */
import { liveQuery } from "dexie";
import { db } from "./db";
import { dueBills, moneyNow, type DueBill } from "./budget";
import { dayWord, type MoneyNow } from "./money-day";
import { fmtMoney } from "./money";
import { cancelBuzz, onPushPrefs, pushPrefs, scheduleBuzz, type Buzz } from "./push";
import { focusNow, onFocus } from "./focus";
import { dayKey } from "./dayKey";
import { today } from "./time";
import { lowBuzzes, type LowMark } from "./low";

const WD = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const dow = (day: string) => { const [y, m, d] = day.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay(); };
const at = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00`).getTime();
const minus = (day: string, n: number) => { const [y, m, d] = day.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d - n, 12)).toISOString().slice(0, 10); };

/** Still to come, or only just due: the helper knows which it has sent, so one planned again in its own minute goes once, not never
    (Jan 1, 2027: opening Perch at 7:59 used to lose the 8:00 alert). */
const soonOr = (when: number, now: number) => when > now - 50_000;
const HOUR = 3600;
/** Payday, 8 AM (Dec 27, only while Money is on): what there is to live on until the next one. */
export function paydayBuzz(m: Pick<MoneyNow, "pp"> | null, now: number, day: string): Buzz[] {
  const p = m?.pp; if (!p) return [];
  const today_ = p.start >= day && soonOr(at(p.start, "08:00"), now); // this one: today's, or a check that came a day or two early
  const date = today_ ? p.start : p.next.start, days = Math.round((Date.parse(today_ ? p.next.start : p.next.end) - Date.parse(date)) / 864e5) + (today_ ? 0 : 1);
  const amount = today_ ? p.in : p.next.in, live = today_ ? p.live : p.next.left, until = today_ ? p.next.start : minus(p.next.end, -1);
  const when = at(date, "08:00");
  if (!soonOr(when, now) || when > now + 9 * 864e5) return [];
  return [{ id: `bill:pay:${date}`, at: when, title: `Payday · ${fmtMoney(amount, true)}`, tag: "payday", url: "/?open=money", ttl: 6 * 3600,
    body: live >= 0 ? `After bills, about ${fmtMoney(Math.floor(live / Math.max(1, days)), true)} a day until ${dayWord(until, date)}.` : `Bills before ${dayWord(until, date)} are ${fmtMoney(-live, true)} more than this check.` }];
}
/** The buzzes for the coming week's unpaid bills (pure, for tests). `m`: while Money is on, a bill the bank can't cover yet says so,
    and when the bank was last seen if that isn't the day it buzzes. Each bill has its own tag: two on one morning both stay on the
    lock screen, and a bill's second one takes the place of its first. They wait for a phone that's off: the first a day, the
    second till ten that night. */
export function billBuzzes(bills: DueBill[], now: number, day: string, m: Pick<MoneyNow, "pp" | "bank"> | null = null): Buzz[] {
  const open = bills.filter((b) => !b.paid && b.date >= day), payday = m?.pp?.next.start ?? null, bank = m?.bank?.balance ?? null, seen = m?.bank?.at ? dayKey(new Date(m.bank.at)) : day;
  const thin = (b: DueBill, on: string) => { // everything still due through that day, against what's really there; a payday before it changes the answer
    if (bank == null || !payday || b.date >= payday || (m?.pp?.coming ?? 0) > 0) return null;
    const need = open.filter((x) => x.date <= b.date).reduce((a, x) => a + x.amount, 0);
    return need > bank ? `${seen === on ? "The bank has" : `On ${Date.parse(on) - Date.parse(seen) < 6.5 * 864e5 ? WD[dow(seen)] : dayWord(seen, on)} the bank had`} ${fmtMoney(bank, true)}. Bills through ${WD[dow(b.date)]} are ${fmtMoney(need, true)}.` : null;
  };
  const out: Buzz[] = [];
  for (const b of bills) {
    if (b.paid || b.date < day) continue;
    const money = fmtMoney(b.amount, true), first = minus(b.date, 2), tag = `bill-${b.id}`.slice(0, 40);
    const pre = { id: `bill:${b.id}:${b.date}:pre`, at: at(first, "12:00"), title: `${b.name} · ${money} due ${WD[dow(b.date)]}`, body: thin(b, first) ?? "Perch marks it paid when the bank shows it.", tag, url: "/?open=bills", ttl: 24 * HOUR };
    const due = { id: `bill:${b.id}:${b.date}:day`, at: at(b.date, "08:00"), title: `${b.name} · ${money} due today`, body: thin(b, b.date) ?? "Already paid? Perch will see it in the bank.", tag, url: "/?open=bills", ttl: 14 * HOUR };
    for (const x of [pre, due]) if (soonOr(x.at, now)) out.push(x);
  }
  return out.sort((a, b) => a.at - b.at).slice(0, 50); // the helper keeps 80 in all
}

/** Five weeks of bills are planned each time, so the alerts keep coming when Perch hasn't been opened for a while (it was nine days). */
const AHEAD = 35;
const SIG = "nest:push:bill", LOW = "nest:lowbuzz";
let busy = false, again = false;
export async function syncBills(force = false): Promise<void> {
  if (!pushPrefs().on) return;
  if (busy) { again = true; return; } // a change while one is going out: send again after
  busy = true;
  try {
    do {
      again = false;
      const f = focusNow(), m = f.money ? await moneyNow(today()).catch(() => null) : null;
      let was: LowMark | null = null; try { was = JSON.parse(localStorage.getItem(LOW) || "null") as LowMark | null; } catch { /* none yet */ }
      const low = lowBuzzes(m?.low?.low ?? null, today(), Date.now(), was);
      if (low.mark && low.mark !== was) { try { localStorage.setItem(LOW, JSON.stringify(low.mark)); } catch { /* storage blocked */ } }
      const items = f.bills ? [...low.items, ...paydayBuzz(m, Date.now(), today()), ...billBuzzes(await dueBills(today(), AHEAD, 0), Date.now(), today(), m)] : [];
      const sig = today() + JSON.stringify(items.map((i) => [i.id, i.at, i.title, i.body, i.tag, i.ttl])); // with the day: once a day it's all sent again, whatever happened to the last list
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
  const go = () => { t = 0; void syncBills().catch(() => undefined); }, soon = () => { window.clearTimeout(t); t = window.setTimeout(go, 1500); };
  const leaving = () => { if (t) { window.clearTimeout(t); go(); } }; // he tapped Paid and put the phone away: send it now, or that bill still buzzes
  // New purchases or a new balance from the bank, a bill changed, his "paid": plan again.
  liveQuery(async () => `${await db.txns.count()}|${focusNow().money ? (await db.bank.get("status"))?.updated_at : ""}|${(await db.budget.toArray()).filter((r) => r.kind === "bill" || r.kind === "mark").map((r) => r.updated_at).join()}`)
    .subscribe({ next: soon, error: () => undefined });
  onPushPrefs(soon);
  onFocus(() => void syncBills(true).catch(() => undefined));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") soon(); else leaving(); });
}
