/* A stand-in for Google Sheets, strict where the real one is: a range outside the sheet, a block of values that doesn't fit, or a
   call that doesn't exist is an error, and a word that looks like a date or a formula turns into one unless the cell is text. */
/* eslint-disable @typescript-eslint/no-explicit-any */
export interface C { v: any; f?: string; format: string; size: number; weight: string; color: string; bg: string; align: string; wrap: boolean; font: string; line?: string }
const blank = (): C => ({ v: "", format: "General", size: 10, weight: "normal", color: "#000000", bg: "#FFFFFF", align: "", wrap: false, font: "Arial" });
const real = <T extends object>(what: string, o: T): T => new Proxy(o, { get(t, k, r) { if (k in t || typeof k === "symbol" || k === "toJSON" || k === "then") return Reflect.get(t, k, r); throw new Error(`${what}.${String(k)} isn't a thing`); } });
const DATEY = /^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* \d{1,2}(?:, \d{4})?$|^\d{1,2}\/\d{1,2}(?:\/\d{2,4})?$|^\d+(?:\.\d+)?$/i;

export class Sheet {
  static next = 100; id = Sheet.next++; cells: C[][] = []; maxRows = 1000; maxCols = 26; heights = new Map<number, number>(); widths = new Map<number, number>(); hiddenCols = new Set<number>(); hidden = false; noGrid = false; frozen = [0, 0];
  charts: any[] = []; guards: any[] = []; writes = 0;
  constructor(public name: string, public book: Book) {}
  at(r: number, c: number): C { return ((this.cells[r] ??= [])[c] ??= blank()); }
  getSheetId() { return this.id; } getName() { return this.name; } setName(n: string) { this.name = n; return this.api; }
  getMaxRows() { return this.maxRows; } getMaxColumns() { return this.maxCols; }
  getLastRow() { let last = 0; this.cells.forEach((row, r) => { if (row?.some((c) => c && c.v !== "")) last = r; }); return last; }
  insertRowsAfter(_: number, n: number) { if (n < 1) throw new Error("insertRowsAfter needs one or more"); this.maxRows += n; return this.api; }
  insertColumnsAfter(_: number, n: number) { if (n < 1) throw new Error("insertColumnsAfter needs one or more"); this.maxCols += n; return this.api; }
  setRowHeights(r: number, n: number, h: number) { if (r < 1 || n < 1 || r + n - 1 > this.maxRows || !(h > 0)) throw new Error(`setRowHeights(${r}, ${n}, ${h})`); for (let i = 0; i < n; i++) this.heights.set(r + i, h); return this.api; }
  autoResizeRows(r: number, n: number) { for (let i = 0; i < n; i++) this.heights.delete(r + i); return this.api; }
  setColumnWidth(c: number, w: number) { if (c < 1 || c > this.maxCols || !(w > 0)) throw new Error("setColumnWidth"); this.widths.set(c, w); return this.api; }
  hideColumns(c: number, n: number) { for (let i = 0; i < n; i++) this.hiddenCols.add(c + i); }
  setHiddenGridlines(x: boolean) { this.noGrid = x; return this.api; } hideSheet() { this.hidden = true; return this.api; }
  setFrozenRows(n: number) { this.frozen[0] = n; } setFrozenColumns(n: number) { this.frozen[1] = n; }
  protect() { const g: any = { description: "", warn: false, open: [] }; this.guards.push(g); const p: any = real("Protection", { setDescription: (d: string) => ((g.description = d), p), setWarningOnly: (w: boolean) => ((g.warn = w), p), setUnprotectedRanges: (r: any[]) => ((g.open = r.map((x) => x.box())), p) }); return p; }
  getCharts() { return [...this.charts]; } removeChart(c: any) { const i = this.charts.indexOf(c); if (i < 0) throw new Error("no such chart"); this.charts.splice(i, 1); } insertChart(c: any) { if (!c?.built) throw new Error("build() first"); this.charts.push(c); }
  newChart() {
    const c: any = { built: true, type: "", ranges: [], headers: 0, at: null, opt: {}, stacked: false };
    const b: any = real("ChartBuilder", { setChartType: (t: string) => { if (!t) throw new Error("no chart type"); c.type = t; return b; }, addRange: (r: any) => (c.ranges.push(r.box()), b), setNumHeaders: (n: number) => ((c.headers = n), b), setPosition: (...a: number[]) => { if (a.length !== 4 || a[0] < 1 || a[1] < 1) throw new Error("setPosition"); c.at = a; return b; },
      setMergeStrategy: (x: string) => { if (!x) throw new Error("merge"); return b; }, setTransposeRowsAndColumns: () => b, setHiddenDimensionStrategy: (x: string) => { if (!x) throw new Error("hidden"); return b; },
      asBarChart: () => stack, asColumnChart: () => stack, setOption: (k: string, v: unknown) => { if (v === undefined || (v && typeof v === "object" && !Array.isArray(v))) throw new Error(`setOption ${k}`); c.opt[k] = v; return b; }, build: () => c });
    const stack: any = real("BarChartBuilder", { setStacked: () => ((c.stacked = true), b) });
    return b;
  }
  getRange(r: number, c: number, nr = 1, nc = 1) { if (![r, c, nr, nc].every(Number.isInteger) || r < 1 || c < 1 || nr < 1 || nc < 1 || r + nr - 1 > this.maxRows || c + nc - 1 > this.maxCols) throw new Error(`The coordinates of the range are outside the dimensions of the sheet: ${r},${c},${nr},${nc} on ${this.name} (${this.maxRows}×${this.maxCols})`); return range(this, r, c, nr, nc); }
  get api(): any { return real("Sheet", this); }
}
function range(s: Sheet, r: number, c: number, nr: number, nc: number): any {
  const each = (f: (x: C, y: number, z: number) => void) => { s.writes++; for (let y = 0; y < nr; y++) for (let z = 0; z < nc; z++) f(s.at(r + y, c + z), y, z); return me; };
  const grid = (k: keyof C, ok: (v: any) => boolean) => (m: any[][]) => { if (m.length !== nr || m.some((row) => row.length !== nc)) throw new Error(`The number of rows or columns doesn't match: ${m.length}×${m[0]?.length} for ${nr}×${nc}`); return each((x, y, z) => { if (!ok(m[y][z])) throw new Error(`${String(k)}: ${String(m[y][z])}`); (x as any)[k] = m[y][z]; }); };
  const put = (x: C, v: any) => { if (v === undefined || (v && typeof v === "object")) throw new Error("a cell can't hold " + JSON.stringify(v)); x.f = undefined; if (typeof v === "string" && x.format !== "@" && v.startsWith("=")) { x.f = v; x.v = ""; } else if (typeof v === "string" && x.format !== "@" && DATEY.test(v)) throw new Error(`"${v}" would turn into a date or a number`); else x.v = v; };
  const color = (v: any) => /^#[0-9A-F]{6}$/i.test(v), me: any = real("Range", {
    box: () => [r, c, nr, nc], getSheet: () => s.api, getRow: () => r, getColumn: () => c, getLastColumn: () => c + nc - 1, getNumRows: () => nr,
    getDisplayValues: () => Array.from({ length: nr }, (_, y) => Array.from({ length: nc }, (_, z) => String(s.at(r + y, c + z).v))),
    setValue: (v: any) => each((x) => put(x, v)), setValues: (m: any[][]) => { if (m.length !== nr || m.some((row) => row.length !== nc)) throw new Error(`The number of rows or columns in the data doesn't match the range: ${m.length}×${m[0]?.length} for ${nr}×${nc}`); return each((x, y, z) => put(x, m[y][z])); },
    setNumberFormat: (f: string) => each((x) => { x.format = f; }), setNumberFormats: grid("format", (v) => typeof v === "string" && !!v), setFontSizes: grid("size", (v) => Number.isInteger(v) && v > 0), setFontWeights: grid("weight", (v) => v === "bold" || v === "normal"), setFontColors: grid("color", color), setBackgrounds: grid("bg", color),
    setHorizontalAlignments: grid("align", (v) => ["left", "right", "center"].includes(v)), setWraps: grid("wrap", (v) => typeof v === "boolean"), setFontFamily: (f: string) => each((x) => { x.font = f; }), setVerticalAlignment: () => me,
    setBorder: (...a: any[]) => { if (a.length !== 6 && a.length !== 8) throw new Error("setBorder"); return each((x) => { x.line = a[2] || a[5] ? a[6] : undefined; }); }, clear: () => each((x) => { Object.assign(x, blank(), { f: undefined, line: undefined }); }),
  });
  return me;
}
export class Book {
  name = "Untitled spreadsheet"; sheets: Sheet[] = []; active: Sheet;
  constructor() { this.active = new Sheet("Sheet1", this); this.sheets.push(this.active); }
  api = real("Spreadsheet", { getName: () => this.name, rename: (n: string) => { this.name = n; }, getSheets: () => this.sheets.map((s) => s.api), setActiveSheet: (s: any) => { this.active = this.sheets.find((x) => x.id === s.getSheetId())!; return s; },
    insertSheet: (n: string, i: number) => { if (this.sheets.some((s) => s.name === n)) throw new Error(`A sheet with the name "${n}" already exists.`); const s = new Sheet(n, this); this.sheets.splice(i, 0, s); return s.api; },
    deleteSheet: (s: any) => { const i = this.sheets.findIndex((x) => x.id === s.getSheetId()); if (i < 0) throw new Error("no such sheet"); if (this.sheets.length === 1) throw new Error("You can't remove all the sheets in a document."); this.sheets.splice(i, 1); } });
  tab(n: string) { const s = this.sheets.find((x) => x.name === n); if (!s) throw new Error("no tab " + n); return s; }
}

