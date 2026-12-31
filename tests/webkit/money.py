"""Money in the day (Dec 27) in Safari's engine: the fresh start, Today's number, Close the day, payday morning. Made-up numbers."""
import sys; sys.path.insert(0,__import__('os').path.dirname(__import__('os').path.abspath(__file__))); from wkwalk import *
import wkwalk
AT='2026-12-01T00:00:00Z'; T='2027-01-07T20:00'
E=[('giving','Church Tithe'),('housing','Rent'),('housing','Electric'),('transport','Fuel'),('food','Groceries'),('food','Dining Out'),('personal','Household Supplies'),('debtsave','Emergency Fund'),('income','Income')]; key=lambda n:n.lower().replace(' ','-')
budget=[{'id':'env:'+key(n),'kind':'envelope','key':key(n),'name':n,'group':g,'order':i,'archived':False,'updated_at':AT} for i,(g,n) in enumerate(E)]
def bill(n,amt,day,cat='',**o): budget.append({'id':'bill:'+key(n),'kind':'bill','type':'expense','name':n,'amount':amt,'dueDay':day,'cadence':'','dueMonth':None,'anchorDate':'','categoryId':cat,'variesBy':0,'updated_at':AT,**o})
bill('Rent',1700,2,'rent'); bill('Electric',90,12,'electric'); bill('Pay',1976.52,0,type='income',cadence='biweekly',anchorDate='2026-04-03'); budget.append({'id':'label:winco','kind':'label','key':'winco','categoryId':'groceries','updated_at':AT}); budget.append({'id':'prefs','kind':'prefs','groups':[],'updated_at':AT})
tx=[]
def t(date,amt,m,**o): tx.append({'id':'t%d'%len(tx),'item_id':'i','account_id':'j','date':date,'month':date[:7],'amount':amt,'name':m,'merchant':m,'pending':False,'hint':'','updated_at':AT,**o})
for m in ('2026-10','2026-11','2026-12'): t(m+'-05',-210,'WinCo'); t(m+'-19',-190,'WinCo')
t('2026-12-25',1976.52,'Payroll',hint='INCOME_WAGES'); t('2027-01-02',-1700,'Landlord'); t('2027-01-07',-88.4,'WinCo'); t('2027-01-07',-24.6,'Hudsons Hamburgers')
PUT="const [rows,cb]=[arguments[0],arguments[1]];const r=indexedDB.open('bird-nest');r.onsuccess=()=>{const T=Object.keys(rows),x=r.result.transaction(T,'readwrite');for(const k of T)for(const v of rows[k])x.objectStore(k).put(v);x.oncomplete=()=>{r.result.close();cb(1)}}"
def bank(bal,ms): return {'key':'status','updated_at':AT,'data':{'ok':True,'items':[{'item_id':'i','last_sync':ms,'status':'ok','inst_name':'Bank'}],'accounts':[{'account_id':'j','item_id':'i','name':'Joint Checking','mask':'','type':'depository','subtype':'checking','current':bal,'available':bal,'updated':ms}]}}
a=App(390,844,'dark',T); a.go(); a.d.execute_async_script(PUT,{'budget':budget,'txns':tx,'bank':[bank(260,a.now)]}); a.js("localStorage.setItem('nest:focus',JSON.stringify({money:true}))"); a.go('/?open=money')
ok('Start January fresh' in a.txt('h1'),'the fresh start'); ok('3 paychecks' in a.txt('.sf-card') and not a.wide(),'three paychecks, and it fits'); a.shot('fresh'); a.click('.sf-go',wait=1.2); ok('$0' in a.txt('.mleft'),'every dollar has a job')
a.go(); ok(a.txt('.tmoney b')=='$260 till tomorrow','Today: '+a.txt('.tmoney b')); ok(not a.wide(),'fits'); a.shot('money-today')
a.go('/?open=shutdown'); a.click('.flow-foot button','Begin',.6); ok(a.txt('.flow .lede')=='2 to place. One tap each.','tonight: '+a.txt('.flow .lede')); ok('Hudsons' in a.txt('.msort'),'the burger first'); a.shot('money-tonight')
a.click('.mt-card .mchip','Dining Out',.9); ok('looks like a bill' in a.txt('.msort') and a.txt('.mt-card .mchip.on')=='Rent','rent is known by its amount'); a.click('.mt-card .mchip.on',wait=.9); ok(a.txt('.flow .lede')=='All placed.' and not a.wide(),'all placed')
a.set('2027-01-08T04:35'); a.go(); a.d.execute_async_script(PUT,{'bank':[bank(140,a.now)]}); a.go('/?open=morning'); [a.click('.flow-foot button',b) for b in ('Begin','Next','Next','Nothing more')]
ok('Payday' in a.txt('.pd') and 'on its way' in a.txt('.pd') and '$144' in a.txt('.pd-big'),'payday morning: '+a.txt('.pd-big')); ok(not a.wide(),'fits'); a.shot('payday'); ok(a.errs()==[],f'no errors {a.errs()}')
a.end(); print(f'--- {wkwalk.PASS} passed, {wkwalk.FAIL} failed')
