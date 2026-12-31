/* Everything he might say on a normal day, and what Perch takes it to mean (Dec 26). Read through one by one; a change
   to the words can't quietly send one of these somewhere else. After a change that's meant: npx vitest run -u tests/everyday.test.ts,
   then read what moved in tests/everyday.txt. */
import "fake-indexeddb/auto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { understand } from "../src/lib/talk-words";
import { pieces, saidItems } from "../src/head/dump-sort";
import type { HeadData, HeadSettings } from "../src/head/types";
import { CTX } from "./everyday-ctx";
import { MORE } from "./everyday-more";
/* Tuesday, December 29, 2026, midday: these are about "tomorrow" and "Friday", so the clock stands still. */
beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-29T20:00:00Z") }); });
afterAll(() => { vi.useRealTimers(); });

const SAID = `
close the day
open my morning
start my morning
add to my prayer list Abby's mom's surgery
pray for Chris
what's on my prayer list
what should I do now
what's next
what's left today
what do I have tomorrow
what do I have this week
how's friday
when am I free thursday
when am I free this week for an hour
coffee with Marty friday 3:30 at Java
lunch with dad saturday noon
move study to 8
move my 3 o'clock to 4
cancel coffee with Marty
push everything to tomorrow
I'm sick today
I'm running 20 minutes late
remind me to salt the walks at 5 am tomorrow
remind me in 20 minutes to check the oven
remind me when I get to work to unlock the gym
remind me every monday to take out the trash
every first saturday change furnace filters
buy milk
call Chris about the leak
note: the gym door code is changed
idea: a shelf for the shed
I finished the gym door
done with study
mark order filters done
undo that
what did I get done today
what did I get done this week
who do I need to follow up with
waiting on tile from Home Depot
Chris owes me a quote by friday
what am I waiting on
text Marty I'm running late
when is dad's birthday
dad's birthday is march 3
can we eat out tonight
is the power bill paid
paid power
what bills are due
how much do we have for groceries
how much do we have till payday?
how much money do we have left
what can we spend today
when is payday
what's in the bank
how much is left for eating out
how much have we spent on groceries this month
what did we spend at costco
open the budget
how much paint is left
how much do I have left today
date day tuesday
no date day this week
day off tomorrow
I worked 2 extra hours
track 3 hours at the Smith job
quote for Smith bathroom due thursday
study for 45 minutes
start a 25 minute timer
focus on the paper for an hour
greek quiz next wednesday
my paper is due january 9
set up chairs for youth thursday at 5
meeting with Seth moved to 2
block 2 hours friday for the paper
gym at 5:30 tomorrow
skip the gym today
what's the weather
leave time for my 9 am
how did my week go
remind me tomorrow at 5 am to salt the walks
remind me at 5 to call Dave
remind me friday to bring the ladder
remind me tonight to text Abby
remind me to lock the gym in 45 minutes
remind me in half an hour to flip the meat
remind me in an hour to call Chris
remind me when I get home to charge the drill
remind me when I'm off work to buy diapers
remind me on the first of every month to change filters
remind me Dec 31 at 8 pm to lock the building
buzz me in 10 minutes to check the smoker
finish the paper
finish up the shed roof
mark the studs in the shed
check the meat
check off order filters
the gym door is done
I got the walks salted
I got the walks done
we finished the trailer
just finished cleaning the smoker
finished the paper
I'm done with work
I'm done
I didn't finish the paper
never mind
undo
scratch that
shutdown
let's close the day
end the day
empty my head
move all my tasks to friday
put the rest on tomorrow
move the couch to the garage
move everything in the garage to the shed
my one thing is the gym door
one thing today: finish the paper
how's my week
this week
meetings this week
is it going to snow tomorrow
do I need to shovel tomorrow
weather
what did I do yesterday
who owes me
how did my day go
add Chris's back to my prayer list
put on my prayer list the Harpers
is the furnace filter done
when is the paper due
thanks
remember the PF furnace filter is 20x25x5
remember that Dave likes texts
remember milk
remember to call Dave
remember I parked on level 4
the attic hatch is 22 by 30
the gym door is broken
the sink at PF is leaking
what size is the PF furnace filter
gym code
gym door code?
forget the gym door code
forget study tonight
what do you know about the furnace
tell me about Dave Smith
what do you remember
where did I park
where is my next meeting
where's the drill
what's the office code
when did I last change the furnace filters
when did I last call Dave
who's my dentist
call my dentist tomorrow
fix the gym door
change the PF furnace filter
clean the kitchen
what color is the lobby
furnace filter
what time is it
note: call Chris
note to self order more filters
note the boiler room key is on the hook by the sink
lunch is at noon tomorrow
the meeting is at 3 friday
Chris is coming at 4
Abby is off friday
my one thing is the paper
is the gym open tomorrow
safety meeting is in the green room tomorrow at 6
remember the safety meeting is moved to the green room
I salted the walks
called Dave
I called Dave and he wants a quote by Friday
I bought milk
I changed the PF filters yesterday
I put the drill in the shed
we left the ladder at the Smith house
I went to the store
I cleaned the smoker and the grill
I changed my mind
I told Seth yes
is the power bill paid?
did I pay chase
where's the staff meeting
what time is the staff meeting
when's my next meeting
is the gym door done?
did I finish the paper
when should I leave
what time do I leave
what time do I work tomorrow
Friday is off
today is off
I'm taking Friday off
Seth has Friday off
the staff meeting is at 9 tomorrow
when am I off
when do we eat
order the filters
ordered the filters
painted the lobby
paint the lobby
set up chairs
I set up the chairs
note: call Chris tomorrow
dad's birthday is March 3
our anniversary is June 14
whose birthday is next
birthdays
forget dad's birthday
get dad a card
Greek paper due January 9, about 6 hours
theology quiz due Friday
what should I study tonight
how's the paper coming
block 2 hours Friday for the paper
studied for 45 minutes
Sunday open checklist: unlock doors, lights, heat, restock
start the Sunday open checklist
what's on the Sunday open checklist
is the Sunday open done
how was my week
plan my week
my list
what's on my plate
what's my day look like
am I free Thursday at 2
when am I free tomorrow
push the filters to Friday
skip study tonight
cancel the haircut
haircut Friday at 4 with Sam
lunch with Marty Tuesday at noon at the Garnet
remind me to salt the walks at 5
remind me about the elevator inspection next Tuesday
pray for Seth's surgery
add milk and eggs to the grocery list
I need to call the plumber, order filters, and finish the greek paper
waiting on Dave for the quote
who am I waiting on
Dave got back to me
hey
help
what can you do
do I need a coat
will it snow tomorrow
do I need to salt tomorrow
how many hours do I work this week
open bills
paid the power bill
one thing: finish the gym floor
start a timer for 20 minutes
turn on dark mode
invoice the Smiths for the deck
the Smith quote is $4,200
Seth's number is 208-555-0142
move the paper to January 9
bump the elevator call to next week
push the 2:30 to 3 tomorrow
move my 9 am to 10
Chris sent the quote
heard back from Marty
coffee with Marty is canceled
cancel gym tomorrow
cancel my Netflix subscription
I didn't get to the filters
set a timer for 10 minutes for the bread
set a 45 minute timer
study for 45 minutes tonight
work on the sermon for 2 hours
open settings
dark mode
light mode please
do I need an umbrella
how many hours am I working this week
what's left on the Sunday open checklist
add diapers to the shopping list
I'm off work
all done
finished
off work
cancel the staff meeting
Dave called
Dave called back
the plumber never called back
the quote came through
move the trash cans to the curb
move the Tuesday trash to Wednesday
put off the paper until Sunday
postpone the haircut to Friday
read me my day
read me tomorrow
brief me
my wins
how's my streak
show me my nest
tell me a joke
make me laugh
text Abby my week
send Abby our week
share my week
text my wife my week
start the Smith job
start a job
clock in at the Harpers
lunch break
back to work
pause
stop the clock
add deck screws $38 to the Smith job
spent $42.50 on lumber
finish the Smith job
done with the Smith job
Jones paid me
Jones paid cash
who hasn't paid me?
what am I owed
my jobs
the Smith job
quote the Harper job
call Smith about the job
start the dishwasher
start the paper
Seth paid for lunch
stop
take a photo of the breaker
name the bird Pip
the bird's name is Scout
call the bird feeder guy
the Visa balance is $4,860
visa is at 17.99 percent
I paid $300 on the visa
put $20 on the card
we'll pay $500 a month on the cards
when will we be debt free
how much do we owe on the credit cards
what if we paid 700 a month on the cards
quote the Harpers for a fence, 6 hours and $80 in materials
quote for Smith bathroom due next thursday
get a quote on the roof
how much have I made on jobs this month
how much is in the hunting pot
I spent $60 on broadheads from the hunting pot
hunting goal is $4,000 for the bow kit
how much should I set aside for taxes
`.trim().split("\n");

it("means what he means", async () => {
  const none = { tasks: new Map(), projects: new Map(), areas: new Map() } as unknown as HeadData, S = { features: {} } as unknown as HeadSettings;
  const line = (t: string) => {
    let i = understand(t, CTX, pieces);
    if (i.k === "said") { const got = saidItems(i.text, none, S, 720); if (got) return `${t}  →  said: ${got.map((x) => `${x.dest} “${x.title}”${x.when ? ` ${x.when}` : ""}${x.time ? ` ${x.time}` : ""}${x.due ? ` due ${x.due}` : ""}${x.notes ? ` (${x.notes})` : ""}`).join(" + ")}`; i = i.was; }
    const { k, ...rest } = i as { k: string; raw?: string }; delete rest.raw; return `${t}  →  ${k}${Object.keys(rest).length ? " " + JSON.stringify(rest) : ""}`; };
  await expect(SAID.map(line).join("\n") + "\n").toMatchFileSnapshot("./everyday.txt");
  await expect(MORE.map(line).join("\n") + "\n").toMatchFileSnapshot("./everyday-more.txt");
});
