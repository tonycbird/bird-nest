"""Buckets (Dec 31) in Safari's engine: split a purchase, add a bucket, cover one, put one away, by voice, Sunday's money page. Made-up numbers."""
import sys; sys.path.insert(0,__import__('os').path.dirname(__import__('os').path.abspath(__file__))); from wkwalk import *
import wkwalk
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support.ui import Select
AT='2027-01-02T00:00:00Z'; T='2027-01-17T17:00'; key=lambda n:n.lower().replace(' ','-')
E=[('housing','Internet'),('transport','Fuel'),('food','Groceries'),('food','Dining Out'),('personal','Household'),('income','Income')]
budget=[{'id':'env:'+key(n),'kind':'envelope','key':key(n),'name':n,'group':g,'order':i,'archived':False,'updated_at':AT} for i,(g,n) in enumerate(E)]
budget+=[{'id':'plan:2027-01','kind':'plan','month':'2027-01','amounts':{'groceries':600,'dining-out':120,'fuel':160,'household':100,'internet':65},'carry':{},'updated_at':AT},{'id':'bill:net','kind':'bill','type':'expense','name':'Internet','amount':65,'dueDay':21,'cadence':'','dueMonth':None,'anchorDate':'','categoryId':'internet','variesBy':0,'updated_at':AT},{'id':'bill:pay','kind':'bill','type':'income','name':'Pay','amount':1500,'dueDay':0,'cadence':'biweekly','dueMonth':None,'anchorDate':'2027-01-08','categoryId':'','variesBy':0,'updated_at':AT},
 {'id':'label:winco','kind':'label','key':'winco','categoryId':'groceries','updated_at':AT},{'id':'label:pizza place','kind':'label','key':'pizza place','categoryId':'dining-out','updated_at':AT},{'id':'prefs','kind':'prefs','groups':[{'id':'income','name':'Income','isIncome':True}],'start':'2027-01','setup_made':AT,'updated_at':AT}]
tx=[]
def t(date,amt,m): tx.append({'id':'t%d'%len(tx),'item_id':'i','account_id':'j','date':date,'month':date[:7],'amount':amt,'name':'','merchant':m,'pending':False,'hint':'','updated_at':AT})
t('2027-01-12',-118.2,'WinCo'); t('2027-01-07',-86.3,'Pizza Place'); t('2027-01-14',-52.2,'Pizza Place'); t('2027-01-15',-84.2,'Walmart')
PUT="const [rows,cb]=[arguments[0],arguments[1]];const r=indexedDB.open('bird-nest');r.onsuccess=()=>{const T=Object.keys(rows),x=r.result.transaction(T,'readwrite');for(const k of T)for(const v of rows[k])x.objectStore(k).put(v);x.oncomplete=()=>{r.result.close();cb(1)}}"
a=App(390,844,'light',T); a.go(); bank={'key':'status','updated_at':AT,'data':{'ok':True,'items':[{'item_id':'i','last_sync':a.now,'status':'ok','inst_name':'Bank'}],'accounts':[{'account_id':'j','item_id':'i','name':'Joint Checking','mask':'','type':'depository','subtype':'checking','current':912,'available':912,'updated':a.now}]}}
a.d.execute_async_script(PUT,{'budget':budget,'txns':tx,'bank':[bank]}); a.js("localStorage.setItem('nest:focus',JSON.stringify({money:true}))"); a.go('/?open=money')
flat=lambda s:' '.join(a.txt(s).split()); row=lambda n:a.js("const e=[...document.querySelectorAll('.money .mrow')].find(x=>x.innerText.includes(arguments[0]));return e?e.innerText.replace(/\\s+/g,' '):''",n)
def fill(sel,v,n=0): e=a.els(sel)[n]; e.click(); e.send_keys(Keys.CONTROL,'a'); e.send_keys(v); time.sleep(.3)
ok('$19 over' in row('Dining Out'),'Dining Out: '+row('Dining Out')); ok(not a.wide(),'Money fits'); a.shot('buckets')
a.click('.mtosort:not(.mlow)','to sort',.7); a.click('.msheet .mchip','Split it',.5) if any('Split it' in x.text for x in a.els('.msheet .mchip')) else a.click('.msheet button','Split it',.5)
a.click('.msheet .mchip','Groceries',.3); a.click('.msheet .mchip','Household',.3); a.shot('split'); ok(not a.wide(),'splitting fits')
fill('input[aria-label="Groceries gets"]','60'); v=a.els('input[aria-label="Household gets"]')[0].get_attribute('value'); ok(v in ('24.20','24.2'),'the rest goes to the other: '+v); a.click('.msheet button.primary',wait=.9)
s=[r for r in a.db('budget') if r['id'].startswith('sort:')]; ok(len(s)==1 and sorted(p['amount'] for p in s[0].get('parts',[]))==[24.2,60],'one purchase, two parts: '+str(s[0].get('parts') if s else None))
if a.els('.msheet .sheet-x'): a.click('.msheet .sheet-x',wait=.5)
a.js("document.querySelector('button.madd')?.scrollIntoView({block:'center'})"); a.click('button.madd','Bucket',.6); ok(a.els('input[aria-label="Bucket name"]')!=[],'a new bucket'); fill('input[aria-label="Bucket name"]','Date nights'); Select(a.els('select[aria-label="Group"]')[0]).select_by_value('fun'); fill('input[aria-label="Planned"]','60'); a.shot('newbucket'); ok(not a.wide(),'the form fits'); a.click('.sheet button.primary','Add',.9)
ok('$60 of 60' in row('Date nights'),'Date nights: '+row('Date nights'))
a.js("[...document.querySelectorAll('.money .mrow')].find(x=>x.innerText.includes('Dining Out')).scrollIntoView({block:'center'})"); a.click('.money .mrow','Dining Out',.7); ok('Cover it from' in a.txt('.msheet'),'over: cover it from'); a.click('.msheet .mchip','Groceries',.9); ok('$0' in row('Dining Out') and 'over' not in row('Dining Out'),'covered: '+row('Dining Out'))
if a.els('.msheet .sheet-x'): a.click('.msheet .sheet-x',wait=.5)
def say(t): (a.els('textarea.talk-in') or a.click('[aria-label="Talk to Perch"]',wait=.6)); e=a.els('textarea.talk-in')[0]; e.click(); e.send_keys(t); time.sleep(.2); a.click('[aria-label="Send"]',wait=1.3); return a.els('.tb.nest')[-1].text
r=say('move $20 from fuel to groceries'); ok('$20 moved from Fuel to Groceries' in r,'by voice: '+r)
a.go('/?open=week'); n=0
while a.txt('.flow h2')!='Money' and n<4: a.click('.flow-foot .btn.primary',wait=.8); n+=1
ok(a.txt('.flow h2')=='Money' and 'Spent' in a.txt('.flow'),'Sunday: '+flat('.flow .lede')); ok(not a.wide(),'the money page fits'); a.shot('week-money')
foot=a.js("return [...document.querySelectorAll('.flow-foot .btn')].map(e=>{const r=e.getBoundingClientRect();return [Math.round(r.left),Math.round(r.right),Math.round(r.height)]})"); ok(len(foot)==2 and foot[1][1]<=380 and foot[0][1]<=foot[1][0],f'Text Abby and Next, side by side {foot}')
ok(a.errs()==[],f'no errors {a.errs()}'); a.end(); print(f'--- {wkwalk.PASS} passed, {wkwalk.FAIL} failed')
