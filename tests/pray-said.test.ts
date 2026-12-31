/* "Pray for Thomas, he's having surgery Thursday" (Dec 30): who, then why. The why goes in his notes, with the date, so it still
   makes sense when he prays for Thomas in January. */
import { expect, it } from "vitest";
import { datedNote } from "../src/lib/when";
import { prayerOf } from "../src/lib/pray-words";

it("who, and why", () => {
  const p = (s: string) => { const x = prayerOf(s); return x ? [x.text, x.notes ?? ""].join(" | ").replace(/ \| $/, "") : null; };
  for (const [a, b] of [
    ["pray for Thomas he's having surgery Thursday", "Thomas | He's having surgery Thursday"], ["pray for Thomas because he's having surgery", "Thomas | He's having surgery"],
    ["pray for Sarah's mom: surgery Friday at 8", "Sarah's mom | Surgery Friday at 8"], ["pray for Abby and the baby they're both sick", "Abby and the baby | They're both sick"],
    ["pray for the family who lost their dad", "the family who lost their dad"], ["pray for Marty his dad passed away", "Marty | His dad passed away"], ["pray for the Harpers their house burned down", "the Harpers | Their house burned down"],
    ["pray for Seth's new job", "Seth's new job"], ["pray for my aunt and uncle", "my aunt and uncle"], ["pray for the youth group and their leaders", "the youth group and their leaders"], ["pray for John. His knee is bad", "John | His knee is bad"],
    ["pray for Dave since he lost his job", "Dave | He lost his job"], ["add Dave to my prayer list he lost his job", "Dave | He lost his job"], ["add the Harpers to my prayer list", "the Harpers"],
    ["pray for Mike and his wife", "Mike and his wife"], ["pray for Mike and his wife is pregnant", "Mike | His wife is pregnant"], ["pray for wisdom about the land", "wisdom about the land"],
  ]) expect(p(a), a).toBe(b);
});
it("a day in a note becomes the date", () => { // it's Tuesday, December 29
  for (const [a, b] of [
    ["He's having surgery Thursday", "He's having surgery Thursday, Dec 31"], ["Surgery is tomorrow at 8", "Surgery is Wednesday, Dec 30 at 8"], ["They fly out tonight", "They fly out Tuesday night, Dec 29"],
    ["He has chemo every Monday", "He has chemo every Monday"], ["Chemo on Mondays", "Chemo on Mondays"], ["Funeral next Friday", "Funeral Friday, Jan 8"], ["Results came back Monday", "Results came back Monday, Dec 28"],
    ["Started last Tuesday", "Started Tuesday, Dec 22"], ["Interview this Wednesday at 9", "Interview Wednesday, Dec 30 at 9"], ["Sunday school is short a teacher", "Sunday school is short a teacher"], ["Surgery Thursday, Dec 31", "Surgery Thursday, Dec 31"],
  ]) expect(datedNote(a, "2026-12-29"), a).toBe(b);
});
