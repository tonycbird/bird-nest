/* Money in the day (Dec 27): it comes to him, he doesn't go to it.
   Today: one line, what there is to live on until payday.  Morning: a card when it's payday.
   Close the day: the few purchases the rules couldn't place, one tap each.  And the fresh start that begins it. */
import { useEffect, useState, type CSSProperties } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../lib/db";
import { freshMonth, startFresh, startMoney, useFreshView, type Tonight } from "../lib/budget";
import { dayWord, moneyLine, MONTHS, paydayOf, quietWords, useMoneyNow, useTonight, type MoneyNow } from "../lib/money-day";
import { fmtMoney, isCurrent, useMoney } from "../lib/money";
import { setFocus, useFocus } from "../lib/focus";
import { getMark, setMark } from "../lib/marks";
import { useDays } from "../lib/days";
import { addDays, today as todayKey } from "../lib/time";
import { closeOverlay, goTab, openOverlay } from "../head/useHead";
import { lowTitle, lowWhy } from "../lib/low";
import { toast } from "../lib/toast";
import { MenuButton } from "../ui/SidePanel";
import { amt, SortCard, titleOf } from "../ui/SortCard";
import { I, Icon } from "../ui/Icon";

const k = (c: string) => ({ "--k": c }) as CSSProperties;
const $0 = (n: number) => fmtMoney(n, true);
const monthName = (m: string) => MONTHS[Number(m.slice(5, 7)) - 1];

/* ---------- Today ---------- */
export function TillLine({ day }: { day: string }) {
  const m = useMoneyNow(day), { summary: s } = useMoney();
  if (m === undefined) return null;
  // No paydays to count to (or a phone that still shows Bird Budgeting's summary): what's left for groceries.
  const old = !m?.pp && isCurrent(s, day) ? { text: s.groceries ? `${$0(s.groceries.left)} left · groceries` : `${$0(s.left.total)} left this month`, day: "", short: false } : null;
  const t = m?.pp ? moneyLine({ pp: m.pp, low: m.low }, day) : old, pay = m?.pp?.start === day, low = !!m?.low?.low;
  if (!t) return null;
  if (m?.quiet) t.day = quietWords(m.quiet, day, true); // in place of "a day": that number would be a guess on a guess
  return (
    <button className={"nx tmoney" + (t.short ? " short" : "")} style={k(t.short ? "var(--warn)" : "var(--c-money)")} onClick={() => (m?.quiet?.login ? goTab("settings") : low ? openOverlay("low") : goTab("money"))} aria-label={`${[t.text, t.day].filter(Boolean).join(", ")}. ${m?.quiet?.login ? "Open Settings" : low ? "See why" : "Open Money"}`}>
      <span className="nx-l">{pay ? "Payday" : "Money"}</span><span className="nx-t" />
      <span className="nx-ic"><Icon n={t.short ? "warn" : "coin"} size={16} /></span>
      <span className="tm-in"><b>{t.text}</b>{t.day && <small>{t.day}</small>}</span><Icon n="chevR" size={16} tone={false} />
    </button>
  );
}

/** Turn Money on. The first time, it opens on the fresh start. */
export async function moneyOnNow(): Promise<void> {
  setFocus({ money: true });
  await startMoney().catch(() => undefined);
  const prefs = await db.budget.get("prefs");
  if (!prefs?.start) goTab("money");
}
/** Around the turn of a month, once he's closing his days: "Start January fresh?" He asked for scheduling first; this waits for that. */
export function MoneyAsk({ today: day }: { today: string }) {
  const f = useFocus(), days = useDays(), [, redraw] = useState(0);
  const has = useLiveQuery(async () => (await db.budget.where("kind").equals("envelope").count()) > 0 && (await db.txns.count()) > 0, [], false);
  const month = freshMonth(day), turn = month > day.slice(0, 7) || Number(day.slice(8)) <= 7;
  const closed = Array.from({ length: 7 }, (_, i) => days[addDays(day, -1 - i)]?.close).filter(Boolean).length;
  if (f.money || !has || !turn || closed < 4 || getMark("money") === month) return null;
  return (
    <div className="nx nx-strip dd-strip dd-ask" style={k("var(--c-money)")}>
      <span className="nx-l">Money</span><span className="nx-t" />
      <span className="nx-ic"><Icon n="coin" size={16} /></span>
      <span className="dd-body"><b>Start {monthName(month)} fresh?</b>
        <span className="dd-chips">
          <button className="chip" onClick={() => void moneyOnNow()}>Show me</button>
          <button className="chip" onClick={() => { setMark("money", month); redraw((n) => n + 1); toast(`Asks again next month. It's in Settings any time.`); }}>Not yet</button>
        </span>
      </span>
    </div>
  );
}

