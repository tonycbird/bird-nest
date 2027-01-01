"""A fake month with known answers (Jan 1, 2027: the money audit). Everything here is made up.

It invents a family's bank from Oct 1 to Feb 3, and works out the right answers for every morning from Dec 29 to Feb 3 by itself.
It shares no code with Perch. Where Perch has to work something out ("which bill did this payment pay?"), the answer here is known
because this file decided it: every payment says which bill, and which due day, it was for.

    python3 tests/fixtures/fake-month.py > tests/fixtures/fake-month.json
"""
import json
from calendar import monthrange
from datetime import date, timedelta
from decimal import Decimal as D

AT = "2026-10-01T00:00:00Z"
day = date.fromisoformat
iso = lambda d: d.isoformat()
plus = lambda s, n: iso(day(s) + timedelta(days=n))
SKIP = "_skip"                              # Perch's own word for "not spending"

# ---------------------------------------------------------------- the buckets (key, name, group)
BUCKETS = [("giving", "Giving", "giving"), ("rent", "Rent", "housing"), ("power", "Power", "housing"), ("net", "Internet", "housing"), ("water", "Water", "housing"),
           ("fuel", "Fuel", "transport"), ("car", "Car", "transport"), ("groceries", "Groceries", "food"), ("dining", "Dining Out", "food"),
           ("house", "Household", "personal"), ("cloth", "Clothing", "personal"), ("gifts", "Gifts", "personal"), ("phone", "Phone", "personal"),
           ("ins", "Insurance", "insurance"), ("med", "Medical", "insurance"), ("fun", "Fun", "fun"),
           ("loan", "Student Loan", "debtsave"), ("chase", "Chase Card", "debtsave"), ("ef", "Emergency Fund", "debtsave"), ("fees", "Bank Fees", "debtsave"), ("income", "Income", "income")]
KEEPS = {"gifts"}                          # what's left waits for next month
START = "2026-12"                          # the month he started fresh

# ---------------------------------------------------------------- the bills: id, name, amount, day, bucket, how often
BILLS = [("rent", "Rent", "1250.00", 1, "rent", "month"), ("power", "Power", "142.37", 6, "power", "month"), ("dental", "Dental plan", "60.00", 10, "med", "month"),
         ("carins", "Car insurance", "110.40", 12, "ins", "month"), ("net", "Internet", "65.00", 15, "net", "month"), ("life", "Life insurance", "35.25", 18, "ins", "month"),
         ("water", "Water", "88.10", 20, "water", "quarter:1"), ("chase", "Chase", "85.00", 28, "chase", "month"), ("phone", "Phone", "92.15", 29, "phone", "month"),
         ("tabs", "Car tabs", "76.50", 30, "car", "year:1"), ("loan", "Student loan", "250.00", 31, "loan", "month"), ("tithe", "Tithe", "200.00", "2027-01-10", "giving", "2weeks")]
PAY_ANCHOR, HIS, HERS = "2026-04-03", D("1600.00"), D("400.00")

PLAN = {"2026-12": dict(giving="400", rent="1250", power="142.37", net="65", water="0", fuel="160", car="0", groceries="700", dining="120", house="80", cloth="0", gifts="40", phone="92.15", ins="145.65", med="100", fun="50", loan="250", chase="85", ef="319.83"),
        "2027-01": dict(giving="400", rent="1250", power="142.37", net="65", water="88.10", fuel="160", car="76.50", groceries="750", dining="120", house="80", cloth="0", gifts="40", phone="92.15", ins="145.65", med="100", fun="50", loan="250", chase="85", ef="2105.23"),
        "2027-02": dict(giving="400", rent="1250", power="142.37", net="65", water="0", fuel="160", car="0", groceries="700", dining="120", house="80", cloth="60", gifts="40", phone="92.15", ins="145.65", med="100", fun="50", loan="250", chase="85", ef="259.83")}

# ---------------------------------------------------------------- the bank. One line per purchase:
# (date, amount, store, bucket, how it gets there, {more})   how: "rule" = by itself · "2027-01-05" = he sorts it that evening · None = never sorted
# more: pays=(bill, due day) · seen=the morning the bank first shows it · hint · pending · posts=(date, amount) · split={bucket: amount} · check=payday
T = []
def t(d, amount, store, cat, how="rule", **more): T.append(dict(date=d, amount=D(amount), store=store, cat=cat, how=how, **more))

