import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { addPrayer, answered, answeredList, dayOfYear, editPrayer, headsUp, movePrayer, openPrayers, prayers, readWx, removePrayer, skyKind, skyOf, togglePrayed, wxLook, type Prayer, type Wx } from "../src/lib/morning";
import { keyboardHeight } from "../src/lib/keyboard";
import { prayerOf } from "../src/lib/pray-words";
import { understand } from "../src/lib/talk-words";

/* Dec 12: the Morning. His devotional (a reminder only: no Scripture of Perch's own, his words), his ever-going prayer
   list with notes, the weather and what it means for the walks he keeps clear, and the keyboard that used to cover Talk. */
describe("the devotional", () => {
  it("knows the day of 365", () => {
    expect(dayOfYear("2026-01-01")).toBe(1);
    expect(dayOfYear("2026-12-12")).toBe(346);
    expect(dayOfYear("2026-12-31")).toBe(365);
  });
});

describe("the prayer list (ever-going, with notes)", () => {
  const P = (id: string, extra: Partial<Prayer> = {}): Prayer => ({ id, text: id, added: "2026-12-01", last: null, answered: null, ...extra });
  it("every open prayer, in his order, however many", () => {
    const items = ["a", "b", "c", "d", "e", "f", "g", "h"].map((id) => P(id));
    items[2] = P("c", { answered: "2026-12-09" });
    expect(openPrayers(items).map((p) => p.id)).toEqual(["a", "b", "d", "e", "f", "g", "h"]);
  });
  it("answered ones are kept, newest first", () => {
    const items = [P("a", { answered: "2026-10-01" }), P("b", { answered: "2026-12-10" }), P("c")];
    expect(answeredList(items, "2026-12-12").map((p) => p.id)).toEqual(["b", "a"]);
    expect(answeredList(items, "2026-12-12", 30).map((p) => p.id)).toEqual(["b"]);
  });
  it("add, notes, prayed today, answered, take off, each with its own undo", async () => {
    const a = await addPrayer("  abby's   mom ");
    const b = await addPrayer("Church staff", "Christmas Eve services");
    expect(a!.text).toBe("Abby's mom");
    expect(b!.notes).toBe("Christmas Eve services");
    // Typing a note and tapping the circle right after: both stick (one change at a time).
    await Promise.all([editPrayer(a!.id, { notes: "Surgery Friday 8 AM\nAsk how recovery goes" }), togglePrayed(a!.id, "2026-12-12")]);
    let now = (await prayers()).find((p) => p.id === a!.id)!;
    expect(now.notes).toBe("Surgery Friday 8 AM\nAsk how recovery goes");
    expect(now.last).toBe("2026-12-12");
    await togglePrayed(a!.id, "2026-12-12"); // a second tap takes it back
    expect((await prayers()).find((p) => p.id === a!.id)!.last).toBe(null);
    const undo = await answered(a!.id, "2026-12-12");
    await editPrayer(b!.id, { text: "Church staff and volunteers" }); // a change after, kept by the undo
    await undo();
    now = (await prayers()).find((p) => p.id === a!.id)!;
    expect(now.answered).toBe(null);
    expect((await prayers()).find((p) => p.id === b!.id)!.text).toBe("Church staff and volunteers");
    const back = await removePrayer(b!.id);
    expect((await prayers()).map((p) => p.id)).toEqual([a!.id]);
    await back();
    expect((await prayers()).map((p) => p.id)).toEqual([a!.id, b!.id]); // back in its place
  });
});

describe("moving prayers (his order is his priority)", () => {
  it("up, down, to the top; answered ones stay answered", async () => {
    for (const p of await prayers()) await removePrayer(p.id);
    const ids: string[] = [];
    for (const t of ["One", "Two", "Three", "Four"]) ids.push((await addPrayer(t))!.id);
    await answered(ids[1], "2026-12-12"); // "Two" is answered: not part of the open order
    const names = async () => openPrayers(await prayers()).map((p) => p.text);
    expect(await names()).toEqual(["One", "Three", "Four"]);
    await movePrayer(ids[3], 0);
    expect(await names()).toEqual(["Four", "One", "Three"]);
    await movePrayer(ids[3], 2);
    expect(await names()).toEqual(["One", "Three", "Four"]);
    await movePrayer(ids[2], 99); // past the end: last
    expect(await names()).toEqual(["One", "Four", "Three"]);
    expect((await prayers()).find((p) => p.id === ids[1])!.answered).toBe("2026-12-12");
  });
});

