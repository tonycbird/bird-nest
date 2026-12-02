import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { glyphHtml, splitGlyphs } from "../src/ui/glyphs";
import { db } from "../src/lib/db";
import * as H from "../src/head/store";
import { moment } from "../src/lib/coach";

beforeEach(async () => { await db.delete(); await db.open(); });

describe("no emoji on screen (Nov 24 polish)", () => {
  it("a known emoji becomes its Nest icon; one with no icon just goes, with its space", () => {
    expect(splitGlyphs("📧 https://mail.google.com/x")).toEqual(["", "mail", " https://mail.google.com/x"]);
    expect(splitGlyphs("💧 Pay AK Sprinklers invoice")).toEqual(["Pay AK Sprinklers invoice"]);
    expect(splitGlyphs("Pay 💳 Chase card")).toEqual(["Pay Chase card"]);
    expect(splitGlyphs("Fix the 👨‍👩‍👧 room")).toEqual(["Fix the room"]);
    expect(splitGlyphs("Smith Co.® quote")).toBeNull(); // ® is a word, not decoration
    expect(splitGlyphs("Plain words")).toBeNull();
  });
  it("notes drawn as HTML get icons in their text, never inside a tag", () => {
    const html = glyphHtml('<p>📧 <a href="https://x.test/💧">link</a> 💧 wet</p>', (n) => `[${n}]`);
    expect(html).toBe('<p>[mail] <a href="https://x.test/💧">link</a> wet</p>');
  });
  it("old tasks that start with an emoji lose it once; clean ones and done ones are left alone", async () => {
    const a = await H.createTask({ title: "⚡ Pay Avista bill" });
    const b = await H.createTask({ title: "💳 Pay Chase card (...9690)" });
    const c = await H.createTask({ title: "Call Dave" });
    const d = await H.createTask({ title: "🔥" }); // nothing left without it: keep
    expect(await H.tidyTitles()).toBe(2);
    expect((await db.tasks.get(a.id))?.title).toBe("Pay Avista bill");
    expect((await db.tasks.get(b.id))?.title).toBe("Pay Chase card (...9690)");
    expect((await db.tasks.get(c.id))?.title).toBe("Call Dave");
    expect((await db.tasks.get(d.id))?.title).toBe("🔥");
    expect(await H.tidyTitles()).toBe(0);
  });
});

describe("Today shows the rest of the day under Next", () => {
  it("ahead is everything still to come, in order, without what's running", () => {
    const B = (id: string, start: string, end: string) => ({ id, day: "2026-11-24", start, end, kind: "head", icon: "x", title: id, status: "open", steps: [], doneCount: 0, created_at: "", updated_at: "", deleted_at: null, done_at: null }) as never;
    const m = moment([B("Jobs", "07:30", "15:30"), B("Chapel", "08:30", "09:30"), B("Lunch", "12:00", "13:00"), B("Home", "16:00", "19:00"), B("Study", "19:30", "20:15")], 10 * 60 + 36);
    expect((m.now as { id: string } | null)?.id).toBe("Jobs");
    expect(m.ahead.map((b) => (b as { id: string }).id)).toEqual(["Lunch", "Home", "Study"]);
    expect([(m.next as { id: string } | null)?.id, (m.later as { id: string } | null)?.id]).toEqual(["Lunch", "Home"]);
  });
});

describe("meetings follow the calendar (Dec 2)", () => {
  it("a meeting moved or renamed in the calendar moves on the River; one he changed or ticked stays put", async () => {
    const { acceptEvent, followCalendar } = await import("../src/lib/calendar-accept");
    const { loadDay, updateBlock, completeBlock } = await import("../src/lib/river");
    const D = "2026-12-02";
    const ev = (id: string, start: string, end: string, title: string) => ({ id: id + "|" + D, day: D, start, end, title, all_day: false, calendar: "anthony@theheart.online" });
    await acceptEvent(ev("hangs", "06:00", "07:00", "Hangs @ Terra"));
    await acceptEvent(ev("lunch", "12:00", "13:00", "Staff Lunch"));
    await acceptEvent(ev("chapel", "08:30", "09:30", "Staff Chapel"));
    const chapel = (await loadDay(D)).find((b) => b.title === "Staff Chapel")!;
    await updateBlock(chapel.id, { start: "08:45", end: "09:30", kind: chapel.kind, icon: chapel.icon, title: "Staff Chapel", steps: [] }); // he moved it himself
    const lunch = (await loadDay(D)).find((b) => b.title === "Staff Lunch")!;
    await completeBlock(lunch.id);
    const moved = await followCalendar(D, [ev("hangs", "06:30", "07:30", "Hangs @ CDA Coffee"), ev("lunch", "12:30", "13:30", "Staff Lunch"), ev("chapel", "09:00", "10:00", "Staff Chapel")]);
    expect(moved).toBe(1);
    const day = await loadDay(D);
    expect(day.find((b) => b.title === "Hangs @ CDA Coffee")).toMatchObject({ start: "06:30", end: "07:30" });
    expect(day.find((b) => b.title === "Staff Chapel")).toMatchObject({ start: "08:45" }); // his change wins
    expect(day.find((b) => b.title === "Staff Lunch")).toMatchObject({ start: "12:00" }); // done: left alone
    expect(await followCalendar(D, [ev("hangs", "06:30", "07:30", "Hangs @ CDA Coffee")])).toBe(0); // nothing new
  });
});

describe("Talk gives no commas (Dec 2)", () => {
  it("a run-on said to the phone splits at the next thing to do", async () => {
    const { planDump } = await import("../src/head/dump-sort");
    await H.seedAreas();
    const data = await H.loadData(); const s = await H.loadSettings();
    const t = (x: string) => planDump(x, data, s).items.map((i) => i.title);
    expect(t("call Chris about the leak empty the baptismal order furnace filters buy mulch text Thomas")).toEqual(["Call Chris about the leak", "Empty the baptismal", "Order furnace filters", "Mulch", "Text Thomas"]);
    expect(t("fix the order form on the website")).toEqual(["Fix the order form on the website"]); // "order" after "the": a noun
    expect(t("I need to call the bank about the card")).toEqual(["Call the bank about the card"]);
  });
});
