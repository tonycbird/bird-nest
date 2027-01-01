#!/bin/bash
# Every screen test. Build and serve first:
#   npx vite build --mode e2e --emptyOutDir --outDir /tmp/e2edist;  npx vite build --emptyOutDir --outDir /tmp/pdist
#   VITE_SUPABASE_URL=https://fake.supabase.co VITE_SUPABASE_ANON_KEY=x VITE_CLOUD=on npx vite build --emptyOutDir --outDir /tmp/cdist
#   npx vite preview --outDir /tmp/e2edist --port 4181 &  (pdist on 4180, cdist on 4183);  node tests/e2e/make-seed.mjs /tmp/seed.json
cd "$(dirname "$0")/../.."
run() { local port=$1 f=$2; shift 2; out=$(env "$@" URL=http://localhost:$port/ timeout 900 node tests/e2e/$f 2>&1); rc=$?; n=$(echo "$out" | grep -c "^✓"); if [ $rc -eq 0 ]; then echo "PASS $f ($n)"; else echo "FAIL $f ($n)"; echo "$out" | grep -v "^✓" | tail -6; fi; }
for f in openhand.e2e.cjs coach.e2e.cjs dump-day.e2e.cjs dump-keep.e2e.cjs dump-spoken.e2e.cjs fit-around.e2e.cjs focus.e2e.cjs answers.e2e.cjs talk.e2e.cjs dayrun.e2e.cjs morning.e2e.cjs; do run 4181 $f X=1; done
run 4181 keyboard.e2e.cjs SEED=/tmp/seed.json
run 4181 prayers.e2e.cjs X=1
run 4181 side.e2e.cjs SEED=/tmp/seed.json
run 4181 prayers-move.e2e.cjs X=1
run 4181 closeday.e2e.cjs X=1
run 4181 dump-talk.e2e.cjs X=1
run 4181 dump-has.e2e.cjs X=1
run 4181 dateday.e2e.cjs X=1
for f in pickers.e2e.cjs dump-voice.e2e.cjs headsup.e2e.cjs guard.e2e.cjs debt.e2e.cjs jobmoney.e2e.cjs remember.e2e.cjs lists.e2e.cjs study.e2e.cjs dates.e2e.cjs joy.e2e.cjs snaps.e2e.cjs jobs.e2e.cjs; do run 4181 $f X=1; done
run 4181 buckets.e2e.cjs X=1
run 4181 week-money.e2e.cjs X=1
run 4181 feet.e2e.cjs X=1
run 4181 flow.e2e.cjs X=1
run 4181 sky.e2e.cjs THEME=dark
run 4181 sky.e2e.cjs THEME=light
for f in buzz.e2e.cjs money.e2e.cjs money-nest.e2e.cjs money-day.e2e.cjs testing.e2e.cjs phase3-offline.e2e.cjs bills.e2e.cjs; do run 4180 $f X=1; done
run 4180 talk-do.e2e.cjs X=1
run 4180 talk-do.e2e.cjs W=1440 H=900
run 4180 talk-do.e2e.cjs W=412 H=915
run 4180 phase2-bulk.e2e.cjs SEED=/tmp/seed.json
run 4180 phase2.e2e.cjs SEED=/tmp/seed.json
run 4180 phase3.e2e.cjs LEGACY=legacy/fitness.html
for f in phase4.e2e.cjs bank.e2e.cjs sheet.e2e.cjs dump-ai.e2e.cjs calendar.e2e.cjs voice.e2e.cjs; do run 4183 $f X=1; done
run 4183 twoway.e2e.cjs X=1
run 4181 devices.e2e.cjs X=1
# The money audit (Jan 1, 2027). The fake month needs its mornings saved first; living it by tapping takes about four minutes.
run 4180 money-audit.e2e.cjs W=390
run 4180 money-audit.e2e.cjs W=320
SNAPS=/tmp/snaps.json npx vitest run tests/fake-month.test.ts > /dev/null 2>&1
run 4180 fake-month.e2e.cjs SNAPS=/tmp/snaps.json
run 4183 live-month.e2e.cjs X=1
echo ALLDONE
