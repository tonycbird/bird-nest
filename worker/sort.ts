/* Brain dump, read by AI (Dec 11). The phone sends what he said or typed; Cloudflare's own AI (Workers AI, part of
   this Cloudflare account: no key, nothing to paste) splits it into things to do and sends them back. Cloudflare
   doesn't keep the text or train on it. Signed-in only, with a daily cap so the free allowance is never passed.
   Whatever goes wrong here, the phone sorts the dump itself, so this can only make the dump better, never stop it. */

export const SORT_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
/** About 65 neurons a dump; 10,000 a day are free. Per person and for everyone together. */
export const SORT_CAP = { each: 60, all: 140 };
const MAX_TEXT = 6000;

export interface SortItem { title: string; when: string; where: string; kind: "task" | "shop" | "thought" | "someday" }
export interface SortResult { when: string; where: string; items: SortItem[] }
export interface SortInput { text: string; today: string; weekday: string; areas: string[]; projects: string[] }

export const SORT_SYSTEM = `You turn a brain dump into a clean to-do list for Anthony. He runs church maintenance and janitorial work, a handyman business, and a home with his wife Abby and their baby.
The dump is often dictated on an iPhone: one long run-on with no punctuation, filler words, and talk about the list itself.

Rules:
1. One item per separate thing to do. A new thing usually starts at "make sure", "then", "and" + a new verb, "also", or a new verb right after a finished thing.
2. Keep words together when they are one action on one thing: "reset the coffee and the hot water", "pick up 2x4s and screws".
3. Leave out greetings, filler and talk about the list itself: "okay so", "we're gonna go through and make sure all this is done", "this is my to do list", "everything I need to do today", "I believe that is all", "go around and".
4. title: short, starts with a verb, in his own words. Fix only grammar and obvious dictation slips. Never add a thing he didn't say. Never add details he didn't say. No period at the end.
5. "make sure X is clean" becomes "Clean X". "make sure X is stocked" becomes "Stock X". Any other "make sure…" stays "Make sure…".
6. when: the exact words he used for that item's day or time ("tomorrow", "Friday at 3", "tonight", "every Monday"), else "". If one day covers the whole dump ("today", "for Tuesday"), put it in the top-level "when" and leave the items' "when" empty.
7. where: if he says what the whole dump is for ("for work", "at church", "home"), put it in the top-level "where", using the matching name from his areas or projects when one fits. Use an item's own "where" only when that item belongs somewhere else. Else "".
8. kind: "task" for things to do; "shop" for things to buy, with the title just the thing ("Milk"); "thought" for feelings or notes that are not actions (his words, shortened); "someday" for maybe-someday ideas.
9. Order and timing words are not part of a title: "first", "then", "we will", "we are going to", "wake up and", "at some point", "after those are done", "once the sticks are done".
10. Fix dictation slips: sound-alikes ("Wright" means "Write") and spoken Bible references ("first Corinthians 1013" is "1 Corinthians 10:13", "John 316" is "John 3:16").
Reply with JSON only.`;

const EX1_DUMP = "We are gonna go through and make sure that all this is done this is going to be my work to do list so everything that I need to do today for work I need to go around and make sure all the garbage are clean make sure that all the bathrooms are clean make sure that the kids ministry area is presentable and clean then I need to Do the floors in the lobby and reset the coffee and the hot water Then I believe that is all";
const EX1: SortResult = {
  when: "today", where: "Work @ Church", items: [
    { title: "Clean all the garbage cans", when: "", where: "", kind: "task" },
    { title: "Clean all the bathrooms", when: "", where: "", kind: "task" },
    { title: "Make sure the kids ministry area is presentable and clean", when: "", where: "", kind: "task" },
    { title: "Do the floors in the lobby", when: "", where: "", kind: "task" },
    { title: "Reset the coffee and the hot water", when: "", where: "", kind: "task" },
  ],
};
const EX2_DUMP = "ok so tomorrow morning call Chris about the leak then I gotta pick up 2x4s and screws from home depot for the Smith deck we're out of milk and diapers I'm kind of stressed about money this week someday I want to build a treehouse for the kids oh and don't forget Abby's dentist appointment Thursday at 3";
const EX2: SortResult = {
  when: "", where: "", items: [
    { title: "Call Chris about the leak", when: "tomorrow morning", where: "", kind: "task" },
    { title: "Pick up 2x4s and screws from Home Depot", when: "tomorrow", where: "Smith deck", kind: "task" },
    { title: "Milk", when: "", where: "", kind: "shop" },
    { title: "Diapers", when: "", where: "", kind: "shop" },
    { title: "Stressed about money this week", when: "", where: "", kind: "thought" },
    { title: "Build a treehouse for the kids", when: "", where: "", kind: "someday" },
    { title: "Abby's dentist appointment", when: "Thursday at 3", where: "", kind: "task" },
  ],
};

