/* One-press dump (ROADMAP N3): what the iPhone Shortcut sends, and what it shows back. Pure, tested in tests/dump-key.test.ts. */

/** The Shortcut can send JSON ({"text": …}), a form (text=…), or plain text. */
export function dumpText(raw: string, type: string): string {
  let t = raw;
  const ct = type.toLowerCase();
  if (ct.includes("application/json")) {
    try { const j = JSON.parse(raw) as { text?: unknown }; t = typeof j?.text === "string" ? j.text : ""; } catch { t = ""; }
  } else if (ct.includes("application/x-www-form-urlencoded")) {
    t = new URLSearchParams(raw).get("text") ?? "";
  } else if (ct.includes("multipart/form-data")) {
    const m = /name="text"\r?\n\r?\n([\s\S]*?)\r?\n--/.exec(raw);
    t = m ? m[1] : "";
  }
  return t.replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").trim().slice(0, 5000);
}

/** The notification he sees seconds after talking. Short; names the first things so he knows it heard him. */
export function dumpReply(titles: string[] | null): string {
  if (!titles) return "Got it. It's waiting in Perch.";
  if (!titles.length) return "Got it. It's waiting in Perch.";
  const n = titles.length;
  const named = titles.slice(0, 2).map((t) => t.replace(/\.$/, ""));
  const more = n > 2 ? `, and ${n - 2} more` : "";
  return `Got ${n} ${n === 1 ? "thing" : "things"}: ${named.join(", ")}${more}. Open Perch to put ${n === 1 ? "it" : "them"} away.`;
}
