/* Out loud (Dec 26): words made for the ear, the best voice, and the day as sentences. */
import { describe, expect, it } from "vitest";
import { forEar, rank } from "../src/lib/speak";
import { briefWords, type BriefFacts } from "../src/lib/brief";
import { understand } from "../src/lib/talk-words";

describe("for the ear", () => {
  it.each([
    ["The PF furnace filter is 20×25×4.", "The P.F. furnace filter is 20 by 25 by 4."], ["Work is 8:00 to 4:30.", "Work is 8 to 4:30."], ["Tue Dec 29 · 3:30 PM", "Tuesday December 29, 3:30 P.M."],
    ["High 31°, low 18°. About 2 in. of snow today.", "High 31 degrees, low 18 degrees. About 2 inches of snow today."], ["Free 9:00–11:30", "Free 9 to 11:30"], ["Dad's birthday is Mar 3, 2 months away.", "Dad's birthday is March 3, 2 months away."],
    ["May I call Sam?", "May I call Sam?"], ["One.\nTwo.", "One. Two."], ["✓ Done", "Done"], ["I'm in the shop", "I'm in the shop"],
  ])("%s", (a, b) => expect(forEar(a).replace(/^✓ /, "")).toBe(b));
});
it("the best voice first, never a joke one", () => {
  const v = [["Bad News", "en-US"], ["Samantha", "en-US"], ["Ava (Premium)", "en-US"], ["Daniel", "en-GB"], ["Thomas", "fr-FR"], ["Fred", "en-US"]].map(([name, lang]) => ({ name, lang, localService: true }));
  expect(v.filter((x) => rank(x) > 0).sort((a, b) => rank(b) - rank(a)).map((x) => x.name).slice(0, 3)).toEqual(["Ava (Premium)", "Samantha", "Daniel"]); expect(rank(v[0])).toBeLessThan(rank(v[1])); expect(rank(v[4])).toBeLessThan(0);
});
const F = (x: Partial<BriefFacts> = {}): BriefFacts => ({ hour: 4, day: "2026-12-30", tomorrow: false, shape: { kind: "work", start: "08:00", end: "16:30", next: true }, wx: null, ups: [], meetings: [], tasks: [], one: null, oneDone: false, special: [], dateDay: false, study: null, lists: [], ...x });
describe("the day in sentences", () => {
  it("a full day", () => {
    expect(briefWords(F({ hour: 5, wx: { word: "Snow", hi: 27, lo: 14 }, ups: ["About 2 in. of snow today."], meetings: [{ title: "Staff meeting", start: "09:00", place: null }, { title: "Coffee with Marty", start: "15:30", place: "Java" }], tasks: ["Order filters", "Call Seth", "Fix the gate", "Mop"], one: "Fix the gym door", study: "Greek paper", special: ["Dad's birthday is next Wednesday"], lists: ["Building rounds"] }))).toEqual([
      "Good morning, Anthony. It's Wednesday, December 30.", "Dad's birthday is next Wednesday.", "Work is 8:00 to 4:30.", "Snow, high of 27°, low of 14°. About 2 in. of snow today.", "Two things on your calendar.", "Staff meeting at 9:00.", "Coffee with Marty at 3:30, Java.",
      "Building rounds is waiting when you start.", "Four things to do. First up: Order filters, Call Seth, and Fix the gate.", "Tonight's study is Greek paper.", "And the one that matters most: Fix the gym door.", "That's your day. Go get it."]);
  });
  it("a bare day off, and tomorrow", () => {
    expect(briefWords(F({ hour: 9, shape: { kind: "off" } }))).toEqual(["Good morning, Anthony. It's Wednesday, December 30.", "It's your day off. No rush.", "Nothing on your calendar.", "Your list is clear.", "That's your day. Go get it."]);
    const t = briefWords(F({ hour: 20, tomorrow: true, tasks: ["Mop"] })); expect(t[0]).toBe("Tomorrow is Wednesday, December 30."); expect(t).toContain("One thing to do: Mop."); expect(t.at(-1)).toBe("That's tomorrow. Rest well."); expect(t.join(" ")).not.toMatch(/list is clear/);
  });
});
it.each([["read me my day", undefined], ["read my day out loud", undefined], ["read me tomorrow", "tomorrow"], ["tell me my schedule", undefined], ["brief me", undefined]])("Talk: %s", (t, day) => expect(understand(t, { today: "2026-12-29" })).toMatchObject({ k: "open", what: "brief", ...(day ? { day } : {}) }));
it.each([["my wins", "wins"], ["show me my nest", "wins"]])("Talk: %s", (t, what) => expect(understand(t, { today: "2026-12-29" })).toMatchObject({ k: "open", what }));
