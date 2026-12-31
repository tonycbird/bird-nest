/* The words things to do start with: Clearhead's own list and what he says around the house and at church. Shared by the
   dump (where one thing ends and the next starts) and Talk (a thing to do is never a plan for his calendar). Pure. */
import * as C from "../head/core/clearhead.js";

export const EXTRA_VERBS = ["draw", "figure", "remind", "look", "go", "run", "put", "see", "help", "hire", "cook", "apply", "register", "practice",
  "memorize", "outline", "record", "upload", "download", "set", "finish", "print", "rent", "stain", "tear", "hang", "pick", "drop", "grab",
  "sort", "contact", "write", "pray", "practise", "message", "email", "text", "bake", "feed", "bathe", "watch", "grade", "turn", "change",
  "swap", "haul", "deal", "bring", "show", "start", "head", "give", "sweep", "tidy", "wipe", "fold", "iron", "vacuum", "unload", "load", "toss", "donate",
  "restock", "sanitize", "unlock", "lock", "shovel", "drain", "refill", "scrub", "stack", "straighten", "reset", "close", "open", "do",
  // Dec 14, his butcher day and around the house: "begin smoking the sticks", "wrap Thomas's gift", "rotate to the sausages".
  "begin", "rotate", "wrap", "plow", "return", "salt", "scrape", "sanitize", "caulk", "patch", "pressure-wash", "test", "inspect", "service", "rebuild", "redo", "sew", "spread", "hide", "smoke", "grind", "thaw", "label", "grill", "walk", "salt", "dust", "butcher", "package", "freeze", "cure", "brine",
  "marinate", "slice", "chop", "sharpen", "grease", "oil", "sand", "prime", "dig", "fertilize", "prune", "weed", "spray", "winterize", "flush",
  "plunge", "inflate", "wax", "organize", "declutter", "decorate", "mail", "ship", "load", "skin", "quarter", "debone", "vacuum-seal", "seal",
  "assemble", "disassemble", "glue", "nail", "screw", "drill", "cut", "measure", "level", "mount", "hang", "fill", "empty", "smoke", "stock", "deposit", "laminate", "winterize", "adjust", "insulate", "deliver", "rinse", "soak", "bag", "request", "touch", "throw", "apply", "weld", "defrost", "unclog", "scrape", "polish", "rearrange", "transfer", "proofread", "revise", "rewrite", "preheat", "boil", "roast", "fry", "powerwash", "unhook", "unhitch", "hitch", "tow", "strap", "uncover", "disinfect", "rsvp", "invite", "wish", "congratulate", "blow",
  // Dec 29: the rest of what he says in a day.
  "skip", "forward", "push", "block", "let", "wake", "answer", "reschedule", "reserve", "add", "switch", "bump", "reorder", "stop", "copy", "scan", "shred", "reply", "respond", "edit", "uninstall", "upgrade", "restart", "reboot", "unplug", "plug", "shut", "raise", "lower", "loosen", "lubricate",
  "exchange", "lend", "peel", "unpack", "mend", "thank", "notify", "inform", "greet", "coordinate", "arrange", "collect", "settle", "enroll", "tithe", "hook", "string", "save", "roll", "pour", "sit", "swing",
  // Dec 30: fifteen new dumps, read by hand.
  "sleep", "nap", "sight", "hike", "relax", "leave", "weigh", "stretch", "jog", "recite", "baptize", "solder", "aerate", "refund", "withdraw", "barbecue", "preach", "teach", "vote", "babysit", "swim", "notarize", "swaddle", "burp"];
