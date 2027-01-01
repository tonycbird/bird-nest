/**
 * Our buckets, drawn by Perch.
 *
 * Paste all of this into a blank Google Sheet: Extensions > Apps Script. Press Save, then Run.
 * Every hour it asks Perch for the numbers and draws them. What's typed in the blue column goes to Anthony's phone.
 * It only touches the tabs it made, and only this one spreadsheet.
 *
 * @OnlyCurrentDoc
 */
const PERCH = "__PERCH__";
const KEY = "__KEY__";

/** Run this one, once. */
function start() {
  ScriptApp.requireAllScopes(ScriptApp.AuthMode.FULL); // a box left unticked: Google asks again
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  const book = SpreadsheetApp.getActive();
  ScriptApp.newTrigger("refresh").timeBased().everyHours(1).create();
  ScriptApp.newTrigger("refresh").forSpreadsheet(book).onOpen().create();
  ScriptApp.newTrigger("asked").forSpreadsheet(book).onEdit().create();
  PropertiesService.getDocumentProperties().deleteProperty("stamp");
  if (/^Untitled/i.test(book.getName())) book.rename("Our buckets");
  if (!refresh()) throw new Error("Perch didn't answer. In Perch, open Settings, Abby's sheet, and copy the script again.");
}

/** Every hour, and whenever someone opens the sheet: the newest numbers, and any question that hasn't gone yet. */
function refresh() {
  const lock = LockService.getDocumentLock(), props = PropertiesService.getDocumentProperties(), book = SpreadsheetApp.getActive();
  if (!lock.tryLock(20000)) return false;
  try {
    const got = call_(props, { have: props.getProperty("stamp") || "", said: typed_(book, props) });
    if (!got) return false;
    if (got.board) {
      draw_(book, props, got.board);
      props.setProperty("stamp", got.stamp);
    }
    props.deleteProperty("err");
    return true;
  } catch (e) {
    props.setProperty("err", String(e).slice(0, 200)); // Perch hears about it next time
    console.error(e);
    return false;
  } finally {
    lock.releaseLock();
  }
}

/** Someone typed on the sheet. In the blue column it's a question: send it now. */
/** @param {GoogleAppsScript.Events.SheetsOnEdit} e */
function asked(e) {
  const range = e && e.range, props = PropertiesService.getDocumentProperties();
  if (!range) return;
  const sheet = range.getSheet(), tab = Object.values(tabs_(props)).find((t) => t.id === sheet.getSheetId());
  if (!tab || !tab.ask || range.getColumn() > tab.ask || range.getLastColumn() < tab.ask) return;
  const from = range.getRow(), n = Math.min(range.getNumRows(), 50);
  const text = sheet.getRange(from, tab.ask, n, 1).getDisplayValues(), keys = sheet.getRange(from, tab.keys, n, 2).getDisplayValues();
  const said = text.map((t, i) => [keys[i][0], keys[i][1], t[0].trim()]).filter((x) => x[0]);
  if (!said.length) return;
  const got = call_(props, { said, now: true });
  text.forEach((t, i) => { if (keys[i][0]) sheet.getRange(from + i, tab.ask + 1).setValue(!t[0].trim() ? "" : got ? "Sent to Anthony." : "Not sent yet. It goes with the next update."); });
}

/* ---------- the rest is how it draws ---------- */

/** Ask Perch. Null when it can't be reached. A key Perch has turned off stops the hourly asking. */
/** @param {GoogleAppsScript.Properties.Properties} props @param {object} body @returns {{ stamp: string, board?: import('../src/lib/sheet-layout').Board } | null} */
function call_(props, body) {
  const r = UrlFetchApp.fetch(PERCH + "/api/sheet/board", { method: "post", contentType: "application/json", headers: { "x-perch-key": KEY }, payload: JSON.stringify({ ...body, err: props.getProperty("err") || "" }), muteHttpExceptions: true });
  if (r.getResponseCode() === 401) ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  return r.getResponseCode() === 200 ? JSON.parse(r.getContentText()) : null;
}

