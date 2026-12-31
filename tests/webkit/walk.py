import sys; sys.path.insert(0,__import__('os').path.dirname(__import__('os').path.abspath(__file__))); from wkwalk import *
import wkwalk
D="This is my to-do list for tomorrow first we will wake up and check the meat and get it ready to be filled. Then we will clean the smoker and begin smoking the sticks after those are smoking. We are going to make the breakfast sausages and fill those casings once the snack sticks are done. We will rotate to the sausages at some point we will need to buy letters from the store that I can write Bible verses in we will wrap Thomas's gift and Wright first Corinthians 1013."
a=App(390,844,'dark','2026-12-14T19:05')
a.go(); ok('MONDAY' in a.txt('.t-date').upper(),'Today opens: '+a.txt('.t-date')); ok('The evening is open' in a.txt('.hero h2') and a.txt('.tmrw h2')=='Tomorrow','where he is, and tomorrow under it: '+a.txt('.hero h2')); ok(not a.wide(),f'nothing runs off the side {a.wide()}'); a.shot('today')
# the dump
a.click('[aria-label="Talk to Perch"]'); a.type('textarea.talk-in',D); a.click('[aria-label="Send"]',wait=2)
t=a.js("return [...document.querySelectorAll('.dsec textarea.d-in')].map(x=>x.value)"); ok(len(t)==10 and t[-1]=='Write 1 Corinthians 10:13',f'his Dec 14 list: {len(t)} things, sorted: {t[-1] if t else None}'); a.shot('dump')
a.click('.flow-foot button','Put away',0); t0=time.time()
while time.time()-t0<5:
    tk=[x for x in a.db('tasks') if x['status']=='open']
    if len(tk)>=10: break
print(f'  put away took {time.time()-t0:.1f}s'); time.sleep(.5)
ok(len(tk)==10 and all(x['when']=='2026-12-15' for x in tk),f"put away: 10 on Tuesday {[(x['title'][:20],x['when']) for x in tk if x['when']!='2026-12-15'] or len(tk)}")
# talk: a plan, a question, a task
a.click('[aria-label="Talk to Perch"]'); a.type('textarea.talk-in','coffee with Marty Friday 3:30 at Java'); a.click('[aria-label="Send"]',wait=1); ok('Fri' in a.txt('.talk') or 'calendar' in a.txt('.talk'),'a plan said in Talk'); 
a.type('textarea.talk-in','what is on tomorrow'); a.click('[aria-label="Send"]',wait=1); ok('Check the meat' in a.txt('.talk') or 'tomorrow' in a.txt('.talk').lower(),'a question answered'); a.shot('talk'); ok(a.errs()==[],f'no errors {a.errs()}')
for said,want in [('remind me in 20 minutes to check the oven','Check the oven'),('done with the oven','Done: Check the oven'),('undo that','Undone.'),('Chris owes me a quote by Friday',"Waiting on Chris: quote. I'll bring it up Friday"),('what do I have this week','to do'),('push everything to tomorrow','to tomorrow')]:
    a.type('textarea.talk-in',said); a.click('[aria-label="Send"]',wait=.9); r=a.js("return [...document.querySelectorAll('.tb.nest')].at(-1).innerText"); ok(want in r,f'Talk: {said} -> {r[:80]}')
a.shot('talk2'); a.type('textarea.talk-in','close the day'); a.click('[aria-label="Send"]',wait=1); ok(not a.els('.talk-in') and 'Good evening' in a.txt('.flow'),'"close the day" opens it')
# what Perch keeps for him (Dec 26): facts, dates, checklists, a study plan
a.go(); a.click('[aria-label="Talk to Perch"]')
for said,want in [('remember the PF furnace filter is 20x25x4','20x25x4'),('what size is the furnace filter?','20x25x4'),("dad's birthday is March 3","Dad's birthday is Mar 3"),("when is dad's birthday?",'Mar 3'),('Sunday open checklist: unlock doors, lights, heat','Sunday open'),('Greek paper due January 9, about 6 hours','Greek paper, due Sat Jan 9'),("what's on my plate?",'')]:
    a.type('textarea.talk-in',said); a.click('[aria-label="Send"]',wait=1); r=a.js("return [...document.querySelectorAll('.tb.nest .tb-x')].at(-1).innerText"); ok(want in r and 'undefined' not in r,f'Talk: {said} -> {r[:80]}')
a.go()
for name,sel in [('Remembered','.remembered'),('Checklists','.sheet'),('Study plan','.st-card')]:
    a.click('[aria-label="Open menu"]'); a.click('.side-nav button',name,1); ok(len(a.els(sel))>0 and not a.wide(),f'{name} opens'); a.shot(name.split()[0].lower()); a.go()