export const VERBS = new Set<string>([...C.VERBS, ...EXTRA_VERBS]);
export const isVerb = (w: string | undefined) => !!w && VERBS.has(w.toLowerCase().replace(/[^a-z]/g, ""));
/* "sent" → "send", "plowed" → "plow": the word a finished thing started as. */
const ONCE: Record<string, string> = { sent: "send", paid: "pay", bought: "buy", made: "make", written: "write", wrote: "write", taken: "take", took: "take", given: "give", gave: "give", told: "tell", found: "find", put: "put", cut: "cut", done: "do", did: "do", read: "read", fed: "feed", swept: "sweep", hung: "hang", met: "meet", built: "build", rebuilt: "rebuild", brought: "bring", sold: "sell", set: "set", torn: "tear", drawn: "draw", dug: "dig", redone: "redo", reset: "reset", spread: "spread", shut: "shut", hidden: "hide", ground: "grind", sewn: "sew", shown: "show", thrown: "throw", went: "go", gone: "go", ran: "run" };
export function baseOf(w: string): string | null {
  const x = w.toLowerCase(); if (ONCE[x]) return ONCE[x];
  return /ed$/.test(x) ? [x.slice(0, -2), x.slice(0, -1), x.slice(0, -2).replace(/(.)\1$/, "$1"), x.replace(/ied$/, "y")].find((v) => VERBS.has(v)) ?? null : null;
}
/** "emptying the baptismal" → "empty the baptismal"; "ensuring that the building…" → "make sure the building…". */
export function unGerund(t: string): string {
  const s = t.replace(/^(?:ensuring|making sure|make sure)(?:\s+that)?\s+/i, "make sure ");
  const m = s.match(/^([a-z]+?)ing\b/i);
  if (!m) return s;
  const stem = m[1].toLowerCase();
  const v = [stem, stem + "e", stem.replace(/(.)\1$/, "$1")].find((c) => VERBS.has(c));
  return v ? v + s.slice(m[0].length) : s;
}

/* Going to these is a plan, not a chore: "meet Seth", "preach Sunday", "watch the game", "help Aaron move". */
const HAPPENS = /^(?:meet|attend|preach|teach|speak|lead|play|watch|visit|see|help|host|celebrat|practic|rehears|hunt|fish|camp|hik|ski|golf|swim|babysit|sing|graduat|cover(?=(?:ing)?\s+for\b))(?:e|ing|ting)?\b/i;
/* "Paint class", "work meeting", "call with Seth", "check-up": the first word only says what kind. */
const KIND = /^(?:oil\s+change|paint[ -](?:job|day)|clean[ -]?up day)\b|^(?:paint|study|work|call|phone|check|practice|play|review|test|visit|tour|press|plan|planning|budget|draw|run|walk|swim|dance|sewing|lift|church|team|sales|design|price|drive)[ -](?:class|meeting|mtg|group|session|night|day|date|call|party|practice|lessons?|game|appointment|review|test|up|in\b|with)\b|^water\s+(?:heater|softener|filter|main|guy|park|company)\b|^(?:trim|frame|power|press|price|test|file|mud|tape|tile|paint|grout|dump|level|seal|plant)\s+(?:guy|crew|company|truck|delivery)\b/i;
/** "Paint class", "oil change", "water heater guy": it starts with a verb's word, but it's a thing. */
export const isKind = (s: string) => KIND.test(s.trim());
/** "Take the baby to the doctor": an appointment he drives to. */
export const TAKES = /^tak(?:e|ing)\s+.+?\s+to\s+(?:the\s+|his\s+|her\s+|their\s+|a\s+)?(?:doctor|dentist|vet|pediatrician|orthodontist|eye doctor|chiropractor|airport|appointment|appt|check-?up)\b/i;
/** "Reset the coffee", "making the sausages", "go get the trailer": something to do, however it's said. */
export function isChore(said: string): boolean {
  let t = said.trim().replace(/^(?:to|please|just|also|then)\s+/i, "").replace(/^go(?:ing)?\s+(?=[a-z]+ing\b)/i, ""); // "going hunting" → "hunting"
  if (/^(?:go|going|head|heading)\s+(?:out\s+|over\s+|back\s+|down\s+|up\s+)?(?:to|for|on)\s+(?!get\b|pick\b|grab\b|buy\b|look\b|check\b|fix\b)/i.test(t)) return false; // a place, not a chore
  t = t.replace(/^(?:go(?:ing)?|come|coming|head(?:ing)?|run(?:ning)?)\s+(?:and\s+|(?:out|over|back|down|up)\s+(?:and\s+|to\s+)?|to\s+)?(?=[a-z]+\b)/i, (m, at: number, all: string) => (isVerb(all.slice(m.length).split(/\s+/)[0]) ? "" : m));
  if (HAPPENS.test(t) || KIND.test(t) || TAKES.test(t)) return false;
  const first = t.split(/\s+/)[0] ?? "";
  return isVerb(first) || (/ing$/i.test(first) && isVerb(unGerund(first)));
}
