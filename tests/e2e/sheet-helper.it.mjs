// Integration test for Abby's sheet at the helper (worker/sheet.ts, worker/bank.ts) under `wrangler dev`: the real door, the real
// Durable Objects, the real script (in the stand-in Google Sheet). Not part of `npm test` (needs wrangler and http_ece).
// A fake Plaid, Supabase and push service listen on 127.0.0.1:9944.
//   W/node_modules/.bin/wrangler dev -c <config like wrangler.jsonc> --port 8790 --var PUSH_DEV:1 --var PLAID_DEV_BASE:http://127.0.0.1:9944 \
//     --var SUPABASE_URL:http://127.0.0.1:9944 --var SUPABASE_KEY:pub --var PLAID_CLIENT_ID:cid --var PLAID_SANDBOX_SECRET:sb --var PLAID_SECRET:pr
//   ECE_DIR=W/ BASE=http://127.0.0.1:8790 node tests/e2e/sheet-helper.it.mjs
import http from "node:http";
import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
const ece = createRequire(process.env.ECE_DIR || "/tmp/wr/")("http_ece"), require = createRequire(import.meta.url);
const BASE = process.env.BASE || "http://127.0.0.1:8790", HOST = "127.0.0.1:9944";
const bundle = path.join(os.tmpdir(), `sheet-it-${process.pid}.cjs`);
execFileSync("node_modules/.bin/rolldown", ["tests/fixtures/sheet-it.ts", "--format", "cjs", "--platform", "node", "--file", bundle], { stdio: "ignore" });
const { kitOf, fromRows, google, script } = require(bundle);
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("✓", m); } else { fail++; console.log("✗", m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ME = "good-token-anthony-0123456789abcdef", STRANGER = "other-token-stranger-0123456789abcd", pushes = [];

// The bank: this month, made up. Amounts are Plaid's way round (spending positive).
const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()), month = day.slice(0, 7);
const t = (id, amount, name) => ({ transaction_id: id, account_id: "chk", amount, date: month + "-01", name, merchant_name: name, pending: false, personal_finance_category: { primary: "X", detailed: "X" } });
let login = false, added = [t("w1", 210.4, "WinCo Foods"), t("d1", 138.5, "Pizza Place"), t("wm", 84.2, "Walmart"), t("bad", 5, '=IMPORTXML("http://x")')], cur = 0;
const acct = [{ account_id: "chk", name: "Joint Checking", mask: "1", type: "depository", subtype: "checking", balances: { current: 1840, available: 1840 } }];
const srv = http.createServer((req, res) => {
  const chunks = []; req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const body = Buffer.concat(chunks), send = (s, v) => { res.writeHead(s, { "content-type": "application/json" }); res.end(JSON.stringify(v)); };
    if (req.url.startsWith("/push/")) { pushes.push(body); res.writeHead(201); return res.end(); }
    if (req.url === "/auth/v1/user") { const a = req.headers.authorization; return a === "Bearer " + ME ? send(200, { id: "u-anthony" }) : a === "Bearer " + STRANGER ? send(200, { id: "u-stranger" }) : send(401, {}); }
    if (req.url === "/rest/v1/rpc/nest_link_courier") return send(200, true);
    if (req.url === "/link/token/create") return send(200, { link_token: "link-sandbox-1" });
    if (req.url === "/item/public_token/exchange") return send(200, { access_token: "access-x", item_id: "item1" });
    if (req.url === "/transactions/refresh") return send(200, {});
    if (req.url === "/item/get") return send(200, { item: { item_id: "item1", error: login ? { error_code: "ITEM_LOGIN_REQUIRED" } : null }, status: { transactions: { last_successful_update: new Date(Date.now() - 36e5).toISOString() } } });
    if (req.url === "/transactions/sync") { if (login) return send(400, { error_code: "ITEM_LOGIN_REQUIRED", error_message: "x" }); const out = added; added = []; return send(200, { added: out, modified: [], removed: [], next_cursor: "c" + ++cur, has_more: false, accounts: acct, transactions_update_status: "HISTORICAL_UPDATE_COMPLETE" }); }
    return send(404, { error_code: "NOT_FOUND" });
  });
});
await new Promise((r) => srv.listen(9944, "127.0.0.1", r));
const post = async (p, body = {}, token = ME, more = {}) => { const r = await fetch(BASE + p, { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}), ...more }, body: typeof body === "string" ? body : JSON.stringify(body) }), text = await r.text(); let j = null; try { j = JSON.parse(text); } catch { /* not json */ } return { status: r.status, body: j, text }; };

