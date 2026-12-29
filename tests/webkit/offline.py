import sys,subprocess; sys.path.insert(0,__import__('os').path.dirname(__import__('os').path.abspath(__file__))); from wkwalk import *
import wkwalk
# No signal: open once with the offline cache on, stop the server, open again.
a=App(390,844,'dark','2026-12-15T19:05'); a.d.switch_to.default_content(); a.d.get(URL+'icons/favicon-64.png'); a.d.execute_script("localStorage.setItem('wk:sw','1')")
a.d.get(URL); time.sleep(6); st=a.d.execute_async_script("const cb=arguments[0];navigator.serviceWorker.getRegistration().then(r=>cb(r?(r.active?r.active.state:'none yet'):'no'))"); ok(st in('activated','activating'),f'Safari keeps the app for offline: {st}')
a.d.get(URL); time.sleep(2); ok(a.d.execute_script('return !!navigator.serviceWorker.controller'),'and runs from it')
subprocess.run(["pkill","-f","port 4185"]); time.sleep(1.5); r=subprocess.run(["curl","-s","-o","/dev/null","-w","%{http_code}",URL],capture_output=True,text=True).stdout; ok(r=="000","the server really is off: "+r)
a.d.get(URL); time.sleep(3); t=a.d.execute_script('return document.body.innerText'); ok('TUESDAY' in t.upper() and 'Close the day' in t,'the server is gone, Perch still opens: '+t[:40].replace(chr(10),' '))
a.click('[aria-label="Talk to Perch"]'); a.type('textarea.talk-in','buy salt tomorrow'); a.click('[aria-label="Send"]',wait=1); ok(any(x['title']=='Buy salt' for x in a.db('tasks')),'and takes a task with no signal')
a.end(); print(f'--- {wkwalk.PASS} passed, {wkwalk.FAIL} failed')