/** The script running in its own Google Sheet. `perch` answers its calls. */
export function google(code: string, perch: (path: string, key: string, body: any) => { status: number; text: string } | Promise<never>) {
  const book = new Book(), store = new Map<string, string>(), triggers: { fn: string; kind: string }[] = [], calls: any[] = [];
  const props = real("Properties", { getProperty: (k: string) => store.get(k) ?? null, setProperty: (k: string, v: string) => { if (typeof v !== "string") throw new Error("a property is text"); if (v.length > 9000) throw new Error("Argument too large: value"); store.set(k, v); return props; }, deleteProperty: (k: string) => { store.delete(k); return props; } }) as any;
  const on = (fn: string, kind: string) => real("Trigger", { create: () => { triggers.push({ fn, kind }); } });
  const env: Record<string, unknown> = {
    SpreadsheetApp: real("SpreadsheetApp", { getActive: () => book.api, BorderStyle: { SOLID: "SOLID" } }),
    ScriptApp: real("ScriptApp", { AuthMode: { FULL: "FULL" }, requireAllScopes: (m: string) => { if (m !== "FULL") throw new Error("auth mode"); }, getProjectTriggers: () => [...triggers], deleteTrigger: (t: any) => { triggers.splice(triggers.indexOf(t), 1); }, newTrigger: (fn: string) => real("TriggerBuilder", { timeBased: () => real("ClockTriggerBuilder", { everyHours: (n: number) => on(fn, `every ${n}h`) }), forSpreadsheet: () => real("SpreadsheetTriggerBuilder", { onOpen: () => on(fn, "open"), onEdit: () => on(fn, "edit") }) }) }),
    PropertiesService: real("PropertiesService", { getDocumentProperties: () => props }), LockService: real("LockService", { getDocumentLock: () => real("Lock", { tryLock: () => true, releaseLock: () => {} }) }),
    UrlFetchApp: real("UrlFetchApp", { fetch: (url: string, o: any) => { const body = JSON.parse(o.payload), u = new URL(url); calls.push({ url, body }); if (o.method !== "post" || !o.muteHttpExceptions) throw new Error("fetch options"); const r = perch(u.pathname, o.headers["x-perch-key"], body) as { status: number; text: string }; return real("HTTPResponse", { getResponseCode: () => r.status, getContentText: () => r.text }); } }),
    Utilities: real("Utilities", { DigestAlgorithm: { MD5: "MD5" }, computeDigest: (_: string, s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return [h & 255, (h >> 8) & 255, (h >> 16) & 255, (h >> 24) & 255]; }, base64Encode: (b: number[]) => b.join("-") }),
    Charts: real("Charts", { ChartType: { BAR: "BAR", LINE: "LINE", COLUMN: "COLUMN" }, ChartMergeStrategy: { MERGE_COLUMNS: "MERGE_COLUMNS" }, ChartHiddenDimensionStrategy: { SHOW_BOTH: "SHOW_BOTH" } }), console: { error: () => {} },
  };
  const f = new Function(...Object.keys(env), code + "\nreturn { start, refresh, asked };")(...Object.values(env)) as { start(): void; refresh(): boolean; asked(e: unknown): void };
  /** Abby types in a cell (the way a person does: the cell keeps its text format). */
  const type = (tab: string, row: number, col: number, text: string) => { const s = book.tab(tab); s.at(row, col).v = text; f.asked({ range: s.api.getRange(row, col) }); };
  const find = (tab: string, words: string, col = 1) => { const s = book.tab(tab); const has = (f: (v: string) => boolean) => { for (let r = 1; r <= s.maxRows; r++) if (f(String(s.cells[r]?.[col]?.v ?? ""))) return r; return 0; }; return has((v) => v === words) || has((v) => v.includes(words)); };
  return { ...f, book, store, triggers, calls, type, find };
}
