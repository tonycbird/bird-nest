/* Where a thing belongs in his day (Nov 19): work at work, calls on the drive, home things at home, study in the evening. Until Dec 30 the
   morning dump used this to give each task a time of its own; now it only suggests a place, when he taps "Lay it out"
   (src/lib/pieces.ts), and picks days in Plan your week. */
import { taskIcon } from "../ui/colors";
import type { Task } from "../head/types";

export type Lane = "work" | "call" | "home" | "study" | "handyman" | "shop";
export interface Span { from: number; to: number }

const HOME_ICONS = new Set(["heart", "meal", "paw", "gift", "groceries"]);
/* "Clean" alone could be the church's cafeteria; these say home. */
const HOME_WORDS = /\b(?:laundry|dishes|lawn|mow|yard|garage|nursery|crib|diapers?|dog|trash cans?|(?:our|my|the) (?:house|home|room|bedroom|kitchen|truck|car|garage)|at home|around the house)\b/i;
/** Where a task belongs in his day. */
export function laneOf(t: Pick<Task, "title" | "grocery">, area = "", project = ""): Lane {
  if (t.grocery) return "shop";
  const icon = taskIcon(t.title);
  if (icon === "call") return "call";
  if (/handyman|business/i.test(area) || /handyman/i.test(project)) return "handyman";
  if (icon === "study" || /theology|degree|school|class/i.test(area)) return "study";
  if (HOME_ICONS.has(icon) || HOME_WORDS.test(t.title) || /family|home/i.test(area)) return "home";
  return "work";
}

/** The free stretches inside a window, around everything else on the River. */
export function freeIn(win: Span, busy: Span[]): Span[] {
  const out: Span[] = [];
  let at = win.from;
  for (const b of [...busy].filter((x) => x.to > win.from && x.from < win.to).sort((a, b) => a.from - b.from)) {
    if (b.from > at) out.push({ from: at, to: Math.min(b.from, win.to) });
    at = Math.max(at, b.to);
    if (at >= win.to) break;
  }
  if (at < win.to) out.push({ from: at, to: win.to });
  return out.filter((g) => g.to - g.from >= 10);
}
