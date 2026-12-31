/* "Make it 7", "no, in the morning", "delete that" (Dec 29): about the last thing Perch did, never a new task. */
import { describe, expect, it } from "vitest";
import { followOf } from "../src/lib/follow";
import { hear } from "../src/lib/hear";

const T = "2026-12-29"; // Tuesday
const f = (t: string) => followOf(hear(t, T) || t, T);
const C = (h: number, m = 0, ap: "am" | "pm" | null = null) => ({ h, m, ap });
describe("fixing what was just said", () => {
  const cases: [string, unknown][] = [
    ["make it 7", { start: C(7) }], ["make it 7 instead", { start: C(7) }], ["actually make it 7:30", { start: C(7, 30) }], ["no 7 PM", { start: C(7, 0, "pm") }], ["no, 6:30 AM", { start: C(6, 30, "am") }],
    ["I meant 6:30 in the morning", { start: C(6, 30, "am") }], ["change it to noon", { start: C(12, 0, "pm") }], ["can you change that to 8", { start: C(8) }], ["make that 7", { start: C(7) }], ["let's do 9 instead", { start: C(9) }],
    ["actually make it Thursday", { day: "2026-12-31" }], ["no I meant Thursday", { day: "2026-12-31" }], ["not today, tomorrow", { day: "2026-12-30" }], ["do that tomorrow", { day: "2026-12-30" }], ["move that to tomorrow", { day: "2026-12-30" }], ["move it to Friday", { day: "2027-01-01" }], ["push it to next Tuesday", { day: "2027-01-05" }],
    ["make it Thursday at 7", { day: "2026-12-31", start: C(7) }], ["it's Friday at 9 AM", { day: "2027-01-01", start: C(9, 0, "am") }], ["make it 9 to 11", { start: C(9), end: C(11) }],
    ["no, in the morning", { half: "am" }], ["I meant morning", { half: "am" }], ["make it PM", { half: "pm" }], ["make it all day", { allDay: true }], ["make it two hours", { mins: 120 }], ["make it an hour and a half", { mins: 90 }], ["make it until 9", { end: C(9) }],
    ["at Java instead", { place: "Java" }], ["make it at Union Coffee", { place: "Union Coffee" }], ["it's at the church", { place: "the church" }], ["call it coffee with the guys", { title: "Coffee with the guys" }], ["change the name to Elder meeting", { title: "Elder meeting" }],
    ["with Marty not TJ", { swap: ["TJ", "Marty"] }], ["it's Marty not Martin", { swap: ["Martin", "Marty"] }], ["push it back an hour", { by: 60 }], ["make it 30 minutes earlier", { by: -30 }], ["move it up 15 minutes", { by: -15 }],
  ];
  for (const [said, fix] of cases) it(said, () => { const r = f(said); expect(r?.k).toBe("fix"); expect((r as { fix: unknown }).fix).toEqual(fix); });
  it("a time or a day on its own is one too, right after a card", () => { expect(f("7 PM")).toMatchObject({ k: "fix", bare: true }); expect(f("Thursday")).toMatchObject({ k: "fix", bare: true }); expect(f("make it 7")).toMatchObject({ bare: false }); });
  it("taking it back", () => { for (const t of ["delete that", "delete the last one", "get rid of that", "cancel that", "take that off", "no delete it", "take it off my list", "don't add that", "I don't want that", "never mind that one, delete it"]) expect(f(t), t).toEqual({ k: "drop" }); });
  it("yes, no, say again, later", () => {
    for (const t of ["yes", "yep", "sure", "do it", "go ahead", "sounds good", "yes please"]) expect(f(t), t).toEqual({ k: "yes" }); for (const t of ["no", "nope", "no thanks", "leave it"]) expect(f(t), t).toEqual({ k: "no" });
    for (const t of ["what did you say", "say that again", "repeat that", "huh"]) expect(f(t), t).toEqual({ k: "repeat" }); expect(f("snooze that")).toEqual({ k: "again", mins: 60 }); expect(f("remind me again in 20 minutes")).toEqual({ k: "again", mins: 20 });
    expect(f("remind me about that tomorrow at 9")).toMatchObject({ k: "remind" });
  });
  it("something new is left alone", () => {
    for (const t of ["no gym today", "no work tomorrow", "lunch at noon", "lunch with Marty Thursday", "call Dave at 7", "make it to the store by 5", "do the dishes tomorrow", "it's snowing", "move the couch to the garage", "it's Abby's birthday Friday", "make coffee at 7", "actually call Dave tomorrow", "coffee at Java tomorrow at 7", "change the filters Friday", "put the chairs out Thursday", "I need to be there at 7", "not studying tonight", "delete the old photos", "cancel the haircut", "yes I need milk"]) expect(f(t), t).toBeNull();
  });
});
