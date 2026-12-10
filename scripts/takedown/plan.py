import json, math, collections, datetime as dt, sys, re, os
L = json.load(open(sys.argv[1]))           # takedown jobs
Q = json.load(open(sys.argv[2])) if len(sys.argv) > 2 else {}   # clientId -> quirk row
HOA = json.load(open(sys.argv[3])) if len(sys.argv) > 3 else {} # zip -> {"name","by"}
# Standing yearly rules for one customer, by name (Clark): {"name": {"by": "MM-DD", "why": "..."}}. In rules.json beside this file.
# Area rules: {"areas": {"Sacramento Land Park and Curtis Park": {"from": "MM-DD", "why": "..."}}}: no takedowns there before that day.
_R = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'rules.json'))) if os.path.exists(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'rules.json')) else {}
RULES = _R.get('customers', {}); AREA_RULES = _R.get('areas', {})
import os
START = dt.date.fromisoformat(os.environ['START'])  # the first takedown day, the TAKEDOWN_FROM setting
import os
CREWS = 1; DAYMIN = int(os.environ.get("DAYMIN", "480")); STARTMIN = 7*60;
# ONSITE=1: the day is timed at the houses, not shop to shop (Clark, 2026-12-10): the first removal starts at 7am, the last one
# finishes by ENDMIN (4pm), and there is a LUNCH minute break once it is past LUNCHAT. DAYMIN is then the minutes from the first
# house to the end of the last one, lunch included. The drives out and back sit outside it.
ONSITE = bool(os.environ.get("ONSITE")); LUNCH = int(os.environ.get("LUNCH", "60")); LUNCHAT = int(os.environ.get("LUNCHAT", str(11*60+30)))
MAXKM = 20; SPEED = 40; ROAD = 1.3
EAST_SAC = (38.5700, -121.4530)  # East Sacramento (McKinley Park)
SHOP = (38.59792, -121.26121)  # 11440 Sunrise Gold Cir, Rancho Cordova
def km(a, b):
    r = math.pi/180; dlat = (b[0]-a[0])*r; dlng = (b[1]-a[1])*r
    h = math.sin(dlat/2)**2 + math.cos(a[0]*r)*math.cos(b[0]*r)*math.sin(dlng/2)**2
    return 12742*math.asin(math.sqrt(h))
drive = lambda k: round(k*ROAD/SPEED*60)
def retime(day):
    route = list(day['stops']); route.sort(key=lambda s: km(SHOP, s['pos'])); order = [route.pop(0)]
    while route:
        route.sort(key=lambda s: km(order[-1]['pos'], s['pos'])); order.append(route.pop(0))
    t = STARTMIN; dr = 0; prev = SHOP
    if ONSITE: t -= drive(km(SHOP, order[0]['pos']))
    ate = not ONSITE
    for s in order:
        s['drive'] = drive(km(prev, s['pos'])); t += s['drive']; dr += s['drive']
        s['lunch'] = False
        if not ate and t >= LUNCHAT and s is not order[0]: t += LUNCH; ate = True; s['lunch'] = True
        s['start'] = t; t += s['min']; prev = s['pos']
    back = drive(km(prev, SHOP))
    # In ONSITE mode "home" is when the last removal ends (the limit Clark set); the shop return is after that.
    day.update(stops=order, work=sum(s['min'] for s in order), drive=dr + back, out=order[0]['drive'], back=back, home=t if ONSITE else t + back, backAt=t + back)
def est(j):
    if j.get('lastRemovalMin'): return max(15, j['lastRemovalMin']), 'last year\'s takedown took %d min' % j['lastRemovalMin']
    m = j['installMin'] or 0
    b = 20 if m < 60 else 30 if m < 120 else 45 if m < 180 else 60 if m < 300 else 120
    return b, ('install took %d min, so about %d min' % (m, b)) if m else 'no install time, so 30 min'
# One stop per property.
stops = {}
for j in L:
    k = j['propertyId']
    m, why = est(j)
    s = stops.get(k)
    if s: s['min'] += m; s['why'] += '; plus job #%s' % j['jobNumber']; s['jobs'].append(j['jobNumber']); continue
    stops[k] = dict(j, min=m, why=why, jobs=[j['jobNumber']], pos=(j['lat'], j['lng']))
