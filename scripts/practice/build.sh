#!/bin/bash
# The practice copy: scripts/practice/build.sh <out>. Publish everything in <out> as one page (index.html opens app.html inside itself).
set -e; here="$(cd "$(dirname "$0")" && pwd)"; out="${1:?where to}"; cd "$here/../.."
npx vite build --mode e2e --config scripts/practice/vite.config.ts --outDir "$out"
rm -f "$out"/a/*cyrillic* "$out"/a/*greek* "$out"/a/*vietnamese*; mkdir -p "$out/icons"; cp public/icons/icon-192.png "$out/icons/"; mv "$out/index.html" "$out/app.html"; cp "$here/index.html" "$out/index.html"
python3 - "$out/app.html" "$here/prelude.js" <<'PY'
import re, sys
p, pre = sys.argv[1], open(sys.argv[2]).read(); s = open(p).read()
s = re.sub(r'\s*<link rel="(?:manifest|icon|apple-touch-icon)"[^>]*>', '', s).replace('<head>', '<head><script>' + pre + '</script>', 1)
s = s.replace('<title>Perch</title>', '<title>Perch, practice copy</title>\n    <meta name="claude:search" content="The practice copy of the Perch day planner that the page Try the new Today opens inside itself.">', 1)
open(p, 'w').write(s)
PY