describe("prayers in Talk", () => {
  const ctx = { today: "2026-12-12" };
  it("hears a prayer, with its specifics after a colon or dash", () => {
    expect(prayerOf("Pray for Sarah's mom: surgery Friday at 8")).toEqual({ text: "Sarah's mom", notes: "Surgery Friday at 8" });
    expect(prayerOf("prayer request - the Harpers, new job")).toEqual({ text: "the Harpers, new job" });
    expect(prayerOf("Prayer request: Dad. Back surgery Jan 6")).toEqual({ text: "Dad", notes: "Back surgery Jan 6" });
    expect(prayerOf("add Pastor Ben to my prayer list")).toEqual({ text: "Pastor Ben" });
    expect(prayerOf("remind me to pray for Abby's interview")).toEqual({ text: "Abby's interview" });
    expect(prayerOf("Call Dave tomorrow")).toBe(null);
    expect(prayerOf("prayer meeting Thursday at 7")).toBe(null); // a meeting, not a prayer
  });
  it("comes before tasks and plans, and opens the list", () => {
    expect(understand("Pray for the staff meeting tomorrow at 3", ctx).k).toBe("pray");
    expect(understand("prayer list", ctx).k).toBe("prayers");
    expect(understand("Show my prayer list", ctx).k).toBe("prayers");
    expect(understand("what's on my prayer list?", ctx).k).toBe("prayers");
    expect(understand("Call Dave tomorrow", ctx).k).not.toBe("pray");
  });
});

describe("the weather", () => {
  const day = "2026-12-11";
  const hours = (snowFrom: number | null, rainFrom: number | null = null) => {
    const h = { time: [] as string[], temperature_2m: [] as number[], weather_code: [] as number[], precipitation_probability: [] as number[], snowfall: [] as number[] };
    for (let i = 0; i < 24; i++) {
      h.time.push(`${day}T${String(i).padStart(2, "0")}:00`); h.temperature_2m.push(30);
      const sn = snowFrom != null && i >= snowFrom, rn = rainFrom != null && i >= rainFrom;
      h.weather_code.push(sn ? 73 : rn ? 63 : 3); h.precipitation_probability.push(sn || rn ? 80 : 10); h.snowfall.push(sn ? 0.2 : 0);
    }
    return h;
  };
  const wx = (o: { code: number; hi: number; lo: number; rain: number; snow: number; tomorrowSnow?: number }, h = hours(null)) => readWx({
    daily: { time: [day, "2026-12-12"], weather_code: [o.code, 3], temperature_2m_max: [o.hi, 30], temperature_2m_min: [o.lo, 20], precipitation_probability_max: [o.rain, 10], snowfall_sum: [o.snow, o.tomorrowSnow ?? 0], sunrise: [`${day}T07:32`, ""], sunset: [`${day}T15:57`, ""] },
    hourly: h,
  }, day)!;
  it("reads Open-Meteo: today, tomorrow, sunrise", () => {
    const w = wx({ code: 73, hi: 31.4, lo: 22.2, rain: 80, snow: 1.24 }, hours(10));
    expect(w).toMatchObject({ hi: 31, lo: 22, snow: 1.2, sunrise: "07:32", tomorrow: { snow: 0 } });
    expect(w.hours.length).toBe(24);
    expect(readWx({}, day)).toBeNull();
    expect(readWx({ daily: { time: ["2026-12-01"] } }, day)).toBeNull();
  });
  it("a word and an icon for each kind of sky", () => {
    expect(wxLook(0)).toEqual({ word: "Clear", icon: "today" });
    expect(wxLook(2).icon).toBe("partly");
    expect(wxLook(73)).toEqual({ word: "Snow", icon: "snow" });
    expect(wxLook(63).icon).toBe("rain");
    expect(wxLook(67).word).toBe("Freezing rain");
    expect(wxLook(95).icon).toBe("storm");
  });
  it("what it means for the walks", () => {
    expect(headsUp(wx({ code: 73, hi: 31, lo: 22, rain: 80, snow: 1.2 }, hours(10)), 5)).toEqual([{ text: "About 1 in. of snow today, starting around 10 AM.", task: "Clear and salt the walks" }]);
    expect(headsUp(wx({ code: 3, hi: 34, lo: 25, rain: 10, snow: 0, tomorrowSnow: 3 }), 5)[0]).toMatchObject({ text: "Snow tomorrow, about 3 in. Salt is easier before it falls.", task: "Put salt out before the snow" });
    expect(headsUp(wx({ code: 63, hi: 38, lo: 29, rain: 80, snow: 0 }, hours(null, 14)), 5).map((u) => u.text)).toEqual(["Rain and 29°: watch for ice.", "Rain likely around 2 PM."]);
    expect(headsUp(wx({ code: 0, hi: 60, lo: 40, rain: 0, snow: 0 }), 5)).toEqual([]);
    expect(headsUp(wx({ code: 0, hi: 95, lo: 65, rain: 0, snow: 0 }), 5)[0].text).toBe("Hot: 95°. Outside work early.");
  });
});

