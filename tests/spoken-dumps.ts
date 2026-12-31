/* Whole dumps, out loud (Dec 29: "make sure that we dial in the brain dump feature and it is as smooth as possible").
   One long breath, no punctuation most of the time, everything mixed: plans with their times, chores, shopping, what's due,
   someday ideas, things to remember. Each has a known answer. Seeded: the same every run. */
import { addDays } from "../src/lib/time";
import { DAYPART, DAYS, dice, PLACE, SURE_TIMES, TODAY, WHO } from "./spoken";

export interface WantItem { dest: "event" | "task" | "shop" | "someday" | "fact"; key: RegExp; day?: string | null; /** Right too: "vacuum tomorrow then mow" could mean both tomorrow. */ orDay?: string; orDue?: string; due?: string; time?: string | null; place?: string }
export interface SpokenDump { said: string; want: WantItem[] }

/* Chores: as he'd say them bare, and the word that must be in the title. */
const CHORES: [string, RegExp][] = [
  ["call Chris about the leak", /call.*chris/i], ["call Dave about the quote", /call.*dave/i], ["fix the gym door", /gym door/i], ["empty the baptismal", /empty.*baptismal/i], ["order furnace filters", /order.*furnace filters/i],
  ["mow the lawn", /mow/i], ["pay the electric bill", /pay.*electric/i], ["text Marty about the trailer", /text marty/i], ["salt the walks", /salt.*walks/i], ["print the coloring sheets", /print.*coloring/i], ["replace the porch light", /porch light/i],
  ["change the furnace filter", /change.*furnace/i], ["vacuum the lobby", /vacuum.*lobby/i], ["reset the coffee", /reset.*coffee/i], ["write a thank you note to Sarah", /thank you.*sarah/i], ["measure the shed door", /measure.*shed/i], ["email the invoice to Linda", /email.*linda/i],
  ["sweep the garage", /sweep.*garage/i], ["wash the truck", /wash.*truck/i], ["stack the chairs in the sanctuary", /stack.*chairs/i], ["take the trash out", /trash/i], ["return the rental tools", /return.*rental/i], ["hang the Christmas lights", /christmas lights/i],
  ["sharpen the knives", /sharpen.*knives/i], ["clean the smoker", /clean.*smoker/i], ["check the boilers", /check.*boilers/i], ["schedule the elevator inspection", /elevator inspection/i], ["set up chairs for youth", /chairs for youth/i], ["finish the Greek worksheet", /greek worksheet/i], ["pick up the dry cleaning", /dry cleaning/i],
];
const LEADS = ["", "", "", "I need to ", "I have to ", "I gotta ", "we need to ", "don't forget to ", "remind me to ", "I also need to ", "I should ", "make sure to ", "remember to "];
const PLANS: [string, RegExp, boolean][] = [ // said, title, needs "with"
  ["I have a meeting", /^meeting with/i, true], ["I've got coffee", /^coffee with/i, true], ["I'm getting lunch", /^lunch with/i, true], ["there's a staff meeting", /^staff meeting$/i, false], ["I have a dentist appointment", /^dentist appointment$/i, false],
  ["the baby has a checkup", /^baby's checkup$/i, false], ["we have small group", /^small group$/i, false], ["Abby has a hair appointment", /^abby's hair appointment$/i, false], ["I have a haircut", /^haircut$/i, false], ["we've got a birthday party", /^birthday party$/i, false], ["I'm meeting", /^meeting with/i, true], ["I have rehearsal", /^rehearsal$/i, false],
];
const SHOPS: [string, RegExp[]][] = [["we're out of milk and diapers", [/^milk$/i, /^diapers$/i]], ["we're out of coffee", [/^coffee$/i]], ["we need eggs and bread", [/^eggs$/i, /^bread$/i]], ["pick up milk", [/^milk$/i]], ["get bananas and yogurt", [/^bananas$/i, /^yogurt$/i]], ["we need more paper towels", [/^paper towels$/i]], ["buy trash bags", [/^trash bags$/i]]];
const DUES: [string, RegExp][] = [["my Greek paper is due", /greek paper/i], ["the insurance form is due", /insurance form/i], ["the sermon notes are due", /sermon notes/i]];
const IDEAS: [string, RegExp][] = [["someday I want to build a treehouse", /treehouse/i], ["maybe someday build a garden box", /garden box/i], ["someday I'd like to learn welding", /learn welding/i]];
const FACTS: [string, RegExp][] = [["remember the PF filter is 20x25x4", /20x25x4/i], ["remember the gate code is 4471", /4471/]];
const DAYWORDS: [string, string][] = [["tomorrow", addDays(TODAY, 1)], ["on Thursday", "2026-12-31"], ["Friday", "2027-01-01"], ["on Saturday", "2027-01-02"], ["Monday", "2027-01-04"], ["on the 5th", "2027-01-05"], ["January 8th", "2027-01-08"]];
/* A chore's time, said plainly enough that there's one right answer. */
const CLOCK: [string, string][] = [["at 9 in the morning", "09:00"], ["at 3 in the afternoon", "15:00"], ["at 6:30 in the morning", "06:30"], ["at 7 PM", "19:00"], ["at 10 a.m.", "10:00"], ["at noon", "12:00"]];
const INTRO = ["", "", "okay so ", "alright ", "um okay ", "hey so ", "so ", "okay ", "let's see "];
const OUTRO = ["", "", "", " that's it", " I think that's everything", " okay that's all"];

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const join = (...xs: string[]) => xs.filter(Boolean).join(" ").replace(/\s+/g, " ").trim();

