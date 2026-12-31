// Integration test for the courier (worker/courier.ts): Nest's brief and meeting alerts, from Supabase to the phone.
// Not part of `npm test` (needs wrangler + http_ece). A fake push service + fake Supabase listen on 127.0.0.1:9933.
// To run (W = a scratch folder with wrangler and http_ece installed):
//   W/node_modules/.bin/wrangler dev -c <config like wrangler.jsonc, with run_worker_first ["/api/*", "/__scheduled"]> --port 8789 --test-scheduled \
//     --var PUSH_DEV:1 --var SUPABASE_URL:http://127.0.0.1:9933 --var SUPABASE_KEY:pub
//   ECE_DIR=W/ BASE=http://127.0.0.1:8789 node tests/e2e/courier-helper.it.mjs
import http from "node:http";
import crypto from "node:crypto";
import { createRequire } from "node:module";
const require = createRequire(process.env.ECE_DIR || "/tmp/wr/");
const ece = require("http_ece");

const BASE = process.env.BASE || "http://127.0.0.1:8789";
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("✓", m); } else { fail++; console.log("✗", m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ME = "good-token-anthony-0123456789abcdef";
const pushes = [];
let linkedHash = null, takes = 0, queue = [];
const srv = http.createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const body = Buffer.concat(chunks);
    const send = (code, v) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(v)); };
    if (req.url.startsWith("/push/")) { pushes.push({ t: Date.now(), body }); res.writeHead(201); return res.end(); }
    if (req.url === "/auth/v1/user") return req.headers.authorization === "Bearer " + ME ? send(200, { id: "u-anthony" }) : send(401, { msg: "no" });
    if (req.headers.apikey !== "pub") return send(401, { message: "no apikey" });
    const j = JSON.parse(body.toString() || "{}");
    if (req.url === "/rest/v1/rpc/nest_link_courier") {
      if (req.headers.authorization !== "Bearer " + ME) return send(401, { message: "not signed in" });
      linkedHash = j.hash; return send(200, true);
    }
    if (req.url === "/rest/v1/rpc/nest_courier") {
      takes++;
      if (!linkedHash || crypto.createHash("sha256").update(j.secret || "").digest("hex") !== linkedHash) return send(200, { ok: false, error: "not linked" });
      const items = queue; queue = [];
      return send(200, { ok: true, items });
    }
    send(404, {});
  });
});
await new Promise((r) => srv.listen(9933, "127.0.0.1", r));

