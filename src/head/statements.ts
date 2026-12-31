/* Things said as they are, not as something to do (Dec 29): "the truck needs an oil change", "I haven't sent the Harper
   invoice yet", "Mrs. Harper wants to know when I can start", "there's a leak in the hallway". A list kept those as
   sentences; this turns each into the thing to do. One sentence in, one out; anything it doesn't know comes back as null.
   His own words stay: what the row doesn't show goes in its note (dump-sort's leftOut). Pure. */
import { baseOf, isVerb, unGerund } from "../lib/verbs";

const DAYS = "(?:sun|mon|tues|wednes|thurs|fri|satur)day|tomorrow|today|tonight|the \\d{1,2}(?:st|nd|rd|th)|(?:january|february|march|april|may|june|july|august|september|october|november|december) \\d{1,2}|this (?:week|weekend|morning|afternoon|evening|month)|next (?:week|weekend|month)|new year'?s(?: day| eve)?";
/** "the projector tomorrow by 9" → ["the projector", " tomorrow by 9"]. */
function when(x: string): [string, string] {
  const m = new RegExp(`^(.*?)((?:\\s+(?:(?:by|before|on|for|at|until|this|next|first thing)\\s+)*(?:${DAYS}|noon|midnight|\\d{1,2}(?::\\d\\d)?\\s?(?:AM|PM))\\b.*)?)$`, "i").exec(x.trim());
  return m ? [m[1].trim(), m[2]] : [x.trim(), ""];
}
/* Someone: "Dave", "the Harpers", "Mrs. Harper", "the boiler guy", "my mom". A room, a truck or the church isn't. */
const WHO = "(.{2,32}?)";
const TITLED = /^(?:pastor|professor|dr|mr|mrs|ms|miss|coach|uncle|aunt)\.?\s+[a-z][\w']*$/i;
const ROLE = /^(?:(?:the|my|our|his|her)\s+)?(?:(?:[a-z]+\s+){0,2}(?:guys?|lady|ladies|man|woman|people|folks|crew|team|company|department|inspector|contractor|installer|tech|technician|driver)|wife|mom|dad|mother|father|brother|sister|son|daughter|cousin|neighbors?|boss|landlord|pastor|baby|kids?|girls?|boys?|family|staff|volunteers?|plumber|electrician|painter|roofer|client|customer|tenant|vet|doctor|dentist|babysitter|sitter|choir|elders?|deacons?|youth|parents|in-?laws|grandma|grandpa)$/i;
const NAMES = new Set("aaron abby abigail adam alex amy andrew anna anthony ashley ben beth bill bob brad brian caleb chad chris dan daniel dave david debbie derek don doug emily eric ethan gary greg hannah heather isaac jack jacob jake james jason jeff jen jenny jeremy jerry jesse jessica jim joe john jon jonathan jordan josh joshua judy julie justin karen kate katie keith kelly ken kevin kim kyle larry laura linda lisa logan luke mark martha marty mary matt matthew megan melissa micah michael mike molly nancy nate nathan nick noah pam pat paul peter phil rachel randy rebecca rick rob robert ron russ ryan sam samuel sara sarah scott sean seth shane shannon sharon shawn stephen steve steven sue susan tammy ted terry thomas tim tina tj todd tom tony travis tyler vanessa wendy will zach".split(" "));
const THINGS = /^(?:the\s+)?(?:church|work|home|school|trash|garbage|recycling|laundry|gym|kitchen|truck|car|house|shop|office|lobby|bathrooms?|sanctuary|garage|yard|deck|fence|mail|power|heat|water|everything|everyone|someone|somebody|nobody|dinner|lunch|breakfast|church|christmas|easter|thanksgiving|greek|hebrew|theology|bible)$/i;
export function person(x: string): boolean {
  if (PLACES.test(x.trim())) return false;
  const t = x.trim().replace(/\s+(?:still|also|just|finally|already|really)$/i, "");
  if (NOT_WHO.test(t) || THINGS.test(t)) return false;
  if (TITLED.test(t) || (ROLE.test(t) && !/\b(?:room|wing|area|table|stuff|side)$/i.test(t))) return true;
  const w = t.replace(/^the\s+/i, "").split(/\s+/);
  return w.length <= 3 && !w.some((y) => /^(?:at|on|in|by|for|from|with|about|to|of|the|a|is|was|who|that)$/i.test(y)) && (NAMES.has(w[0].toLowerCase()) || (w.every((y) => /^(?:[A-Z][\w'.]*|and)$/.test(y)) && !(w.length === 1 && isVerb(w[0]))));
}
/** Buildings and towns he looks after: never a person, though they have a capital letter. */
export const PLACES = /^(?:post falls|coeur d'?alene|cda|pf|spokane|hayden|rathdrum|the (?:church|office|pf building|cda building|post falls building)|church)$/i;
const NOT_WHO = /^(?:i|we|you|it|that|this|there|he|she|they|the|a|an|my|our|today|tomorrow|tonight|what|who|when|if|and|so|then|everything|something|nothing|(?:sun|mon|tues|wednes|thurs|fri|satur)day)$/i;
const who = (x: string) => x.trim().replace(/\s+(?:still|also|just|finally|already|really)$/i, "").replace(/^(The|My|Our|His|Her)\b/, (w) => w.toLowerCase());
const the = (x: string) => (/^(?:the|my|our|his|her|their|a|an|all|some|those|these|[A-Z][\w']*'s)\b/i.test(x) ? who(x) : `the ${x}`);
const rx = (s: string) => new RegExp(`^${s}$`, "i");
/* People who said they're coming, and things on their way. */
const NEWS = "(?:hot water|heat|power|water|electricity|lights?|wifi|wi-fi|internet|signal|air|a\\/?c|toilet paper|soap|paper towels|sound)";
const HOLE = "(?:leak|hole|crack|draft|clog|short|stain|gap|dent)";

type Rule = [RegExp, (m: string[]) => string | null];
const RULES: Rule[] = [
  // On its way to him, not his to do: "we're supposed to get the tile Monday"
  [rx("(?:i|we)(?:'re| are|'m| am)\\s+(?:supposed to (?:get|receive)|getting|expecting)\\s+(the\\s+.+)"), (m) => { const [x, w] = when(m[1]); return w && x.split(" ").length <= 5 && !/\b(?:done|finished|ready|together|back)$/i.test(x) ? `${x} ${/s$/i.test(x) ? "arrive" : "arrives"}${w}` : null; }],
  // What he said he'd do: "I signed up to bring donuts Sunday", "it's my turn to…", "I've been meaning to…", "I forgot to…"
  [rx("(?:i|we)(?:'ve| have|'m| am|'re| are| was| were)?\\s+(?:(?:totally|completely|almost|also|still|already|just)\\s+)*(?:signed up|volunteered|agreed|offered|promised|been meaning|kept meaning|keep meaning|meant|supposed|keep forgetting|forgot|forgetting|hoping|been wanting|told myself|decided)\\s+to\\s+(.+)"), (m) => (isVerb(m[1].split(/\s+/)[0]) && !/^(?:tell|mention|say|ask) (?:you|that)\b/i.test(m[1]) ? m[1] : null)],
  [rx("(?:i|we)\\s+(?:said|told (?:him|her|them|everyone|people|the (?:team|church|guys|group|crew)))\\s+(?:that\\s+)?(?:i|we)(?:'d|'ll| would| will| could| can)\\s+(.+)"), (m) => (isVerb(m[1].split(/\s+/)[0]) || /^(?:preach|teach|lead|speak|sing|play|host|babysit)\b/i.test(m[1]) ? m[1] : null)],
  [rx("(?:it'?s|it is)\\s+(?:my|our)\\s+(?:turn|week|day|job|night)\\s+to\\s+(.+)"), (m) => m[1]],
  // "The bathroom fan at the Miller house needs replaced", "the lobby needs to be mopped"
  [rx("((?:the|my|our|his|her|that|those|these)\\s+.{2,60}?)\\s+(?:still\\s+)?needs?\\s+(?:to\\s+(?:be|get)\\s+)?([a-z]+(?:ed|t)|swept|hung|rebuilt|redone|done|taken|thrown|written|rewritten)(?:\\s+(.*))?"), (m) => { const v = m[2] === "done" || m[2] === "looked" ? null : baseOf(m[2]); return v && !/\\b(?:it|he|she|they)$/i.test(m[1]) ? `${v} ${m[1]}${m[3] ? ` ${m[3]}` : ""}` : null; }],
  [rx("(?:i|we)\\s+(?:never|haven'?t|still haven'?t)\\s+(?:gotten around|got around|gotten|got)\\s+to\\s+(?:actually\\s+)?(.+)"), (m) => unGerund(m[1])],
  [rx("(?:(?:and|but|so)\\s+)*(?:i|we)\\s+(?:still\\s+)?(?:haven'?t|have not|never)\\s+(?:even\\s+)?(?:touched|started|looked at|begun|opened|cracked)\\s+(?:on\\s+)?((?:the|my|our|that)\\s+.+?)(?:\\s+yet)?"), (m) => `do ${m[1]}`],
  // "I haven't sent the Harper invoice yet", "I still haven't…", "I never sent…" (never about "it")
  [rx("(?:(?:and|but|so)\\s+)*(?:i|we)\\s+(?:still\\s+)?(?:haven'?t|have not|never|didn'?t|did not)\\s+(?:actually\\s+|even\\s+|ever\\s+)?([a-z]+)\\s+(?!it\\b|them\\b|that\\b|this\\b|him\\b|her\\b|me\\b|anything\\b|much\\b|any\\b|one\\b|to\\b)(.+?)(?:\\s+yet)?"), (m) => { const v = /ed$|^(?:sent|paid|bought|made|written|wrote|taken|took|given|gave|found|put|cut|done|did|read|fed|swept|hung|built|brought|set|sold|returned)$/i.test(m[1]) ? baseOf(m[1]) : isVerb(m[1]) ? m[1] : null; return v ? `${v} ${m[2]}` : null; }],
  // Somebody said they're coming: the visit, on its day
  [rx(`${WHO}\\s+(?:is|are|was|were)\\s+supposed\\s+to\\s+(?:come|be here|be there|show up|stop by|arrive|swing by|come (?:by|out|over))(.*)`), (m) => (person(m[1]) ? `${m[1]} is coming${m[2]}` : null)],
  [rx(`${WHO}\\s+(?:said|says)\\s+(?:that\\s+)?(?:he|she|they|it)(?:'d|'ll|'s|'re| would| will| can| could| is| are)\\s+(?:be here|be there|come|come by|come out|come over|stop by|swing by|show up|coming|coming by|coming out)\\b(.+)`), (m) => (person(m[1]) ? `${m[1]} is coming${m[2]}` : null)],
  // Things on their way: "they're delivering the chairs Monday", "chairs are getting delivered Monday", "we're getting the tile Monday"
  [rx("(?:they(?:'re| are)|(?:the|my) \\w+ (?:is|are))\\s+(?:delivering|dropping off|bringing)\\s+(.+)"), (m) => { const [x, w] = when(m[1]); return x && w ? `${the(x)} ${/s$/i.test(x) ? "arrive" : "arrives"}${w}` : null; }],
  [rx("(.{3,40}?)\\s+(?:is|are|gets?|will be)\\s+(?:(?:getting|being|supposed to be|gonna be|going to be)\\s+)?(?:delivered|dropped off|shipped|here)(\\s+.+)"), (m) => { const w = when(m[2])[1] || (when(`x${m[2]}`)[1] ?? ""); return w.trim() && !NOT_WHO.test(m[1]) ? `${m[1]} ${/s$/i.test(m[1]) ? "arrive" : "arrives"}${w}` : null; }],
  // What people want: "he wants to know when I can start"
  [rx(`${WHO}\\s+(?:wants?|wanted|needs?|would like|asked|is asking|was asking)\\s+to\\s+know\\s+((?:if|whether|when|what|where|how|why|who|about)\\b.+)`), (m) => (/^(?:he|she|they)$/i.test(m[1]) ? `tell ${{ he: "him", she: "her", they: "them" }[m[1].toLowerCase()]} ${m[2]}` : person(m[1]) ? `tell ${who(m[1])} ${m[2]}` : null)],
  [rx(`${WHO}\\s+asked\\s+(?:me\\s+|us\\s+)?((?:when|what|where|how|why|who)\\b.+)`), (m) => (person(m[1]) ? `tell ${who(m[1])} ${m[2]}` : null)],
  // Nobody got back to him
  [rx(`(?:(?:and|but)\\s+)?${WHO}\\s+(?:(?:still|also)\\s+)?(?:never|hasn'?t|haven'?t|didn'?t|won'?t|still)\\s+(?:called|gotten|got|get|call|called|texted|text|emailed|email|answered|answer|responded|respond|replied|reply|shown|showed|show|paid|pay|returned|sent|return)\\b.*`), (m) => (person(m[1]) ? `follow up with ${who(m[1])}` : null)],
  [rx(`(?:i|we)(?:'ve| have)?\\s+(?:still\\s+)?(?:haven'?t|have not|never|not)\\s+heard\\s+(?:back\\s+)?(?:anything\\s+)?from\\s+(.{2,30}?)(?:\\s+(?:yet|in a while|about (.+)))?`), (m) => `follow up with ${who(m[1])}${m[2] ? ` about ${m[2]}` : ""}`],
  // Trouble: "there's no hot water in the kitchen", "it's freezing in the kids wing", "somebody broke the soap dispenser"
  [rx(`there(?:'?s| is| are)\\s+no\\s+(${NEWS})\\s+(in|at|on)\\s+(.+)`), (m) => `fix the ${m[1]} ${m[2]} ${m[3]}`],
  [rx(`((?:the|my|our)\\s+.{2,40}?)\\s+(?:has|have|got)\\s+no\\s+(${NEWS})(.*)`), (m) => `fix the ${m[2]} in ${who(m[1])}${m[3]}`],
  [rx("(?:it'?s|it is)\\s+(?:way\\s+|really\\s+|super\\s+|so\\s+)*(?:too\\s+)?(?:freezing|cold|hot|boiling|stuffy)\\s+in\\s+(.+)"), (m) => `check the heat in ${m[1]}`],
  [rx("((?:the|my|our)\\s+.{2,40}?(?:room|wing|office|lobby|gym|hall|hallway|building|sanctuary|kitchen|nursery|house|shop|garage|basement))\\s+(?:is|'s|are)\\s+(?:way\\s+|really\\s+|super\\s+|so\\s+)*(?:too\\s+)?(?:freezing|cold|hot|boiling)"), (m) => `check the heat in ${who(m[1])}`],
  [rx(`(?:(?:i|we)(?:'ve)?\\s+(?:got|have)|there(?:'?s| is))\\s+(?:a|an|another)\\s+((?:[a-z]+\\s+)?${HOLE})\\s+(in|on|by|under|at|around)\\s+(.+)`), (m) => `fix the ${m[1]} ${m[2]} ${m[3]}`],
  [rx("(?:some(?:one|body)|the kids|a kid|they)\\s+(?:just\\s+)?(?:broke|busted|cracked|knocked over|smashed|clogged|backed up|jammed|tore)\\s+(.+)"), (m) => `fix ${m[1].replace(/\s+(?:again|today|last night|yesterday)$/i, "")}`],
  [rx("(?:i|we)\\s+(?:just\\s+|also\\s+)?(?:saw|noticed|found|see)\\s+(?:some\\s+|a\\s+|an\\s+)?(?!that\\b|the\\b|my\\b|our\\b|you\\b|him\\b|her\\b|them\\b|it\\b)(.+?\\s+(?:on|in|by|under|behind|at|near)\\s+.+)"), (m) => (person(m[1].split(/\s+(?:on|in|by|at)\s/)[0]) ? null : m[1])],
  // "The lobby needs painting", "the trash needs to go out", "the lights need to come down"
  [rx("((?:the|my|our|his|her|all the)\\s+.{2,40}?)\\s+(?:still\\s+|really\\s+)?needs?\\s+(?:a\\s+(?:good\\s+)?)?([a-z]+ing)(.*)"), (m) => { const v = unGerund(m[2]); return v !== m[2] && isVerb(v) ? `${v} ${who(m[1])}${m[3]}` : null; }],
  [rx("((?:the|my|our|his|her|all the)\\s+.{2,40}?)\\s+(?:still\\s+|really\\s+)?(?:needs?|has|have|ought)\\s+to\\s+go\\s+out(.*)"), (m) => (/\b(?:invoice|bill|letters?|cards?|checks?|packages?|emails?|mail|email|quote|estimate|thank you|invites?|invitations?|newsletter)$/i.test(m[1]) ? `send ${who(m[1])}${m[2]}` : `take out ${who(m[1])}${m[2]}`)],
  [rx("((?:the|my|our)\\s+)?(trash|garbage|recycling|cans?|bins?)\\s+(?:goes|go|has to go|needs to go)\\s+out(.*)"), (m) => `take out the ${m[2].toLowerCase()}${m[3]}`],
  [rx("((?:the|my|our|all the)\\s+.{2,40}?)\\s+(?:still\\s+|really\\s+)?(?:needs?|has|have)\\s+to\\s+(come down|go up|come up)(.*)"), (m) => `${/down/i.test(m[2]) ? "take down" : "put up"} ${who(m[1])}${m[3]}`],
  [rx("((?:the|my|our|all the)\\s+.{2,40}?)\\s+(?:still\\s+|really\\s+)?(?:needs?|has|have)\\s+to\\s+(?:go|get)\\s+(back\\s+)?to\\s+(.+)"), (m) => `take ${who(m[1])} ${m[2] ?? ""}to ${m[3]}`],
  [rx("((?:(?:the|my|our|his|her|all the|those|these)\\s+)?.{2,40}?)\\s+(?:still\\s+|really\\s+|probably\\s+)?(?:needs?|has|have|ought)\\s+to\\s+(?:be|get)\\s+(looked|checked|dealt|gone|taken)\\s+(at|on|into|with|over|through|care of)(.*)"), (m) => (NOT_WHO.test(m[1]) ? null : `${{ looked: "look", checked: "check", dealt: "deal", gone: "go", taken: "take" }[m[2].toLowerCase()]} ${m[3].toLowerCase()} ${the(m[1])}${m[4]}`)],
  [rx("((?:(?:the|my|our|his|her|all the|those|these)\\s+)?.{2,40}?)\\s+(?:still\\s+|really\\s+|probably\\s+)?(?:needs?|has|have|ought)\\s+to\\s+(?:be|get)\\s+([a-z]+)((?:\\s+(?:up|out|off|down|away|in|on|back))?)\\b(.*)"), (m) => { const v = NOT_WHO.test(m[1]) || /^(?:i|we|he|she|they|you)\b/i.test(m[1]) || /^(?:done|finished|completed|submitted|ready|turned)$/i.test(m[2]) ? null : baseOf(m[2]); return v ? `${v}${m[3]} ${the(m[1])}${m[4]}` : null; }],
  // "The truck needs an oil change", "Dave needs a quote", "the baby needs diapers"
  [rx(`${WHO}\\s+(?:also\\s+|still\\s+|really\\s+)?needs?\\s+(?:my\\s+|our\\s+)?help\\s+(?:with\\s+)?(.+)`), (m) => (!person(m[1]) ? null : `help ${who(m[1])} ${isVerb(m[2].split(/\s+/)[0]) || /ing\b/.test(m[2].split(/\s+/)[0]) ? unGerund(m[2]) : `with ${m[2]}`}`)],
  [rx("((?:the|my|our)\\s+baby)\\s+needs\\s+(?!to\\b|me\\b|a (?:bath|nap|change)\\b)(?:some\\s+|more\\s+)?(.+)"), (m) => { const [x, w] = when(m[2]); return `get ${x} for the baby${w}`; }],
  [rx(`${WHO}\\s+(?:also\\s+|still\\s+|really\\s+)?needs?\\s+(?!to\\b|me\\b|us\\b|it\\b|help\\b)((?:the|a|an|his|her|their|some|more|another|my|new)\\s+.+)`), (m) => { if (!person(m[1]) || PLACES.test(m[1]) || /\s(?:[a-z]{2,}ed|done|cut|hung|built|set up|cleaned (?:up|out)|put (?:in|up|away)|taken down)(?:\s+(?:by|before|on|at|today|tonight|tomorrow|this|next|\w+day)\b.*)?$/i.test(m[2])) return null; const [x, w] = when(m[2]); return x ? `get ${who(m[1])} ${x}${w}` : null; }],
  [rx("((?:the|my|our|his|her)\\s+(?:(?!needs?\\b|is\\b|are\\b)[\\w'-]+\\s+){0,4}?(?!needs?\\b)[\\w'-]+|(?:church|work|home))\\s+(?:also\\s+|still\\s+|really\\s+)?needs?\\s+(?!to\\b|me\\b|us\\b|it\\b|help\\b|work\\b|attention\\b)(.+)"), (m) => { const [x, w] = when(m[2]); return x && x.split(" ").length <= 6 ? `get ${x} for ${who(m[1])}${w}` : null; }],
  // "The filters can wait till next week", "Seth has Friday off", "tomorrow is trash day"
  [rx(`(.{2,40}?)\\s+(?:can|will have to|has to|have to|could)\\s+wait\\s+(?:until|till|til)\\s+(.+)`), (m) => (NOT_WHO.test(m[1]) ? null : `${m[1].replace(/^(?:the|my)\s+/i, "")} ${m[2]}`)],
  [rx(`${WHO}\\s+has\\s+((?:${DAYS}))\\s+off`), (m) => (person(m[1]) ? `${m[1]} is off ${m[2]}` : null)],
  [rx(`(${DAYS})\\s+is\\s+(?:the\\s+|our\\s+)?((?:trash|garbage|recycling|picture|field|payday|pay|game|laundry|library|show and tell|crazy hair|pajama)(?:\\s+day)?)`), (m) => (/^(?:trash|garbage|recycling)/i.test(m[2]) ? `take out the ${m[2].split(" ")[0].toLowerCase()} ${m[1]}` : `${m[2]} ${m[1]}`)],
  // "My Greek reading is chapters 4 through 6 by Friday"
  [rx("(?:my|the|our)\\s+((?:[a-z]+\\s+)?(?:reading|homework|assignment|passage|lesson))\\s+(?:is|are)\\s+(.+?)\\s+(?:by|due|for)\\s+(.+)"), (m) => `${m[1]}: ${m[2]} due ${m[3]}`],
  // "The quiz got moved to Wednesday", the way he says it: "my professor moved the quiz to next Wednesday"
  [rx(`(?:${WHO})\\s+(?:just\\s+)?(?:moved|changed|pushed|switched|rescheduled|bumped)\\s+((?:the|my|our)\\s+.{3,30}?)\\s+(?:back\\s+)?to\\s+(.+)`), (m) => (NOT_WHO.test(m[1]) || !when(`x ${m[3]}`)[1] ? null : `${m[2]} is ${m[3]}`)],
  [rx("(?:and\\s+)?(?:(?:i|we)\\s+(?:need|want|have to have)\\s+)?(?:at least\\s+)?((?:about\\s+)?(?:an|a couple(?: of)?|(?!the\\b|my\\b|every\\b|after\\b|work\\b|office\\b|happy\\b|rush\\b)[a-z]+|\\d+(?:\\.\\d)?)\\s+(?:hours?|minutes?))\\s+((?:today|tonight|tomorrow|(?:on |this )?\\w+day)\\s+)?(?:for|to work on|on)\\s+((?:my|the|our)\\s+.+)"), (m) => { m = [m[0], m[1], `${m[3]}${m[2] ? ` ${m[2].trim()}` : ""}`]; const [x, w] = when(m[2]); return `work on ${x} for about ${m[1].replace(/^about\s+/i, "")}${w}`; }],
  [rx("remember\\s+(?!to\\b|that\\b|the\\b|my\\b|when\\b|how\\b|me\\b|i\\b)([a-z]+(?:\\s+[a-z]+)?)"), (m) => (isVerb(m[1].split(" ")[0]) ? null : `get ${m[1]}`)],
];
/** What he said, as the thing to do, or null when it already is one (or isn't one at all). */
export function toDo(said: string): string | null {
  const t = said.trim().replace(/[.\s]+$/, "");
  if (t.length < 6 || t.length > 170) return null;
  for (const [re, f] of RULES) { const m = re.exec(t); if (m) { const out = f(m as unknown as string[]); if (out) return out.replace(/\s+/g, " ").trim(); } }
  return null;
}