S = list(stops.values())
DAYN = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun']
for s in S:
    q = Q.get(s['clientId'], {}).get('quirks', [])
    s['quirks'] = q
    import re
    hoa = [x for x in q if x['kind'] == 'hoa' and not re.search(r'no hoa|no restriction', x['text'], re.I)]
    dl = [x for x in q if x['kind'] == 'deadline' and re.search(r'take ?down|remov|come down|first on|down as soon', x['text'], re.I)]
    zipH = HOA.get(s['zip'])
    s['tier'] = 0 if (hoa or dl) else 1 if zipH else 2
    s['by'] = min([x['by'] for x in hoa + dl if (x.get('by') or '') >= START.isoformat()[:4] + '-01-01'] or [zipH['by'] if zipH and zipH.get('by') else None] or [None], key=lambda x: x or '9999')
    s['first'] = bool(hoa or dl)
    qd = [x for x in q if not (re.search(r'install', x['text'], re.I) and not re.search(r'take ?down|remov', x['text'], re.I))]  # a day that suited the install is not a rule for the takedown
    s['days'] = set(d for x in qd for d in (x.get('days') or []))
    s['avoid'] = set(d for x in qd for d in (x.get('avoid') or []))
    s['hoaName'] = zipH['name'] if zipH else None
    for nm, r in RULES.items():
        if nm.lower() in s['client'].lower() and r.get('by'):
            yb = '%d-%s' % (START.year, r['by'])
            s['tier'] = 0; s['first'] = True; s['rule'] = True; s['by'] = min(s['by'] or '9999', yb)
            s['quirks'] = s['quirks'] + [{'kind': 'deadline', 'text': 'Every year: down by %s (%s)' % (dt.date.fromisoformat(yb).strftime('%b %-d'), r.get('why', 'Clark')), 'by': yb}]
    s['fromEast'] = km(EAST_SAC, s['pos'])
# A day a customer was promised for some other visit (a repair, say) is not a takedown rule: drop it with IGNORE.
IGN = [x.strip().lower() for x in os.environ.get('IGNORE', '').split(',') if x.strip()]
for s in S:
    if any(n in s['client'].lower() for n in IGN): s['days'] = set(); s['avoid'] = set()
# Days the crew does not work, e.g. OFFDAYS=Sun (Clark, 2026-12-10: Monday to Saturday, Sundays off).
OFF = set(x.strip()[:3].title() for x in os.environ.get('OFFDAYS', '').split(',') if x.strip())
def ok_day(s, d):
    n = DAYN[d.weekday()]
    if s.get('notBefore') and d.isoformat() < s['notBefore']: return False
    return n not in OFF and (not s['days'] or n in s['days']) and n not in s['avoid']
# AREAS=1 (Clark, 2026-12-10): finish an area and never go back to it. "You cannot do Serrano today, Roseville tomorrow and
# back to Serrano on Thursday." The homes are grouped into areas, the areas are put in one order (searched so every deadline is
# met with the least driving), and the days are cut from that order, so the crew only ever moves on to the next area.
AREAS = bool(os.environ.get("AREAS"))
CUT_ = os.environ.get("CUT"); ENDMIN_ = int(os.environ.get("ENDMIN", "960"))
def workdays(n=80):
    d = START; out = []
    while len(out) < n:
        if DAYN[d.weekday()] not in OFF: out.append(d)
        d += dt.timedelta(days=1)
    return out
# Sacramento is several areas to the crew, not one: by zip code.
SAC = {'Natomas': '95833 95834 95835 95836 95837', 'East Sac and Midtown': '95811 95814 95816 95819', 'Land Park and Curtis Park': '95817 95818 95820 95822',
       'Arden and College Greens': '95815 95821 95825 95826 95827 95864', 'Pocket and South Sacramento': '95823 95824 95828 95829 95831 95832'}
