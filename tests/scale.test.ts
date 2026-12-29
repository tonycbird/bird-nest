/* One scale (Dec 28): the app had drifted to 31 text sizes and 36 corners. This keeps it at the steps in tokens.css. */
import { describe, expect, it } from "vitest";
// @ts-expect-error no node types in this project; vitest hands back empty styles when they are imported
import { readFileSync } from "node:fs";
const css = ["app", "head", "soft"].map((f) => readFileSync(`src/styles/${f}.css`, "utf8") as string).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
const all = (re: RegExp) => [...css.matchAll(re)].map((m) => m[1].trim());

describe("one scale", () => {
  it("text sizes come from the nine steps", () => {
    const odd = [...all(/font-size:([^;}]+)/g), ...all(/font: ?\d{3} ([^ ;}/]+)/g)].filter((v) => !/^var\(--t[1-9]\)( !important)?$/.test(v) && v !== "0");
    expect(odd.sort()).toEqual(["16px", "24px"]); // the smallest phones: a field stays at 16 so iPhone doesn't zoom, a long title steps down once
  });
  it("corners come from the four steps", () => {
    const odd = [...new Set(all(/border-(?:[a-z]+-[a-z]+-)?radius:([^;}!]+)/g).flatMap((v) => v.split(/\s+/)))].filter((v) => !/^var\(--(r|r-s|r-l|full)\)$/.test(v) && !["50%", "0", "6px", "7px", "24px"].includes(v));
    expect(odd).toEqual([]); // 6 and 7: a chat bubble's tail and a square checkbox; 24: the box he types in
  });
  it("three weights", () => expect([...new Set(all(/font-weight:(\d+)/g))].sort()).toEqual(["500", "600", "700"]));
  it("no shouting: nothing is forced to capitals", () => expect(css).not.toMatch(/text-transform:uppercase/));
});