const EX3_DUMP = "This is my to-do list for tomorrow first we will wake up and check the meat and get it ready to be filled. Then we will clean the smoker and begin smoking the sticks after those are smoking. We are going to make the breakfast sausages and fill those casings once the snack sticks are done. We will rotate to the sausages at some point we will need to buy letters from the store that I can write Bible verses in we will wrap Thomas's gift and Write 1 Corinthians 10:13.";
const EX3: SortResult = {
  when: "tomorrow", where: "", items: [
    { title: "Check the meat and get it ready to be filled", when: "", where: "", kind: "task" },
    { title: "Clean the smoker", when: "", where: "", kind: "task" },
    { title: "Begin smoking the snack sticks", when: "", where: "", kind: "task" },
    { title: "Make the breakfast sausages", when: "", where: "", kind: "task" },
    { title: "Fill the sausage casings", when: "", where: "", kind: "task" },
    { title: "Buy letters from the store for writing Bible verses", when: "", where: "", kind: "task" },
    { title: "Wrap Thomas's gift", when: "", where: "", kind: "task" },
    { title: "Write 1 Corinthians 10:13", when: "", where: "", kind: "task" },
  ],
};

const ask = (dump: string, today: string, weekday: string, areas: string[], projects: string[]) =>
  `Today is ${weekday}, ${today}.\nHis areas: ${areas.join(", ") || "none"}\nHis projects: ${projects.join(", ") || "none"}\nDump:\n"""\n${dump}\n"""`;

export const SORT_SCHEMA = {
  type: "object",
  properties: {
    when: { type: "string" },
    where: { type: "string" },
    items: {
      type: "array",
      items: {
        type: "object",
        properties: { title: { type: "string" }, when: { type: "string" }, where: { type: "string" }, kind: { type: "string", enum: ["task", "shop", "thought", "someday"] } },
        required: ["title", "when", "where", "kind"],
      },
    },
  },
  required: ["when", "where", "items"],
};

/** The messages for the model: the rules, three worked examples (his real Dec 11 and Dec 14 dumps), then his dump. */
export function sortMessages(i: SortInput) {
  return [
    { role: "system", content: SORT_SYSTEM },
    { role: "user", content: ask(EX1_DUMP, "2026-12-11", "Friday", ["Work @ Church", "Home", "Handyman"], []) },
    { role: "assistant", content: JSON.stringify(EX1) },
    { role: "user", content: ask(EX2_DUMP, "2026-12-11", "Friday", ["Work @ Church", "Home", "Handyman"], ["Smith deck"]) },
    { role: "assistant", content: JSON.stringify(EX2) },
    { role: "user", content: ask(EX3_DUMP, "2026-12-14", "Monday", ["Work @ Church", "Home", "Handyman"], []) },
    { role: "assistant", content: JSON.stringify(EX3) },
    { role: "user", content: ask(i.text, i.today, i.weekday, i.areas, i.projects) },
  ];
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
const KINDS = new Set(["task", "shop", "thought", "someday"]);

/** Whatever the model sent (an object, or text with JSON in it) → a clean result, or null. */
export function cleanSort(raw: unknown): SortResult | null {
  let v: unknown = raw;
  if (v && typeof v === "object" && "response" in (v as Record<string, unknown>)) v = (v as Record<string, unknown>).response;
  if (typeof v === "string") {
    const s = v.replace(/^```(?:json)?\s*|\s*```$/g, "");
    const a = s.indexOf("{"), b = s.lastIndexOf("}");
    if (a < 0 || b <= a) return null;
    try { v = JSON.parse(s.slice(a, b + 1)); } catch { return null; }
  }
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (!Array.isArray(o.items)) return null;
  const items: SortItem[] = [];
  for (const x of o.items.slice(0, 60)) {
    if (!x || typeof x !== "object") continue;
    const r = x as Record<string, unknown>;
    const title = str(r.title, 160).replace(/[.\s]+$/, "");
    if (title.replace(/[^a-z]/gi, "").length < 2) continue;
    const kind = KINDS.has(String(r.kind)) ? (String(r.kind) as SortItem["kind"]) : "task";
    items.push({ title, when: str(r.when, 60), where: str(r.where, 60), kind });
  }
  return { when: str(o.when, 60), where: str(o.where, 60), items };
}

export interface Ai { run(model: string, input: unknown, options?: unknown): Promise<unknown> }

/** Ask the model. JSON mode first; if the model can't meet it, once more as plain text. */
export async function runSort(ai: Ai, input: SortInput): Promise<SortResult | null> {
  const messages = sortMessages({ ...input, text: input.text.slice(0, MAX_TEXT) });
  const base = { messages, max_tokens: 1500, temperature: 0 };
  try {
    const r = cleanSort(await ai.run(SORT_MODEL, { ...base, response_format: { type: "json_schema", json_schema: SORT_SCHEMA } }));
    if (r) return r;
  } catch { /* "JSON Mode couldn't be met" and the like: try plain */ }
  return cleanSort(await ai.run(SORT_MODEL, base));
}

/** The request body from the phone → the model's input, or why not. */
export function sortInput(body: Record<string, unknown>): SortInput | string {
  const text = str(body.text, MAX_TEXT + 1);
  if (text.length < 3) return "empty";
  if (text.length > MAX_TEXT) return "too long";
  const today = /^\d{4}-\d\d-\d\d$/.test(String(body.today)) ? String(body.today) : new Date().toISOString().slice(0, 10);
  const weekday = /^[A-Za-z]{3,9}$/.test(String(body.weekday)) ? String(body.weekday) : "";
  const names = (v: unknown) => (Array.isArray(v) ? v.map((x) => str(x, 60)).filter(Boolean).slice(0, 40) : []);
  // Keep the original line breaks: a typed list already says where things end.
  return { text: String(body.text).slice(0, MAX_TEXT).replace(/\r/g, ""), today, weekday, areas: names(body.areas), projects: names(body.projects) };
}