for m in ("2026-10", "2026-11", "2026-12"):                                             # an ordinary three months
    for d, a in (("03", "118.40"), ("10", "96.12"), ("17", "131.05"), ("21", "88.88")): t(f"{m}-{d}", "-" + a, "WinCo Foods", "groceries")
    for d, a in (("05", "42.10"), ("19", "39.75")): t(f"{m}-{d}", "-" + a, "Maverik", "fuel")
    for d, a in (("08", "27.30"), ("15", "33.90")): t(f"{m}-{d}", "-" + a, "Red Robin", "dining")
    t(f"{m}-12", "-36.20", "Ace Hardware", "house")
t("2026-12-13", "-15.00", "Hallmark", "gifts")                                          # $40 planned, $15 spent: $25 waits for January

P = lambda d, a, store, cat, bill, due, how="rule", **more: t(d, "-" + a, store, cat, how, pays=(bill, due), **more)
P("2026-12-01", "1250.00", "Zelle Uncle Bob", "rent", "rent", "2026-12-01", "2026-12-02"); P("2026-12-07", "139.90", "Avista", "power", "power", "2026-12-06"); P("2026-12-10", "60.00", "Delta Dental", "med", "dental", "2026-12-10")
P("2026-12-11", "110.40", "State Farm", "ins", "carins", "2026-12-12"); P("2026-12-15", "65.00", "Ziply Fiber", "net", "net", "2026-12-15"); P("2026-12-18", "35.25", "Mutual Life", "ins", "life", "2026-12-18")
P("2026-12-13", "200.00", "Heart Giving", "giving", "tithe", "2026-12-13"); P("2026-12-27", "200.00", "Heart Giving", "giving", "tithe", "2026-12-27"); P("2026-12-28", "85.00", "Chase Epay", "chase", "chase", "2026-12-28")
P("2027-01-02", "92.15", "T-Mobile", "phone", "phone", "2026-12-29")                     # December's phone bill clears after New Year's
P("2027-01-04", "250.00", "Nelnet", "loan", "loan", "2026-12-31")                        # so does December's student loan
P("2026-12-31", "1250.00", "Zelle Uncle Bob", "rent", "rent", "2027-01-01", "2026-12-31", seen="2026-12-31")  # January's rent, a day early
P("2027-01-08", "156.90", "Avista", "power", "power", "2027-01-06")                      # two days late, and more than usual
P("2027-01-10", "200.00", "Heart Giving", "giving", "tithe", "2027-01-10")
P("2027-01-11", "35.25", "Mutual Life", "ins", "life", "2027-01-18")                     # the small insurance goes first, a week early
P("2027-01-12", "110.40", "State Farm", "ins", "carins", "2027-01-12")
P("2027-01-16", "65.00", "Ziply Fiber", "net", "net", "2027-01-15")                      # he says "paid" on the 14th; the bank shows it on the 17th
P("2027-01-19", "60.00", "Delta Dental", "med", "dental", "2027-01-10")                  # nine days late
P("2027-01-20", "88.10", "City of Hayden", "water", "water", "2027-01-20", "2027-01-22") # the bank has it on the 21st; he places it on the 22nd
P("2027-01-25", "200.00", "Heart Giving", "giving", "tithe", "2027-01-24")
P("2027-01-27", "85.00", "Chase Epay", "chase", "chase", "2027-01-28"); P("2027-01-29", "92.15", "T-Mobile", "phone", "phone", "2027-01-29")
P("2027-02-01", "250.00", "Nelnet", "loan", "loan", "2027-01-31"); P("2027-02-01", "1250.00", "Zelle Uncle Bob", "rent", "rent", "2027-02-01", "2027-02-01", seen="2027-02-01")
MARKS = [("net", "2027-01-15", "2027-01-14")]                                            # (bill, due day, the evening he says "paid"). Car tabs, due Jan 30, never gets paid.

# Payday is every other Friday from April 3. Christmas Day's check lands the day before; January 8's is $90 bigger; January 22's comes two days early.
EARLY = {"2026-12-25": "2026-12-24", "2027-01-22": "2027-01-20"}; BIGGER = {"2027-01-08": D("90.00")}
for n in range(13, 22):
    d = plus(PAY_ANCHOR, 14 * n); land = EARLY.get(d, d)
    for a in (HIS + BIGGER.get(d, 0), HERS): t(land, str(a), "Heart Payroll", "income", "rule", hint="INCOME_WAGES", seen=land, check=d)

