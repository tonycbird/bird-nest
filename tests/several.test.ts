/* The first thing he says never takes the rest along with it (Dec 29: "pray for Thomas, call Dave about the quote, we're out of
   milk…" went on the prayer list, all of it). Every command Talk knows, said first and said last, in a list: always the dump. */
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { understand } from "../src/lib/talk-words";
import { pieces } from "../src/head/dump-sort";
import { CTX } from "./everyday-ctx";

const COMMANDS = `pray for Thomas
pray for Seth's mom's surgery
remember the PF filter is 20x25x4
the boiler guy's name is Rick
remind me to call my mom
remind me at 4 to pick up diapers
remind me in 20 minutes to check the boiler
remind me when I get home to plug in the drill
my one thing is the Greek paper
I'm off Friday
the office is closed tomorrow
I don't work tomorrow
I work 10 to 6 Saturday
I have to be at work at 6 tomorrow
skip the gym today
I'm not going to the gym today
push study to 8:30
move my meeting with TJ to 7
cancel the haircut
push the filters to Friday
I already called Dave
I finished the filters
I went to the store
done with the gym door
paid Chase
Dad's birthday is March 3
our anniversary is June 14th
my hunting license expires December 31
Greek paper due January 9 about 6 hours
block off Friday night for Abby
I studied an hour on the paper
Chris owes me a quote by Friday
waiting on tile from Home Depot
Smith paid
track 3 hours at the Smith job
deck screws 38 dollars for the Smith job
we're out of milk
add milk to the grocery list
we got the milk
text Marty I'm on my way
tell Abby I'll be home at 6
wake me up at 5 tomorrow
set an alarm for 5
date day Tuesday
I'm home
I'm at work
goodnight
running late
I'm going to be late
plan my week
clear my afternoon
clear tomorrow
put everything off until Monday
swap Friday and Saturday
I paid 300 on the Visa
make a list for camping
Sunday open checklist unlock the doors heat on salt
I'm sick today
the baby is sick
I'm tired
thanks
hey
hey Perch
I changed my mind
I have a question
never mind
the filters can wait till next week
make the filters a priority
coffee with Marty Friday 3:30 at Java
staff meeting tomorrow at 9
be home by 6
dark mode
turn on the lights
order pizza
I need a new pair of boots
Mrs. Harper called about the gate
the church needs trash bags
there's a leak in the hallway
save this number 208 555 0188 it's the boiler guy
half the lights are out in the gym
I moved my dentist appointment to Friday
Abby has the car tomorrow
add a task
start over
I'll study tomorrow instead
no study on Fridays
let's do study at 8 tonight`.split("\n");
const AFTER = [", call Dave about the quote tomorrow at 2, we're out of eggs, and meeting with Seth Thursday at 6:30 in the morning at Union Coffee",
  " and then I need to pay Avista and order more filters and pick up the baby at 3",
  ". Buy screws. Fix the gym door. Text Marty about Friday."];
const BEFORE = ["call Dave about the quote tomorrow at 2, we're out of eggs, meeting with Seth Thursday at 6:30 in the morning at Union Coffee, and ", "I need to pay Avista and order more filters and pick up the baby at 3 and "];
const k = (t: string) => understand(t, CTX as never, pieces).k;

describe("a command in a list is one of the list", () => {
  it.each(AFTER.map((x, i) => [i, x] as const))("said first, then a list (%i)", (_i, rest) => { expect(COMMANDS.filter((c) => k(c + rest) !== "dump")).toEqual([]); });
  it.each(BEFORE.map((x, i) => [i, x] as const))("said last (%i)", (_i, list) => { expect(COMMANDS.filter((c) => k(list + c) !== "dump")).toEqual([]); });
  it("two things, both plain: Talk does both", () => {
    for (const t of ["I'm off Friday and we're out of milk", "skip the gym today and remind me at 4 to call Dave", "I finished the filters and I need to order more salt", "pray for Thomas and call Dave tomorrow at 2", "Chris owes me a quote by Friday and text Marty tomorrow", "Dad's birthday is March 3rd and Seth's birthday is May 4th"]) expect([t, k(t)]).toEqual([t, "few"]);
  });
  it("one thing with an “and” in it stays one", () => {
    expect(k("I'm off Friday and Saturday")).toBe("day"); expect(k("swap Friday and Saturday")).toBe("swapdays"); expect(k("we got the milk and eggs")).toBe("groc"); expect(k("text Marty and tell him I'm running late")).toBe("task");
    expect(k("pray for Seth and Marty")).toBe("pray"); expect(k("coffee with TJ and Marty Friday at 9")).toBe("plan"); expect(k("make a list for camping: tent, bags, stove, lantern")).toBe("startlist"); expect(k("Pray for Sarah's mom: surgery Friday at 8, and for the doctors")).toBe("pray");
  });
});