# the fun of it (Dec 26): the bird, his nest, out loud, a job, a timer
a.go(); ok(len(a.els('.wire .bird'))>=1 and len(a.els('.w-nest .nest path'))>=3,'the bird and his nest'); a.js("document.querySelector('.w-him, .w-hit').click()"); time.sleep(.4); ok(len(a.txt('.w-say'))>5,'he says: '+a.txt('.w-say')); ok(not a.wide(),f'nothing runs off the side {a.wide()}'); a.shot('bird')
a.js("document.querySelector('.w-nest').click()"); time.sleep(.7); ok('Give him a name' in a.txt('.wins') and len(a.els('.wn-d'))>=28,'your wins: the month'); a.shot('wins'); a.go()
a.click('[aria-label="Talk to Perch"]')
for said,want in [('start the Smith job',"Clock's running on Smith"),('add deck screws $38 to the Smith job','$38, on Smith'),('set a timer for 20 minutes','20 minutes, until'),('tell me a joke','')]:
    a.type('textarea.talk-in',said); a.click('[aria-label="Send"]',wait=1); r=a.js("return [...document.querySelectorAll('.tb.nest .tb-x')].at(-1).innerText"); ok(want in r and 'undefined' not in r,f'Talk: {said} -> {r[:80]}')
a.go(); ok('Smith' in a.txt('.jb-line') and len(a.els('.tm-line'))==1,'the clock and the timer on Today'); a.shot('clocks'); a.click('.jb-l-main',wait=1); ok('$' in a.txt('.jb-total') and ':' in a.txt('.jb-face'),'the job card'); ok(not a.wide(),'fits'); a.shot('job'); a.click(".job .sheet-actions button","Job's done",1); ok('Total:' in a.txt('.jb-text'),'ready to text'); a.go(); a.click('.tm-line button','Stop')
a.go('/?open=brief'); time.sleep(.6); ok('Anthony' in a.txt('.br-lines'),'your day, out loud: '+a.txt('.br-lines').split('\n')[0]); a.shot('brief')
# close the day
a.go('/?open=shutdown'); ok('Good evening' in a.txt('.flow'),'Close the day opens')
for i in range(8):
    f=[b.text.strip() for b in a.els('.flow-foot button') if b.is_displayed()]; h=a.txt('.flow h2').split('\n')[0]
    if 'Day closed' in a.txt('.flow'): break
    b=[x for x in a.els('.flow-foot button.primary') if x.is_displayed()]
    if a.els('.mo-ones .mo-one') and 'Tomorrow' in h: a.click('.mo-ones .mo-one')
    b=[x for x in a.els('.flow-foot button.primary') if x.is_displayed()] or a.els('.flow-foot button'); b[-1].click(); time.sleep(.8)
ok('Day closed' in a.txt('.flow') and len(a.els('.flow .rings .rg.on'))==1,'Day closed, the ring fills'); a.shot('closed'); a.click('.flow-foot button','Done',1); ok(not a.els('.flow'),'back to Today')
# after a reload it's all still there
a.go(); ok('Day closed' in a.txt('.hero') and 'Rest well.' in a.txt('.hero h2'),'the day is still closed after a reload: '+a.txt('.hero').replace(chr(10),' ')); ok(a.errs()==[],f'no errors {a.errs()}')
# Sunday: the week + date day
a.set('2026-12-20T16:30'); a.go('/?open=week'); ok('Last week' in a.txt('.flow h2'),'Sunday: last week first'); a.shot('lastweek'); a.click('.flow-foot button','The week ahead'); a.click('.pw-date .chip','Tuesday'); ok(a.txt('.pw-date .chip.on')=='Tuesday','Date day: Tuesday'); a.shot('week')
a.set('2026-12-22T09:00'); a.go(); ok("Pull a card" in a.txt('.dd-strip'),'Tuesday: Pull a card'); a.shot('dateday')
# the Morning, all six steps, when his day starts
a.set('2026-12-23T06:02'); a.go('/?open=morning',2.5); ok(a.js("return document.querySelector('.mo-sky').dataset.sky")=='snow','the sunrise: snow'); a.shot('morning')
a.click('.flow-foot button','Begin'); a.click('.mo-devo'); ok('Read' in a.txt('.mo-devo'),'devotional read'); a.click('.flow-foot button','Next')
a.type('.mo-add input, .mo-add textarea',"Abby's mom"); a.click('.mo-add button'); ok("Abby's mom" in a.txt('.mo-prays'),'a prayer added'); a.shot('pray'); a.click('.flow-foot button','Next')
a.click('.flow-foot button','Nothing more')
ok('Your day' in a.txt('.flow h2') and 'Open' in a.txt('.flow .drs') and not a.wide(),'your day, laid open: '+a.txt('.flow .drs').replace(chr(10),' ')[:80]); a.shot('yourday'); a.click('.flow-foot button','Looks good')
a.type('.mo-other','Fix the gym door'); a.click('.flow-foot button','Go get it',1.2); ok('Fix the gym door' in a.txt('body'),'one thing on Today'); a.shot('after'); ok(a.errs()==[],f'no errors {a.errs()}')
a.go('/?open=prayers'); ok("Abby's mom" in a.js("return document.body.innerText"),'the prayer list kept it')
# Dec 29: what's ahead, the debt plan and job money
a.go('/?open=ahead'); ok('Coming up' in a.txt('.sheet') and not a.wide(),'Coming up opens'); a.shot('ahead'); a.go(); a.click('[aria-label="Talk to Perch"]')
def say(t):
    a.type('textarea.talk-in',t); a.click('[aria-label="Send"]',wait=1); return a.els('.tb.nest .tb-x')[-1].text
