import "fake-indexeddb/auto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "../src/lib/db";
import { fillWeek } from "../src/lib/week";
import { understand, preview } from "../src/lib/talk-words";
import { clearThread, say } from "../src/lib/talk";

/* Deep check (Dec 11): whatever he says, Talk answers and never breaks. */
const TODAY = "2026-12-11";
const PHRASES = [
  "", " ", "?", "!!!", "help", "thanks!!", "hey", "what's next", "WHAT'S NEXT?", "tomorrow", "bills", "free?", "meetings",
  "push study to 25:99", "move study to 0", "move study to 12", "move study to noon", "move study to midnight", "push study back 900 minutes",
  "push study up 2 hours", "move the gym to 6 tomorrow", "move nothing to 5", "skip", "skip the", "skip study on sundays", "no work",
  "I'm off", "I'm off tomorrow", "friday is a handyman day", "next friday is a day off", "sunday is back to normal",
  "turn off workouts", "workouts on", "hide steps", "show steps", "paid", "paid nothing", "is paid", "$5", "chase is $abc",
  "remind me to", "remind me to call mom tomorrow at 3pm", "Call Dave ~15m !", "add milk to my list", "@errands get screws",
  "Can you find time for a date night this week?", "What should I drop this week?", "I feel tired",
  "a".repeat(2000), "🙂🙂🙂", "<script>alert(1)</script>", "null", "undefined", "0", "1.5", "move study to 8:75pm", "study at 7",
  "I'm going to need to pick up the leaves from Sam's house this upcoming Tuesday. I'm going to need a tarp. Then the dump.",
];
beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-11T18:15:00Z")); });
afterAll(() => { vi.useRealTimers(); });

describe("Talk never breaks", () => {
  it("understands anything without throwing, and the preview always has words or nothing", () => {
    const rnd = (n: number) => Array.from({ length: n }, () => "ab cd?!:0123456789$.,'-to at am pm ".charAt(Math.floor(Math.random() * 36))).join("");
    for (const t of [...PHRASES, ...Array.from({ length: 400 }, (_, i) => rnd(1 + (i % 60)))]) {
      const i = understand(t, { today: TODAY, bills: ["Chase Card", "T-Mobile"] });
      expect(typeof i.k).toBe("string");
      expect(typeof preview(i, TODAY)).toBe("string");
    }
  });
  it("answers every phrase on a real day, with a reply bubble each time", async () => {
    await db.delete(); await db.open(); clearThread();
    await fillWeek(TODAY, null); await fillWeek("2026-12-12", null);
    for (const t of PHRASES.filter((p) => p.trim())) {
      const r = await say(t, { defaults: { when: TODAY } });
      expect(r.reply.who).toBe("nest");
      expect(r.reply.text.length).toBeGreaterThan(0);
      expect(r.reply.text).not.toMatch(/undefined|NaN|\[object/);
    }
    // Nothing on the River went past midnight or got two copies.
    for (const day of [TODAY, "2026-12-12"]) {
      const live = (await db.blocks.where("day").equals(day).toArray()).filter((b) => !b.deleted_at);
      for (const b of live) { expect(b.start <= "23:59").toBe(true); if (b.end) expect(b.end >= b.start || b.end === "00:00").toBe(true); }
      const ids = live.filter((b) => b.source_type === "week").map((b) => b.source_id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
});
