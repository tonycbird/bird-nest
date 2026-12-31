/* Today's own names stay Today's (Dec 30). Its styles come last, so a name another screen uses too would change that screen as well: ".ghost"
   made "Not spending" untappable, ".lifted" faded the prayer he was holding, ".over" bent the pieces into a column. */
import { describe, expect, it } from "vitest";
// @ts-expect-error no node types in this project
import { readdirSync, readFileSync } from "node:fs";
const read = (f: string) => readFileSync(f, "utf8") as string;
const files = (d: string): string[] => (readdirSync(d, { withFileTypes: true }) as { name: string; isDirectory: () => boolean }[]).flatMap((e) => (e.isDirectory() ? files(`${d}/${e.name}`) : /\.tsx?$/.test(e.name) ? [`${d}/${e.name}`] : []));
const HOME = /(?:Board|Today|PieceSheet|pickup|CloseDay|Settings)\.tsx?$/;

describe("Today's names", () => {
  const css = read("src/styles/soft.css"), mine = css.slice(css.indexOf("Today as an open hand")).replace(/\/\*[\s\S]*?\*\//g, "");
  /* A bare class at the start of a selector (".pc", ".pc.star") reaches every screen; ".hero .now-bar" only reaches into Today. */
  const names = [...new Set([...mine.matchAll(/(?:^|[},])\s*\.([a-z][\w-]*)/gm)].map((m) => m[1]))];
  it("there are some", () => expect(names.length).toBeGreaterThan(40));
  it("no other screen uses one of them", () => {
    const others = files("src").filter((f) => !HOME.test(f)).map((f) => [f, new Set([...read(f).matchAll(/className=(?:"([^"]*)"|\{([^}]*)\})/g)].flatMap((m) => (m[1] ?? m[2]).split(/[^\w-]+/)))] as const);
    const shared = new Set(["card", "strips", "flow-inner", "talk-fab", "carrying", "spots-on"]); // these are meant to be reached
    const leaks = names.filter((n) => !shared.has(n)).flatMap((n) => others.filter(([, c]) => c.has(n)).map(([f]) => `${n} in ${f}`));
    expect(leaks).toEqual([]);
  });
});