def area_of(s):
    # An area drawn as a box (Serrano inside El Dorado Hills): {"box": [lat_min, lat_max, lng_min, lng_max]}.
    for nm, r in AREA_RULES.items():
        b = r.get('box')
        if b and b[0] <= s['pos'][0] <= b[1] and b[2] <= s['pos'][1] <= b[3]: return r.get('group') or nm
    if s.get('group'): return s['group']
    if s['city'] == 'Sacramento':
        for k, z in SAC.items():
            if (s['zip'] or '')[:5] in z.split(): return 'Sacramento ' + k
    return s['city']
for s in S:
    box = next((r_ for r_ in AREA_RULES.values() if r_.get('box') and r_['box'][0] <= s['pos'][0] <= r_['box'][1] and r_['box'][2] <= s['pos'][1] <= r_['box'][3]), None)
    if box: s['lead'] = True  # a box area goes first inside its group (Serrano, then the rest of El Dorado Hills and Folsom)
    r = box or AREA_RULES.get(area_of(s)) or AREA_RULES.get(s['city'])
    if r and r.get('from'): s['notBefore'] = '%d-%s' % (START.year, r['from'])
    if r and r.get('by'): s['by'] = min(s['by'] or '9999', '%d-%s' % (START.year, r['by']))
    if r and r.get('early'): s['early'] = float(r['early'])
    if r and r.get('group'): s['group'] = r['group']
def make_areas(S, big=480, small=int(os.environ.get('SMALL', '150'))):
    # An area is a city, split by zip code when the city is big (Sacramento), with tiny ones joined to the nearest area.
    g = collections.defaultdict(list)
    for s in S: g[area_of(s)].append(s)
    areas = []
    for c, xs in g.items():
        if os.environ.get('SPLIT') and sum(x['min'] for x in xs) > big * 1.5 and len({x['zip'] for x in xs}) > 1:
            z = collections.defaultdict(list)
            for x in xs: z[x['zip']].append(x)
            areas += [{'name': '%s %s' % (c, k), 'stops': v} for k, v in z.items()]
        else: areas.append({'name': c, 'stops': xs})
    cen = lambda a: (sum(x['pos'][0] for x in a['stops']) / len(a['stops']), sum(x['pos'][1] for x in a['stops']) / len(a['stops']))
    changed = True
    while changed:
        changed = False
        for a in sorted(areas, key=lambda a: sum(x['min'] for x in a['stops'])):
            if sum(x['min'] for x in a['stops']) >= small or len(areas) < 2 or any(x.get('rule') or x.get('notBefore') for x in a['stops']): continue
            o = min((b for b in areas if b is not a and not any(x.get('notBefore') for x in b['stops'])), key=lambda b: km(cen(a), cen(b)))
            if km(cen(a), cen(o)) > float(os.environ.get('JOINKM', '18')): continue
            o['stops'] += a['stops']; o['name'] = o['name'] if sum(x['min'] for x in o['stops']) else a['name']; areas.remove(a); changed = True; break
    for a in areas: a['c'] = cen(a); a['min'] = sum(x['min'] for x in a['stops']); a['by'] = min([x['by'] for x in a['stops'] if x['by']] or [None], key=lambda v: v or '9999'); a['first'] = any(x['tier'] == 0 for x in a['stops'])
    return areas
def chain(order):
    # The homes in visiting order: inside each area, nearest next from where the last area ended.
    out = []; prev = SHOP
    for a in order:
        rest = list(a['stops'])
        while rest:
            lead = [x for x in rest if x.get('lead')]
            n = min(lead or rest, key=lambda x: km(prev, x['pos'])); rest.remove(n); out.append((a, n)); prev = n['pos']
    return out
