#!/bin/bash
# Perch in Safari's own engine (Dec 26): the whole day, seven Apple screen sizes, leaving early, and no signal. Pictures land in /tmp/ws.
# Once: apt-get install -y webkit2gtk-driver xvfb && pip install --break-system-packages selenium pillow
set -e; cd "$(dirname "$0")/../.."; mkdir -p /tmp/ws; D=/tmp/wkdist
pkill -f 'MiniBrowser --automation' || true   # one left over from a crashed run slows everything
npx vite build --mode e2e --emptyOutDir --outDir $D > /tmp/wk-build.log 2>&1
python3 - <<'PY'
p='/tmp/wkdist/index.html'; s=open(p).read(); s=s.replace('<head>','<head><script>'+open('tests/webkit/prelude.js').read()+'</script>',1); open(p,'w').write(s)
PY
cp tests/webkit/frame.html $D/
pgrep Xvfb > /dev/null || (setsid nohup Xvfb :99 -screen 0 1600x1400x24 > /dev/null 2>&1 &)
(setsid nohup npx vite preview --outDir $D --port 4185 --strictPort > /dev/null 2>&1 &); sleep 4
for t in walk sizes money buckets leave offline; do echo "== $t"; python3 tests/webkit/$t.py; done   # offline stops the server itself