/* ---------- Morning ---------- */
/** Payday: what came in, what's spoken for, what there is to live on. */
export function PaydayCard({ day, m }: { day: string; m: MoneyNow | null | undefined }) {
  const f = m ? paydayOf(m, day) : null;
  if (!f) return null;
  return (
    <section className="pd" aria-label="Payday">
      <div className="pd-top"><span className="pd-ic"><Icon n="coin" size={16} /></span><b>Payday</b><span className="grow" /><span className="pd-in">{f.landed ? <Icon n="tick" size={13} tone={false} /> : null}{$0(f.in)} {f.landed ? "in" : "on its way"}</span></div>
      {f.live < -0.5
        ? <p className="pd-big">{$0(-f.live)} <span>short until {f.until}</span></p>
        : <p className="pd-big">{$0(Math.max(0, f.day))} <span>a day until {f.until}</span></p>}
      <div className="pd-rows">
        {f.live >= -0.5 && <div><span>Yours to live on</span><b>{$0(Math.max(0, f.live))}</b></div>}
        <div><span>{f.billCount ? `${f.billCount} ${f.billCount === 1 ? "bill" : "bills"} before then` : "No bills before then"}</span><b>{f.billCount ? $0(f.bills) : ""}</b></div>
        {f.hold > 0.5 && <div><span>Kept for {f.holdFor ?? "next time"}</span><b>{$0(f.hold)}</b></div>}
      </div>
      {f.third && <p className="pd-note">{f.third}'s third paycheck. Most months have two.</p>}
    </section>
  );
}
/** Any other morning, only when it matters: the money won't reach payday. */
export function ShortRow({ day, m }: { day: string; m: MoneyNow | null | undefined }) {
  const l = m?.low?.low;
  if (l) return <button className="mo-need" onClick={() => openOverlay("low")}><Icon n="warn" size={16} /> <span className="grow">{lowTitle(l, day)}<small className="hu-sub">{lowWhy(l)}</small></span><Icon n="chevR" size={15} tone={false} /></button>;
  if (!m?.pp || m.pp.start === day || m.pp.live >= -0.5) return null;
  return <button className="mo-need" onClick={() => { closeOverlay(); goTab("money"); }}><Icon n="coin" size={16} /> <span className="grow">{$0(-m.pp.live)} short until {dayWord(m.pp.next.start, day)}</span></button>;
}

/* ---------- Close the day ---------- */
const MOST = 8; // a night's worth; the rest keeps
/** Is there anything to show tonight? (Close the day leaves the step out when there isn't.) */
export const moneyTonight = (t: Tonight | null | undefined) => !!t && (t.queue.length > 0 || t.placed.length > 0);
export function MoneyTonight({ day }: { day: string }) {
  const t = useTonight(day), m = useMoneyNow(day);
  const [done, setDone] = useState(0), [start, setStart] = useState<number | null>(null);
  const first = t?.queue.length;
  useEffect(() => { if (start === null && first !== undefined) setStart(first); }, [first, start]);
  if (!t) return null;
  const queue = t.queue, total = start ?? queue.length; // straight from the budget, so an Undo brings one back
  const nights = Math.max(0, MOST - done), p = nights ? queue[0] : undefined, left = queue.length;
  const names = new Map(t.envelopes.map((e) => [e.key, e.name]));
  return (
    <>
      <h2>Money today</h2>
      <p className="lede">{p ? `${Math.min(left, nights)} to place. One tap each.` : total ? (left ? `That's plenty for tonight. ${left} more will keep.` : "All placed.") : "Everything placed itself."}</p>
      {p && <div className="card mt-card" key={p.id}><SortCard p={p} v={t} n={5} onPicked={() => setDone((d) => d + 1)} /></div>}
      {t.placed.length > 0 && (
        <div className="mt-list">
          <div className="lbl">Placed</div>
          {t.placed.slice(0, 5).map((x) => <div key={x.id} className="mt-row"><span className="grow">{titleOf(x)}<small>{names.get(x.cat ?? "") ?? ""}</small></span><b>{amt(x.amount)}</b></div>)}
          {t.placed.length > 5 && <div className="quiet mo-note">and {t.placed.length - 5} more</div>}
        </div>
      )}
      {m?.pp && (() => { const t = moneyLine({ pp: m.pp, low: m.low }, day), l = m.low?.low; return <p className={"mt-till" + (t.short ? " short" : "")}><Icon n={t.short ? "warn" : "coin"} size={16} /> {l ? `${lowTitle(l, day)}. ${lowWhy(l)}` : [t.text, t.day].filter(Boolean).join(" · ")}</p>; })()}
    </>
  );
}

/* ---------- the fresh start ---------- */
export function StartFresh({ onSort }: { onSort: () => void }) {
  const day = todayKey(), best = freshMonth(day), other = best === day.slice(0, 7) ? null : day.slice(0, 7);
  const [month, setMonth] = useState(best), v = useFreshView(month), [busy, setBusy] = useState(false);
  if (v === undefined) return null;
  const go = async () => { setBusy(true); const undo = await startFresh(month).catch((e) => { setBusy(false); throw e; }); toast(`${monthName(month)} is yours.`, undo); };
  return (
    <div className="money sf">
      <header className="top"><MenuButton /><div className="grow"><div className="date">Money</div><h1 className="sentence">Start {monthName(month)} fresh</h1></div></header>
      <p className="lede">Every dollar gets a job before the month begins. Older purchases stay where they are and stop asking.</p>
      {v && <div className="card mhero sf-card">
        <div className="kv"><span><I n="coin" /> In <span className="muted">· {v.paychecks} {v.paychecks === 1 ? "paycheck" : "paychecks"}</span></span><b className="mnum">{$0(v.in)}</b></div>
        <div className="kv"><span><I n="bill" /> Bills</span><span className="mnum">{$0(v.bills)}</span></div>
        <div className="kv"><span><I n="groceries" /> Everyday</span><span className="mnum">{$0(v.everyday)}</span></div>
        {v.extra > 0.5 && <div className="kv"><span><I n="target" /> {v.to}</span><span className="mnum">{$0(v.extra)}</span></div>}
        {v.over > 0.5 && <div className="kv mleft"><span>More than comes in</span><b className="mnum mneg">{$0(v.over)} over</b></div>}
        {v.paychecks === 3 && <p className="quiet mnote">Three paychecks this month. Most months have two.</p>}
        <p className="quiet mnote">Built from your bills and what you usually spend. Every number is yours to change after.</p>
      </div>}
      {v && v.old > 0 && <button className="kv mtx sf-old" onClick={onSort}><span><I n="sort" /> Sharpen it first <span className="muted">· {v.old} older {v.old === 1 ? "purchase" : "purchases"} to place</span></span><I n="chevR" /></button>}
      <button className="btn primary sf-go" disabled={busy || !v} onClick={() => void go()}>Start with {monthName(month)}</button>
      {other && <button className="btn quiet sf-other" onClick={() => setMonth(month === best ? other : best)}>{month === best ? `Start with ${monthName(other)} instead` : `Back to ${monthName(best)}`}</button>}
    </div>
  );
}