def cut_days(order):
    seq = chain(order); WD = workdays(); days = []; i = 0; wait = []
    while (seq or wait) and i < len(WD):
        d = WD[i]; day = {'date': d.isoformat(), 'crew': 1, 'stops': []}
        # A home that could not be done on its day (a day it asked to avoid) goes on the next day that suits it.
        for w in list(wait):
            if ok_day(w[1], d):
                trial = {'stops': day['stops'] + [w[1]]}; retime(trial)
                if trial['home'] <= ENDMIN_ or not day['stops']: day['stops'].append(w[1]); wait.remove(w)
        while seq:
            a, s = seq[0]
            if not ok_day(s, d): wait.append(seq.pop(0)); continue
            trial = {'stops': day['stops'] + [s]}; retime(trial)
            if day['stops'] and trial['home'] > ENDMIN_:
                # The next home does not fit: a smaller one from the same area (or the next) that does fit fills the day, so a
                # long job does not end the day at noon. The long one then starts the next day.
                cur_areas = {a['name']} | ({seq[0][0]['name']} if seq else set())
                fill = None
                for k, (a2, s2) in enumerate(seq[1:40], 1):
                    if a2['name'] not in cur_areas and a2['name'] != (seq[k - 1][0]['name'] if k else ''): break
                    if not ok_day(s2, d): continue
                    t2 = {'stops': day['stops'] + [s2]}; retime(t2)
                    if t2['home'] <= ENDMIN_: fill = k; break
                if fill is None: break
                day['stops'].append(seq.pop(fill)[1]); continue
            day['stops'].append(s); seq.pop(0)
        if day['stops']: retime(day); days.append(day)
        i += 1
    return days
def score(days, n_total):
    late = sum(1 for d in days for s in d['stops'] if s['by'] and d['date'] > s['by'])
    # Customers who asked to be first: how far into the schedule they land.
    firsts = sum(i for i, d in enumerate(days) for s in d['stops'] if s['tier'] == 0 and not s['by'])
    # Areas Clark wants done as early as possible.
    early = sum(i * s['early'] for i, d in enumerate(days) for s in d['stops'] if s.get('early'))
    over = sum(1 for d in days if CUT_ and d['date'] > CUT_)
    placed = sum(len(d['stops']) for d in days)
    # An area spread over days that are not next to each other.
    seen = collections.defaultdict(list)
    for i, d in enumerate(days):
        for s in d['stops']: seen[s['_area']].append(i); seen['city:' + area_of(s)].append(i)
    gaps = sum(1 for v in seen.values() for a, b in zip(sorted(set(v)), sorted(set(v))[1:]) if b - a > 1)
    # Jumping across the region from one day to the next (Placer one day, Elk Grove the next, Placer again).
    cen = [(sum(x['pos'][0] for x in d['stops']) / len(d['stops']), sum(x['pos'][1] for x in d['stops']) / len(d['stops'])) for d in days]
    jump = sum(km(a, b) for a, b in zip(cen, cen[1:]))
    return (n_total - placed) * 1e7 + late * 1e6 + gaps * 1e5 + over * 2e4 + len(days) * 3000 + sum(d['drive'] for d in days) * 10 + jump * float(os.environ.get('JUMPW', '60')) + firsts * 3 + early * float(os.environ.get('EARLYW', '400'))
def area_plan():
    areas = make_areas(S)
    for a in areas:
        for x in a['stops']: x['_area'] = a['name']
    import random
    rnd = random.Random(int(os.environ.get("SEED", "7")))
    # Start: deadline areas first (earliest first), each then nearest to the last.
    def greedy():
        rest = list(areas); order = []; prev = SHOP
        while rest:
            urgent = [a for a in rest if a['by']]
            pool_ = urgent or rest
            n = min(pool_, key=lambda a: ((a['by'] or '9999') if urgent and min(x['by'] for x in urgent) < '%d-01-09' % START.year and a['by'] == min(x['by'] for x in urgent) else 'z', km(prev, a['c'])))
            rest.remove(n); order.append(n); prev = n['c']
        return order
    best = greedy(); bd = cut_days(best); bs = score(bd, len(S))
    cur, cs = list(best), bs
    T = 2e5; iters = int(os.environ.get("ITERS", "3000"))
    for it in range(iters):
        o = list(cur); i, j = sorted(rnd.sample(range(len(o)), 2))
        m = rnd.random()
        if m < 0.4: o[i], o[j] = o[j], o[i]
        elif m < 0.8: o[i:j + 1] = reversed(o[i:j + 1])
        else: a = o.pop(i); o.insert(j, a)
        d_ = cut_days(o); sc = score(d_, len(S))
        if sc < cs or rnd.random() < math.exp(-(sc - cs) / max(T, 1)):
            cur, cs = o, sc
            if sc < bs: best, bs, bd = o, sc, d_
        T *= 0.998
    print('area order:', ' > '.join('%s(%d)' % (a['name'], a['min']) for a in best))
    return bd
