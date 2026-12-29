"""Leave Perch the moment it opens, come back, and it can still save (Dec 26: a page Safari kept asleep used to hold the storage locked)."""
import sys; sys.path.insert(0,__import__('os').path.dirname(__import__('os').path.abspath(__file__))); from wkwalk import *
import wkwalk
SAVE="const cb=arguments[0];let done=0;setTimeout(()=>{if(!done)cb('stuck')},5000);const r=indexedDB.open('bird-nest');r.onsuccess=()=>{const t=r.result.transaction('settings','readwrite');t.objectStore('settings').put({key:'zz-test',value:1,updated_at:'x'});t.oncomplete=()=>{done=1;r.result.close();cb('saved')}}"
a=App(390,844,'dark','2026-12-14T19:05'); a.go(); got=[]
for i in range(12):
    a.set(f'2026-12-{15+i%7}T09:00'); a.go(wait=[.1,.2,.3,.5][i%4]); a.d.switch_to.default_content(); a.d.get(URL+'icons/favicon-64.png'); a.go(wait=2); got.append(a.d.execute_async_script(SAVE))
    if got[-1]!='saved': break
ok(got==['saved']*12,f'left early 12 times, and it still saves: {got[-1]} after {len(got)}'); a.end(); print(f'--- {wkwalk.PASS} passed, {wkwalk.FAIL} failed')
