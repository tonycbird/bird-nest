import sys, json, time, datetime, urllib.parse
sys.path.insert(0,__import__('os').path.dirname(__import__('os').path.abspath(__file__))); from wk import *
from selenium.webdriver.common.by import By
from PIL import Image
import io
PASS=FAIL=0
def ok(c,m):
    global PASS,FAIL
    if c: PASS+=1; print('✓',m)
    else: FAIL+=1; print('✗ FAIL',m)
    return c
DAY='2026-12-14'
def wx(day,code,hi,lo,snow=0,rain=0,at=0):
    return {'day':day,'hi':hi,'lo':lo,'code':code,'rain':rain,'snow':snow,'sunrise':'07:34','sunset':'15:57','hours':[{'h':h,'temp':hi,'code':code,'rain':rain,'snow':0} for h in range(24)],'tomorrow':None,'at':at}
class App:
    def __init__(s,w,h,theme='dark',now='2026-12-14T19:05',code=(73,30,22,1.2,80)):
        s.w,s.h=w,h; s.d=start(max(w,460),h); s.theme=theme; s.code=code; s.set(now)
    def set(s,now):
        s.now=int(datetime.datetime.fromisoformat(now).replace(tzinfo=__import__('zoneinfo').ZoneInfo('America/Los_Angeles')).timestamp()*1000); s.day=now[:10]
        s.d.switch_to.default_content(); s.d.get(URL+'icons/favicon-64.png')
        s.d.execute_script("localStorage.setItem('nest:theme-mode',arguments[0]);localStorage.setItem('wk:now',arguments[1]);localStorage.setItem('nest:wx',arguments[2])", s.theme, str(s.now), json.dumps(wx(s.day,*s.code,at=s.now)))
    def go(s,u='/',wait=1.6):
        s.d.switch_to.default_content(); s.d.get(URL+f'frame.html?w={s.w}&h={s.h}&u='+urllib.parse.quote(u,safe='')); s.d.switch_to.frame(s.d.find_element(By.ID,'f')); time.sleep(wait)
    def js(s,c,*a): return s.d.execute_script(c,*a)
    def els(s,sel): return s.d.find_elements(By.CSS_SELECTOR,sel)
    def txt(s,sel): return s.js("return [...document.querySelectorAll(arguments[0])].map(e=>e.innerText).join('\\n')",sel)
    def click(s,sel,text=None,wait=.6):
        t0=time.time()
        while time.time()-t0<5:
            e=[x for x in s.els(sel) if x.is_displayed() and (text is None or text in x.text)]
            if e:
                try: e[0].click(); time.sleep(wait); return True
                except Exception as ex: last=ex; time.sleep(.3)
            else: last='not found'; time.sleep(.2)
        raise Exception(f'click {sel} {text}: {last}')
    def type(s,sel,t,wait=.5): e=s.els(sel)[0]; e.click(); e.send_keys(t); time.sleep(wait)
    def errs(s): return s.js('return window.__wk')
    def wide(s): return s.js("const o=[];const W=document.documentElement.clientWidth;for(const e of document.querySelectorAll('body *')){const r=e.getBoundingClientRect();if(!r.width||!r.height)continue;if(e.closest('.mo-sky,svg,.side,[aria-hidden=true]'))continue;if(r.right>W+1.5||r.left<-1.5){let p=e.parentElement,ok=0;while(p){const c=getComputedStyle(p);if(/auto|scroll|hidden|clip/.test(c.overflowX)&&p!==document.body){ok=1;break}p=p.parentElement}if(!ok&&getComputedStyle(e).visibility!='hidden')o.push(e.className+':'+Math.round(r.left)+'-'+Math.round(r.right))}}return o.slice(0,5)")
    def shot(s,n):
        im=Image.open(io.BytesIO(s.d.get_screenshot_as_png())).convert('RGB'); k=im.width/ s.js('return parent.innerWidth'); im.crop((0,0,int(s.w*k),int(s.h*k))).save(f'/tmp/ws/wk-{n}.png')
    def db(s,store): return s.d.execute_async_script("const cb=arguments[1];const r=indexedDB.open('bird-nest');r.onsuccess=()=>{const q=r.result.transaction(arguments[0]).objectStore(arguments[0]).getAll();q.onsuccess=()=>{cb(q.result);r.result.close()}}",store) if False else s.d.execute_async_script("const st=arguments[0],cb=arguments[1];const r=indexedDB.open('bird-nest');r.onsuccess=()=>{const q=r.result.transaction(st).objectStore(st).getAll();q.onsuccess=()=>{cb(JSON.parse(JSON.stringify(q.result)));r.result.close()}}",store)
    def end(s): s.d.quit()