t("2027-01-02", "-121.37", "WinCo Foods", "groceries"); t("2027-01-03", "-32.10", "Red Robin", "dining"); t("2027-01-04", "-41.11", "Maverik", "fuel")
t("2027-01-05", "-6.49", "Kootenai Clinic", "med"); t("2027-01-05", "31.20", "Ace Hardware", "house")             # a co-pay; a return of something from December
t("2027-01-06", "-84.02", "WinCo Foods", "groceries"); t("2027-01-09", "-300.00", "Transfer To Savings", SKIP, "2027-01-10")
t("2027-01-09", "-210.55", "Costco Whse", "groceries", "2027-01-10", split={"groceries": "150.55", "house": "45.00", "cloth": "15.00"}, pending=True, posts=("2027-01-11", "-210.55"))  # split while pending
t("2027-01-10", "-23.45", "Ace Hardware", "house"); t("2027-01-11", "-29.00", "Overdraft Fee", "fees")
t("2027-01-12", "-1.00", "Maverik", "fuel", pending=True, posts=("2027-01-14", "-46.27")); t("2027-01-13", "-97.18", "WinCo Foods", "groceries"); t("2027-01-13", "-25.00", "Kootenai Clinic", "med")
t("2027-01-14", "-45.00", "Red Robin", "dining"); t("2027-01-14", "22.50", "Venmo Tommy", "dining", "2027-01-15"); t("2027-01-15", "180.00", "Mobile Deposit", "income", "2027-01-16")
t("2027-01-16", "12.99", "WinCo Foods", "groceries"); t("2027-01-16", "-80.00", "Old Navy", "cloth", "2027-01-17"); t("2027-01-17", "-66.66", "WinCo Foods", "groceries")
t("2027-01-18", "-19.99", "Red Robin", "dining"); t("2027-01-18", "-19.99", "Red Robin", "dining")                  # twice, and both are real
t("2027-01-19", "-27.35", "River Market", None, None); t("2027-01-19", "100.00", "Transfer From Savings", SKIP, "2027-01-20")
t("2027-01-22", "-64.00", "Silver Cinema", "fun", "2027-01-23"); t("2027-01-23", "-133.33", "WinCo Foods", "groceries"); t("2027-01-24", "-52.40", "Hallmark", "gifts")
t("2027-01-25", "-38.90", "Maverik", "fuel", pending=True); t("2027-01-27", "-0.07", "WinCo Foods", "groceries"); t("2027-01-30", "-58.08", "WinCo Foods", "groceries")
t("2027-02-01", "-75.25", "WinCo Foods", "groceries"); t("2027-02-02", "-18.00", "Red Robin", "dining")

RULES = {"WinCo Foods": "groceries", "Maverik": "fuel", "Red Robin": "dining", "Ace Hardware": "house", "Hallmark": "gifts", "Avista": "power", "Delta Dental": "med", "State Farm": "ins", "Ziply Fiber": "net", "Mutual Life": "ins",
         "Heart Giving": "giving", "Chase Epay": "chase", "T-Mobile": "phone", "Nelnet": "loan", "Kootenai Clinic": "med", "Heart Payroll": "income"}   # the store rules he already has

# ---------------------------------------------------------------- ids, and the morning each one shows up
rows = []
for n, x in enumerate(sorted(T, key=lambda x: x["date"])):
    x["id"] = f"f{n:03d}"; x["seen"] = x.get("seen") or plus(x["date"], 1)               # the bank shows most things the next morning
    rows.append(x)
    if x.get("posts"):                                                                   # pending, then the real one under a new id
        d, a = x["posts"]; x["gone"] = plus(d, 1)
        rows.append({**x, "id": x["id"] + "p", "date": d, "amount": D(a), "pending": False, "posts": None, "gone": None, "seen": plus(d, 1), "was": x["id"]})
OPENING = D("2650.00") - sum((x["amount"] for x in rows if x["seen"] <= "2026-12-29" and not (x.get("gone") and x["gone"] <= "2026-12-29")), D(0))  # so the bank has $2,650.00 on Dec 29

# ---------------------------------------------------------------- the right answers, from plain definitions
last_of = lambda y, m: monthrange(y, m)[1]
def due_days(a, b):
    """Every day a bill is due from a to b: [(day, bill)]. The 29th to 31st fall on the month's last day when it's shorter."""
    out = []
    for bid, name, amount, d, cat, often in BILLS:
        if often == "2weeks":
            x = day(d) - timedelta(days=14 * 20)
            while iso(x) <= b:
                if iso(x) >= a: out.append((iso(x), bid))
                x += timedelta(days=14)
            continue
        y, m = int(a[:4]), int(a[5:7])
        while f"{y}-{m:02d}" <= b[:7]:
            ok = often == "month" or (often.startswith("year") and m == int(often.split(":")[1])) or (often.startswith("quarter") and (m - int(often.split(":")[1])) % 3 == 0)
            x = f"{y}-{m:02d}-{min(d, last_of(y, m)):02d}"
            if ok and a <= x <= b: out.append((x, bid))
            y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return sorted(out)
