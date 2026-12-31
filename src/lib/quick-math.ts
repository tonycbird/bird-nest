/* "What's 15 percent of 240?" "What's 12 by 14?" "1200 times 12" (Dec 29). A number he needs on a ladder shouldn't wait for
   Claude. Plus, minus, times, divided by, percent, by (square feet). Read left to right the way he says it, times before plus. Pure. */
const N: Record<string, string> = { zero: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10", eleven: "11", twelve: "12", fifteen: "15", twenty: "20", thirty: "30", fifty: "50", hundred: "100" };
const say = (n: number) => (Math.abs(n) >= 1e12 ? null : (Math.round(n * 100) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 }));
export function mathOf(said: string): string | null {
  const raw = said.toLowerCase().replace(/(\d),(?=\d{3}\b)/g, "$1").replace(/[?=.!]+\s*$/, "").trim();
  const asked = /^(?:what(?:'s| is|s)|how much is|calculate|figure(?: out)?|what does)\s+/.test(raw), money = /\$|\bdollars?\b|\bbucks\b/.test(raw);
  let t = raw.replace(/^(?:what(?:'s| is|s)|how much is|calculate|figure(?: out)?|what does)\s+/, "").replace(/\s+(?:come (?:out )?to|equal|equals|make|in all|altogether)$/, "").replace(/\$/g, "").replace(/\b(?:dollars?|bucks)\b/g, "");
  const feet = /\b(?:feet|foot|ft)\b/.test(t), inch = /\b(?:inch(?:es)?|in)\b/.test(t); t = t.replace(/\b(?:feet|foot|ft|inch(?:es)?|square|hours?|minutes?|days?|weeks?|sheets?|boxes|box|bags?|gallons?|pounds?|people|pieces|boards?|miles?|each|an hour|a day)\b/g, "");
  t = t.replace(/\b[a-z]+\b/g, (w) => N[w] ?? w);
  // "a 20 percent tip on 45", "20 percent off 60"
  const tip = /^(?:a )?(\d+(?:\.\d+)?) ?(?:%|percent) tip on (\d+(?:\.\d+)?)$/.exec(t); if (tip) { const x = +tip[2] * +tip[1] / 100; return `$${say(x)}, so $${say(+tip[2] + x)} in all.`; }
  const off = /^(\d+(?:\.\d+)?) ?(?:%|percent) off(?: of)? (\d+(?:\.\d+)?)$/.exec(t); if (off) return `$${say(+off[2] * (1 - +off[1] / 100))}.`;
  const area = /^(\d+(?:\.\d+)?) by (\d+(?:\.\d+)?)$/.exec(t.trim().replace(/\s+/g, " ")); if (area) return asked ? `${say(+area[1] * +area[2])}${feet || !inch ? " square feet" : " square inches"}.` : null;
  t = t.replace(/\bhalf of\b/g, "0.5 *").replace(/\b(?:a )?(?:third|3rd) of\b/g, "0.3333333333 *").replace(/\b(?:a )?quarter of\b/g, "0.25 *").replace(/ ?(?:%|percent) of\b/g, " * 0.01 *").replace(/\bplus\b|\band\b/g, "+").replace(/\bminus\b|\bless\b|\btake away\b/g, "-").replace(/\b(?:times|multiplied by|x)\b/g, "*").replace(/\b(?:divided by|over)\b/g, "/").replace(/\s+/g, " ").trim();
  if (!/^-?\d+(?:\.\d+)?(?: ?[-+*/] ?\d+(?:\.\d+)?)+$/.test(t) || (!asked && !/\b(?:plus|minus|times|divided|percent|multiplied|half of|third of|quarter of)\b|[%*+/]/.test(raw)) || /^\d{1,2}\/\d{1,2}$|^\d[\d-]*$/.test(raw)) return null;
  const parts = t.match(/\d+(?:\.\d+)?|[-+*/]/g)!; const out: (number | string)[] = [];
  for (let i = 0; i < parts.length; i++) { const p = parts[i]; if (p === "*" || p === "/") { const a = out.pop() as number, b = +parts[++i]; if (p === "/" && b === 0) return "You can't divide by zero."; out.push(p === "*" ? a * b : a / b); } else out.push(/^\d/.test(p) ? +p : p); }
  let n = out[0] as number; for (let i = 1; i < out.length; i += 2) n = out[i] === "+" ? n + (out[i + 1] as number) : n - (out[i + 1] as number);
  const w = say(n); return w == null || !Number.isFinite(n) ? null : `${money ? "$" : ""}${w}.`;
}
