# Builds tdlist.json (one row per Christmas lights job to take down) from season.json and last.json made by pull.py.
import json,re,collections
s=json.load(open('season.json')); l=json.load(open('last.json'))
SEAS=re.compile(r'seasonal|christmas light|christmas \+|roofline|full display|wreath|garland|grinch|rudolph|griswold|light package|tree light|seasonal lights|christmas lights',re.I)
PERM=re.compile(r'perman|minleon|bistro',re.I)
def mins(v):
    if v['duration'] and not v['allDay'] and v['duration']<=720: return v['duration']
    ts=sum((t.get('finalDuration') or 0) for t in v['timeSheetEntries']['nodes'])/60
    n=max(1,len(v['assignedUsers']['nodes']))
    return round(ts/n) if ts else None
jobs={}
for v in s:
    j=v['job']; items=[x['name'] for x in j['lineItems']['nodes']]
    text=' '.join([v['title'],j['title']]+items)
    if re.search(r'no removal',text,re.I): continue
    seasonal_items=[i for i in items if SEAS.search(i) and not re.match(r'\s*(purchase|permanent)',i,re.I)]
    # A permanent lighting job is not a takedown. A line on it about the customer's old Christmas lights
    # (e.g. "Early bird installation and recouping existing Christmas lights") does not make it one (Trista Drake, 2027).
    if PERM.search(j['title']): seasonal_items=[i for i in seasonal_items if not re.search(r'recoup|existing',i,re.I)]
    title_seas=SEAS.search(j['title']) and not PERM.search(j['title'])
    if not (seasonal_items or title_seas): continue
    if not v.get('property') or not v.get('client'): continue
    k=j['id']
    r=jobs.setdefault(k,{'jobId':k,'jobNumber':j['jobNumber'],'title':j['title'],'clientId':v['client']['id'],'client':v['client']['name'],'propertyId':v['property']['id'],
        'street':v['property']['address']['street1'],'city':(v['property']['address']['city'] or '').strip().title(),'zip':v['property']['address']['postalCode'],
        'lat':(v['property']['address']['coordinates'] or {}).get('latitude'),'lng':(v['property']['address']['coordinates'] or {}).get('longitude'),
        'total':j['total'],'items':items[:4],'installMin':0,'installVisits':0,'jobStatus':j['jobStatus']})
    m=mins(v)
    if m: r['installMin']+=m; r['installVisits']+=1
# Last year's removal time per client
lr={}
for v in l:
    if re.search('remov|take ?down',v['title'],re.I) and v.get('client') and v['duration']:
        lr[v['client']['id']]=v['duration']
for r in jobs.values(): r['lastRemovalMin']=lr.get(r['clientId'])
L=list(jobs.values())
print('takedown jobs',len(L),'clients',len({r['clientId'] for r in L}))
print('with last-year removal',sum(1 for r in L if r['lastRemovalMin']))
print('no coords',[r['client'] for r in L if r['lat'] is None])
print('no install time',sum(1 for r in L if not r['installMin']))
print(collections.Counter(r['city'] for r in L).most_common(30))
json.dump(L,open('tdlist.json','w'))
