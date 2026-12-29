import sys; sys.path.insert(0,__import__('os').path.dirname(__import__('os').path.abspath(__file__))); from wkwalk import *
import wkwalk
SIZES={'iPhone SE':(320,568),'iPhone 15':(393,852),'iPhone Pro Max':(430,932),'iPhone sideways':(844,390),'iPad':(820,1180),'iPad sideways':(1180,820),'Mac':(1440,900)}
SCR={'today':'/','morning':'/?open=morning','close':'/?open=shutdown','week':'/?open=week','prayers':'/?open=prayers','bills':'/?open=bills','talk':'/?open=talk','dump':'/?open=dump'}
only=sys.argv[1:] or list(SIZES)
for name in only:
  w,h=SIZES[name]
  for th in (['dark','light'] if name in('iPhone 15','Mac') else ['light' if 'iPad' in name else 'dark']):
    a=App(w,h,th,'2026-12-15T19:05'); bad=[]
    for n,u in SCR.items():
        a.go(u,1.3); x=a.wide(); e=a.errs(); 
        if x: bad.append(f'{n} wide {x}')
        if e: bad.append(f'{n} err {e}')
        f=a.js("const b=[...document.querySelectorAll('.flow-foot button,.talk .send,.talk-in,.talk-fab')].filter(e=>e.offsetWidth).map(e=>e.getBoundingClientRect());return b.filter(r=>r.bottom>innerHeight+1||r.top<0||r.right>innerWidth+1).length")
        if f: bad.append(f'{n}: {f} buttons out of view')
        t=a.js("return [...document.querySelectorAll('button,a,input,textarea')].filter(e=>e.offsetWidth&&!e.closest('[aria-hidden=true]')).map(e=>[(e.getAttribute('aria-label')||e.innerText||e.className||'').slice(0,30),Math.round(e.getBoundingClientRect().width),Math.round(e.getBoundingClientRect().height)]).filter(x=>x[1]<32||x[2]<28).slice(0,4)")
        if t and w<500: bad.append(f'{n} small taps {t}')
        a.shot(f'm-{name.replace(" ","")}-{th}-{n}')
    # menu → Settings, Head
    for lab in ('Settings','Head'):
        a.go('/',1.2); a.click('[aria-label="Open menu"]'); a.click('.side-nav button',lab,.9); x=a.wide(); e=a.errs(); a.shot(f'm-{name.replace(" ","")}-{th}-{lab}')
        if x: bad.append(f'{lab} wide {x}')
        if e: bad.append(f'{lab} err {e}')
    ok(not bad,f'{name} {w}×{h} {th}: 10 screens'+(': '+' ; '.join(bad) if bad else ' clean')); a.end()
print(f'--- {wkwalk.PASS} passed, {wkwalk.FAIL} failed')
