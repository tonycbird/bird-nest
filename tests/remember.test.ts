import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "../src/lib/db";
import { aboutOf, covered, factAsk, factStore, find, fixDates, forgetOf, lastTimeOf, mirror, remember, rememberOf, sameSubject, SECRET, terms, type Fact } from "../src/lib/remember";

/* Dec 26, X1 "Perch remembers": say it once, ask any time after, with no signal. Held to a shelf of facts from his real
   weeks (the church, jobs, home, people), all kept at once, each asked for several ways. */
const TODAY = "2026-12-29";
const SHELF: [string, string[]][] = [
  ["The PF furnace filter is 20x25x4", ["what size is the PF furnace filter?", "what size furnace filter does PF take", "PF furnace filter size", "whats the filter size for the PF furnace"]],
  ["The CdA furnace filter is 16x25x1", ["what size is the CdA furnace filter", "cda filter size?"]],
  ["The gym door code is 4471", ["what's the gym door code?", "gym code", "what is the code for the gym door"]],
  ["The shed combo is 12-34-8", ["what's the shed combination", "what's the combo for the shed"]],
  ["Seth's extension is 214", ["what's Seth's extension?", "what is Seths number", "seth's phone number"]],
  ["The kitchen shutoff is behind the dishwasher", ["where's the kitchen shutoff?", "where is the shut off for the kitchen", "where's the shutoff in the kitchen"]],
  ["The main water shutoff at the Smith house is in the crawl space", ["where's the water shutoff at the Smith house?", "where is the Smith main shutoff"]],
  ["Breaker 14 runs the stage lights", ["which breaker is the stage lights?", "what breaker runs the stage lights"]],
  ["The lobby paint is Sherwin Williams Agreeable Gray", ["what color is the lobby?", "what paint is in the lobby", "what's the lobby paint color"]],
  ["The bathroom paint is Behr Swiss Coffee", ["what color is the bathroom paint?"]],
  ["The Silverado takes 8 quarts of 0W-20", ["what oil does the Silverado take", "how many quarts does the silverado take?"]],
  ["The HR-V tires are 215/60R17", ["what size tires are on the HR-V?", "hr-v tire size"]],
  ["The mower blade is 21 inches", ["how long is the mower blade?", "what size mower blade"]],
  ["Dave Smith likes texts, not calls", ["what does Dave Smith like"]],
  ["Chris's wife is Dana", ["who is Chris's wife?", "what's Chris's wife's name"]],
  ["The boiler guy is Northwest Mechanical, 208-555-0114", ["who's the boiler guy?", "what's the boiler guy's number"]],
  ["The baptismal takes four hours to fill", ["how long does the baptismal take to fill?"]],
  ["The spare key is under the blue pot", ["where's the spare key?", "where did we put the spare key"]],
  ["I parked on level 3", ["where did I park?"]],
  ["The church wifi is HeartGuest", ["what's the church wifi?", "what's the wifi at church"]],
  ["The Christmas lights are in the attic over the garage", ["where are the Christmas lights?", "where did I put the Christmas lights"]],
  ["The tile saw is at Aaron's", ["where's the tile saw", "where did I leave the tile saw?"]],
  ["The ice melt is in the mechanical room at PF", ["where's the ice melt?", "where do we keep the ice melt"]],
  ["The parking lot light timer is behind the sound booth", ["where is the timer for the parking lot lights"]],
  ["The elevator inspector is Tom Reyes", ["who is the elevator inspector?"]],
  ["Abby's ring size is 6", ["what's Abby's ring size?", "what size ring does Abby wear"]],
  ["The baby's pediatrician is Dr. Lee at Ironwood", ["who's the pediatrician?", "who is the baby's pediatrician"]],
  ["The sprinkler winterizing vendor is Blue Spruce", ["who winterizes the sprinklers?", "who's the sprinkler vendor"]],
  ["Deck boards at the Jensen job are 5/4 by 6 cedar, 16 feet", ["what deck boards does the Jensen job use?", "what size deck boards at Jensen"]],
  ["The sailboat's winter slip is C-12", ["what's the sailboat slip number", "which slip is the sailboat in?"]],
];
const shelf: Fact[] = SHELF.map(([text], i) => ({ id: String(i), text, added: TODAY, at: i }));

describe("finding it again", () => {
  it.each(SHELF.flatMap(([text, qs]) => qs.map((q) => [q, text] as const)))("%s", (q, text) => {
    const hits = find(q, shelf);
    expect(hits[0]?.it.text).toBe(text);
  });
  it("one letter off, plurals and past tense still land", () => {
    expect(find("what size is the furnce filter at PF", shelf)[0].it.text).toMatch(/PF furnace/);
    expect(find("where are the Chrismas lights", shelf)[0].it.text).toMatch(/Christmas/);
  });
  it("two that fit: both, so he can see", () => {
    expect(find("what size is the furnace filter", shelf).map((h) => h.it.text).sort()).toEqual(["The CdA furnace filter is 16x25x1", "The PF furnace filter is 20x25x4"]);
  });
  it("never a wrong answer: things it was never told come back empty", () => {
    for (const q of ["what size is the attic hatch?", "what's Marty's number", "where's the drill?", "who's the roofer", "what's the office code", "where is the ladder", "what's Seth's wife's name", "what color is the nursery", "what's next", "how's tomorrow", "when do I leave", "what should I do now"])
      expect(find(q, shelf).filter((h) => h.full).map((h) => h.it.text), q).toEqual([]);
  });
  it("numbers don't blur: 20x25x4 is not 16x25x1", () => expect(terms("20 by 25 by 4").hard).toEqual(["20x25x4"]));
});

