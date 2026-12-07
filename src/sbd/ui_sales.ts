/** Browser code for the Sales team tabs: leaderboard, closed jobs and splits, commission and pay, weekly review, rep scoreboard. It runs after the dashboard's own script, so el, api, sbTab and the sb helpers are there. No backticks and no dollar-brace inside. */
export const JS = String.raw`
var SS={lbView:'cycle',lbMetric:'revenue',lbOpen:null,tView:'today',jRange:'week',me:'',which:'inseason'};
var STN={green:'g',orange:'o',red:'r',good:'g',warn:'o',bad:'r'};
var sTeamP=null,sTeamAt=0,sJobsP=null,sJobsAt=0;
function sTeam(){var now=Date.now();if(!sTeamP||now-sTeamAt>60000){sTeamAt=now;var pr=sbGet('sales/team');sTeamP=pr;pr.catch(function(){if(sTeamP===pr)sTeamP=null})}return sTeamP}
function sJobs(){var now=Date.now();if(!sJobsP||now-sJobsAt>60000){sJobsAt=now;var pr=sbGet('sales/jobs');sJobsP=pr;pr.catch(function(){if(sJobsP===pr)sJobsP=null})}return sJobsP}
function sFresh(){sTeamP=null;sJobsP=null}
(function(){var st=document.createElement('style');st.textContent=[
 '.sb-sales-list{list-style:none;margin:10px 0 0;padding:0}',
 '.sb-sales-row{border-top:1px solid var(--line);padding:12px 0}.sb-sales-row:first-child{border-top:0}.sb-sales-row.tap{cursor:pointer}',
 '.sb-sales-hd{display:flex;gap:8px;align-items:baseline;flex-wrap:wrap}.sb-sales-hd b{font-size:16px}',
 '.sb-sales-amt{margin-left:auto;font-weight:800;font-variant-numeric:tabular-nums;font-size:18px}.sb-sales-amt small{font-weight:500;color:var(--mute);font-size:12.5px}',
 '.sb-sales-rank{display:inline-block;min-width:24px;height:24px;line-height:24px;text-align:center;border-radius:99px;background:var(--bg);font-weight:700;font-size:13px}.sb-sales-rank.first{background:var(--brand);color:#fff}',
 '.sb-sales-track{position:relative;height:12px;border-radius:99px;background:var(--bg);margin:8px 0 6px}.sb-sales-track i{position:absolute;left:0;top:0;bottom:0;border-radius:99px;background:var(--brand)}',
 '.sb-sales-track.o i{background:var(--warn)}.sb-sales-track.r i{background:var(--bad)}.sb-sales-track u{position:absolute;top:-4px;bottom:-4px;width:3px;margin-left:-1px;border-radius:2px;background:var(--ink)}',
 '.sb-sales-sub{font-size:13px;color:var(--mute);display:flex;gap:6px 10px;flex-wrap:wrap;align-items:center}.sb-sales-sub b{color:var(--ink)}',
 '.sb-sales-det{background:var(--bg);border-radius:12px;padding:12px;margin-top:10px;font-size:13.5px}.sb-sales-det div{margin-top:4px}.sb-sales-det svg{display:block;width:100%;max-width:320px;height:auto}',
 '.sb-sales-d{border-top:1px solid var(--line);padding:10px 0}.sb-sales-d>summary{cursor:pointer;display:flex;gap:6px 10px;flex-wrap:wrap;align-items:baseline}.sb-sales-d>summary b{font-size:15px}',
 '.sb-sales-cell{display:inline-block;padding:1px 8px;border-radius:8px}.sb-sales-cell.g{background:var(--brand2);color:var(--brand)}.sb-sales-cell.o{background:var(--warn2);color:var(--warn)}.sb-sales-cell.r{background:var(--bad2);color:var(--bad)}',
 '.sb-sales-cell small,.sb-sales-sm{font-weight:500;font-size:12px;color:var(--mute)}.sb-sales-wr{display:inline-block;white-space:normal;max-width:240px;text-align:right}.sb-sales-wr a{color:var(--blue)}',
 '.sb-sales-me{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin-top:12px}.sb-sales-me div{background:var(--bg);border-radius:14px;padding:12px}.sb-sales-me b{display:block;font-size:24px;font-weight:800;font-variant-numeric:tabular-nums}.sb-sales-me span{font-size:12.5px;color:var(--mute)}',
 '.sb-sales-form label{flex:1 1 190px}.sb-sales-form label.wide{flex-basis:100%}.sb-sales-form .sb-in{width:100%;box-sizing:border-box}.sb-sales-form em{font-style:normal;font-weight:400;font-size:12px}',
 '.sb-sales-edit{background:var(--bg);border-radius:12px;padding:12px;margin:12px 0}.sb-sales-big{font-size:44px;font-weight:800;letter-spacing:-.03em;font-variant-numeric:tabular-nums}.sb-sales-big small{font-size:15px;font-weight:600;color:var(--mute);margin-left:8px;letter-spacing:0}',
 '.sb-sales-seg{max-width:100%;overflow-x:auto;white-space:nowrap;vertical-align:middle}.sb-sales-bar{display:flex;gap:8px 12px;flex-wrap:wrap;align-items:center;margin-bottom:6px}'
].join('');document.head.appendChild(st)})();

function sSeg(opts,cur,pick){var s=el('div','seg sb-sales-seg');opts.forEach(function(o){var b=el('button',o[0]===cur?'on':'',o[1]);b.type='button';b.onclick=function(){pick(o[0])};s.appendChild(b)});return s}
function sP0(v){return Math.round((Number(v)||0)*100)+'%'}
function sN1(v){return String(Math.round((Number(v)||0)*10)/10)}
function sS(n,one,many){return sN1(n)+' '+(Number(n)===1?one:(many||one+'s'))}
function sSpan(from,to){return !from||!to||to<from?'no days':sbDay(from)+' to '+sbDay(to)}
function sWday(iso){return new Date(iso+'T12:00:00Z').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'}).replace(',','')}
function sTrack(value,mark,tone){var t=el('div','sb-sales-track'+(tone?' '+tone:''));var i=el('i');i.style.width=Math.max(0,Math.min(1,Number(value)||0))*100+'%';t.appendChild(i);if(mark!=null){var u=el('u');u.style.left=Math.min(1,mark)*100+'%';u.title='Where it should be by today';t.appendChild(u)}return t}
function sCell(text,tone,small){var c=el('span','sb-sales-cell'+(tone?' '+STN[tone]:''),text);if(small)c.appendChild(el('small',null,' '+small));return c}
function sDetails(name,line,open){var d=el('details','sb-sales-d');if(open)d.open=true;d.appendChild(el('summary',null,null,[el('b',null,name),el('span','sub',line)]));return d}
function sNote(text,warn){var n=el('div','sb-note',text);n.style.marginTop='10px';if(warn)n.style.color='var(--warn)';return n}
function sIn(type,value,mode){var i=el('input','sb-in');i.type=type||'text';if(mode)i.inputMode=mode;i.value=value==null?'':value;return i}
function sLab(text,input,help,wide){var l=el('label',wide?'wide':null,text);l.appendChild(input);if(help)l.appendChild(el('em',null,help));return l}

/* ---- Leaderboard ---- */
var SLV=[['cycle','This cycle'],['week','This week'],['plan','The plan'],['inseason','In season'],['offseason','Out of season'],['season','Year to date']];
var SLM=[['revenue','Revenue sold'],['sold','Jobs sold'],['quotes','Quotes sent'],['closeRate','Close rate']];
var SPACE={green:'On pace',orange:'Close',red:'Behind'};
function sSpark(series){var NS='http://www.w3.org/2000/svg',w=16,gap=6,h=52,n=series.length,max=1;series.forEach(function(d){if(d.revenue>max)max=d.revenue});
 var svg=document.createElementNS(NS,'svg');svg.setAttribute('viewBox','0 0 '+n*(w+gap)+' '+(h+16));svg.setAttribute('role','img');svg.setAttribute('aria-label','Revenue sold each day for the last 14 days');
 var ln=document.createElementNS(NS,'line');ln.setAttribute('x1','0');ln.setAttribute('x2',String(n*(w+gap)));ln.setAttribute('y1',String(h));ln.setAttribute('y2',String(h));ln.style.stroke='var(--line)';svg.appendChild(ln);
 series.forEach(function(d,i){var bh=d.revenue>0?Math.max(3,d.revenue/max*(h-4)):0,tip=sbDay(d.date)+': '+sbMoney(d.revenue)+' sold, '+d.quotes+' quotes';
  [[h-bh,bh,'var(--brand)'],[0,h,'transparent']].forEach(function(a){var r=document.createElementNS(NS,'rect');r.setAttribute('x',String(i*(w+gap)));r.setAttribute('y',String(a[0]));r.setAttribute('width',String(w));r.setAttribute('height',String(a[1]));r.setAttribute('rx','3');r.style.fill=a[2];var t=document.createElementNS(NS,'title');t.textContent=tip;r.appendChild(t);svg.appendChild(r)})});
 if(n){[[0,'start',series[0].date],[n*(w+gap)-gap,'end',series[n-1].date]].forEach(function(a){var t=document.createElementNS(NS,'text');t.setAttribute('x',String(a[0]));t.setAttribute('y',String(h+13));t.setAttribute('font-size','10');t.setAttribute('text-anchor',a[1]);t.style.fill='var(--mute)';t.textContent=sbDay(a[2]);svg.appendChild(t)})}
 return svg}
function sLeader(p){sbLoad(p,sTeam(),function(d){
 var L=d.leaderboard,T=d.table,card=sbCard('Leaderboard'),box=el('div');card.appendChild(box);p.appendChild(card);
 var tcard=sbCard('Sales team by period'),tbox=el('div');tcard.appendChild(tbox);p.appendChild(tcard);
 var gcard=sbCard('Last 14 days: quotes sent / jobs sold'),gbox=el('div');gcard.appendChild(gbox);p.appendChild(gcard);
 function fmt(m,r,val){return m==='revenue'?sbMoney(val):m==='closeRate'?(r.closeRate==null?'-':sbPct(r.closeRate)):String(Math.round(val))}
 function draw(){box.textContent='';
  var isC=SS.lbView==='cycle',V=L.views[SS.lbView],metric=isC?'revenue':SS.lbMetric;
  if(L.shout.cur||L.shout.prev){var sh=el('div','sb-foot');sh.style.margin='0 0 12px';
   if(L.shout.cur)sh.appendChild(el('span',null,'Leading this week: ',[el('b',null,L.shout.cur.name+' '+sbMoney(L.shout.cur.revenue))]));
   if(L.shout.prev)sh.appendChild(el('span',null,'Last week: ',[el('b',null,L.shout.prev.name+' '+sbMoney(L.shout.prev.revenue))]));box.appendChild(sh)}
  box.appendChild(el('div','sb-sales-bar',null,[sSeg(SLV,SS.lbView,function(k){SS.lbView=k;SS.lbOpen=null;draw()}),el('span','sub',isC?"each person's own cycle":sSpan(V.from,V.to))]));
  if(!isC)box.appendChild(el('div','sb-sales-bar',null,[sSeg(SLM,SS.lbMetric,function(k){SS.lbMetric=k;draw()})]));
  var rows=isC?V.rows:V.order[metric].map(function(i){return V.rows[i]});
  if(!rows.length){box.appendChild(el('div','empty','Nobody has sold anything in this period yet.'));return}
  var top=0.0001;rows.forEach(function(r){var v=metric==='closeRate'?(r.closeRate==null?0:r.closeRate):r[metric];if(v>top)top=v});
  var ol=el('ol','sb-sales-list');
  rows.forEach(function(r,i){
   var val=metric==='closeRate'?(r.closeRate==null?0:r.closeRate):r[metric],cyc=isC?r.cycle:null,useT=(isC||metric==='revenue')&&r.tgt>0;
   var fill=useT?r.revenue/r.tgt:val/top,t=useT?r.tone:null,f=L.facts[r.name]||{streak:0,series:[],quotes14:0,revenue14:0},open=SS.lbOpen===r.name;
   var hd=el('div','sb-sales-hd',null,[el('span','sb-sales-rank'+(i===0&&val>0?' first':''),String(i+1)),el('b',null,r.name)]);
   if(cyc&&!cyc.noPay)hd.appendChild(el('span','sub','day '+r.day+' of '+cyc.days));
   if(SS.lbView==='week'&&metric==='revenue'&&r.moved)hd.appendChild(el('span','tag '+(r.moved>0?'g':'o'),(r.moved>0?'Up ':'Down ')+Math.abs(r.moved)));
   if(f.streak>=2)hd.appendChild(el('span','tag b',f.streak+' day streak'));
   var amt=el('span','sb-sales-amt',fmt(metric,r,val));if(useT)amt.appendChild(el('small',null,(isC&&!cyc.noPay?' with the deposit in, of ':' of ')+sbMoney(r.tgt)));hd.appendChild(amt);
   var sub=el('div','sb-sales-sub',null,[el('span',null,sS(r.sold,'job')+' sold, '+sS(r.quotes,'quote')+(r.closeRate!=null?', '+sbPct(r.closeRate)+' close':'')+(r.avgJob!=null?', average '+sbMoney(r.avgJob):''))]);
   if(cyc&&cyc.noPay)sub.appendChild(el('span','tag','Not on commission, last 30 days'));
   if(t)sub.appendChild(el('span','tag '+STN[t],cyc&&cyc.unlocked?'Commission unlocked':cyc?sbMoney(cyc.toGo)+' to unlock':SPACE[t]));
   if(cyc&&r.pending>0)sub.appendChild(el('span',null,null,[el('b',null,sbMoney(r.pending)),document.createTextNode(' sold, waiting on a deposit')]));
   if(cyc&&!cyc.noPay)sub.appendChild(el('span',null,'Allowance ',[el('b',null,sbMoney(r.allowance)),document.createTextNode(' Commission '),el('b',null,sbMoney(r.commission))]));
   var li=el('li','sb-sales-row tap',null,[hd,sTrack(fill,useT?r.shr:null,t?STN[t]:null),sub]);li.title='Tap for the last 14 days';
   li.onclick=function(){SS.lbOpen=open?null:r.name;draw()};
   if(open){var det=el('div','sb-sales-det');if(f.series.length)det.appendChild(sSpark(f.series));
    if(cyc&&!cyc.noPay)det.appendChild(el('div',null,'Cycle '+(cyc.index+1)+': '+sbDay(cyc.from)+' to '+sbDay(cyc.to)+', '+sS(cyc.daysLeft,'day')+' left. '+(r.tgt===0?'No threshold: commission from the first qualifying dollar.':cyc.unlocked?'Everything above '+sbMoney(r.tgt)+' earns commission.':'Needs '+sbMoney(cyc.toGo)+' more to reach '+sbMoney(r.tgt)+', where commission starts.')));
    if(!cyc&&useT)det.appendChild(el('div',null,r.revenue>=r.tgt?'Target reached: '+sbMoney(r.revenue)+' of '+sbMoney(r.tgt)+'.':'Needs '+sbMoney(r.tgt-r.revenue)+' more to reach '+sbMoney(r.tgt)+'.'));
    if(!isC&&useT&&r.proj!=null)det.appendChild(el('div',null,'At this pace they finish the period on '+sbMoney(r.proj)+'.'));
    det.appendChild(el('div',null,'Last 14 days: '+f.quotes14+' quotes sent, '+sbMoney(f.revenue14)+' sold.'));
    det.appendChild(el('div',null,f.streak>=1?'Sold on '+sS(f.streak,'day')+' in a row.':'No sale yet today or yesterday.'));li.appendChild(det)}
   ol.appendChild(li)});
  box.appendChild(ol);
  if(isC)box.appendChild(sNote(V.noThreshold?'Bars compare the sales that have qualified (accepted, deposit in) in each cycle. Commission starts on the first dollar.':'Bars fill toward the '+sbMoney(V.threshold)+' threshold where commission starts, counting sales with the deposit in. The tick is where they should be today.'));
  else if(SS.lbView==='plan'&&V.target>0&&metric==='revenue')box.appendChild(sNote('Bars fill toward the plan minimum of '+sbMoney(V.target)+' each. The tick is where they should be today.'))}
 function drawT(){tbox.textContent='';gbox.textContent='';var V=T.views[SS.tView];
  tbox.appendChild(el('div','sb-sales-bar',null,[sSeg([['today','Today'],['week','This week'],['inseason','In season'],['offseason','Out of season'],['season','Year to date']],SS.tView,function(k){SS.tView=k;drawT()}),el('span','sub',SS.tView==='today'?sWday(d.today):sSpan(V.from,V.to))]));
  if(!V.rows.length)tbox.appendChild(el('div','empty','No sales activity in this period yet.'));
  else{var heads=['Salesperson','Quotes sent','Jobs sold','Revenue sold','Close rate','Average job'];if(V.showPay)heads=heads.concat(['Allowance','Commission','Total pay']);
   tbox.appendChild(sbTable(heads,V.rows.map(function(r){var c=[r.name,sCell(String(r.quotes),r.qTone,r.qTone&&T.qTarget?'of '+T.qTarget:null),sN1(r.sold),sCell(sbMoney(r.revenue),r.rTone,r.rTone?'of '+sbMoney(T.wTarget):null),r.closeRate==null?'-':sbPct(r.closeRate),r.avgJob==null?'-':sbMoney(r.avgJob)];
    if(V.showPay)c=c.concat(r.pay?[sbMoney(r.pay.allowance),sbMoney(r.pay.commission),{hi:1,v:sbMoney(r.pay.total)}]:['-','-','-']);return c})))}
  var ft=el('div','sb-foot');ft.appendChild(el('span',null,'Quotes target ',[el('b',null,T.qTarget?T.qTarget+' a day':'not set')]));ft.appendChild(el('span',null,'Revenue target ',[el('b',null,T.wTarget?sbMoney(T.wTarget)+' a week':'not set')]));
  if(V.showPay)ft.appendChild(el('span',null,'Pay is an estimate: allowance plus commission once a deposit clears.'));tbox.appendChild(ft);
  if(T.unassignedShare!=null)tbox.appendChild(sNote(Math.round(T.unassignedShare*100)+'% of this year\'s quotes have no salesperson in Jobber, so they show as Unassigned. Set the salesperson on each quote in Jobber.',true));
  var names=V.names||[];
  if(!names.length)gbox.appendChild(el('div','empty','Nobody to show yet.'));
  else gbox.appendChild(sbTable(['Day'].concat(names),T.days.map(function(x){return [sWday(x.date)].concat(names.map(function(n){var c=x.by[n]||{q:0,s:0,tone:null};return sCell(c.q+' / '+sN1(c.s),c.tone)}))})))}
 draw();drawT()})}

/* ---- Closed jobs and splits ---- */
function sLink(j){var w=el('span','sb-sales-wr');if(j.url&&/^https:\/\//.test(j.url)){var a=el('a',null,j.client||'Open in Jobber');a.href=j.url;a.target='_blank';a.rel='noopener noreferrer';w.appendChild(a)}else w.textContent=j.client||'-';return w}
function sAmount(j){var w=el('span',null,sbMoney(j.value));if(j.share<1)w.appendChild(el('small','sb-sales-sm',' '+Math.round(j.share*100)+'% of '+sbMoney(j.full)));return w}
function sSource(j){var w=el('span','sb-sales-wr',j.source||'Not set');if(!j.source)w.style.color='var(--mute)';if(/^Existing/.test(j.source||'')&&j.originalSource)w.appendChild(el('small','sb-sales-sm',' first: '+j.originalSource));return w}
function sMuted(text){var s=el('span','sub',text);return s}
function sJobRow(j,opt){var c=[sbDay(j.day),sLink(opt.noLink?{client:j.client}:j)];if(!opt.noQuote)c.push('#'+j.id);if(opt.person)c.push(j.person);
 c.push(sAmount(j),j.paid>0?sbMoney(j.paid):sMuted('Nothing yet'),j.depositOn?sbDay(j.depositOn):sMuted('Waiting'),sSource(j));
 if(opt.split){var b=el('button','btn sm',j.parts.length>1?'Edit split':'Split');b.type='button';b.onclick=function(){opt.split(j)};c.push(b)}return c}
function sJobsTab(p){sbLoad(p,sJobs(),function(d){
 var card=sbCard('Jobs closed, by salesperson'),q=sIn('search','');q.placeholder='Search by client, lead source, quote number or amount';q.style.width='100%';q.style.boxSizing='border-box';q.setAttribute('aria-label','Search closed jobs');
 var edit=el('div'),found=el('div'),list=el('div');card.appendChild(q);card.appendChild(edit);card.appendChild(found);card.appendChild(list);p.appendChild(card);
 function reload(){sFresh();sJobsTab(p)}
 function startSplit(j){var other=null;j.parts.forEach(function(x){if(!other&&x.salesperson!==j.seller)other=x});var full=Number(j.full)||0;
  var E={id:j.id,seller:j.seller,full:full,existing:j.parts.length>1};
  var who=el('select','sb-in');who.appendChild(new Option('Choose...',''));d.names.forEach(function(n){if(n!==j.seller)who.appendChild(new Option(n,n))});
  if(other){if(d.names.indexOf(other.salesperson)<0)who.appendChild(new Option(other.salesperson,other.salesperson));who.value=other.salesperson}
  var mode=el('select','sb-in');mode.appendChild(new Option('Percent','pct'));var od=new Option('Dollars','usd');od.disabled=!(full>0);mode.appendChild(od);mode.value='pct';
  var pct=sIn('text',other?String(Math.round(other.share*100)):'50','numeric'),usd=sIn('text',other?String(Math.round(other.share*full*100)/100):'','decimal');
  var lp=sLab('Their share (%)',pct),lu=sLab('Their share ($ of '+sbMoney(full)+')',usd);lu.style.display='none';
  mode.onchange=function(){lp.style.display=mode.value==='usd'?'none':'';lu.style.display=mode.value==='usd'?'':'none'};
  var msg=el('span','sub',''),save=el('button','btn pri','Save split'),rm=el('button','btn dng','Remove split'),no=el('button','btn','Cancel');save.type=rm.type=no.type='button';
  function busy(on){save.disabled=rm.disabled=on}
  save.onclick=function(){busy(true);msg.textContent='Saving...';sbPost('sales/split',{id:E.id,seller:E.seller,partner:who.value,mode:mode.value,pct:pct.value,usd:usd.value,full:E.full}).then(reload).catch(function(e){busy(false);msg.textContent=e.message})};
  rm.onclick=function(){if(!confirm('Remove the split on quote #'+E.id+'? '+E.seller+' gets the whole sale again.'))return;busy(true);msg.textContent='Removing...';sbPost('sales/unsplit',{id:E.id}).then(reload).catch(function(e){busy(false);msg.textContent=e.message})};
  no.onclick=function(){edit.textContent=''};
  edit.textContent='';edit.appendChild(el('div','sb-sales-edit',null,[el('b',null,'Quote #'+E.id+': shared sale'),el('div','sub',E.seller+' is the salesperson in Jobber. Each person gets credit, and commission, for their share.'),
   el('div','sb-form sb-sales-form',null,[sLab('Shared with',who),sLab('Split by',mode),lp,lu]),el('div','btnrow',null,[save,E.existing?rm:null,no,msg])]));
  edit.firstChild.querySelector('.sb-form').style.marginTop='10px';if(edit.scrollIntoView)edit.scrollIntoView({block:'nearest'})}
 function drawFound(){found.textContent='';var raw=q.value.trim(),s=raw.toLowerCase().replace(/^#/,'');if(!s)return;var out=[];
  (d.ranges.season||[]).forEach(function(pp){pp.jobs.forEach(function(j){if(String(j.client||'').toLowerCase().indexOf(s)>=0||String(j.source||'').toLowerCase().indexOf(s)>=0||String(j.id).indexOf(s)>=0||String(Math.round(j.full))===s.replace(/[$,]/g,'')){var c={};for(var k in j)c[k]=j[k];c.person=pp.name;out.push(c)}})});
  out.sort(function(a,b){return a.day<b.day?1:-1});
  found.appendChild(sNote(out.length?sS(out.length,'closed job')+' found since '+sbDay(d.salesStart)+'.':'Nothing found for "'+raw+'" since '+sbDay(d.salesStart)+'. If it is in Jobber, check it has a salesperson and an approved date.'));
  if(out.length)found.appendChild(sbTable(['Closed','Client','Quote','Salesperson','Amount','Paid so far','Deposit in','Lead source','Shared'],out.map(function(j){return sJobRow(j,{person:1,split:startSplit})})));
  found.style.marginBottom='14px'}
 q.oninput=drawFound;
 function drawList(){list.textContent='';var bar=el('div','sb-sales-bar',null,[sSeg([['week','This week'],['month','This month'],['inseason','In season'],['offseason','Out of season'],['season','Year to date']],SS.jRange,function(k){SS.jRange=k;drawList()})]);bar.style.marginTop='12px';list.appendChild(bar);
  var people=d.ranges[SS.jRange]||[];if(!people.length)list.appendChild(el('div','empty','No jobs closed in this period.'));
  people.forEach(function(pp){var dt=sDetails(pp.name,sS(pp.count,'job')+' closed, '+sbMoney(pp.closed)+', '+sbMoney(pp.paid)+' paid so far'),done=false;
   dt.addEventListener('toggle',function(){if(!dt.open||done)return;done=true;dt.appendChild(sbTable(['Closed','Client','Quote','Amount','Paid so far','Deposit in','Lead source','Shared'],pp.jobs.map(function(j){return sJobRow(j,{split:startSplit})})))});list.appendChild(dt)});
  var sh=d.shared||[],sd=sDetails('Shared sales',sh.length?sS(sh.length,'sale')+' split between people':'none yet');
  if(!sh.length)sd.appendChild(sNote('No sale has been shared. Search for a sale and press Split.'));
  else sd.appendChild(sbTable(['Closed','Client','Quote','Sale total','How it was split',''],sh.map(function(r){var b=el('button','btn sm','Edit split');b.type='button';b.onclick=function(){startSplit({id:r.id,seller:r.seller,full:r.full,parts:r.parts.map(function(x){return {salesperson:x.name,share:x.share}})})};
   return [sbDay(r.day),sLink(r),'#'+r.id,sbMoney(r.full),el('span','sb-sales-wr',r.parts.map(function(x){return x.name+' '+Math.round(x.share*100)+'% ('+sbMoney(x.amount)+')'}).join(', ')),b]})));
  list.appendChild(sd);list.appendChild(sNote('Only real sales are listed. A sale worth $0, or cancelled or deleted in Jobber, is not a closed job.'))}
 drawList()})}

/* ---- Commission and pay ---- */
var SCF=[['weekly_allowance','Weekly allowance until the new terms ($)','num','Still counts for days before the new terms. To stop it, use the "from then" box.'],['threshold','Threshold per cycle until the new terms ($)','num','Still applies to sales that qualified before the new terms. To drop it, use the "from then" box.'],['cycle_days','Cycle length (days)','num'],
 ['change_from','New terms start on','date','Optional. Earlier sales and allowance keep the old terms.'],['after_allowance','Weekly allowance from then ($)','num','Empty keeps it. 0 stops it.'],['after_threshold','Threshold per cycle from then ($)','num','Empty keeps it. 0 means commission from the first dollar.'],
 ['cycle_starts','Cycle start dates','text','Optional. For everyone, comma separated, like 2026-11-13, 2026-12-13. Add one each month. Empty counts cycles from each start date.'],
 ['company_rate','Commission on company leads (%)','pct'],['self_rate','Commission on self-generated leads (%)','pct'],['accelerator','Accelerator milestone ($ cumulative)','num','Sales above this earn the higher rates.'],
 ['company_rate_accel','Company leads above the milestone (%)','pct'],['self_rate_accel','Self-generated above the milestone (%)','pct'],['term_end','Agreement ends','date'],['self_sources','Lead sources that count as self-generated','text','As in Jobber, comma separated. Anything else is a company lead.']];
function sPay(p,said){sbLoad(p,sTeam(),function(d){
 var sc=sbCard('Pay statements (estimates, not payroll)');p.appendChild(sc);
 if(!d.statements.length)sc.appendChild(el('div','empty','Nobody on the agreement has a start date yet.'));
 else{var ta=0,tc=0;sc.appendChild(sbTable(['Who','Cycle','Qualified this cycle','Allowance','Commission','Total','Waiting on a deposit'],d.statements.map(function(s){ta+=s.allowance;tc+=s.commission;
   return [s.name,s.cycle+' ('+sbDay(s.from)+' to '+sbDay(s.to)+')',sbMoney(s.sold)+(s.threshold>0?' of '+sbMoney(s.threshold):''),sbMoney(s.allowance),sbMoney(s.commission),{hi:1,v:sbMoney(s.total)},s.pending?sbMoney(s.pendingValue)+' ('+s.pending+')':'-']}),['Everyone','','',sbMoney(ta),sbMoney(tc),sbMoney(ta+tc),'']));
  d.statements.forEach(function(s){var dt=sDetails(s.name,s.threshold>0?(s.unlocked?'commission unlocked':sbMoney(s.toGo)+' to unlock')+', '+sS(s.daysLeft,'day')+' left in the cycle':'commission from the first dollar, '+sS(s.daysLeft,'day')+' left in the cycle');
   dt.appendChild(sNote('Since '+sbDay(s.start)+': '+sbMoney(s.cumulative)+' of '+sbMoney(s.accelerator)+' before the higher rates start.'+(s.end?' Left on '+sbDay(s.end)+'.':'')));
   if(!s.rows.length)dt.appendChild(sNote('No contracts have qualified yet.'));
   else dt.appendChild(sbTable(['Qualified','Contract','Lead','Value','Within threshold','Commissionable','Commission'],s.rows.map(function(r){
    return [sbDay(r.qualifiedAt),'#'+r.quote+(r.shared?' (shared)':''),el('span','sb-sales-wr',(r.lead==='self'?'Self-generated':'Company')+(r.source?' ('+r.source+')':'')),sbMoney(r.value),sbMoney(r.inThreshold),sbMoney(r.commissionable)+(r.accelerated>0?' ('+sbMoney(r.accelerated)+' at '+Math.round(r.accelRate*1000)/10+'%)':''),{hi:1,v:sbMoney(r.commission)}]})));
   sc.appendChild(dt)});
  sc.appendChild(sNote('A contract counts once it is accepted and the first payment after that has come in.'))}

 var E=d.edit,fc=sbCard('The sales agreement'),form=el('div','sb-form sb-sales-form'),ins={};
 SCF.forEach(function(f){var i=sIn(f[2]==='date'?'date':f[2]==='text'?'text':'number',E.terms[f[0]],f[2]==='num'||f[2]==='pct'?'decimal':null);if(f[2]==='num'||f[2]==='pct')i.step='any';ins[f[0]]=i;form.appendChild(sLab(f[1],i,f[3],f[2]==='text'))});
 fc.appendChild(form);var h=el('h3',null,'Who is on the sales team');h.style.marginTop='20px';fc.appendChild(h);
 var rowsBox=el('div'),rows=E.people.map(function(x){return {was:x.was,wasName:x.wasName,name:x.name,start:x.start||'',end:x.end||'',on:x.on}});fc.appendChild(rowsBox);
 function drawRows(){rowsBox.textContent='';rows.forEach(function(r,i){var n=sIn('text',r.name),s=sIn('date',r.start),e=sIn('date',r.end),o=el('input');o.type='checkbox';o.checked=r.on;o.style.width='24px';o.style.height='24px';
   n.oninput=function(){r.name=n.value};s.onchange=function(){r.start=s.value};e.onchange=function(){r.end=e.value};o.onchange=function(){r.on=o.checked};
   var rm=el('button','btn sm','Remove');rm.type='button';rm.onclick=function(){if(r.was!=null&&!confirm('Take '+(r.name||'this person')+' off the list? It is saved when you press Save. To keep what they were paid in the figures, fill in "Left on" instead.'))return;rows.splice(i,1);drawRows()};
   var line=el('div','sb-form sb-sales-form',null,[sLab('Name',n),sLab('Starts',s),sLab('Left on',e),sLab('On the agreement',o),rm]);line.style.marginTop='10px';rowsBox.appendChild(line)})}
 drawRows();
 fc.appendChild(sNote('Name as in Jobber (a first name is fine). Untick "On the agreement" for someone who sells but is not paid this way. "Left on" stops their allowance after that day and takes them off the lists.'));
 var add=el('button','btn','Add a person'),save=el('button','btn pri','Save sales pay'),msg=el('span','sub',said||'');add.type=save.type='button';
 add.onclick=function(){rows.push({was:null,name:'',start:'',end:'',on:true});drawRows()};
 save.onclick=function(){var terms={};SCF.forEach(function(f){terms[f[0]]=ins[f[0]].value});save.disabled=true;msg.textContent='Saving...';
  sbPost('sales/comp',{terms:terms,people:rows}).then(function(){sFresh();if(p.isConnected)sPay(p,'Saved.')}).catch(function(e){save.disabled=false;msg.textContent=e.message})};
 fc.appendChild(el('div','btnrow',null,[add,save,msg]));p.appendChild(fc);

 var P=E.pay||{base_monthly:'',commission_rate:'',paid_people:'',pay_start:''},oc=sbCard('Earlier base pay settings'),ob=sIn('number',P.base_monthly,'decimal'),orr=sIn('number',P.commission_rate,'decimal'),op=sIn('text',P.paid_people),os=sIn('date',P.pay_start),om=el('span','sub',''),osv=el('button','btn','Save');osv.type='button';ob.step=orr.step='any';
 oc.appendChild(el('div','sb-form sb-sales-form',null,[sLab('Base pay a month ($)',ob),sLab('Commission (%)',orr),sLab('Pay starts',os),sLab('Paid people',op,null,true)]));
 osv.onclick=function(){osv.disabled=true;om.textContent='Saving...';sbPost('sales/pay',{base_monthly:ob.value,commission_rate:orr.value,paid_people:op.value,pay_start:os.value}).then(function(){osv.disabled=false;om.textContent='Saved.'}).catch(function(e){osv.disabled=false;om.textContent=e.message})};
 oc.appendChild(el('div','btnrow',null,[osv,om]));oc.appendChild(sNote('From before the sales agreement. Kept on file. The pay figures above come from the agreement, not from these.'));p.appendChild(oc)})}

/* ---- Weekly review ---- */
var SRW={goal:['Goal met','g'],met:['Above the minimum','o'],below:['Below the minimum','r']};
function sWeek(p){sbLoad(p,sTeam(),function(d){var R=d.review,card=sbCard('Weekly review');p.appendChild(card);
 if(!R){card.appendChild(el('div','empty','Set a review start date and a weekly goal or minimum in Goals and settings.'));return}
 var ft=el('div','sb-foot');ft.style.marginTop='0';ft.appendChild(el('span',null,'Every 7 days from ',[el('b',null,sbDay(R.start))]));ft.appendChild(el('span',null,'Weekly goal ',[el('b',null,sbMoney(R.goal))]));ft.appendChild(el('span',null,'Minimum ',[el('b',null,sbMoney(R.minimum))]));card.appendChild(ft);
 if(!R.started){card.appendChild(el('div','empty','The first review week starts on '+sbDay(R.start)+'.'));return}
 if(!R.reps.length){card.appendChild(el('div','empty','No reps are on the sales team list yet.'));return}
 var g=el('div','grid g4');g.style.margin='14px 0';R.reps.forEach(function(r){var c=r.current;g.appendChild(sbK(r.name,sbMoney(c.sold),(c.needed>0?sbMoney(c.needed)+' more for the minimum':'Minimum reached')+', '+sS(c.daysLeft,'day')+' left.',r.streak>0?sS(r.streak,'week')+' in a row below the minimum':null,'r'))});card.appendChild(g);
 R.reps.forEach(function(r){var dt=sDetails(r.name,sS(r.weeks.length,'week'),r.streak>0);
  dt.appendChild(sbTable(['Week','Sold','Against the goal','Result'],r.weeks.map(function(w){var res=w.status?el('span','tag '+SRW[w.status][1],SRW[w.status][0]):sMuted(w.needed>0?sbMoney(w.needed)+' to the minimum':'Minimum reached');
   return [sbDay(w.from)+' to '+sbDay(w.to)+(w.current?' (running)':''),{hi:1,v:sbMoney(w.sold)},w.pct==null?'-':w.pct+'%',res]})));card.appendChild(dt)})})}

/* ---- Rep scoreboard ---- */
function sRep(p){sbLoad(p,sbGet('sales/rep'),function(d){
 var t=d.team,tc=sbCard('The team this week, '+sWday(d.today));var big=el('div','sb-sales-big',sP0(t.pct));big.appendChild(el('small',null,"of this week's sales target"));tc.appendChild(big);tc.appendChild(sTrack(t.pct,t.share,t.tone?STN[t.tone]:null));
 tc.appendChild(el('div','sb-sales-sub',null,[el('span','tag '+(t.tone?STN[t.tone]:''),t.pace.text),el('span',null,sbMoney(t.sold)+' sold of '+sbMoney(t.goal)+', '+sbMoney(t.remaining)+' to go')]));p.appendChild(tc);
 var lc=sbCard('This week: each person against their own weekly target'),ol=el('ol','sb-sales-list');
 if(!d.people.length)lc.appendChild(el('div','empty','Nobody has sold in the last 45 days.'));
 d.people.forEach(function(x){var hd=el('div','sb-sales-hd',null,[el('span','sb-sales-rank'+(x.rank===1&&x.weekPct>0?' first':''),String(x.rank)),el('b',null,x.name)]);if(x.streak>=2)hd.appendChild(el('span','tag b',x.streak+' day streak'));hd.appendChild(el('span','sb-sales-amt',sP0(x.weekPct)));
  ol.appendChild(el('li','sb-sales-row',null,[hd,sTrack(x.weekPct,d.weekShare),el('div','sb-sales-sub',sS(x.jobsThisWeek,'job')+' sold this week, '+sS(x.quotesToday,'quote')+' sent today'+(d.quotesTarget>0?' (target '+d.quotesTarget+')':''))]))});
 lc.appendChild(ol);p.appendChild(lc);
 if(d.commission==='first'){var cc=sbCard('Commission');cc.appendChild(sNote('Starts on the first qualifying dollar: '+sbPct(d.rates.company)+' on company leads and '+sbPct(d.rates.self)+' on self-generated ones. A sale qualifies once it is accepted and the deposit is in.'));cc.lastChild.style.marginTop='0';p.appendChild(cc)}
 if(d.commission==='cycle'){var uc=sbCard('Unlocking commission: progress this cycle'),ul=el('ol','sb-sales-list');
  d.people.forEach(function(x){if(!x.cycle)return;var c=x.cycle;ul.appendChild(el('li','sb-sales-row',null,[el('div','sb-sales-hd',null,[el('b',null,x.name),el('span','sb-sales-amt',c.unlocked?'Unlocked':sP0(c.pct))]),sTrack(c.pct,c.expected,STN[c.tone]),el('div','sb-sales-sub',sS(c.daysLeft,'day')+' left in this cycle.')]))});
  uc.appendChild(ul);uc.appendChild(sNote('Only sales whose deposit has come in count. The tick is where you should be by today.'));p.appendChild(uc)}
 var mc=sbCard('Your numbers: tap your name'),mb=el('div'),rest=el('div');mc.appendChild(mb);p.appendChild(mc);p.appendChild(rest);
 function f1(v){return sN1(v)}function f0(v){return String(Math.round(v))}function fp(v){return v==null?'-':sbPct(v)}function fm(v){return v==null?'-':sbMoney(v)}
 function drawMe(){mb.textContent='';rest.textContent='';
  if(!d.names.length){mb.appendChild(el('div','empty','Nobody to show yet.'));return}
  mb.appendChild(sSeg(d.names.map(function(n){return [n,n]}),SS.me,function(n){SS.me=SS.me===n?'':n;drawMe()}));
  var mine=null;d.people.forEach(function(x){if(x.name===SS.me)mine=x});
  if(!mine){mb.appendChild(sNote('Tap your name to see your own numbers.'));return}
  var tiles=el('div','sb-sales-me');function tile(n,l){tiles.appendChild(el('div',null,null,[el('b',null,n),el('span',null,l)]))}
  tile(sP0(mine.weekPct),'of your weekly target');tile(sN1(mine.jobsThisWeek),'jobs sold this week');tile(mine.quotesToday+(d.quotesTarget>0?' / '+d.quotesTarget:''),'quotes sent today');tile(fp(mine.closeRate),'close rate this season');tile(String(mine.streak),(mine.streak===1?'day':'days')+' in a row selling');
  if(mine.cycle&&!(mine.cycle.unlocked&&mine.cycle.pct===0))tile(mine.cycle.unlocked?'Unlocked':sP0(mine.cycle.pct),'toward unlocking commission');mb.appendChild(tiles);
  var M=d.mine[mine.name]||{weeks:[],totals:{}},T=M.totals;
  if(T.out&&T.inn&&T.year){function hd(lab,x){var h=el('span',null,lab);h.appendChild(el('small',null,sSpan(x.from,x.to)));return h}
   rest.appendChild(sbCard(mine.name+': out of season and in season',[sbTable(['',hd('Out of season',T.out),hd('In season',T.inn),hd('Year to date',T.year)],[['revSold','Revenue sold',fm],['jobs','Jobs sold',f1],['quotes','Quotes sent',f0],['closeRate','Close rate',fp],['avgJob','Average job',fm]].map(function(r){return [r[1],r[2](T.out[r[0]]),{hi:1,v:r[2](T.inn[r[0]])},r[2](T.year[r[0]])]}))]))}
  var wk=sbCard(mine.name+': every week',[sbTable(['Week of','Quotes sent','Jobs sold','Revenue sold','Close rate'],M.weeks.map(function(w){return [sbDay(w.week),String(w.quotes),sN1(w.jobs),sbMoney(w.revenue),fp(w.closeRate)]}))]);
  var tw=wk.querySelector('.sb-tw');if(tw){tw.style.maxHeight='420px';tw.style.overflowY='auto'}rest.appendChild(wk);
  var jc=sbCard(mine.name+': the jobs sold, and who to'),jb=el('div');jc.appendChild(jb);rest.appendChild(jc);var who=mine.name;
  sbLoad(jb,sJobs(),function(J){function drawJ(){jb.textContent='';jb.appendChild(el('div','sb-sales-bar',null,[sSeg([['inseason','In season'],['offseason','Out of season'],['year','Year to date']],SS.which,function(k){SS.which=k;drawJ()})]));
    var jobs=[];(J.ranges[SS.which==='year'?'season':SS.which]||[]).forEach(function(pp){if(pp.name===who)jobs=pp.jobs});
    if(!jobs.length)jb.appendChild(el('div','empty','No jobs sold in this period.'));
    else jb.appendChild(sbTable(['Sold','Client','Amount','Paid so far','Deposit in','Lead source'],jobs.map(function(j){return sJobRow(j,{noLink:1,noQuote:1})})));
    jb.appendChild(sNote('Only real sales are listed. A shared sale shows your share.'))}drawJ()})}
 drawMe()})}

sbTab('sales','leaderboard','Leaderboard',sLeader,1);
sbTab('sales','jobs','Closed jobs',sJobsTab,2);
sbTab('sales','pay','Commission and pay',function(p){sPay(p)},3);
sbTab('sales','week','Weekly review',sWeek,4);
sbTab('sales','rep','Rep scoreboard',sRep,5);
`;