try {
  ok((await post("/api/sheet/on", {}, null)).status === 401 && (await post("/api/sheet/kit", "{}", null)).status === 401, "signed out: nothing");
  ok((await post("/api/bank/exchange", { env: "production", public_token: "public-production-abc", institution: { id: "i", name: "Bank" } })).body?.count === 4, "a bank with four purchases");
  ok((await post("/api/sheet/on", {}, STRANGER)).status === 403, "someone else's account: turned away");
  ok((await post("/api/sheet/board", {}, null, { "x-perch-key": "" })).status === 401 && (await post("/api/sheet/board", {}, null, { "x-perch-key": "sk_" + "a".repeat(43) })).status === 401, "off: no key opens it, not even an empty one");
  ok((await fetch(BASE + "/api/sheet/board")).status === 405, "GET: no");
  const on = await post("/api/sheet/on"), key = on.body?.key; ok(on.status === 200 && /^sk_[\w-]{43}$/.test(key) && (await post("/api/sheet/on")).body.key === key, "on: a key, and the same one again");
  const at = new Date(Date.now() - 1e6).toISOString(), env = (k, name, group, order) => ({ id: "env:" + k, kind: "envelope", key: k, name, group, order, archived: false, updated_at: at });
  const rows = [env("groceries", "Groceries", "food", 0), env("dining", "Dining Out", "food", 1), env("household", "Household", "personal", 0), { id: "plan:" + month, kind: "plan", month, amounts: { groceries: 600, dining: 120, household: 100 }, carry: {}, updated_at: at }, { id: "label:winco foods", kind: "label", key: "winco foods", categoryId: "groceries", updated_at: at }, { id: "label:pizza place", kind: "label", key: "pizza place", categoryId: "dining", updated_at: at }, { id: "bill:pay", kind: "bill", type: "income", name: "Pay", amount: 1500, dueDay: 0, cadence: "biweekly", anchorDate: "2027-01-08", categoryId: "", updated_at: at }, { id: "prefs", kind: "prefs", start: month, updated_at: at }];
  const status = (await post("/api/bank/status")).body, kit = JSON.stringify(kitOf(rows, fromRows(rows, status), [], day));
  ok(status.sheet?.on === true && status.sheet.at === 0 && status.sheet.kit === false, "the phone hears it's on, with no kit and no look yet");
  ok((await post("/api/sheet/kit", kit)).body?.kept === true && (await post("/api/sheet/kit", kit.replace(at, "2020-01-01T00:00:00Z").replace(/"rev":"[^"]+"/, '"rev":"2020"'))).body?.kept === false && (await post("/api/sheet/kit", "junk")).status === 400 && (await post("/api/sheet/kit", "x".repeat(500_000))).status === 413, "the kit: kept; an older one isn't; junk and a flood are refused");

  // A phone that takes buzzes
  const ecdh = crypto.createECDH("prime256v1"); ecdh.generateKeys(); const auth = crypto.randomBytes(16), device = "dev_" + crypto.randomBytes(12).toString("hex"), dkey = crypto.randomBytes(32).toString("base64url");
  await post("/api/push/subscribe", { device, key: dkey, sub: { endpoint: `http://${HOST}/push/1`, keys: { p256dh: ecdh.getPublicKey().toString("base64url"), auth: auth.toString("base64url") } } }); ok((await post("/api/push/link", { device, key: dkey })).body?.linked === true, "his phone takes buzzes");

  // The real script, in the stand-in sheet, talking to the real helper
  const calls = [], curl = (p, k, body) => { const a = Date.now(), r = spawnSync("curl", ["-s", "--noproxy", "127.0.0.1", "-w", "\n%{http_code}", "-X", "POST", "-H", "content-type: application/json", "-H", "x-perch-key: " + k, "--data-binary", "@-", BASE + p], { input: JSON.stringify(body), encoding: "utf8", maxBuffer: 1e7 }); const i = r.stdout.lastIndexOf("\n"); calls.push(Date.now() - a); return { status: Number(r.stdout.slice(i + 1)), text: r.stdout.slice(0, i) }; };
  const G = google(script(key, "http://127.0.0.1:8790"), curl); G.start(); const cell = (tab, w, c, col = tab === "Buckets" ? 1 : 2) => { const r = G.find(tab, w, col); return r ? G.book.tab(tab).at(r, c).v : null; };
  ok(cell("Buckets", "Groceries", 2) === 389.6 && cell("Buckets", "Dining Out", 2) === -18.5 && cell("Purchases", "Walmart", 4) === "not sorted yet" && cell("Purchases", "IMPORTXML", 2).startsWith("\u200b="), "it fills in from the bank's copy, with the phone's rules: Groceries $390 left, Dining Out $19 over");
  const n = calls.length, w = G.book.tab("Buckets").writes; G.refresh(); ok(calls.length === n + 1 && G.book.tab("Buckets").writes === w, "asked again with nothing new: nothing drawn");
  G.type("Buckets", G.find("Buckets", "Dining Out"), 6, "Why is this over?"); const s2 = (await post("/api/bank/status")).body.sheet; ok(s2.asks.length === 1 && s2.asks[0].q === "Why is this over?" && s2.asks[0].label === "Dining Out" && s2.at > 0 && s2.err === "", "Abby's question is waiting in Perch");
  await sleep(2500); const st = (await post("/api/push/status", { device, key: dkey })).body, mins = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", hourCycle: "h23" }).format(new Date())) * 60;
  if (pushes.length) { const j = JSON.parse(ece.decrypt(pushes[0], { version: "aes128gcm", privateKey: ecdh, authSecret: auth.toString("base64url") }).toString()); ok(j.title === "Abby asks" && j.body === "Dining Out: Why is this over?" && /open=asks/.test(j.url ?? j.data?.url ?? ""), "and it buzzed his phone: " + j.title + " · " + j.body); }
  else ok(st.count === 1 && (mins < 420 || mins >= 1200), "it's night: the buzz waits for seven");
  ok((await post("/api/sheet/answer", { id: "nope", a: "x" })).status === 404 && (await post("/api/sheet/answer", { id: s2.asks[0].id, a: "Date night." })).status === 200, "he answers"); G.refresh(); ok(cell("Buckets", "Dining Out", 7) === "Date night.", "and it's on the sheet");
  added = [t("w2", 50, "WinCo Foods")]; await post("/api/bank/pull"); G.refresh(); ok(cell("Buckets", "Groceries", 2) === 339.6, "a new purchase from the bank, no phone open: Groceries $340 left");
  await post("/api/sheet/options", { purchases: false }); G.refresh(); ok(!G.book.sheets.some((s) => s.name === "Purchases"), "purchases off: that tab goes");
  // The bank wants him to sign in again, and no phone is open (the money audit, Jan 1, 2027): one buzz, and one more if it breaks again.
  const cron = async () => { const a = pushes.length; await fetch(`${BASE}/__scheduled?cron=23+*/3+*+*+*`); await sleep(2600); return pushes.length - a; }, night = mins < 390 || mins >= 1260, open1 = (b) => JSON.parse(ece.decrypt(b, { version: "aes128gcm", privateKey: ecdh, authSecret: auth.toString("base64url") }).toString());
  ok((await cron()) === 0, "the bank is fine: nothing to say"); login = true; const first = await cron(), two = [await cron(), await cron()];
  if (night) ok(first === 0 && (await post("/api/push/status", { device, key: dkey })).body.count >= 1, "it's night: the sign-in buzz waits for seven"); else { const j = open1(pushes.at(-1)); ok(first === 1 && j.title === "Your bank needs you to sign in again" && /open=settings/.test(j.url ?? j.data?.url ?? ""), "the bank wants a sign-in: " + j.title); }
  ok(two[0] === 0 && two[1] === 0, "once, not every three hours"); login = false; await post("/api/bank/relinked", { item_id: "item1" }); ok((await cron()) === 0, "signed in again: quiet"); login = true; if (!night) ok((await cron()) === 1, "it breaks again another day: he hears again"); login = false; await post("/api/bank/relinked", { item_id: "item1" });
  const all = JSON.stringify((await post("/api/bank/status")).body); ok(!all.includes("access-") && !all.includes(key), "neither the bank key nor the sheet's key rides along in the status");
  await post("/api/sheet/off"); ok(G.refresh() === false && G.triggers.length === 0, "off: the sheet stops asking");
  console.log(`  (each look took ${Math.min(...calls)}–${Math.max(...calls)} ms here, curl included)`);
} catch (e) { fail++; console.log("✗ crashed:", e); } finally {
  srv.close(); (await import("node:fs")).rmSync(bundle, { force: true }); console.log(`\nSheet helper: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
}
