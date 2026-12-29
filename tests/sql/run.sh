#!/bin/bash
# Every database step in the order he pasted them, with its tests (0010 twice: safe to paste again).
# Needs a Postgres 16 on port 5499 with its socket in /tmp:
#   initdb -D /tmp/pg/data -A trust && pg_ctl -D /tmp/pg/data -o "-p 5499 -k /tmp" -w start   (as the postgres user)
cd "$(dirname "$0")/../.."; mkdir -p /tmp/pg
P="psql -h /tmp -p 5499 -U postgres -q"; M=supabase/migrations; T=tests/sql
$P -c "drop database if exists t" 2>/dev/null; $P -c "create database t"
run() { if $P -d t -v ON_ERROR_STOP=1 -f $1 > /tmp/pg/o 2>/tmp/pg/e; then echo "ok $1"; else echo "FAIL $1"; grep -A2 ERROR /tmp/pg/e | head -4; fi; }
for f in $T/supabase-stub.sql $M/0001_phase0.sql $M/0002_phase4.sql $M/0003_reports.sql $M/0004_door_per_item.sql $M/0005_money.sql $M/0006_secretary.sql $M/0007_assistant.sql $M/0008_talk.sql \
  $T/phase4.test.sql $T/reports.test.sql $T/door-per-item.test.sql $T/money.test.sql $T/secretary.test.sql $T/assistant.test.sql $T/talk.test.sql \
  $M/0009_calendar.sql $T/calendar.test.sql $M/0010_live_calendar.sql $M/0010_live_calendar.sql $T/live-calendar.test.sql; do run $f; done
