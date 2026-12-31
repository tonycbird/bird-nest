/* The bird on the wire (Dec 26, his words: "I want this to be dynamite and so fun to work with"). The three birds on his
   icon, alive on Today. The wire is the day: he starts at the left when it begins and ends at his nest. What he wears and
   who's with him come from the day itself. Every closed day is a twig, and twigs are never taken away. Pure, for tests. */
import type { Days } from "./days";
import type { Wx } from "./morning";

export type Wear = "cap" | "hat" | "specs" | "scarf" | "leaf" | "shades" | "party";
export interface BirdDay {
  nowMin: number; from: number; to: number;   // the day's first and last minute
  key: string | null;                         // what's on now: "work", "handyman", "family"…
  closed: boolean; dayoff: boolean; dateDay: boolean; party: boolean;
  wx: Pick<Wx, "hi" | "code" | "hours"> | null;
}
export interface Scene { at: number; asleep: boolean; nested: boolean; wear: Wear | null; family: boolean; date: boolean }

const RAIN = (c: number) => (c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95;
const SNOW = (c: number) => (c >= 71 && c <= 77) || c === 85 || c === 86;
export function sceneOf(d: BirdDay): Scene {
  const span = Math.max(60, d.to - d.from);
  const asleep = d.nowMin < d.from - 15 || d.nowMin >= d.to;
  const nested = d.closed || asleep;
  const h = d.wx?.hours.find((x) => x.h === Math.floor(d.nowMin / 60));
  const code = h?.code ?? d.wx?.code ?? 0, temp = h?.temp ?? d.wx?.hi ?? 60;
  const wear: Wear | null = asleep ? "cap" : d.party ? "party" : !d.dateDay && d.key === "handyman" ? "hat" : !d.dateDay && d.key === "study" ? "specs"
    : SNOW(code) || temp <= 32 ? "scarf" : RAIN(code) ? "leaf" : temp >= 88 && d.nowMin >= 8 * 60 && d.nowMin < 19 * 60 ? "shades" : null;
  const family = !asleep && !d.dateDay && (d.key === "family" || d.dayoff);
  return { at: nested ? 1 : Math.min(1, Math.max(0, (d.nowMin - d.from) / span)), asleep, nested, wear, family, date: !asleep && !nested && d.dateDay };
}

/* ---------- the nest ---------- */
export const twigsOf = (days: Days): number => Object.values(days).filter((m) => m.close).length;
export interface Treasure { at: number; key: "leaf" | "feather" | "berries" | "lights" | "flower" | "acorn" | "flag" | "star" | "gold"; name: string; say: string }
/** What he brings home along the way. */
export const TREASURES: Treasure[] = [
  { at: 3, key: "leaf", name: "A leaf", say: "Three days closed. He found a leaf." },
  { at: 7, key: "feather", name: "A soft feather", say: "Seven days. A soft feather for the bottom." },
  { at: 14, key: "berries", name: "Berries", say: "Fourteen days. Berries for the family." },
  { at: 21, key: "flower", name: "A flower", say: "Twenty-one days. That's a habit. He picked a flower." },
  { at: 30, key: "lights", name: "String lights", say: "Thirty days. He hung lights." },
  { at: 50, key: "acorn", name: "An acorn", say: "Fifty days. Something put away for later." },
  { at: 75, key: "flag", name: "A little flag", say: "Seventy-five days. This nest is home." },
  { at: 100, key: "star", name: "A star", say: "One hundred days. He caught a star." },
  { at: 365, key: "gold", name: "A golden twig", say: "A whole year of closed days. Pure gold." },
];
export const treasuresOf = (twigs: number) => TREASURES.filter((t) => t.at <= twigs);
export const nextTreasure = (twigs: number) => TREASURES.find((t) => t.at > twigs) ?? null;
/** The one this very twig earned, if it did. */
export const treasureAt = (twigs: number) => TREASURES.find((t) => t.at === twigs) ?? null;

/* ---------- what he says when he's tapped ---------- */
export interface Chat {
  scene: Scene; name: string; key: string | null; left: number; done: number; one: string | null; oneDone: boolean; closed: boolean;
  next: { title: string; time: string } | null; twigs: number; hour: number; party: string | null;
}
const few = (n: number) => ["None", "One", "Two", "Three", "Four", "Five"][n] ?? String(n);
/** Best first; each tap moves on to the next. True things about his day, short, never a scolding. */
export function chatter(c: Chat): string[] {
  const s = c.scene, out: string[] = [], add = (ok: unknown, ...x: string[]) => { if (ok) out.push(...x); };
  if (s.asleep) return c.hour >= 20 || c.hour < 1 ? ["Zzz… lights out. See you in the morning.", "Zzz… phone down, friend.", "Zzz…"] : ["Zzz… it's still night.", "Zzz… is it morning yet?", "Zzz…"];
  add(!c.name, "Hi! I don't have a name yet. Tap my nest and give me one.");
  add(c.party, `It's ${c.party}!`);
  add(c.closed, `Day closed. Twig ${c.twigs} is in.`, "Nothing left to carry tonight.");
  add(s.date, "Date day! Go pull a card.");
  add(s.family && !c.closed, "All of us on one wire. Best part of the day.");
  add(c.key === "handyman" && !c.closed, "Hard hat on. Let's go fix something.");
  add(c.key === "study", "Specs on. One page at a time.");
  add(c.key === "work" && c.hour < 12, "Good work today starts with one thing.");
  add(c.one && !c.oneDone && !c.closed, `Your one thing: ${c.one}`);
  add(c.oneDone, "You got your one thing done. The rest is extra.");
  add(c.next && !c.closed, `Next up: ${c.next?.title} at ${c.next?.time}.`);
  add(c.done >= 3, `${few(c.done)} things done already. Look at you go.`);
  add(c.left === 1 && !c.closed, "Just one left today.");
  add(c.left > 1 && !c.closed, `${few(c.left)} left today. One at a time.`);
  add(c.left === 0 && !c.closed, "Nothing left on the list. Enjoy it.");
  add(s.wear === "scarf", "Brr. Bundle up out there.");
  add(s.wear === "leaf", "It's wet out. I found a leaf.");
  add(s.wear === "shades", "Hot one. Drink some water.");
  const n = nextTreasure(c.twigs);
  add(n && n.at - c.twigs <= 3 && !c.closed, `${n && n.at - c.twigs === 1 ? "One more closed day" : `${few((n?.at ?? 0) - c.twigs)} more closed days`} and I get to bring something home.`);
  add(true, "Mountain bluebird. Idaho's own.", "Nice view from up here.");
  return out;
}

/* ---------- jokes: his kind of work, his kind of bird ---------- */
export const JOKES = [
  "What do you call a bird who hangs drywall? A mudlark.",
  "How does a bird pay for parts? He puts it on his bill.",
  "What did the stud finder say to the mirror? Found one.",
  "Why do birds make good janitors? They never mind a little light swooping.",
  "My tape measure and I are close. We go way back.",
  "The furnace filter quit today. Said it was tired of catching everything around here.",
  "I like my level. It's never crooked with me.",
  "What's a bird's favorite tool? A crane.",
  "Why did the paint get the job? Great coverage.",
  "The ladder and I have had our ups and downs.",
  "Why did the door go to school? It wanted to be a little more hinged.",
  "Why did the duck bring his own caulk? He wanted a good seal. Wrong animal, same idea.",
];
