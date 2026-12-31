/* Out loud (Dec 26; a natural voice since Dec 29): words made for the ear, the helper's side of the voice, no robot
   anywhere, and the day as sentences. */
import { describe, expect, it } from "vitest";
import { breaths, forEar, VOICES } from "../src/lib/speak";
import { runSay, sayInput, SAY_MODELS, SAY_VOICES, soundOf, spent } from "../worker/say";
import { briefWords, type BriefFacts } from "../src/lib/brief";
import { understand } from "../src/lib/talk-words";

describe("for the ear", () => {
  it.each([
    ["The PF furnace filter is 20×25×4.", "The P.F. furnace filter is 20 by 25 by 4."], ["Work is 8:00 to 4:30.", "Work is 8 to 4:30."], ["Tue Dec 29 · 3:30 PM", "Tuesday December 29, 3:30 P.M."],
    ["High 31°, low 18°. About 2 in. of snow today.", "High 31 degrees, low 18 degrees. About 2 inches of snow today."], ["Free 9:00–11:30", "Free 9 to 11:30"], ["Dad's birthday is Mar 3, 2 months away.", "Dad's birthday is March 3, 2 months away."],
    ["May I call Sam?", "May I call Sam?"], ["One.\nTwo.", "One. Two."], ["✓ Done", "Done"], ["I'm in the shop", "I'm in the shop"],
  ])("%s", (a, b) => expect(forEar(a).replace(/^✓ /, "")).toBe(b));
});
describe("no robot (Dec 29: I really really hate all the voices that sound super robotic)", () => {
  const src = import.meta.glob(["../src/**/*.{ts,tsx,js}", "../worker/*.ts", "../index.html"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
  it("the phone's own voice is nowhere in Perch", () => {
    expect(Object.keys(src).length).toBeGreaterThan(100);
    expect(Object.entries(src).filter(([, t]) => /speechSynthesis|SpeechSynthesisUtterance/.test(t)).map(([f]) => f)).toEqual([]);
  });
  it("every voice he can pick is one the helper knows", () => expect(VOICES.map((v) => v.id)).toEqual([...SAY_VOICES]));
  it("long lines are said in two breaths, at a sentence", () => {
    expect(breaths("One. Two.")).toEqual(["One. Two."]);
    const long = Array.from({ length: 30 }, (_, i) => `This is sentence number ${i + 1}.`).join(" "), b = breaths(long);
    expect(b.length).toBeGreaterThan(1); expect(b.every((x) => x.length <= 380 && /\.$/.test(x))).toBe(true); expect(b.join(" ")).toBe(long);
    expect(breaths("word ".repeat(200)).every((x) => x.length <= 380)).toBe(true);
  });
});
describe("the helper's side of the voice", () => {
  const mp3 = () => new Uint8Array(200).fill(7).buffer;
  it("what the phone sends is checked", () => {
    expect(sayInput({ text: "" })).toBe("empty"); expect(sayInput({ text: "…" })).toBe("empty"); expect(sayInput({})).toBe("empty"); expect(sayInput({ text: "x".repeat(500) })).toBe("too long");
    expect(sayInput({ text: " Hi\nAnthony. ", voice: "cora" })).toEqual({ text: "Hi Anthony.", voice: "cora" });
    expect(sayInput({ text: "Hi", voice: "zarvox" })).toEqual({ text: "Hi", voice: "luna" });
  });
  it("sound in any shape comes back as sound; words never do", async () => {
    for (const x of [mp3(), new Uint8Array(mp3()), new Response(mp3(), { headers: { "content-type": "audio/mpeg" } }), new Response(mp3()), new Response(mp3()).body, { audio: btoa(String.fromCharCode(...new Uint8Array(200))) }]) {
      const r = soundOf(x); expect(r?.headers.get("content-type")).toBe("audio/mpeg"); expect((await r!.arrayBuffer()).byteLength).toBe(200);
    }
    for (const x of [null, {}, "no", { audio: "" }, new Response('{"error":"x"}', { headers: { "content-type": "application/json" } }), new Response(mp3(), { status: 500 })]) expect(soundOf(x)).toBeNull();
  });
  it("the newest voice first, the one before it if that says no", async () => {
    const asked: [string, unknown][] = [], ai = (bad: string[]) => ({ run: async (m: string, i: unknown) => { asked.push([m, i]); if (bad.includes(m)) throw new Error("model is down"); return mp3(); } });
    expect(await runSay(ai([]), { text: "Hi", voice: "odysseus" })).toBeTruthy(); expect(asked).toEqual([[SAY_MODELS[0], { text: "Hi", speaker: "odysseus" }]]);
    asked.length = 0; expect(await runSay(ai([SAY_MODELS[0]]), { text: "Hi", voice: "odysseus" })).toBeTruthy(); expect(asked[1]).toEqual([SAY_MODELS[1], { text: "Hi", speaker: "luna" }]);
    await expect(runSay(ai([...SAY_MODELS]), { text: "Hi", voice: "luna" })).rejects.toThrow("model is down");
  });
  it("today's free share is used up: said plainly, and it doesn't try again", async () => {
    let n = 0; const e = new Error("3036: you have used up your daily free allocation of 10,000 neurons");
    expect(spent(e)).toBe(true); expect(spent(new Error("model is down"))).toBe(false);
    await expect(runSay({ run: async () => { n++; throw e; } }, { text: "Hi", voice: "luna" })).rejects.toThrow("3036"); expect(n).toBe(1);
  });
});
const F = (x: Partial<BriefFacts> = {}): BriefFacts => ({ hour: 4, day: "2026-12-30", tomorrow: false, shape: { kind: "work", start: "08:00", end: "16:30", next: true }, wx: null, ups: [], meetings: [], tasks: [], one: null, oneDone: false, special: [], dateDay: false, study: null, lists: [], ...x });
describe("the day in sentences", () => {
  it("a full day", () => {
    expect(briefWords(F({ hour: 5, wx: { word: "Snow", hi: 27, lo: 14 }, ups: ["About 2 in. of snow today."], meetings: [{ title: "Staff meeting", start: "09:00", place: null }, { title: "Coffee with Marty", start: "15:30", place: "Java" }], tasks: ["Order filters", "Call Seth", "Fix the gate", "Mop"], one: "Fix the gym door", study: "Greek paper", special: ["Dad's birthday is next Wednesday"], lists: ["Building rounds"] }))).toEqual([
      "Good morning, Anthony. It's Wednesday, December 30.", "Dad's birthday is next Wednesday.", "Work is 8:00 to 4:30.", "Snow, high of 27°, low of 14°. About 2 in. of snow today.", "Two things on your calendar.", "Staff meeting at 9 AM.", "Coffee with Marty at 3:30 PM, Java.",
      "Building rounds is waiting when you start.", "Four things to do. First up: Order filters, Call Seth, and Fix the gate.", "Tonight's study is Greek paper.", "And the one that matters most: Fix the gym door.", "That's your day. Go get it."]);
  });
  it("a bare day off, and tomorrow", () => {
    expect(briefWords(F({ hour: 9, shape: { kind: "off" } }))).toEqual(["Good morning, Anthony. It's Wednesday, December 30.", "It's your day off. No rush.", "Nothing on your calendar.", "Your list is clear.", "That's your day. Go get it."]);
    const t = briefWords(F({ hour: 20, tomorrow: true, tasks: ["Mop"] })); expect(t[0]).toBe("Tomorrow is Wednesday, December 30."); expect(t).toContain("One thing to do: Mop."); expect(t.at(-1)).toBe("That's tomorrow. Rest well."); expect(t.join(" ")).not.toMatch(/list is clear/);
  });
});
it.each([["read me my day", undefined], ["read my day out loud", undefined], ["read me tomorrow", "tomorrow"], ["tell me my schedule", undefined], ["brief me", undefined]])("Talk: %s", (t, day) => expect(understand(t, { today: "2026-12-29" })).toMatchObject({ k: "open", what: "brief", ...(day ? { day } : {}) }));
it.each([["my wins", "wins"], ["show me my nest", "wins"]])("Talk: %s", (t, what) => expect(understand(t, { today: "2026-12-29" })).toMatchObject({ k: "open", what }));