describe("the keyboard", () => {
  it("how much of the screen it covers", () => {
    expect(keyboardHeight(844, 844, 0)).toBe(0);
    expect(keyboardHeight(844, 508, 0)).toBe(336);
    expect(keyboardHeight(844, 508, 120)).toBe(216); // iOS scrolled the page to show the field
  });
});

/* Dec 26, his words: "I want the image of the sun rising to imitate the weather for that day." */
describe("the sunrise wears today's weather", () => {
  const W = (code: number, hours: number[] = [], extra: Partial<Wx> = {}): Wx => ({
    day: "2026-12-26", hi: 41, lo: 33, code, rain: 0, snow: 0, sunrise: "07:38", sunset: "16:03", tomorrow: null, at: 0,
    hours: hours.map((c, i) => ({ h: 7 + i, temp: 40, code: c, rain: 0, snow: 0 })), ...extra,
  });
  const all = (c: number) => Array<number>(10).fill(c);
  it("no weather yet (or offline): the plain sunrise", () => expect(skyOf(null)).toEqual({ kind: "plain", heavy: 1, sun: "some", feel: null }));
  it("the picture and the word on the card never disagree, for every code there is", () => {
    const says: Record<string, string[]> = { today: ["clear"], partly: ["partly"], cloud: ["cloud"], fog: ["fog"], rain: ["drizzle", "rain", "ice"], snow: ["snow"], storm: ["storm"] };
    for (let c = 0; c <= 99; c++) expect(says[wxLook(c).icon], `code ${c}`).toContain(skyKind(c).kind);
  });
  it("freezing drizzle and freezing rain are ice", () => { for (const c of [56, 57, 66, 67]) expect(skyKind(c).kind).toBe("ice"); });
  it("harder rain and snow fall harder; a long light snow still piles up", () => {
    expect([61, 63, 65, 80, 81, 82].map((c) => skyKind(c).heavy)).toEqual([1, 2, 3, 1, 2, 3]);
    expect([71, 73, 75].map((c) => skyKind(c).heavy)).toEqual([1, 2, 3]);
    expect(skyOf(W(71, all(71), { snow: 0.4 })).heavy).toBe(1);
    expect(skyOf(W(71, all(71), { snow: 2 })).heavy).toBe(2);
    expect(skyOf(W(71, all(71), { snow: 5 })).heavy).toBe(3);
  });
  it("the sun shows as much as the day does", () => {
    expect(skyOf(W(0, all(0))).sun).toBe("full");
    expect(skyOf(W(2, all(2))).sun).toBe("some");
    expect(skyOf(W(3, all(3))).sun).toBe("faint");
    expect(skyOf(W(63, all(63))).sun).toBe("none");
    expect(skyOf(W(61, [1, 1, 1, 61, 2, 1, 1, 0, 0, 0])).sun).toBe("some"); // one shower on a sunny day
  });
  it("only daylight counts: rain that ended before sunrise doesn't hide the sun", () => {
    const w = W(61, all(0)); w.hours.unshift(...[0, 1, 2, 3, 4, 5, 6].map((h) => ({ h, temp: 40, code: 61, rain: 90, snow: 0 })));
    expect(skyOf(w)).toMatchObject({ kind: "rain", sun: "some" });
  });
  it("hot and freezing days look it", () => {
    expect(skyOf(W(0, all(0), { hi: 95 })).feel).toBe("hot");
    expect(skyOf(W(0, all(0), { hi: 24 })).feel).toBe("cold");
    expect(skyOf(W(0, all(0), { hi: 60 })).feel).toBe(null);
  });
  it("no hours in the forecast: still a sensible sun", () => { expect(skyOf(W(3)).sun).toBe("faint"); expect(skyOf(W(63)).sun).toBe("none"); });
});
