/* What Talk does with the debt plan (Dec 29). The math and the words are in debt.ts. */
import { cardsNow, debtNamed, debtPlan, guessNote, instead, minOf, money, monthYear, monthlyOf, moved, nameOfDebt, openCards, paidWords, payDebt, payoff, planWords, saveDebt, setDebtPlan, unknownRates, type DebtSaid } from "./debt";
import { today as todayKey } from "./time";
import type { Reply } from "./talk";

const undoChip = { label: "Undo", act: "undo" as const }, plan = { label: "Debt plan", act: "open" as const, arg: "debt" };
const EMPTY = "I don't have your cards yet. Say “the Visa balance is $4,000 at 18 percent”, or add them on the debt plan.";
export async function doDebt(a: DebtSaid): Promise<Reply> {
  const day = todayKey(), all = await cardsNow(), p = await debtPlan(), cards = openCards(all), loans = all.filter((d) => d.kind === "loan" && d.balance > 0.5);
  switch (a.do) {
    case "open": return { text: all.length ? planWords(all, p, day) || "Your debt plan." : EMPTY, chips: [plan] };
    case "set": {
      const had = all.find((d) => d.id === debtNamed(a.name, all)), { debt, undo } = await saveDebt({ ...(had ? { id: had.id } : {}), name: had?.name ?? nameOfDebt(a.name), ...(a.balance != null ? { balance: a.balance } : {}), ...(a.rate != null ? { rate: a.rate } : {}), ...(a.min != null ? { min: a.min } : {}) });
      if (!had && a.balance == null) return { text: `Got it. What's the balance on ${debt.name}? Say “${debt.name} is at $4,000.”`, undo, chips: [undoChip, plan] };
      const now = [...all.filter((d) => d.id !== debt.id), debt], bits = [a.balance != null ? money(debt.balance) : "", a.rate != null ? `${a.rate}%` : "", a.min != null ? `${money(a.min)} ${debt.kind === "loan" ? "a month" : "minimum"}` : ""].filter(Boolean).join(", ");
      const next = debt.kind === "loan" ? (debt.rate == null ? " What's its rate?" : "") : debt.rate == null && a.balance != null && !had ? ` What's its rate? Say “${debt.name} is at 18 percent.”` : p.monthly == null ? " How much can you pay on your cards a month? Say “we'll pay $400 a month on the cards.”" : ` ${planWords(now, p, day)}`;
      return { text: `${debt.name}: ${bits}.${next}`, undo, chips: [undoChip, plan] };
    }
    case "paid": {
      const t = a.name ? all.find((d) => d.id === debtNamed(a.name!, all)) : payoff(cards, monthlyOf(p, cards), p.method, day).target; if (!t) return { text: EMPTY, chips: [plan] };
      const r = await payDebt(t.id, a.amount, all, p, day); if (!r) return { text: EMPTY, chips: [plan] };
      return { text: `${money(a.amount)} on ${t.name}. ${paidWords(r)}`, undo: r.undo, chips: [undoChip, plan] };
    }
    case "monthly": {
      if (!cards.length) { const undo = await setDebtPlan({ monthly: a.amount }); return { text: `${money(a.amount)} a month on the cards. ${EMPTY}`, undo, chips: [undoChip, plan] }; }
      const undo = await setDebtPlan({ monthly: a.amount });
      return { text: `${planWords(all, { ...p, monthly: a.amount }, day)} ${guessNote(all)}`.trim(), undo, chips: [undoChip, plan] };
    }
    case "method": { const undo = await setDebtPlan({ method: a.method }), x = payoff(cards, monthlyOf(p, cards), a.method, day); return { text: `${a.method === "snowball" ? "Smallest balance" : "Highest rate"} first.${x.target ? ` That's ${x.target.name}.` : ""}`, undo, chips: [undoChip, plan] }; }
    case "whatif": {
      if (!cards.length) return { text: EMPTY, chips: [plan] };
      if (a.once) { const w = instead(all, p, a.amount, day); return { text: w ? `${money(a.amount)} on the cards moves the date up ${w.replace(/ sooner$/, "")}.` : `${money(a.amount)} helps a little: it's less interest from here on.`, chips: [plan] }; }
      const was = payoff(cards, monthlyOf(p, cards), p.method, day), x = payoff(cards, a.amount, p.method, day); if (!x.ok) return { text: planWords(all, { ...p, monthly: a.amount }, day), chips: [plan] };
      const mv = moved(was, x), save = was.ok ? was.interest - x.interest : 0;
      return { text: `At ${money(a.amount)} a month, they're gone by ${monthYear(x.done)}${mv ? `. That's ${mv}` : ""}${save >= 5 ? `, and ${money(save)} less in interest` : ""}.`, chips: [{ label: `Do ${money(a.amount)} a month`, act: "say", arg: `we'll pay ${a.amount} a month on the cards` }, plan] };
    }
    case "ask": {
      if (!all.length) return { text: EMPTY, chips: [plan] };
      if (a.q === "owe") {
        const one = a.name ? all.find((d) => d.id === debtNamed(a.name!, all)) ?? (/loan/.test(a.name) ? loans[0] : null) : null;
        if (one) return { text: `${one.name}: ${money(one.balance)}${one.rate != null ? ` at ${one.rate}%` : ""}${one.min != null ? `, ${money(minOf(one))} a month at least` : ""}. ${one.at === day ? "As of today." : `As of ${Number(one.at.slice(5, 7))}/${Number(one.at.slice(8))}.`}`, chips: [plan] };
        if (a.name) return { text: `I don't have ${nameOfDebt(a.name)} yet. Say “the ${nameOfDebt(a.name)} balance is $4,000.”`, chips: [plan] };
        const sum = (x: typeof all) => money(x.reduce((n, d) => n + d.balance, 0)), each = cards.length > 1 ? ` (${cards.map((d) => `${d.name} ${money(d.balance)}`).join(", ")})` : "";
        return { text: `${cards.length ? `${sum(cards)} on ${cards.length === 1 ? cards[0].name : "cards"}${each}` : "Nothing on cards"}${loans.length ? `, and ${sum(loans)} in loans` : ""}.`, chips: [plan] };
      }
      const w = planWords(all, p, day); if (!w) return { text: EMPTY, chips: [plan] };
      return { text: `${w}${unknownRates(all).length ? ` ${guessNote(all)}` : ""}${p.monthly == null && cards.length ? " Say “we'll pay $400 a month on the cards” to set yours." : ""}`, chips: [plan] };
    }
  }
}