const ua = crypto.createECDH("prime256v1"); ua.generateKeys();
const auth = crypto.randomBytes(16);
const sub = { endpoint: "http://127.0.0.1:9933/push/abc", keys: { p256dh: ua.getPublicKey().toString("base64url"), auth: auth.toString("base64url") } };
const device = "dev_" + crypto.randomBytes(12).toString("base64url");
const key = crypto.randomBytes(32).toString("base64url");
const post = async (op, body = {}, opts = {}) => {
  const r = await fetch(`${BASE}/api/push/${op}`, {
    method: "POST", headers: { "content-type": "application/json", ...(opts.token ? { authorization: "Bearer " + opts.token } : {}) },
    body: JSON.stringify({ device: opts.device ?? device, key: opts.key ?? key, ...body }),
  });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const cron = (c) => fetch(`${BASE}/__scheduled?cron=${encodeURIComponent(c).replace(/%20/g, "+")}`);
const decrypt = (b) => JSON.parse(ece.decrypt(b, { version: "aes128gcm", privateKey: ua, authSecret: sub.keys.auth }).toString("utf8"));

try {
  ok((await post("subscribe", { sub })).status === 200, "the phone subscribes");
  const D = "2026-12-10";
  const now = Date.now();
  ok((await post("schedule", { items: [{ id: `morning:${D}`, at: now + 9000, title: "Morning", body: "First: wake" }] })).status === 200, "its morning buzz is planned");

  ok((await post("link")).status === 401, "link needs his sign-in");
  ok((await post("link", {}, { token: ME, key: crypto.randomBytes(32).toString("base64url") })).status === 403, "another phone's key can't link this one");
  const l = await post("link", {}, { token: ME });
  ok(l.status === 200 && l.body.linked === true && /^[0-9a-f]{64}$/.test(linkedHash || ""), "linked: Supabase got only a hash");
  ok((await post("status")).body.linked === true, "status says linked");

  // Claude's morning run queued the brief; the calendar copy queued an alert a while ago.
  queue = [
    { id: `brief:${D}`, at: Date.now() + 3500, title: "Thu · 2 meetings", body: "9:00 Expense reports · 12:00 Youth Pastor lunch (not answered yet). Gym 5:40, work 8–4:30.", tag: "morning", url: "/?open=today" },
    { id: "o:7", at: Date.now() - 10 * 60_000, title: "New meeting today", body: "2:00–3:00 PM · Budget review.", tag: "calendar", url: "/?open=today" },
  ];
  const t0 = takes;
  ok((await cron("*/5 * * * *")).ok, "the 5-minute cron runs");
  await sleep(1800);
  ok(takes === t0 + 1, "it asked Supabase once");
  let st = (await post("status")).body;
  ok(st.count === 1, "the late alert went now; the brief waits for its time, and the morning buzz is gone (count " + st.count + ")");
  ok(pushes.length === 1 && decrypt(pushes[0].body).title === "New meeting today", "the alert arrived");
  await sleep(2500);
  ok(pushes.length === 1, "written for 5, his day starts at 6: the brief waits for the morning buzz's time (Dec 30)");
  await sleep(Math.max(0, now + 9000 - Date.now()) + 1500);
  ok(pushes.length === 2 && pushes[1].t >= now + 8900, "the brief arrived when his day starts");
  if (pushes[1]) { const m = decrypt(pushes[1].body); ok(m.title === "Thu · 2 meetings" && m.body.includes("Youth Pastor") && m.tag === "morning", "brief text and tag"); }

  // The phone re-plans its morning buzzes later that night: that day's stays off (one buzz, not two).
  await post("schedule", { items: [{ id: `morning:${D}`, at: Date.now() + 5000, title: "Morning" }, { id: "morning:2026-12-11", at: Date.now() + 86_400_000, title: "Morning" }], replace: "morning:" });
  st = (await post("status")).body;
  ok(st.count === 1, "a briefed day's morning buzz isn't planned again; the next day's is");
  await sleep(5500);
  ok(pushes.length === 2, "no second buzz that morning");

  // A leave buzz is planned, moved (same id: one buzz), then called off when the meeting is canceled.
  queue = [{ id: "leave:far1:2026-12-11", at: Date.now() + 60_000, title: "Leave by 11:40 AM", body: "Lunch at 12:00 PM", tag: "leave" }];
  await cron("*/5 * * * *"); await sleep(600);
  queue = [{ id: "leave:far1:2026-12-11", at: Date.now() + 120_000, title: "Leave by 12:40 PM", body: "Lunch at 1:00 PM", tag: "leave" }];
  await cron("*/5 * * * *"); await sleep(600);
  st = (await post("status")).body;
  ok(st.count === 2, "a moved meeting's leave buzz replaces the old one (count " + st.count + ")");
  queue = [{ id: "leave:far1:2026-12-11", at: Date.now(), title: "off", tag: "cancel" }];
  await cron("*/5 * * * *"); await sleep(600);
  st = (await post("status")).body;
  ok(st.count === 1 && pushes.length === 2, "canceled: the leave buzz is called off, nothing sent (count " + st.count + ")");

  // The bank cron doesn't call the courier.
  const t1 = takes;
  await cron("23 */3 * * *"); await sleep(600);
  ok(takes === t1, "the bank cron leaves the courier alone");

  // Nothing waiting: nothing sent.
  await cron("*/5 * * * *"); await sleep(600);
  ok(pushes.length === 2 && takes === t1 + 1, "an empty take sends nothing");

  // Unlink: the cron stops asking for this phone.
  ok((await post("unlink")).body.linked === false, "unlink");
  ok((await post("status")).body.linked === false, "status says not linked");
  await cron("*/5 * * * *"); await sleep(600);
  ok(takes === t1 + 1, "no phones linked → Supabase isn't asked");

  // Live calendar (0010): signed in only, a Google private address only, never handed back.
  const cal = async (op, body = {}, token) => {
    const r = await fetch(`${BASE}/api/cal/${op}`, { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  ok((await cal("status")).status === 401, "calendar: sign in first");
  ok((await cal("link", { url: "https://evil.example/calendar/ical/a%40b.c/private-0a1b/basic.ics" }, ME)).body?.why === "NOT_PRIVATE_ADDRESS", "calendar: only a Google private address");
  const priv = "https://calendar.google.com/calendar/ical/anthony%40theheart.online/private-0a1b2c3d/basic.ics";
  const lk = await cal("link", { url: priv }, ME);
  ok(lk.body?.linked === true && lk.body?.calendar === "anthony@theheart.online", "calendar: linked to his calendar (" + (lk.body?.err || "read ok") + ")");
  const cst = await cal("status", {}, ME);
  ok(cst.body?.linked === true && !JSON.stringify(cst.body).includes("private-0a1b2c3d"), "calendar: status never hands the address back");
  await cal("unlink", {}, ME);
  ok((await cal("status", {}, ME)).body?.linked === false, "calendar: unlinked");

  // One-press dump (N3): a key from the signed-in phone, a dump from the Shortcut, taken once by the phone.
  const dp = async (path, init) => { const r = await fetch(`${BASE}/api/dump${path}`, { method: "POST", ...init }); return { status: r.status, text: await r.text() }; };
  ok((await dp("", { headers: { "x-perch-key": "pk_nope" }, body: "text=hi" })).status === 401, "dump: an unknown key is refused");
  ok((await dp("/key", {})).status === 401, "dump: a key needs sign-in");
  const dk = JSON.parse((await dp("/key", { headers: { authorization: "Bearer " + ME } })).text).key;
  ok(/^pk_/.test(dk), "dump: a key for the Shortcut");
  const said = await dp("", { headers: { "x-perch-key": dk, "content-type": "application/x-www-form-urlencoded" }, body: "text=" + encodeURIComponent("call Chris about the leak and empty the baptismal") });
  ok(said.status === 200 && /^Got /.test(said.text), "dump: the Shortcut gets a short answer (" + said.text + ")");
  const tk = JSON.parse((await dp("/take", { headers: { authorization: "Bearer " + ME } })).text);
  ok(tk.dumps?.length === 1 && tk.dumps[0].text === "call Chris about the leak and empty the baptismal", "dump: the phone takes what he said");
  ok(JSON.parse((await dp("/take", { headers: { authorization: "Bearer " + ME } })).text).dumps.length === 0, "dump: taken once");
  const dk2 = JSON.parse((await dp("/key", { headers: { authorization: "Bearer " + ME } })).text).key;
  ok((await dp("", { headers: { "x-perch-key": dk }, body: "old key" })).status === 401 && dk2 !== dk, "dump: a new key stops the old one");

  // Link again, then turn buzzing off: that unlinks too.
  await post("link", {}, { token: ME });
  await post("off");
  queue = [{ id: "o:8", at: Date.now(), title: "x" }];
  const t2 = takes;
  await cron("*/5 * * * *"); await sleep(600);
  ok(takes === t2 && pushes.length === 2, "turning buzzing off unlinks this phone");
} catch (e) {
  fail++; console.log("✗ crashed:", e);
} finally {
  srv.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
