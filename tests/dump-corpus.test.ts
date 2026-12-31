/* The dump, made bulletproof (Dec 14: "Make this effect bullet proof. This is the bread and butter of this app.").
   Hundreds of spoken lists, built the way he talks (intros, "first… then… we will… at some point…", no punctuation or
   dictation's stray periods, an outro), each with things we know. The phone's own sorter (what runs when the AI can't)
   must find every one of them, each in its own item, nothing extra, and give them the day he said. */
import { describe, it, expect } from "vitest";
import { planDump } from "../src/head/dump-sort";
import { listStrength, understand } from "../src/lib/talk-words";
import { pieces } from "../src/head/dump-sort";
import * as C from "../src/head/core/clearhead.js";
import type { HeadData, HeadSettings } from "../src/head/types";

const data = { tasks: new Map(), projects: new Map(), areas: new Map() } as unknown as HeadData;
const S = { features: {} } as unknown as HeadSettings;

/** Things to do, each with the word that must show up in its title. */
const THINGS: [string, string][] = [
  ["call Chris about the leak", "chris"], ["clean the smoker", "smoker"], ["check the meat", "meat"], ["wrap Thomas's gift", "gift"],
  ["pick up 2x4s from Home Depot", "2x4s"], ["fix the gym door", "door"], ["empty the baptismal", "baptismal"], ["order furnace filters", "filters"],
  ["mow the lawn", "lawn"], ["pay the electric bill", "electric"], ["text Marty about Friday", "marty"], ["salt the walks", "walks"],
  ["print the coloring sheets", "coloring"], ["replace the porch light", "porch"], ["unlock the gym for Seth", "seth"], ["make the breakfast sausages", "sausages"],
  ["change the furnace filter", "furnace"], ["vacuum the lobby", "lobby"], ["reset the coffee", "coffee"], ["write a thank you note to Sarah", "sarah"],
  ["measure the shed door", "shed"], ["email the quote to Dave", "dave"], ["sweep the garage", "garage"], ["wash the truck", "truck"],
  ["stack the chairs in the sanctuary", "chairs"], ["grind the venison", "venison"], ["read Romans 8", "romans"], ["take the trash out", "trash"],
  ["return the rental tools", "rental"], ["schedule the furnace guy", "guy"], ["hang the Christmas lights", "lights"], ["sharpen the knives", "knives"],
];
type Join = (i: number) => string;
const JOINS: Join[] = [
  () => ". ", () => " then ", () => ". Then ", () => " and then ", () => " after that ", () => ". After that I need to ", () => " also ",
  () => " I need to ", () => " we need to ", () => " I'm going to ", () => " we will ", () => ". We are going to ", () => " next ", () => ". Next we will ",
  () => " and I need to ", () => ". At some point we will need to ", () => " and ", () => ". I also have to ", () => ". Then I gotta ",
];
const INTROS: [string, string | null][] = [
  ["", null], ["Okay so ", null], ["This is my to-do list for tomorrow ", "tomorrow"], ["This is my to-do list for tomorrow first we will ", "tomorrow"],
  ["Here's what I need to do today ", "today"], ["Tomorrow I need to ", "tomorrow"], ["So for work today I need to ", "today"], ["First ", null],
  ["These are my tasks for tomorrow. ", "tomorrow"], ["Hey Perch, tomorrow we need to ", "tomorrow"], ["I'm going to ", null], ["Today ", "today"],
];
const OUTROS = ["", " that's all", ". And that's it.", " I think that's everything", ".", " amen"];

/** A small seeded random, so a failure can be replayed. */
function rng(seed: number) { let x = seed >>> 0; return () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 2 ** 32; }; }

function makeDump(seed: number) {
  const r = rng(seed);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const n = 2 + Math.floor(r() * 5); // 2–6 things
  const pool = [...THINGS];
  const things: [string, string][] = [];
  while (things.length < n) things.push(pool.splice(Math.floor(r() * pool.length), 1)[0]);
  const [intro, when] = pick(INTROS);
  let text = intro + things[0][0];
  for (let i = 1; i < n; i++) {
    let j = pick(JOINS)(i);
    // "and" alone only between two clear actions; dictation's periods start the next with a capital.
    if (j === " and " && i === 1 && /^(This|These)/.test(intro)) j = " then ";
    const next = /[.] $/.test(j) ? things[i][0][0].toUpperCase() + things[i][0].slice(1) : things[i][0];
    text += j + next;
  }
  text += pick(OUTROS);
  return { text, things, when };
}

