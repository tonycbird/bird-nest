import { describe, it, expect } from "vitest";
import { fixDictation, fixReferences, fixSoundAlikes, splitRun } from "../src/lib/dictation";

describe("dictation: Bible references", () => {
  it("his Dec 14 dump", () => {
    expect(fixDictation("we will wrap Thomas's gift and Wright first Corinthians 1013.")).toBe("we will wrap Thomas's gift and Write 1 Corinthians 10:13.");
  });
  it("spoken references, written right", () => {
    const cases: [string, string][] = [
      ["memorize John 316", "memorize John 3:16"],
      ["read Romans chapter 8 verse 28", "read Romans 8:28"],
      ["Romans 828", "Romans 8:28"],
      ["Psalm 23", "Psalm 23"],
      ["read Psalm 119", "read Psalm 119"],
      ["Psalm 1191", "Psalm 119:1"],
      ["second Timothy 1 7 for the card", "2 Timothy 1:7 for the card"],
      ["2nd Corinthians 517", "2 Corinthians 5:17"],
      ["Philippians 413", "Philippians 4:13"],
      ["Jeremiah 2911 on the card", "Jeremiah 29:11 on the card"],
      ["Proverbs 35 on the card", "Proverbs 3:5 on the card"],
      ["first Peter 57", "1 Peter 5:7"],
      ["Joshua 19 for the sign", "Joshua 19 for the sign"],
      ["Isaiah 4031 verse", "Isaiah 40:31 verse"],
      ["Matthew 11 28 to 30 for study", "Matthew 11:28 to 30 for study"],
      ["Proverbs 3:5-6", "Proverbs 3:5-6"],
    ];
    for (const [a, b] of cases) expect(fixReferences(a), a).toBe(b);
  });
  it("names, numbers and addresses stay as they are", () => {
    for (const t of ["call John 316 Main Street", "text Daniel 612-555-1212", "call Mark about job 12", "order numbers 1013", "pick up James at 5", "Luke 4 wheeler fix", "drive to Peter's 2 o'clock", "lot 316 on Ruth Ave", "Kings 2 game tickets"]) {
      expect(fixReferences(t), t).toBe(t);
    }
  });
  it("splits a run of digits by the book's chapters", () => {
    expect(splitRun("1013", 16)).toEqual({ ch: 10, v: 13 });
    expect(splitRun("316", 21)).toEqual({ ch: 3, v: 16 });
    expect(splitRun("119", 150)).toEqual({ ch: 119, v: null });
    expect(splitRun("9999", 16)).toBeNull();
    expect(splitRun("0", 16)).toBeNull();
  });
});

describe("dictation: sound-alikes", () => {
  it("write, not Wright / right / rite, when it's something written", () => {
    expect(fixSoundAlikes("Wright 1 Corinthians 10:13")).toBe("Write 1 Corinthians 10:13");
    expect(fixSoundAlikes("right a thank you note to Sarah")).toBe("write a thank you note to Sarah");
    expect(fixSoundAlikes("wright down the measurements")).toBe("write down the measurements");
    expect(fixSoundAlikes("right the quote for the Smiths")).toBe("write the quote for the Smiths");
  });
  it("leaves right and Wright alone otherwise", () => {
    for (const t of ["turn right down Main", "get it right", "call Mr. Wright about the fence", "right after lunch", "make it right with Dave", "the right side of the shed"]) expect(fixSoundAlikes(t), t).toBe(t);
  });
});
