/* The phone's own date and time boxes fill themselves in the moment they open (Dec 29: "I didn't click on anything, it
   automatically put in today's date"). Every day and time is picked in Perch's own sheets (src/ui/DayPicker.tsx). */
import { describe, expect, it } from "vitest";
// @ts-expect-error no node types in this project
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dayWords } from "../src/ui/DayPicker";

const files = (dir: string): string[] => (readdirSync(dir) as string[]).flatMap((f) => { const p = `${dir}/${f}`; return statSync(p).isDirectory() ? files(p) : /\.(tsx?|jsx?|html)$/.test(f) ? [p] : []; });
describe("picking a day", () => {
  it("nowhere uses the phone's box", () => {
    const bad = files("src").filter((f) => /type=\\?["']?(?:date|time|datetime-local|month|week)["'\s>\\]/.test((readFileSync(f, "utf8") as string).replace(/type="time"\s*[,)]/g, "")));
    expect(bad).toEqual([]);
  });
  it("says the day in words", () => {
    expect(dayWords("2027-01-05", { today: "2026-12-29" })).toBe("Tuesday, January 5");
    expect(dayWords("2027-01-05", { today: "2026-12-29", short: true })).toBe("Tue, Jan 5");
    expect(dayWords("2028-03-03", { today: "2026-12-29" })).toBe("Friday, March 3, 2028");
    expect(dayWords("2027-03-03", { noYear: true })).toBe("March 3");
  });
});