const today = C.today();
const dayOf = (w: string | null) => (w === "tomorrow" ? C.addDays(today, 1) : w === "today" ? today : null);
const JUNK = /^(?:for|and|then|so|okay|ok|this|these|that|that's all|amen|hey|perch|first|next|tomorrow|today|hello)$/i;

function check(seed: number): string | null {
  const { text, things, when } = makeDump(seed);
  const items = planDump(text, data, S).items;
  const titles = items.map((i) => i.title.toLowerCase());
  const problems: string[] = [];
  for (const [what, key] of things) {
    // Its own verb first and its own word in it ("call Chris…" isn't "hang the Christmas lights").
    const verb = what.split(" ")[0].toLowerCase();
    const hits = titles.filter((t) => t.startsWith(verb) && new RegExp("\\b" + key.toLowerCase() + "\\b").test(t));
    if (hits.length !== 1) problems.push(`"${what}" is in ${hits.length} items`);
  }
  if (items.length !== things.length) problems.push(`${items.length} items for ${things.length} things`);
  for (const i of items) if (JUNK.test(i.title.trim()) || i.title.trim().split(/\s+/).length < 2) problems.push(`junk item "${i.title}"`);
  const day = dayOf(when);
  if (day) for (const i of items) if (i.when !== day) problems.push(`"${i.title}" isn't on ${when} (${i.when})`);
  return problems.length ? `seed ${seed}: ${text}\n   → ${items.map((i) => i.title + (i.when ? ` [${i.when}]` : "")).join(" | ")}\n   ${problems.join("; ")}` : null;
}

describe("the dump: hundreds of spoken lists", () => {
  it("finds every thing, once, with its day, and nothing extra", () => {
    const fails: string[] = [];
    for (let seed = 1; seed <= 600; seed++) { const f = check(seed); if (f) fails.push(f); }
    if (fails.length) console.log(fails.slice(0, 25).join("\n\n") + `\n\n${fails.length} of 600 failed`);
    expect(fails.length).toBe(0);
  });
  it("Talk sends each of them to the dump, never to the calendar", () => {
    const wrong: string[] = [];
    for (let seed = 1; seed <= 600; seed++) {
      const { text, things } = makeDump(seed);
      if (things.length < 3) continue;
      const i = understand(text, { today }, pieces);
      if (i.k !== "dump" || listStrength(text, pieces) !== 2) wrong.push(`${i.k}: ${text}`);
    }
    if (wrong.length) console.log(wrong.slice(0, 10).join("\n"));
    expect(wrong.length).toBe(0);
  }, 20_000); // six hundred long lists: about five seconds
});

/* Harder: more ways to join, and things with a condition, a reason or a time on them. */
const JOINS2 = [" I gotta ", " I have to ", " don't forget to ", " remind me to ", " oh and ", " plus ", " and also ", ". Oh and I need to ", " make sure to ", " we're gonna ", ", then ", ". Also ", " then I need to ", " and then we will ", ". I'm gonna "];
const MODS: [string, boolean][] = [["", false], [" once the snack sticks are done", false], [" after lunch", false], [" before church", false], [" because it's leaking", false], [" at 3", false], [" first thing", false], [" this afternoon", true], [" on Friday", true]];
function makeHard(seed: number) {
  const r = rng(seed * 7919);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const n = 2 + Math.floor(r() * 5);
  const pool = [...THINGS];
  const things: [string, string, boolean][] = [];
  while (things.length < n) { const [w, k] = pool.splice(Math.floor(r() * pool.length), 1)[0]; const [m, own] = r() < 0.35 ? pick(MODS) : ["", false]; things.push([w + m, k, own]); }
  const [intro, when] = pick(INTROS);
  let text = intro + things[0][0];
  for (let i = 1; i < n; i++) {
    const j = r() < 0.5 ? pick(JOINS2) : pick(JOINS)(i);
    const next = /[.] $/.test(j) ? things[i][0][0].toUpperCase() + things[i][0].slice(1) : things[i][0];
    text += j + next;
  }
  return { text: text + pick(OUTROS), things, when };
}
describe("the dump: harder spoken lists", () => {
  it("still finds every thing once, with nothing extra", () => {
    const fails: string[] = [];
    for (let seed = 1; seed <= 800; seed++) {
      const { text, things, when } = makeHard(seed);
      const items = planDump(text, data, S).items;
      const titles = items.map((i) => i.title.toLowerCase());
      const problems: string[] = [];
      for (const [what, key] of things) {
        const verb = what.split(" ")[0].toLowerCase();
        const hits = titles.filter((t) => t.startsWith(verb) && new RegExp("\\b" + key.toLowerCase() + "\\b").test(t));
        if (hits.length !== 1) problems.push(`"${what}" is in ${hits.length} items`);
      }
      if (items.length !== things.length) problems.push(`${items.length} items for ${things.length} things`);
      for (const i of items) if (JUNK.test(i.title.trim()) || i.title.trim().split(/\s+/).length < 2) problems.push(`junk item "${i.title}"`);
      const day = dayOf(when);
      if (day) items.forEach((i) => { const t = things.find(([w]) => i.title.toLowerCase().startsWith(w.split(" ")[0].toLowerCase()) && i.title.toLowerCase().includes(things.find((x) => x[0] === w)![1])); if (t && !t[2] && i.when !== day) problems.push(`"${i.title}" isn't on ${when} (${i.when})`); });
      if (problems.length) fails.push(`seed ${seed}: ${text}\n   → ${items.map((i) => i.title + (i.when ? ` [${i.when}]` : "") + (i.time ? ` @${i.time}` : "")).join(" | ")}\n   ${problems.join("; ")}`);
    }
    if (fails.length) console.log(fails.slice(0, 30).join("\n\n") + `\n\n${fails.length} of 800 failed`);
    expect(fails.length).toBe(0);
  });
});

/* The ways dictation hands it over: all lowercase with no punctuation; "number one is… number two is…";
   "first… second… third… and lastly…"; one long chain of "and". */
const STYLES: ((things: string[]) => string)[] = [
  (t) => ("so " + t.join(" then ") + " that's it").toLowerCase().replace(/[.,]/g, ""),
  (t) => "these are the tasks for tomorrow " + t.map((x, i) => `number ${["one", "two", "three", "four", "five", "six"][i]} is going to be ${x}`).join(" "),
  (t) => t.map((x, i) => `${["first", "second", "third", "fourth", "fifth", "and lastly"][i]} ${x}`).join(" "),
  (t) => "tomorrow I need to " + t.join(" and "),
  (t) => "Okay. " + t.map((x) => x[0].toUpperCase() + x.slice(1) + ".").join(" "),
];
describe("the dump: every way dictation hands it over", () => {
  it("each style, every thing found once", () => {
    const fails: string[] = [];
    for (let seed = 1; seed <= 500; seed++) {
      const r = rng(seed * 104729);
      const n = 2 + Math.floor(r() * 5);
      const pool = [...THINGS];
      const things: [string, string][] = [];
      while (things.length < n) things.push(pool.splice(Math.floor(r() * pool.length), 1)[0]);
      const style = STYLES[seed % STYLES.length];
      const text = style(things.map(([w]) => w));
      const items = planDump(text, data, S).items;
      const titles = items.map((i) => i.title.toLowerCase());
      const problems: string[] = [];
      for (const [what, key] of things) {
        const verb = what.split(" ")[0].toLowerCase();
        const hits = titles.filter((t) => t.startsWith(verb) && new RegExp("\\b" + key.toLowerCase() + "\\b").test(t));
        if (hits.length !== 1) problems.push(`"${what}" is in ${hits.length} items`);
      }
      if (items.length !== things.length) problems.push(`${items.length} items for ${things.length} things`);
      if (problems.length) fails.push(`seed ${seed} (style ${seed % STYLES.length}): ${text}\n   → ${items.map((i) => i.title).join(" | ")}\n   ${problems.join("; ")}`);
    }
    if (fails.length) console.log(fails.slice(0, 30).join("\n\n") + `\n\n${fails.length} of 500 failed`);
    expect(fails.length).toBe(0);
  });
});

describe("Talk: a list vs one thing", () => {
  const today = "2026-12-14";
  it("his Dec 14 list goes to the dump; plans and tasks stay what they are", () => {
    const DEC14 = "This is my to-do list for tomorrow first we will wake up and check the meat and get it ready to be filled. Then we will clean the smoker and begin smoking the sticks after those are smoking. We are going to make the breakfast sausages and fill those casings once the snack sticks are done.";
    expect(understand(DEC14, { today }, pieces)).toMatchObject({ k: "dump", strong: true });
    expect(understand("coffee with Marty Friday 3:30 at Java", { today }, pieces).k).toBe("plan");
    expect(understand("breakfast with Abby tomorrow at 7", { today }, pieces).k).toBe("plan");
    expect(understand("call Chris about the leak tomorrow", { today }, pieces).k).toBe("task");
    expect(understand("call Chris about the leak and pick up milk on the way home", { today }, pieces)).toMatchObject({ k: "few" }); // two clear things: both done right there (Dec 29)
    expect(understand("my to-do list: clean the smoker, wrap the gift, write the verse", { today }, pieces)).toMatchObject({ k: "dump", strong: true });
    expect(understand("pray for Sarah's mom: surgery Friday at 8, she's nervous and the kids are with grandma", { today }, pieces).k).toBe("pray");
  });
});