describe("what's worth keeping, and what's a thing to do", () => {
  it("said with remember, note, or don't forget that", () => {
    for (const [t, want] of [
      ["remember the PF furnace filter is 20x25x4", "The PF furnace filter is 20x25x4"], ["Remember that Seth's extension is 214.", "Seth's extension is 214"],
      ["note: the gym door code is 4471", "The gym door code is 4471"], ["note to self the lobby paint is Agreeable Gray", "The lobby paint is Agreeable Gray"],
      ["don't forget that Dave likes texts", "Dave likes texts"], ["keep in mind the boiler takes an hour to heat up", "The boiler takes an hour to heat up"],
      ["hey perch, remember I parked on level 3", "I parked on level 3"], ["write down breaker 14 runs the stage", "Breaker 14 runs the stage"], ["remember work boots are size 11", "Work boots are size 11"],
    ] as const) expect(rememberOf(t), t).toEqual({ text: want, strong: true });
  });
  it("said plainly, when it only makes sense as something to look up", () => {
    for (const t of ["The PF furnace filter is 20x25x4", "Seth's extension is 214", "the shutoff is behind the washer", "the shed combo is 12-34-8", "Abby's ring size is 6", "my dentist is Dr. Park"]) expect(rememberOf(t), t).toMatchObject({ strong: false });
  });
  it("things to do, plans and trouble are never swallowed as facts", () => {
    for (const t of ["remember to call Dave", "remember milk", "remember call Dave tomorrow", "note to self: call Chris", "don't forget to salt the walks", "the gym door is broken", "the boiler is leaking", "the furnace filter is dirty", "the PF lights are out", "lunch is at noon tomorrow",
      "my paper is due January 9", "the meeting is on Friday", "it is 5", "chase is 92", "the gym door is done", "I'm off tomorrow", "call Dave", "what size is the filter?", "Friday is a handyman day", "my one thing is the gym door", "remember when we went to Seattle", "the sink is clogged", "Abby is at the store today", "dinner is ready", "the walks are done"]) expect(rememberOf(t), t).toBe(null);
  });
  it("passwords and cards are never kept", () => {
    for (const t of ["my bank password is hunter2", "my social security number is 123", "the credit card number is 4111"]) expect(SECRET.test(t), t).toBe(true);
    expect(SECRET.test("the gym door code is 4471")).toBe(false);
  });
  it("codes are covered in the list", () => { expect(covered("The gym door code is 4471")).toBe("The gym door code is ••••"); expect(covered("The filter is 20x25x4")).toBe("The filter is 20x25x4"); });
  it("other ways to ask", () => {
    expect(aboutOf("What do you know about the Smith house?")).toBe("the Smith house");
    expect(aboutOf("tell me about my day")).toBe(null);
    expect(forgetOf("forget the gym door code")).toBe("the gym door code");
    expect(lastTimeOf("when did I last change the furnace filters?")).toBe("change the furnace filters");
    expect(factAsk("what's the office code")).toBe(true); expect(factAsk("where did I put the drill")).toBe(true);
    expect(factAsk("what's next")).toBe(false); expect(factAsk("where is my next meeting")).toBe(false);
  });
  it("his words, back to him", () => {
    expect(mirror("My dentist is Dr. Park")).toBe("Your dentist is Dr. Park"); expect(mirror("I parked on level 3")).toBe("You parked on level 3");
    expect(fixDates("I changed the PF filters today", TODAY)).toBe("I changed the PF filters on Dec 29"); expect(fixDates("Filters went in yesterday", TODAY)).toBe("Filters went in on Dec 28");
  });
});

describe("keeping it", () => {
  beforeEach(async () => { await db.delete(); await db.open(); });
  it("said again with a new answer, it replaces the old one; undo brings that back", async () => {
    await remember("The PF furnace filter is 20x25x4", TODAY);
    const r = await remember("the PF furnace filter is 20x25x5", TODAY);
    expect(r.before?.text).toBe("The PF furnace filter is 20x25x4");
    expect((await factStore.all()).map((f) => f.text)).toEqual(["The PF furnace filter is 20x25x5"]);
    await r.undo();
    expect((await factStore.all()).map((f) => f.text)).toEqual(["The PF furnace filter is 20x25x4"]);
    await remember("The CdA furnace filter is 16x25x1", TODAY);
    expect((await factStore.all()).length).toBe(2);
    expect(sameSubject("The gym filter is 3", await factStore.all())).toBe(null);
  });
  it("each fact is its own saved row, so two never overwrite each other", async () => {
    await Promise.all(Array.from({ length: 40 }, (_, i) => remember(`Breaker ${i} runs room ${i}`, TODAY)));
    expect((await factStore.all()).length).toBe(40);
    expect((await db.settings.toArray()).every((r) => r.key.startsWith("fact:"))).toBe(true);
  });
});