def prio(s): return (s['tier'], s['by'] or '9999', s['fromEast'] if s['tier'] == 2 else 0)
pool = sorted(S, key=prio)
days = []
d = START
if AREAS:
    days = area_plan(); placedIds = {id(x) for dd in days for x in dd['stops']}; pool = [x for x in pool if id(x) not in placedIds]
while pool and len(days) < 200 and not AREAS:
    for crew in range(1, CREWS+1):
        if not pool: break
        seed = next((s for s in pool if ok_day(s, d)), None)
        if not seed: continue
        pool.remove(seed)
        route = [seed]; ret = drive(km(seed['pos'], SHOP)); used = seed['min'] + (LUNCH if ONSITE else 2*ret)
        while True:
            best = None; bk = 1e9
            for s in pool:
                if not ok_day(s, d): continue
                k = min(km(r['pos'], s['pos']) for r in route)
                # priority stops may pull in anything close; a normal day stays in its own area
                if k < bk and k <= MAXKM and used + s['min'] + drive(k) <= DAYMIN: best, bk = s, k
            if not best: break
            pool.remove(best); route.append(best); used += best['min'] + drive(bk)
        day = {'date': d.isoformat(), 'crew': crew, 'stops': route}; retime(day); days.append(day)
    d += dt.timedelta(days=1)
# A far single stop or two takes a crew's day for almost nothing: fold it into the nearest day with room (up to 45 min over).
changed=not AREAS
while changed:
    changed=False
    for day in days:
        if len(day['stops'])>2 or day['work']>=240: continue
        best=None; bk=1e9
        for o in days:
            if o is day: continue
            k=min(km(a['pos'],b['pos']) for a in o['stops'] for b in day['stops'])
            extra=sum(s['min'] for s in day['stops'])+drive(k)*2
            fits = (lambda: (lambda tr: (retime(tr), tr['home'] <= STARTMIN + DAYMIN + int(os.environ.get("FOLD","30")))[1])({'stops': o['stops'] + day['stops']})) if ONSITE else (lambda: o["work"]+o["drive"]+extra<=DAYMIN+int(os.environ.get("FOLD","30")))
            if k<bk and fits() and all(ok_day(s,dt.date.fromisoformat(o['date'])) for s in day['stops']): best,bk=o,k
        if best:
            best['stops']+=day['stops']; days.remove(day)
            retime(best)
            changed=True; break
days.sort(key=lambda d:(d['date'],d['crew']))
# Close up the gaps: in the same order, each day goes on the first date that suits every home on it (Clark: done by Jan 28).
if os.environ.get("COMPACT") and not AREAS:
    pend=list(days); d=START; placed=[]
    while pend and d<START+dt.timedelta(days=60):
        pick=min([x for x in pend if all(ok_day(s,d) for s in x['stops'])],key=lambda x:(min([s['by'] for s in x['stops'] if s['by']] or ['9999']),pend.index(x)),default=None)
        if pick: pend.remove(pick); pick['date']=d.isoformat(); placed.append(pick)
        d+=dt.timedelta(days=1)
    days=placed+pend