/** `n` dumps. `loud`: how often there's no punctuation at all (the phone's dictation). */
export function spokenDumps(n: number, seed = 7, loud = 0.8): SpokenDump[] {
  const d = dice(seed), out: SpokenDump[] = [];
  while (out.length < n) {
    const count = 3 + Math.floor(d.r() * 5), want: WantItem[] = [], bits: { s: string; lead: boolean; want: WantItem }[] = [], used = new Set<string>();
    while (bits.length < count) {
      const k = d.r();
      if (k < 0.46) { // a chore, maybe with a day, maybe a time
        const [s, key] = d.of(CHORES); if (used.has(s)) continue; used.add(s);
        const day = d.r() < 0.3 ? d.of(DAYWORDS) : null, at = day && d.r() < 0.4 && !/^schedule/.test(s) ? d.of(CLOCK) : null, lead = d.of(LEADS); // "schedule the inspection Monday at 9" is a plan, fairly
        const w: WantItem = { dest: "task", key, day: day?.[1] ?? null, time: at?.[1] ?? null }; bits.push({ s: join(lead + s, day?.[0] ?? "", at?.[0] ?? ""), lead: !!lead, want: w }); want.push(w);
      } else if (k < 0.72) { // a plan
        const [s, key, who] = d.of(PLANS); if (used.has(s)) continue; used.add(s);
        const wh = who ? d.of(WHO.filter((x) => !/ and /.test(x[0]))) : null, place = d.r() < 0.4 ? d.of(PLACE) : null;
        let when: string, day: string, time: string;
        if (d.r() < 0.6) { const a = d.of(DAYS.filter((x) => !/week|days/.test(x[0]))), t = d.of(SURE_TIMES); when = join(a[0], t[0]); day = a[1]; time = t[1]; }
        else { const p = d.of(DAYPART.filter((x) => !/tonight|this evening/.test(x[0]))), noonish = /afternoon/.test(p[0]), b = d.of((noonish ? [["at 1", 1, 0], ["at 2:30", 2, 30], ["at 4", 4, 0]] : [["at 7", 7, 0], ["at 6:30", 6, 30], ["at 9", 9, 0], ["at 8:15", 8, 15]]) as [string, number, number][]); when = join(p[0], b[0]); day = p[1]; time = `${String(p[2] === "am" ? b[1] : b[1] + 12).padStart(2, "0")}:${String(b[2]).padStart(2, "0")}`; }
        const W = wh ? (/^I'm meeting$/.test(s) ? wh[0] : `with ${wh[0]}`) : "";
        const w: WantItem = { dest: "event", key, day, time, ...(place ? { place: place[1] } : {}) }; bits.push({ s: d.r() < 0.65 ? join(s, W, when, place?.[0] ?? "") : join(when, s, W, place?.[0] ?? ""), lead: true, want: w }); want.push(w);
      } else if (k < 0.84) { const [s, keys] = d.of(SHOPS); if (used.has("shop")) continue; used.add("shop"); const ws = keys.map((key): WantItem => ({ dest: "shop", key })); bits.push({ s, lead: true, want: ws[0] }); want.push(...ws); }
      else if (k < 0.92) { const [s, key] = d.of(DUES); if (used.has(s)) continue; used.add(s); const day = d.of(DAYWORDS); const w: WantItem = { dest: "task", key, due: day[1] }; bits.push({ s: join(s, day[0]), lead: true, want: w }); want.push(w); }
      else if (k < 0.96) { const [s, key] = d.of(IDEAS); if (used.has("idea")) continue; used.add("idea"); const w: WantItem = { dest: "someday", key }; bits.push({ s, lead: true, want: w }); want.push(w); }
      else { const [s, key] = d.of(FACTS); if (used.has("fact")) continue; used.add("fact"); const w: WantItem = { dest: "fact", key }; bits.push({ s, lead: true, want: w }); want.push(w); }
    }
    const plain = d.r() < loud; // no punctuation: one long breath
    let said = d.of(INTRO) + bits[0].s;
    for (let i = 1; i < bits.length; i++) {
      const b = bits[i];
      const j = plain ? d.of(b.lead ? [" and then ", " then ", " oh and ", " also ", " and ", " ", " and also ", " plus "] : [" and then ", " then ", " oh and ", " also ", " and ", " and also "]) : d.of([". ", ". Also ", ", ", ". Oh and ", ". Then "]);
      said += j + (/[.] $/.test(j) ? cap(b.s) : b.s);
      if (/\bthen\b/i.test(j) && b.want.dest === "task" && !b.want.day && !b.want.due) { const a = bits[i - 1].want; if (a.dest === "task" && (a.day ?? a.orDay) && !a.time) b.want.orDay = (a.day ?? a.orDay)!; else if (a.dest === "event" && !b.lead) b.want.orDay = a.day!; } // "rehearsal Friday then pick up the dry cleaning": the same trip
      if (/^ and $|\bthen\b/i.test(j) && /pick up the dry/i.test(b.s) && bits[i - 1].want.dest === "event" && !b.want.day) b.want.orDay = bits[i - 1].want.day!; // "small group Friday at 9 and pick up the dry cleaning": the same trip
      if (/^print/.test(b.s.replace(/^(?:I need to|I have to|I gotta|we need to|don't forget to|remind me to|I also need to|I should|make sure to|remember to) /, "")) && bits[i - 1].want.dest === "event" && !b.want.day) b.want.orDue = bits[i - 1].want.day!; // print it for the meeting he just named: ready by then
    }
    out.push({ said: said + d.of(OUTRO), want });
  }
  return out;
}
