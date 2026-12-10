import "fake-indexeddb/auto";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../src/lib/db";
import { addBlock, loadDay, toggleStep } from "../src/lib/river";
import { weekKeyOf, weekSourceId } from "../src/lib/week";
import { dayPrefs } from "../src/lib/autofill";
import { lightenOnce } from "../src/lib/cleanup";
import { today, addDays } from "../src/lib/time";

const store = new Map<string, string>();
beforeAll(() => { vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) }); });
beforeEach(async () => { await db.delete(); await db.open(); store.clear(); });

describe("lighter days, once (Dec 10: only what's real)", () => {
  it("turns workouts off, clears untouched workouts, and quiets Morning, Study and Wind down", async () => {
    const t = today(), tm = addDays(t, 1);
    const wk = (day: string, key: string, title: string, start: string, steps: string[]) =>
      addBlock({ day, start, end: null, kind: "head", icon: "study", title, steps: steps.map((label) => ({ label })), source_type: "week", source_id: weekSourceId(day, key) });
    await wk(t, "morning", "Morning", "04:30", ["Water + coffee", "Bible + prayer"]);
    const study = await wk(t, "study", "Study", "19:30", ["Open lesson", "Read"]);
    await wk(tm, "wind", "Wind down", "20:30", ["Phone on charger"]);
    await wk(t, "work", "Work", "08:00", []);
    await wk(addDays(t, -1), "work", "Work", "08:00", []); // a phone he's been using (a new install just keeps the defaults)
    await addBlock({ day: tm, start: "06:00", end: "07:00", kind: "body", icon: "lift", title: "Legs", steps: [{ label: "Squat" }], source_type: "workout", source_id: tm + "|main" });
    // He already started today's study: it keeps its steps.
    const s1 = (await db.steps.where("block_id").equals(study.id).toArray())[0];
    await toggleStep(s1.id);

    expect(await lightenOnce()).toBe(3);
    expect((await dayPrefs()).workout).toBe(false);
    const all = [...(await loadDay(t)), ...(await loadDay(tm))];
    const by = (k: string) => all.find((b) => weekKeyOf(b) === k)!;
    expect(by("morning").steps).toHaveLength(0);
    expect(by("study").steps).toHaveLength(2);
    expect(by("wind").steps).toHaveLength(0);
    expect(all.some((b) => b.title === "Legs")).toBe(false);
    expect(await lightenOnce()).toBe(0); // once
  });
});
