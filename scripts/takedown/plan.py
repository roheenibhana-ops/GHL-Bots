import json, math, collections, datetime as dt, sys, re
L = json.load(open(sys.argv[1]))           # takedown jobs
Q = json.load(open(sys.argv[2])) if len(sys.argv) > 2 else {}   # clientId -> quirk row
HOA = json.load(open(sys.argv[3])) if len(sys.argv) > 3 else {} # zip -> {"name","by"}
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
    s['fromEast'] = km(EAST_SAC, s['pos'])
# A day a customer was promised for some other visit (a repair, say) is not a takedown rule: drop it with IGNORE.
IGN = [x.strip().lower() for x in os.environ.get('IGNORE', '').split(',') if x.strip()]
for s in S:
    if any(n in s['client'].lower() for n in IGN): s['days'] = set(); s['avoid'] = set()
# Days the crew does not work, e.g. OFFDAYS=Sun (Clark, 2026-12-10: Monday to Saturday, Sundays off).
OFF = set(x.strip()[:3].title() for x in os.environ.get('OFFDAYS', '').split(',') if x.strip())
def ok_day(s, d):
    n = DAYN[d.weekday()]
    return n not in OFF and (not s['days'] or n in s['days']) and n not in s['avoid']
def prio(s): return (s['tier'], s['by'] or '9999', s['fromEast'] if s['tier'] == 2 else 0)
pool = sorted(S, key=prio)
days = []
d = START
while pool and len(days) < 200:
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
changed=True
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
if os.environ.get("COMPACT"):
    pend=list(days); d=START; placed=[]
    while pend and d<START+dt.timedelta(days=60):
        pick=min([x for x in pend if all(ok_day(s,d) for s in x['stops'])],key=lambda x:(min([s['by'] for s in x['stops'] if s['by']] or ['9999']),pend.index(x)),default=None)
        if pick: pend.remove(pick); pick['date']=d.isoformat(); placed.append(pick)
        d+=dt.timedelta(days=1)
    days=placed+pend
# Anything still past the cut off goes into an earlier day that suits it and is still back at the shop by the end time.
CUT=os.environ.get("CUT"); ENDMIN=int(os.environ.get("ENDMIN","960"))
if CUT:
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
                 'quirks': [q['text'] for q in s['quirks'] if q['kind'] != 'other' or re.search(r'take ?down|remov|guest house|both|garage|tree|bush|extra', q['text'], re.I)]} for s in day['stops']]})
json.dump({'shop': {'lat': SHOP[0], 'lng': SHOP[1], 'name': 'Shop', 'address': '11440 Sunrise Gold Cir #20, Rancho Cordova'}, 'days': out, 'unplaced': [s['client'] for s in pool]}, open('tdplan.json', 'w'))
for day in out:
    print(day['date'], DAYN[dt.date.fromisoformat(day['date']).weekday()], 'crew', day['crew'], len(day['stops']), 'stops', day['work'], 'min +', day['drive'], 'drive | home', day['home'], '|', day['area'], '| priority' if any(s['tier'] < 2 for s in day['stops']) else '')
print('days', len(out), 'unplaced', len(pool))