# Anything still past the cut off goes into an earlier day that suits it and is still back at the shop by the end time.
CUT=os.environ.get("CUT"); ENDMIN=int(os.environ.get("ENDMIN","960"))
if CUT and not AREAS:
  for _rep in range(5):
      # A day that runs past the end time gives up its stops, last first, to another day that suits them and still ends in time.
      for day in [x for x in days if x['home'] > ENDMIN]:
          for s in sorted(day['stops'], key=lambda s: -s['start']):
              if day['home'] <= ENDMIN or len(day['stops']) == 1: break
              best = None; bh = 1e9
              for o in days:
                  if o is day or o['date'] > min(CUT, s['by'] or CUT) or not ok_day(s, dt.date.fromisoformat(o['date'])): continue
                  trial = {'stops': o['stops'] + [s]}; retime(trial)
                  if trial['home'] <= ENDMIN and trial['home'] - o['home'] < bh: best, bh = o, trial['home'] - o['home']
              if best: best['stops'].append(s); retime(best); day['stops'].remove(s); retime(day)
      lim=lambda s:min(CUT,s['by'] or CUT)
      for day in [x for x in days if any(x['date']>lim(s) for s in x['stops'])]:
          for s in [s for s in day['stops'] if day['date']>lim(s)]:
              best=None; bh=1e9
              for o in days:
                  if o['date']>lim(s) or not ok_day(s,dt.date.fromisoformat(o['date'])): continue
                  trial={'stops':o['stops']+[s]}; retime(trial)
                  if trial['home']<=ENDMIN and trial['home']-o['home']<bh: best,bh=o,trial['home']-o['home']
              if best: best['stops'].append(s); retime(best); day['stops'].remove(s)
          if day['stops']: retime(day)
      days=[x for x in days if x['stops']]
      days.sort(key=lambda d:d['date']); pend=list(days); d=START; placed=[]
      while pend and d<START+dt.timedelta(days=60):
          pick=min([x for x in pend if all(ok_day(s,d) for s in x['stops'])],key=lambda x:(min([s['by'] for s in x['stops'] if s['by']] or ['9999']),pend.index(x)),default=None)
          if pick: pend.remove(pick); pick['date']=d.isoformat(); placed.append(pick)
          d+=dt.timedelta(days=1)
      days=placed+pend

# Trying a stop on other days re-times the shared stop rows, so every day is timed afresh before it is written out.
for day in days: retime(day)
def clock(m): h, mm = divmod(m, 60); return '%d:%02d%s' % ((h-1) % 12 + 1, mm, 'am' if h < 12 else 'pm')
out = []
for day in days:
    cities = collections.Counter(s['city'] for s in day['stops'])
    out.append({'date': day['date'], 'crew': day['crew'], 'work': day['work'], 'drive': day['drive'], 'out': day['out'], 'back': day['back'], 'home': clock(day['home']), 'homeMin': day['home'], 'backAt': clock(day['backAt']), 'area': ', '.join(c for c, _ in cities.most_common(3)),
      'stops': [{'jobs': s['jobs'], 'jobId': s['jobId'], 'clientId': s['clientId'], 'propertyId': s['propertyId'], 'client': s['client'], 'street': s['street'], 'city': s['city'], 'zip': s['zip'], 'lat': round(s['pos'][0],5), 'lng': round(s['pos'][1],5),
                 'start': clock(s['start']), 'startMin': s['start'], 'lunchBefore': s.get('lunch', False), 'min': s['min'], 'drive': s['drive'], 'why': s['why'], 'tier': s['tier'], 'by': s['by'], 'hoa': s['hoaName'],
                 'area': area_of(s) if AREAS else s['city'], 'days': sorted(s['days']), 'avoid': sorted(s['avoid']), 'notBefore': s.get('notBefore'),
                 'quirks': [q['text'] for q in s['quirks'] if q['kind'] != 'other' or re.search(r'take ?down|remov|guest house|both|garage|tree|bush|extra', q['text'], re.I)]} for s in day['stops']]})
json.dump({'shop': {'lat': SHOP[0], 'lng': SHOP[1], 'name': 'Shop', 'address': '11440 Sunrise Gold Cir #20, Rancho Cordova'}, 'days': out, 'unplaced': [s['client'] for s in pool]}, open('tdplan.json', 'w'))
for day in out:
    print(day['date'], DAYN[dt.date.fromisoformat(day['date']).weekday()], 'crew', day['crew'], len(day['stops']), 'stops', day['work'], 'min +', day['drive'], 'drive | home', day['home'], '|', day['area'], '| priority' if any(s['tier'] < 2 for s in day['stops']) else '')
print('days', len(out), 'unplaced', len(pool))
