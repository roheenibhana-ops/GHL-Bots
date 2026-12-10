import json, os, subprocess, sys
def R(q, v):
    out = subprocess.run(["curl","-s","-A","curl/8","-H","Authorization: Bearer " + os.environ["ADMIN_TOKEN"],"-X","POST","https://ghl-bots.roheeni-bhana.workers.dev/admin/jobber/read","-d",json.dumps({"account":"lights","query":q,"variables":v})],capture_output=True,text=True).stdout
    return json.loads(out)
a, b, name = sys.argv[1], sys.argv[2], sys.argv[3]
Q = """query($a: ISO8601DateTime!, $b: ISO8601DateTime!, $c: String) { visits(first: 50, after: $c, filter: { startAt: { after: $a, before: $b } }) { pageInfo { hasNextPage endCursor } nodes { id title startAt endAt duration allDay visitStatus assignedUsers(first:5){nodes{name{full}}} client { id name } property { id address { street1 city postalCode coordinates { latitude longitude } } } job { id jobNumber title total jobStatus lineItems(first:6){ nodes { name } } } timeSheetEntries(first:8){ nodes { finalDuration } } } } }"""
allv=[]; c=None
for i in range(30):
    import time
    for t in range(8):
        d=R(Q,{"a":a,"b":b,"c":c})
        if 'visits' in d: break
        time.sleep(20)
    if 'visits' not in d: print(d); break
    time.sleep(3)
    allv+=d['visits']['nodes']
    if not d['visits']['pageInfo']['hasNextPage']: break
    c=d['visits']['pageInfo']['endCursor']
json.dump(allv,open(name,'w'))
print(name,len(allv))
