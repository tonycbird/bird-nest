/* Bundled for the helper's own test (tests/e2e/sheet-helper.it.mjs). */
// @ts-expect-error no node types in this project
import { readFileSync } from "node:fs";
export { fromRows } from "../../src/lib/budget-rows";
export { kitOf } from "../../src/lib/sheet-board";
export { google } from "./google";
/** The same script Settings hands over (src/lib/sheet-script.ts reads it through Vite; here it's read from disk). */
export const script = (key: string, origin: string) => (readFileSync("sheet/perch-sheet.js", "utf8") as string).replace("__PERCH__", origin).replace("__KEY__", key);