B = {b[0]: dict(name=b[1], amount=D(b[2]), cat=b[4]) for b in BILLS}
def paydays(a, b):
    x, out = day(PAY_ANCHOR), []
    while iso(x) <= b:
        if iso(x) >= a: out.append(iso(x))
        x += timedelta(days=14)
    return out

def answers(now):
    """What's true on the morning of `now`, from what the bank shows and what he has said by then."""
    see = [x for x in rows if x["seen"] <= now and not (x.get("gone") and x["gone"] <= now)]
    def place(x):                                                                         # the bucket(s) it's in by this morning
        if x["cat"] is None: return [(None, x["amount"])]
        if x["how"] != "rule" and not x["how"] < now: return [(None, x["amount"])]
        if x.get("split"): return [(c, -D(a)) for c, a in x["split"].items()]
        return [(x["cat"], x["amount"])]
    bank = OPENING + sum((x["amount"] for x in see), D(0))
    paid = {}                                                                             # (bill, due day) → "bank" · "looks" (in the bank, not placed yet) · "said"
    for x in see:
        if x.get("pays"): paid[x["pays"]] = "bank" if place(x)[0][0] else "looks"
    for bid, d, when in MARKS:
        if when < now and (bid, d) not in paid: paid[(bid, d)] = "said"
    out = dict(day=now, bank=bank)

    # the months: each bucket's plan, what came over, what went out, what's left
    def spent_in(month): 
        s = {}
        for x in see:
            if x["date"][:7] == month:
                for c, a in place(x):
                    if c and c not in (SKIP, "income"): s[c] = s.get(c, D(0)) - a
        return s
    def month_of(month):
        plan, s = {k: D(v) for k, v in PLAN[month].items()}, spent_in(month); prev = f"{int(month[:4]) - (month[5:] == '01')}-{(int(month[5:]) - 2) % 12 + 1:02d}"; carry = {}
        if month > START:
            before = month_of(prev)["buckets"]
            carry = {k: max(D(0), before[k]["left"]) for k in KEEPS if k in before}
        b = {}
        for k, name, group in BUCKETS:
            if k == "income": continue
            a = plan.get(k, D(0)) + carry.get(k, D(0)); b[k] = dict(planned=plan.get(k, D(0)), avail=a, spent=s.get(k, D(0)), left=a - s.get(k, D(0)))
        mine = [p for p in paydays(plus(month + "-01", -20), plus(month + "-28", 20)) if plus(p, 7)[:7] == month]
        checks = sum((sum((x["amount"] for x in see if x.get("check") == p), D(0)) or HIS + HERS) for p in mine)
        extra = sum((x["amount"] for x in see if x["date"][:7] == month and not x.get("check") and any(c == "income" for c, _ in place(x))), D(0))
        planned = sum(plan.values(), D(0)); forbill = {v["cat"] for v in B.values()}; groups = {k: g for k, _, g in BUCKETS}
        return dict(month=month, buckets=b, income=checks + extra, planned=planned, to_budget=checks + extra - planned, to_sort=sum(1 for x in see if x["date"][:7] == month and place(x)[0][0] is None),
                    left_to_spend=sum((v["left"] for k, v in b.items() if k not in forbill and groups[k] != "debtsave"), D(0)))
    out["month"] = month_of(now[:7])

    # the bills: every one from the fresh start to five weeks out
    out["bills"] = [dict(id=b, name=B[b]["name"], amount=B[b]["amount"], date=d, paid=paid.get((b, d))) for d, b in due_days(START + "-01", plus(now, 35))]
    open_ = [x for x in out["bills"] if not x["paid"]]

    # the stretch until the next payday. A check that lands early begins its stretch that day.
    landed = {x["check"] for x in see if x.get("check")}
    days = paydays("2026-11-01", "2027-04-01"); began = [p for p in days if p <= now or p in landed][-1]; nxt, after = days[days.index(began) + 1], days[days.index(began) + 2]
    coming = D(0) if began in landed or now > plus(began, 2) else HIS + HERS
    owed = sum((x["amount"] for x in open_ if x["date"] < nxt), D(0))                      # late ones too: they still have to be paid
    said = sum((x["amount"] for x in out["bills"] if x["paid"] == "said"), D(0))           # he says it's paid, and the bank hasn't taken it yet
    m = out["month"]; aside = D(0)
    for k in KEEPS:
        v = m["buckets"][k]; aside += max(D(0), min(v["avail"] - v["planned"], v["left"]))
    need = sum((x["amount"] for x in open_ if nxt <= x["date"] < after), D(0)); hold = max(D(0), need - (HIS + HERS))
    out.update(began=began, next=nxt, coming=coming, owed=owed + said, aside=aside, hold=hold, live=bank + coming - owed - said - aside - hold)

    # the two weeks ahead, bills and paychecks only (an ordinary day's spending is a guess, so it's checked apart)
    bal, walk = bank + coming, []
    for n in range(0, 15):
        d = plus(now, n)
        if d == nxt: bal += HIS + HERS
        bal -= sum((x["amount"] for x in open_ if (x["date"] == d or (n == 0 and x["date"] < now))), D(0)) + (said if n == 0 else D(0))
        if d >= after: break
        walk.append((d, bal))
    out["walk"] = walk
    out["due_today"] = sorted(x["name"] for x in open_ if x["date"] == now)
    out["late"] = sorted(f'{x["name"]} {x["date"]}' for x in open_ if x["date"] < now)
    return out

