import { beforeEach, describe, expect, it } from "vitest";
const store: Record<string, string> = {};
(globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
import { focusNow, moneyFollows, setFocus } from "../src/lib/focus";

describe("Money on one device, on all of them", () => {
  beforeEach(() => { setFocus({ money: false }); for (const k of Object.keys(store)) delete store[k]; });
  it("comes on once a month has begun somewhere, and only then", () => { expect(moneyFollows(false)).toBe(false); expect(focusNow().money).toBe(false); expect(moneyFollows(true)).toBe(true); expect(focusNow().money).toBe(true); expect(moneyFollows(true)).toBe(false); });
  it("off by his own hand stays off here, until he turns it on", () => { setFocus({ money: false }); expect(moneyFollows(true)).toBe(false); setFocus({ money: true }); setFocus({ bird: false }); expect(focusNow().money).toBe(true); expect(store["nest:money-off"]).toBeUndefined(); });
});
