/* The drawing itself: every pose, every outfit, each of the three. */
import { createElement as h } from "react";
import { renderToStaticMarkup as html } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Bird, type Look, type Who } from "../src/ui/Bird";
import { Nest, rimOf, TreasurePic } from "../src/ui/Nest";
import { TREASURES, type Wear } from "../src/lib/birdlife";

const WEARS: (Wear | null)[] = [null, "cap", "hat", "specs", "scarf", "leaf", "shades", "party"];
const POSES: Look[] = [{}, { eye: "happy" }, { sing: true }, { talk: true }, { asleep: true, eye: "shut" }, { sit: true }, { sit: true, asleep: true }, { fly: true }, { fly: true, twig: true }];
const sound = (s: string) => { expect(s).not.toMatch(/NaN|undefined|Infinity/); for (const m of s.matchAll(/url\(#(\w+)\)/g)) expect(s).toContain(`id="${m[1]}"`); };

describe("the bird", () => {
  it("draws every pose in every outfit, him, her and the little one", () => {
    for (const who of ["him", "her", "chick"] as Who[]) for (const p of POSES) for (const wear of WEARS) sound(html(h(Bird, { who, wear, ...p })));
  });
  it("wears a different thing for each word", () => { const all = WEARS.map((wear) => html(h(Bird, { wear }))); expect(new Set(all).size).toBe(WEARS.length); });
  it("three on one wire don't share colors by accident", () => {
    const s = html(h("div", null, h(Bird, {}), h(Bird, { who: "chick" }), h(Bird, { who: "her" }))), ids = [...s.matchAll(/ id="(\w+)"/g)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThan(6); expect(new Set(ids).size).toBe(ids.length);
  });
  it("stays light: a phone draws three of him without trying", () => { for (const p of POSES) expect((html(h(Bird, { wear: "hat", ...p })).match(/<path/g) ?? []).length).toBeLessThan(110); });
});
describe("the nest", () => {
  it("one more day, one more twig, and the old ones stay where they were", () => {
    const paths = (n: number) => [...html(h(Nest, { n })).split('fill="#3A2716"')[1].matchAll(/<path d="([^"]+)" fill="#/g)].map((m) => m[1]);
    for (const n of [1, 5, 20, 45]) { const a = paths(n), b = new Set(paths(n + 1)); expect(a.filter((x) => b.has(x)).length).toBeGreaterThanOrEqual(n + 2); }
  });
  it("grows up, then stops, at any number", () => { expect(rimOf(1)).toBeGreaterThan(rimOf(20)); expect(rimOf(46)).toBe(rimOf(800)); for (const n of [0, 1, 46, 47, 800]) sound(html(h(Nest, { n, treasures: TREASURES.map((t) => t.key), bird: { asleep: true }, fresh: true }))); });
  it("each treasure on its own", () => { for (const t of TREASURES) sound(html(h(TreasurePic, { k: t.key }))); });
});