MORNINGS = [plus("2026-12-29", n) for n in range(0, 37)]                                   # Dec 29 to Feb 3
ALL = {d: answers(d) for d in MORNINGS}
# The alerts: noon two days before, and 8 the morning it's due, for a bill that isn't paid as far as anyone could know by then.
def alerts():
    out = []
    for d, bid in due_days("2026-12-29", "2027-02-03"):
        for kind, when, at in (("pre", plus(d, -2), "12:00"), ("day", d, "08:00")):
            if MORNINGS[0] <= when <= MORNINGS[-1]:
                x = next(b for b in ALL[when]["bills"] if b["id"] == bid and b["date"] == d)
                if not x["paid"]: out.append(f"{when} {at} {bid} {d} {kind}")
    return sorted(out)

def plain(x):
    if isinstance(x, D): return float(x)
    if isinstance(x, dict): return {str(k): plain(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)): return [plain(v) for v in x]
    return x
env = lambda k, n, g, i: dict(id="env:" + k, kind="envelope", key=k, name=n, group=g, order=i, archived=False, rollover=k in KEEPS, keywords=[], target=None, priority="", updated_at=AT)
def bill(b):
    bid, name, amount, d, cat, often = b; two = often == "2weeks"; kind, _, m = often.partition(":")
    return dict(id="bill:" + bid, kind="bill", type="expense", name=name, amount=float(amount), dueDay=0 if two else d, cadence={"2weeks": "biweekly", "year": "yearly", "quarter": "quarterly"}.get(kind, "monthly"), dueMonth=int(m) if m else None, anchorDate=d if two else "", categoryId=cat, variesBy=0, updated_at=AT)
pay = lambda i, n, a: dict(id="bill:" + i, kind="bill", type="income", name=n, amount=float(a), dueDay=0, cadence="biweekly", dueMonth=None, anchorDate=PAY_ANCHOR, categoryId="", variesBy=0, updated_at=AT)
print(json.dumps(plain(dict(
    budget=[env(k, n, g, i) for i, (k, n, g) in enumerate(BUCKETS)] + [bill(b) for b in BILLS] + [pay("hispay", "His pay", HIS), pay("herpay", "Her pay", HERS)]
        + [dict(id="plan:" + m, kind="plan", month=m, amounts={k: float(v) for k, v in p.items()}, carry={}, mine={}, updated_at=AT) for m, p in PLAN.items()]
        + [dict(id="prefs", kind="prefs", groups=[], start=START, setup_v=2, updated_at=AT)],
    opening=OPENING, txns=[dict(id=x["id"], date=x["date"], amount=x["amount"], store=x["store"], hint=x.get("hint", ""), pending=bool(x.get("pending")), was=x.get("was"), seen=x["seen"], gone=x.get("gone"),
        cat=x["cat"], how=x["how"], split=x.get("split") and [dict(cat=c, amount=float(a)) for c, a in x["split"].items()]) for x in rows],
    rules=RULES, marks=[dict(bill=b, due=d, said=w) for b, d, w in MARKS], answers=ALL, alerts=alerts())), indent=None, separators=(",", ":")))