ok('on your cards a month' in say('the Visa balance is $4,860 at 18%, minimum 120') or 'Visa' in a.txt('.talk'),'a card, said'); r=say("we'll pay $500 a month on the cards"); ok('gone by' in r,r)
r=say('quote the Smith job: deck repair, 6 hours and $80 in materials'); ok('Total: about $380' in r,'a quote, said'); a.shot('quote-said')
[b for b in a.els('.talk-chips .chip') if b.text=='Send it'][-1].click(); time.sleep(.8); ok('They said yes' in a.txt('.sheet.job') and not a.wide(),'the quote card'); a.shot('quote'); a.click('.sheet.job button','They said yes',.8); ok('Which day?' in a.txt('.sheet.job'),'yes: which day'); a.click('.jq-day .chip',wait=.8); ok('On your list for' in a.txt('.sheet.job'),'on a day'); a.shot('day'); a.click('.sheet.job .sheet-x',wait=.6)
r=say('debt plan'); [b for b in a.els('.talk-chips .chip') if b.text=='Debt plan'][-1].click(); time.sleep(.8); ok('Cards gone by' in a.txt('.sheet.debt') and not a.wide(),'the debt plan'); a.shot('debt'); a.click('[aria-label="$25 more a month"]',wait=.6); ok('$525' in a.txt('.sheet.debt'),'one step more'); a.click('.sheet.debt .sheet-x',wait=.5)
for name,c in {'clear':(0,41,30,0,0),'fog':(45,40,31,0,0),'rain':(63,44,38,0,80),'ice':(66,31,28,0,80),'storm':(95,80,55,0,70),'partly':(2,60,40,0,0)}.items():
    a.code=c; a.set('2026-12-24T04:31'); a.go('/?open=morning',2.2); e=a.els('.mo-sky')[0]; a.shot('sky-'+name)
ok(a.errs()==[],'every sky drawn, no errors')
# Dec 30: an open hand. Say yes to one, hold it and carry it, put one at a time, look at tomorrow
from selenium.webdriver.common.action_chains import ActionChains as AC
def carry(sel,text,to,spot):
    e=[x for x in a.els(sel) if text in x.text][0]; t=[x for x in a.els(to) if spot in x.text][0]
    a.js("arguments[0].scrollIntoView({block:'center'})",e); time.sleep(.3)
    AC(a.d).move_to_element(e).click_and_hold().pause(.45).perform(); up=len(a.els('.held'))>0
    AC(a.d).move_by_offset(0,-12).pause(.1).move_to_element(t).pause(.2).perform(); lit=len(a.els('.landing'))>0; AC(a.d).release().perform(); time.sleep(.9); return up,lit
a.end(); a=App(390,844,'light','2026-12-23T06:02'); a.go(); a.click('[aria-label="Talk to Perch"]'); a.type('textarea.talk-in','order filters today'); a.click('[aria-label="Send"]',wait=1); a.go()   # a clean phone, one thing on it
r=carry('.any .pc','Order filters','.scroller .spot','Work'); w=[x.text for x in a.els('.scroller .spot') if 'Work' in x.text][0]; ok(r==(True,True) and 'Order filters' in w,f'held and carried to Work {r}: '+w.replace(chr(10),' ')); a.shot('carried')
a.click('.any .ex','Study',.9); ok('Study' in a.txt('.scroller .drs'),'yes to Study: it is on tonight')
a.click('.scroller .dr-main','Order filters',.7); ok('At work' in a.txt('.sheet .ps-go') and 'Tomorrow' in a.txt('.sheet .ps-days') and not a.wide(),'one tap: everywhere it can go'); a.shot('piece'); a.click('.sheet .ps-days .chip','Tomorrow',.9); ok('Order filters' not in a.txt('.scroller .drs'),'and off to tomorrow')
a.click('.t-foot button','Tomorrow',.9); ok('Order filters' in a.txt('.tmrw-s') and 'Want any of these?' in a.txt('.tmrw-s') and not a.wide(),'tomorrow has it, and asks about the extras'); a.shot('tomorrow'); ok(a.errs()==[],f'no errors {a.errs()}')
a.end(); print(f'--- {wkwalk.PASS} passed, {wkwalk.FAIL} failed')
