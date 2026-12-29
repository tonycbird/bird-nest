/* The sync watch (X6): one buzz, two mornings after the last good save. */
import { describe, expect, it } from "vitest";
import { syncBuzz } from "../src/lib/buzz";
const local = (y: number, m: number, d: number, h: number) => new Date(y, m - 1, d, h);
describe("sync watch", () => {
  it("two mornings after the last save, at 9", () => {
    const now = local(2026, 12, 29, 21), [b] = syncBuzz(now.toISOString(), now.getTime());
    expect(new Date(b.at)).toEqual(local(2026, 12, 31, 9)); expect(b.title).toBe("Perch hasn't saved since Tuesday"); expect(b.id).toBe("sync:2026-12-29");
  });
  it("saves all day long don't re-plan it; the next day moves it", () => {
    const f = (d: Date) => JSON.stringify(syncBuzz(d.toISOString(), d.getTime()));
    expect(f(local(2026, 12, 29, 7))).toBe(f(local(2026, 12, 29, 23))); expect(f(local(2026, 12, 30, 7))).not.toBe(f(local(2026, 12, 29, 23)));
  });
  it("an old save plans nothing (and so never buzzes twice)", () => {
    expect(syncBuzz(local(2026, 12, 20, 9).toISOString(), local(2026, 12, 29, 9).getTime())).toEqual([]); expect(syncBuzz("", Date.now())).toEqual([]);
  });
});