/** The tabs Perch made: { name: { id, rows, ask, keys } }. Known by id, so renaming or moving one is fine. */
/** @param {GoogleAppsScript.Properties.Properties} props @returns {Record<string, { id: number, rows: number, ask: number, keys: number }>} */
function tabs_(props) { return JSON.parse(props.getProperty("tabs") || "{}"); }

/** Every question on the sheet right now, so none is lost if one couldn't be sent. */
/** @param {GoogleAppsScript.Spreadsheet.Spreadsheet} book @param {GoogleAppsScript.Properties.Properties} props @returns {string[][]} */
function typed_(book, props) {
  const tabs = Object.values(tabs_(props)), out = [];
  book.getSheets().forEach((sheet) => {
    const t = tabs.find((x) => x.id === sheet.getSheetId());
    if (!t || !t.ask || !t.rows) return;
    const text = sheet.getRange(1, t.ask, t.rows, 1).getDisplayValues(), keys = sheet.getRange(1, t.keys, t.rows, 2).getDisplayValues();
    text.forEach((x, i) => { if (keys[i][0] && x[0].trim()) out.push([keys[i][0], keys[i][1], x[0].trim()]); });
  });
  return out.slice(0, 200);
}

/** @param {GoogleAppsScript.Spreadsheet.Spreadsheet} book @param {GoogleAppsScript.Properties.Properties} props @param {import('../src/lib/sheet-layout').Board} board */
function draw_(book, props, board) {
  const was = tabs_(props), first = book.getSheets()[0];
  /** @type {ReturnType<typeof tabs_>} */
  const now = {};
  /** @type {Record<string, GoogleAppsScript.Spreadsheet.Sheet>} */
  const sheets = {};
  board.tabs.forEach((tab, i) => {
    const old = was[tab.name], cols = tab.widths.length, rows = tab.rows.length, all = cols + (tab.ask ? 2 : 0);
    let sheet = old ? book.getSheets().find((s) => s.getSheetId() === old.id) : undefined;
    const made = !sheet;
    if (!sheet) {
      const taken = book.getSheets().map((s) => s.getName());
      let name = tab.name;
      for (let k = 2; taken.includes(name); k++) name = tab.name + " " + k;
      sheet = book.insertSheet(name, i);
    }
    sheets[tab.name] = sheet;
    if (sheet.getMaxRows() < rows) sheet.insertRowsAfter(sheet.getMaxRows(), rows - sheet.getMaxRows());
    if (sheet.getMaxColumns() < all) sheet.insertColumnsAfter(sheet.getMaxColumns(), all - sheet.getMaxColumns());
    if (!made && old.rows > rows) sheet.getRange(rows + 1, 1, old.rows - rows, all).clear();

    // Text stays text: the format goes on before the words do.
    const look = (r) => board.looks[r.look] || {}, each = (f) => tab.rows.map((r, y) => tab.widths.map((_, x) => f(r, x, y)));
    const range = sheet.getRange(1, 1, rows, cols);
    range.setNumberFormats(each((r, x) => (r.cells[x] && typeof r.cells[x] === "object" ? "General" : typeof r.cells[x] === "number" ? (tab.format && tab.format[x]) || "General" : "@")));
    range.setValues(each((r, x) => { const v = r.cells[x]; return v === null || v === undefined ? "" : typeof v === "object" ? v.f : v; }));
    range.setFontFamily(board.font).setVerticalAlignment("middle");
    range.setFontSizes(each((r) => look(r).size || 11));
    range.setFontWeights(each((r) => (look(r).bold ? "bold" : "normal")));
    range.setFontColors(each((r) => look(r).color || "#161D2E"));
    range.setBackgrounds(each((r, x) => (r.key && tab.ask === x + 1 ? board.askBg : look(r).bg || "#FFFFFF")));
    range.setHorizontalAlignments(each((r, x) => (tab.align && tab.align[x]) || "left"));
    range.setWraps(each((r, x) => !!tab.ask && !!r.key && x + 1 >= tab.ask));
    // Row heights, a stretch at a time. A long question or answer gets the room it needs.
    const tall = (r) => (tab.ask && r.key && [tab.ask - 1, tab.ask].some((x) => String(r.cells[x] || "").length > 32) ? 0 : look(r).h || 24);
    for (let y = 0, end; y < rows; y = end) {
      for (end = y + 1; end < rows && tall(tab.rows[end]) === tall(tab.rows[y]); end++);
      if (tall(tab.rows[y])) sheet.setRowHeights(y + 1, end - y, tall(tab.rows[y])); else sheet.autoResizeRows(y + 1, end - y);
    }
    lines_(sheet, tab, cols);
    if (tab.ask) sheet.getRange(1, cols + 1, rows, 2).setNumberFormat("@").setValues(tab.rows.map((r) => [r.key || "", r.label || ""]));
    if (made) {
      tab.widths.forEach((w, x) => sheet.setColumnWidth(x + 1, w));
      if (tab.ask) sheet.hideColumns(cols + 1, 2);
      sheet.setHiddenGridlines(true);
      if (tab.hidden) sheet.hideSheet();
      const guard = sheet.protect().setDescription("Drawn by Perch").setWarningOnly(true);
      if (tab.ask) guard.setUnprotectedRanges([sheet.getRange(1, tab.ask, sheet.getMaxRows(), 1)]);
    }
    if (tab.freeze) { sheet.setFrozenRows(tab.freeze[0]); sheet.setFrozenColumns(tab.freeze[1]); }
    now[tab.name] = { id: sheet.getSheetId(), rows, ask: tab.ask || 0, keys: cols + 1 };
  });

  // A tab Perch has stopped drawing goes away. So does the empty one a new spreadsheet comes with.
  Object.keys(was).filter((name) => !now[name]).forEach((name) => { const s = book.getSheets().find((x) => x.getSheetId() === was[name].id); if (s) book.deleteSheet(s); });
  if (!Object.keys(was).length && first.getLastRow() === 0 && !Object.values(now).some((t) => t.id === first.getSheetId())) book.deleteSheet(first);
  props.setProperty("tabs", JSON.stringify(now));

  // The graphs follow their cells by themselves. They're only made again when their shape changes.
  const shape = board.charts.map((c) => JSON.stringify(c)).join("\n"), sum = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, shape));
  if (props.getProperty("graphs") !== sum) {
    const data = sheets[board.data], on = sheets.Graphs;
    if (on) on.getCharts().forEach((c) => on.removeChart(c));
    board.charts.forEach((c) => {
      let b = on.newChart().setChartType(Charts.ChartType[c.type]).addRange(data.getRange(c.range[0], c.range[1], c.range[2], c.range[3])).setNumHeaders(1).setPosition(c.row, 1, 12, 0);
      b = b.setMergeStrategy(Charts.ChartMergeStrategy.MERGE_COLUMNS).setTransposeRowsAndColumns(false).setHiddenDimensionStrategy(Charts.ChartHiddenDimensionStrategy.SHOW_BOTH);
      if (c.stacked) b = c.type === "BAR" ? b.asBarChart().setStacked() : b.asColumnChart().setStacked();
      Object.keys(c.opt).forEach((k) => { b = b.setOption(k, c.opt[k]); });
      on.insertChart(b.setOption("width", c.w).setOption("height", c.h).build());
    });
    props.setProperty("graphs", sum);
  }
  if (!Object.keys(was).length) book.setActiveSheet(sheets[board.tabs[0].name]);
}

/** A hair of a line under each row of the table, none anywhere else. */
/** @param {GoogleAppsScript.Spreadsheet.Sheet} sheet @param {import('../src/lib/sheet-layout').Tab} tab @param {number} cols */
function lines_(sheet, tab, cols) {
  const on = (r) => !!r && ["row", "over", "quiet", "pay"].includes(r.look);
  sheet.getRange(1, 1, tab.rows.length, cols).setBorder(false, false, false, false, false, false);
  for (let y = 0; y < tab.rows.length; y++) {
    if (!on(tab.rows[y])) continue;
    let end = y;
    while (on(tab.rows[end + 1])) end++;
    sheet.getRange(y + 1, 1, end - y + 1, cols).setBorder(null, null, true, null, null, true, "#E4E9F3", SpreadsheetApp.BorderStyle.SOLID);
    y = end;
  }
}
