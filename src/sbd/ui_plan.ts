/** Browser code for the scoreboard's Forecast, Goals and Settings pages. It runs after the dashboard's own script, so el, api, sbTab and the sb helpers are there. No backticks and no dollar-brace inside. */
export const JS = String.raw`
var css=document.createElement('style');
css.textContent='.sb-plan-hint{color:var(--mute);font-size:13px;line-height:1.45;margin:8px 0 0;white-space:normal}'
+'.sb-plan-hint b{color:var(--ink)}'
+'.sb-plan-row{display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;padding:10px 0;border-bottom:1px solid var(--line)}'
+'.sb-plan-row label{display:flex;flex-direction:column;gap:4px;font-size:12.5px;font-weight:600;color:var(--mute)}'
+'.sb-plan-row label.sb-plan-ck{flex-direction:row;align-items:center;gap:6px;padding-bottom:8px}'
+'.sb-plan-acts{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:12px}'
+'.sb-plan-goal{padding:12px 0;border-bottom:1px solid var(--line)}.sb-plan-goal:last-child{border-bottom:0}'
+'.sb-plan-goal .v{font-size:22px;font-weight:800;letter-spacing:-.02em;font-variant-numeric:tabular-nums}.sb-plan-goal .v small{font-size:13px;font-weight:600;color:var(--mute);margin-left:6px}'
+'.sb-plan-goal .sb-bar{height:10px;margin:8px 0 6px}.sb-plan-goal .sb-bar b{top:-4px;bottom:-4px}'
+'.sb-plan-goal .n{color:var(--mute);font-size:13px;white-space:normal}.sb-plan-goal .n .tag{margin:0 6px 0 0}'
+'.sb-plan-t input.sb-in{width:92px;text-align:right;padding:6px 8px}.sb-plan-t input.sb-plan-nm{width:110px;text-align:left}'
+'.sb-plan-wide{flex:1 1 320px}.sb-plan-wide input{width:100%;box-sizing:border-box}'
+'.sb-plan-how{margin:8px 0 0;padding-left:18px;color:var(--mute);font-size:13.5px;line-height:1.5}.sb-plan-how b{color:var(--ink)}'
+'.sb-plan-gap{margin-top:16px}';
document.head.appendChild(css);

function n0(v){return Math.round(Number(v)||0).toLocaleString('en-US')}
function n1(v){return (Math.round((Number(v)||0)*10)/10).toString()}
function p0(v){return Math.round((Number(v)||0)*100)+'%'}
function chg(v){return v==null?'-':(v>0?'+':'')+Math.round(v*100)+'%'}
function dash(v,f){return v==null?'-':f(v)}
function hint(text){return el('p','sb-plan-hint',text)}
function input(type,value,width){var i=el('input','sb-in');i.type=type==='num'?'text':type;if(type==='num')i.inputMode='decimal';i.value=value==null?'':String(value);if(width)i.style.width=width+'px';return i}
function field(label,node,cls){var l=el('label',cls||null,label);l.appendChild(node);return l}
function select(options,value){var s=el('select','sb-in');options.forEach(function(o){var x=el('option',null,o[1]);x.value=String(o[0]);s.appendChild(x)});s.value=String(value);return s}
function button(text,cls,fn){var b=el('button','btn'+(cls?' '+cls:''),text);b.type='button';b.onclick=fn;return b}
function acts(kids){return el('div','sb-plan-acts',null,kids)}
function gap(node){node.classList.add('sb-plan-gap');return node}
function scrollTop(){var s=document.scrollingElement||document.documentElement;return s?s.scrollTop:0}
function keepScroll(y){var s=document.scrollingElement||document.documentElement;if(s)s.scrollTop=y}
function monthName(iso){return new Date(iso+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',year:'numeric',timeZone:'UTC'})}
/* Sends a save, then redraws with what comes back. The button shows it is working and any refusal is shown beside it. */
function save(btn,msg,promise,then){var was=btn.textContent;btn.disabled=true;btn.textContent='Saving...';if(msg)msg.textContent='';
 promise.then(function(d){toast('Saved');then(d)}).catch(function(e){btn.disabled=false;btn.textContent=was;if(msg){msg.textContent=e.message;msg.style.color='var(--bad)'}else toast(e.message)})}

/* ---------- Forecast ---------- */
function forecastTab(p){sbLoad(p,sbGet('plan/forecast'),function(d){drawForecast(p,d)})}
function drawForecast(p,d){
 var b=d.base,plan=d.plan,gp=d.gp,I={sc:[],mix:{},avg:{},sizes:[],ov:[]};
 function redraw(nd){var y=scrollTop();p.textContent='';drawForecast(p,nd);keepScroll(y)}
 function collect(){
  var sc=d.sc.map(function(s,i){var o={key:s.key,name:s.name};['leads','close','job','repeat'].forEach(function(k){o[k]=I.sc[i]&&I.sc[i][k]?I.sc[i][k].value:s[k]});return o});
  var pl=JSON.parse(JSON.stringify(plan));
  ['target','startMonth','perMonth','crews','spread','months','workDays'].forEach(function(k){if(I[k])pl[k]=I[k].value});
  Object.keys(I.mix).forEach(function(k){pl.mix[k]=I.mix[k].value});Object.keys(I.avg).forEach(function(k){pl.avg[k]=I.avg[k].value});
  if(I.sizes.length)pl.sizes=I.sizes.map(function(r){return {name:r.name.value,share:r.share.value,avg:r.avg.value,days:r.days.value}});
  pl.ov=pl.ov||{};I.ov.forEach(function(x,i){if(x&&x.value!==x.was){if(x.value==='')delete pl.ov[i];else pl.ov[i]=x.value}});
  return {sc:sc,plan:pl}}
 function saveBtn(change){var msg=el('span','sb-plan-hint');var bt=button('Save and update','pri',function(){var body=collect();if(change)change(body);save(bt,msg,sbPost('plan/forecast',body),redraw)});return acts([bt,msg])}
 function reset(text,change){var bt=button(text,'sm',function(){var body=collect();change(body);save(bt,null,sbPost('plan/forecast',body),redraw)});return bt}

 var g=el('div','grid g4');
 g.appendChild(sbK('Sold so far this year',sbMoney(b.ytd.rev),'Revenue sold since sales began.'));
 g.appendChild(sbK('Estimated for the year',sbMoney(b.full.rev),'The '+n1(b.weeksLeft)+' weeks left, at the last 4 weeks\' pace.'));
 g.appendChild(sbK('From returning customers',p0(b.returningShare),sbMoney(b.full.retRev)+' of the year.'));
 g.appendChild(sbK('New leads this year',n0(b.full.leads),'Estimated for the whole year.'));
 g.appendChild(sbK('Close rate',p0(b.closeRate),'New customer jobs over new leads. Approximate.'));
 g.appendChild(sbK('Average new job',sbMoney(b.avgNew),n0(b.full.newJobs)+' jobs from new customers.'));
 p.appendChild(g);

 /* The three cases */
 var heads=['Change on this year (%)'].concat(d.sc.map(function(s){return s.name}));
 var rows=[['leads','New leads'],['close','Close rate'],['job','Average job'],['repeat','Returning revenue']].map(function(f){
  return [f[1]].concat(d.sc.map(function(s,i){I.sc[i]=I.sc[i]||{};var x=input('num',s[f[0]]);x.setAttribute('aria-label',f[1]+', '+s.name);I.sc[i][f[0]]=x;return x}))});
 var t1=sbTable(heads,rows);t1.classList.add('sb-plan-t');
 function line(label,f,hi){return [label].concat(d.out.map(function(o){return hi?{hi:1,v:f(o)}:f(o)}))}
 var res=[line('New leads',function(o){return n0(o.leads)}),line('Jobs from new customers',function(o){return n0(o.newJobs)}),line('New customer revenue',function(o){return sbMoney(o.newRev)}),
  line('Returning customer revenue',function(o){return sbMoney(o.retRev)}),line('Jobs in total',function(o){return n0(o.jobs)}),line('Total revenue',function(o){return sbMoney(o.rev)},1),line('Against this year',function(o){return chg(o.change)})];
 if(d.laborRate!=null){res.push(line('Crew labor at '+p0(d.laborRate)+' of revenue',function(o){return sbMoney(o.labor)}));res.push(line('Left after crew labor',function(o){return sbMoney(o.margin)},1))}
 var c1=sbCard(d.year+' revenue forecast',[el('div','sb-plan-hint',d.savedForAll?'Showing the figures saved for everyone.':'Nothing saved yet. These are starting guesses, so type over them.'),t1,
  acts([reset('Reset to the starting guesses',function(body){body.sc=d.defaults.sc})]),gap(sbTable([''].concat(d.sc.map(function(s){return s.name})),res)),
  hint('Leaves out materials, overhead, owner pay, commission, marketing and tax, so "left after crew labor" is not profit. Santa\'s Lights only.'),saveBtn()]);
 p.appendChild(gap(c1));

 /* Reaching a revenue goal */
 I.target=input('num',plan.target,120);I.startMonth=select(d.months.map(function(m,i){return [i+1,m]}),plan.startMonth);I.perMonth=input('num',plan.perMonth,80);I.crews=input('num',plan.crews,70);
 I.spread=select([['level','Level the year, quiet months first'],['even','Evenly over the months chosen']],d.spread);I.months=input('num',plan.months,70);I.workDays=input('num',plan.workDays==null?21:plan.workDays,70);
 var form=el('div','sb-form',null,[field('Revenue goal ($)',I.target),field('Spread the work',I.spread),field('First month',I.startMonth),field('Months sold over',I.months),field('Permanent jobs a month',I.perMonth),field('Crews',I.crews),field('Working days a month, each crew',I.workDays)]);
 var kids=[form];
 var k2=el('div','grid g4');
 k2.appendChild(sbK('Christmas and returning',sbMoney(d.seasonal),'Expected from the current business, month by month below.'));
 if(gp.covered){k2.appendChild(sbK('Gap to fill','$0','Christmas and returning revenue already reaches '+sbMoney(plan.target)+'.','Covered','g'))}
 else{k2.appendChild(sbK('Gap to fill',sbMoney(gp.gap),'From permanent, bistro and event work.'));
  k2.appendChild(sbK('Jobs needed',gp.jobs!=null?n0(gp.jobs):'-',gp.jobs!=null?'In total, off season.':'Enter an average job below.'));
  k2.appendChild(sbK('Jobs a month',dash(gp.perMonth,n0),'Over '+(Number(plan.months)||1)+' months.'))}
 kids.push(gap(k2));
 var kt=sbTable(['Kind of work','Share of gap (%)','Average job ($)','Revenue','Jobs','A month','A week','Leads needed'],gp.rows.map(function(r,i){
  var kd=d.kinds[i]||{avg:0};var m=input('num',plan.mix[r.name]);m.setAttribute('aria-label','Share of the gap, '+r.name);I.mix[r.name]=m;
  var a=input('num',plan.avg[r.name]);a.placeholder=kd.avg?String(Math.round(kd.avg)):'enter';a.setAttribute('aria-label','Average job, '+r.name);I.avg[r.name]=a;
  return [r.name,m,a,sbMoney(r.revenue),{hi:1,v:dash(r.jobs,n0)},dash(r.perMonth,n0),dash(r.perWeek,n1),dash(r.leads,n0)]}));
 kt.classList.add('sb-plan-t');kids.push(gap(kt));
 if(Math.round(gp.mixTotal)!==100)kids.push(el('p','sb-plan-hint',null,[el('span','tag o','The shares add up to '+Math.round(gp.mixTotal)+'%, not 100%')]));
 d.kinds.forEach(function(kd){var s=kd.stats;if(!s)return;kids.push(hint(kd.name+' sold so far with the product tag: '+s.jobs+(s.jobs===1?' job':' jobs')+', average '+sbMoney(s.avg)+', middle '+sbMoney(s.mid)+', smallest '+sbMoney(s.min)+', largest '+sbMoney(s.max)+'.'+(s.tooFew?' Too few to use yet.':'')))});
 kids.push(hint('A blank average job uses the product tags on sold quotes once there are 3 of that kind. Until then permanent is $3,500, our estimate. Leads needed uses this year\'s close rate ('+p0(b.closeRate)+'), which is for all work.'));
 kids.push(saveBtn());
 p.appendChild(gap(sbCard('Reaching a revenue goal with off season work',kids)));

 if(!gp.covered){
  /* A steady number of permanent jobs a month */
  if(Number(plan.perMonth)>0){var cr=d.crew,permAvg=(d.kinds[0]||{}).avg||0,g3=el('div','grid g4');
   g3.appendChild(sbK('Per crew, a month',n1(cr.perCrewMonth),plan.crews+' crews.'));g3.appendChild(sbK('Per crew, a week',n1(cr.perCrewWeek),''));
   g3.appendChild(sbK('Jobs a year',n0(cr.perYear),cr.revenueYear!=null?sbMoney(cr.revenueYear)+' a year at '+sbMoney(permAvg)+' a job.':'Enter an average permanent job.',cr.shareOfGap!=null?Math.round(cr.shareOfGap*100)+'% of the gap':null,cr.shareOfGap>=1?'g':'o'));
   g3.appendChild(sbK('Leads a month needed',dash(cr.leadsPerMonth,n0),cr.neededAvg!=null?'To close the whole gap the average job would need to be '+sbMoney(cr.neededAvg)+'.':''));
   p.appendChild(gap(sbCard(plan.perMonth+' permanent jobs a month means',[g3])))}

  /* Crew days */
  var cd=d.cd,st=sbTable(['Permanent job size','Share of jobs (%)','Average price ($)','Crew days to install'],plan.sizes.map(function(x,i){
   var r={name:input('text',x.name),share:input('num',x.share),avg:input('num',x.avg),days:input('num',x.days)};r.name.className='sb-in sb-plan-nm';r.name.setAttribute('aria-label','Size name');I.sizes[i]=r;return [r.name,r.share,r.avg,r.days]}));
  st.classList.add('sb-plan-t');var ck=[st];
  if(cd.jobsPerMonth!=null){var g4=el('div','grid g4');
   g4.appendChild(sbK('Crew days a month',n0(cd.availableDays),plan.crews+' crews.'));
   g4.appendChild(sbK('Average job',sbMoney(cd.avgJob),n1(cd.avgDays)+' crew days each.'));
   g4.appendChild(sbK('Jobs to fill the crews',n0(cd.jobsPerMonth),'A month, needing about '+dash(cd.leadsPerMonth,n0)+' leads. '+sbMoney(cd.revenueMonth)+' a month, '+sbMoney(cd.revenueYear)+' a year.',cd.shareOfGap!=null?Math.round(cd.shareOfGap*100)+'% of the gap':null,cd.shareOfGap>=1?'g':'o'));
   var reach=cd.neededPerCrewDay!=null&&cd.perCrewDay?cd.perCrewDay>=cd.neededPerCrewDay:null;
   g4.appendChild(sbK('Earned per crew day',sbMoney(cd.perCrewDay),cd.neededPerCrewDay!=null?'The whole gap needs '+sbMoney(cd.neededPerCrewDay)+' a crew day.':'',reach==null?null:reach?'This mix reaches it':'Needs more big jobs',reach?'g':'r'));
   ck.push(gap(g4));
   if(Math.round(cd.shareTotal)!==100)ck.push(hint('The shares add up to '+Math.round(cd.shareTotal)+'%, so they are treated as proportions.'))}
  ck.push(hint('Sizes and days are starting guesses. Change them to what is true.'));ck.push(saveBtn());
  p.appendChild(gap(sbCard('Filling '+plan.crews+' crews, in crew days',ck)));

  /* Where the leads would come from: its own load, so the forecast shows first */
  var chBox=el('div');p.appendChild(gap(sbCard('Where the leads would come from',[chBox])));drawChannels(chBox,'quiet');

  /* Month by month */
  var used=d.usedKinds;
  if(d.spread==='level'){
   var mt=sbTable(['Month','Christmas and returning ($)','Off season work to add','Total'].concat(used.map(function(k){return k+' jobs'})).concat(['Leads needed']),d.level.map(function(mo,i){
    var x=input('num',Math.round(mo.xmas),110);x.was=x.value;x.setAttribute('aria-label','Christmas and returning revenue expected in '+mo.name);I.ov[i]=x;
    return [mo.name+(mo.typed?' *':''),x,{hi:1,v:sbMoney(mo.add)},sbMoney(mo.total)].concat(used.map(function(k){return {hi:1,v:dash(mo.jobs[k],n0)}})).concat([dash(mo.leads,n0)])}));
   mt.classList.add('sb-plan-t');
   p.appendChild(gap(sbCard('Month by month, levelling the year',[mt,hint('Each month starts as this year\'s real sales. Type over any month (* marks a typed one), or clear it to go back. Off season work goes to the quietest months first, up to about '+sbMoney(d.levelTo)+' a month.'),
    acts([reset('Reset the months (January zero)',function(body){body.plan.ov={0:0}}),reset('Use this year for every month',function(body){body.plan.ov={}})]),saveBtn()])))}
  else if(d.monthly.length){
   var foot=['Total'].concat(used.map(function(k){var r=gp.rows.filter(function(x){return x.name===k})[0];return r&&r.jobs!=null?n0(r.jobs):'-'})).concat([sbMoney(gp.gap),sbMoney(gp.gap),dash(d.evenLeads,n0)]);
   var et=sbTable(['Month'].concat(used.map(function(k){return k+' jobs'})).concat(['Revenue to sell','Running total','Leads needed']),d.monthly.map(function(mo){
    return [mo.name].concat(used.map(function(k){return {hi:1,v:dash(mo.jobs[k],n0)}})).concat([sbMoney(mo.revenue),sbMoney(mo.running),dash(mo.leads,n0)])}),foot);
   p.appendChild(gap(sbCard('Month by month',[et,hint('The same amount every month. Treat it as the pace to aim for.')])))}
 }
}
function drawChannels(box,period){
 sbLoad(box,sbGet('plan/channels',{period:period}),function(c){
  var G={};var sg=el('div','seg');[['quiet','Quiet months'],['year','Whole year so far']].forEach(function(x){var bt=el('button',c.period===x[0]?'on':'',x[1]);bt.onclick=function(){drawChannels(box,x[0])};sg.appendChild(bt)});
  box.appendChild(sg);box.appendChild(hint(sbDay(c.from)+' to '+sbDay(c.to)+'. Each channel\'s own results for all work, with how much you think it could grow.'));
  if(!c.rows.length){box.appendChild(el('div','empty','No leads or spend in this stretch yet.'));return}
  var t=sbTable(['Channel','Leads a month now','Close rate','Cost per lead','Grow by (%)','Leads a month then','Jobs a month','Extra spend a month'],c.rows.map(function(r){
   var x=input('num',c.growth[r.channel]==null?0:c.growth[r.channel]);x.setAttribute('aria-label','Growth, '+r.channel);G[r.channel]=x;
   return [r.channel,n1(r.now),r.close?Math.round(r.close*100)+'%':'-',r.costPerLead!=null?sbMoney(r.costPerLead):'free',x,n1(r.then),{hi:1,v:n1(r.jobs)},r.extraSpend!=null?sbMoney(r.extraSpend):'-']}),
   ['Total',n1(c.leadsNow),'','','',n1(c.leadsThen),n1(c.jobsThen),sbMoney(c.extraSpend)]);
  t.classList.add('sb-plan-t');box.appendChild(gap(t));
  var g=el('div','grid g4');
  if(c.need.jobs!=null)g.appendChild(sbK('Crews need',n0(c.need.jobs)+' jobs',c.need.leads!=null?'A month, about '+n0(c.need.leads)+' leads.':'A month.'));
  g.appendChild(sbK('This plan gives',n1(c.jobsThen)+' jobs','A month, from '+n1(c.leadsThen)+' leads.'+(c.revenueThen!=null?' About '+sbMoney(c.revenueThen)+' a month at '+sbMoney(c.need.avgJob)+' a job.':''),c.shortJobs==null?null:c.shortJobs>0?n1(c.shortJobs)+' jobs a month short':'That covers it',c.shortJobs>0?'r':'g'));
  box.appendChild(gap(g));
  if(c.partial)box.appendChild(hint('There are more records than one load can read, so the oldest customers may be missing here.'));
  box.appendChild(hint('Extra spend is only for channels that cost money, at today\'s cost per lead. New customers only.'));
  var msg=el('span','sb-plan-hint');var bt=button('Save growth and update','pri',function(){var gr={};Object.keys(G).forEach(function(k){gr[k]=G[k].value});
   save(bt,msg,sbPost('plan/channels',{growth:gr,period:c.period}),function(){drawChannels(box,c.period)})});
  box.appendChild(acts([bt,msg]))})}

/* ---------- Goals ---------- */
var TONE={good:['On track','g',''],warn:['Watch','o','orange'],bad:['Behind','r','red']};
function goalRow(g){
 var v=el('div','v',g.value);if(g.target)v.appendChild(el('small',null,'of '+g.target));
 var kids=[el('div','sb-lab',g.label+(g.custom?' (yours)':'')),v];
 if(g.pct!=null){var bar=el('div','sb-bar '+(g.tone?TONE[g.tone][2]:''));var f=el('i');f.style.width=Math.max(0,Math.min(100,g.pct*100))+'%';bar.appendChild(f);
  if(g.mark!=null){var m=el('b');m.style.left=Math.max(0,Math.min(100,g.mark*100))+'%';m.title='Where the calendar says it should be today';bar.appendChild(m)}kids.push(bar)}
 var n=el('div','n');if(g.tone)n.appendChild(el('span','tag '+TONE[g.tone][1],TONE[g.tone][0]));n.appendChild(document.createTextNode(g.note||''));kids.push(n);
 return el('div','sb-plan-goal',null,kids)}
function goalsTab(p){sbLoad(p,sbGet('plan/goals'),function(d){drawGoals(p,d)})}
function drawGoals(p,d,editing){
 function redraw(nd,unit){var y=scrollTop();p.textContent='';drawGoals(p,nd,unit);keepScroll(y)}
 p.appendChild(sbCard('Company goal: Santa\'s Lights',[goalRow(d.company)]));
 var grid=el('div','grid g2');grid.classList.add('sb-plan-gap');
 d.units.forEach(function(u){
  var head=el('div','sb-h',null,[el('h3',null,u.title)]);var card=el('div','card',null,[head]);
  if(editing===u.key){editGoals(card,u,d,redraw)}
  else{head.appendChild(button('Add or edit goals','sm',function(){redraw(d,u.key)}));
   if(!u.goals.length)card.appendChild(el('div','sb-plan-hint','Nothing to show yet.'));
   u.goals.forEach(function(g){card.appendChild(goalRow(g))})}
  grid.appendChild(card)});
 p.appendChild(grid);p.appendChild(hint('The tick on a bar is where the calendar says it should be today. Goals marked (yours) are typed in by hand, so update "where we are now" yourself.'))}
function editGoals(card,u,d,redraw){
 var drafts=d.custom.filter(function(c){return c.unit===u.key}).map(function(c){return {id:c.id,label:c.label,kind:c.kind,target:String(c.target),current:String(c.current),lower_is_better:!!c.lower_is_better,start_date:c.start_date||'',due_date:c.due_date||''}});
 var listBox=el('div');card.appendChild(listBox);
 function draw(){listBox.textContent='';
  if(!drafts.length)listBox.appendChild(el('div','sb-plan-hint','No goals of your own for '+u.title+' yet. Add one below.'));
  drafts.forEach(function(g,i){
   function bind(node,k,check){node[check?'onchange':'oninput']=function(){g[k]=check?node.checked:node.value};return node}
   var lab=bind(input('text',g.label,180),'label');lab.placeholder='e.g. Booked estimates';
   var kind=select([['number','A number'],['money','Dollars'],['percent','A percentage']],g.kind);kind.onchange=function(){g.kind=kind.value};
   var ck=el('input');ck.type='checkbox';ck.checked=g.lower_is_better;bind(ck,'lower_is_better',1);
   var lk=el('label','sb-plan-ck');lk.appendChild(ck);lk.appendChild(document.createTextNode('Lower is better (a limit)'));
   listBox.appendChild(el('div','sb-plan-row',null,[field('Goal',lab),field('Measured in',kind),field('Target',bind(input('num',g.target,90),'target')),field('Where we are now',bind(input('num',g.current,90),'current')),
    field('Starts (optional)',bind(input('date',g.start_date),'start_date')),field('Due (optional)',bind(input('date',g.due_date),'due_date')),lk,button('Remove','sm',function(){drafts.splice(i,1);draw()})]))})}
 draw();
 var msg=el('span','sb-plan-hint');
 var sv=button('Save','pri',function(){save(sv,msg,sbPost('plan/goals',{unit:u.key,goals:drafts}),function(nd){redraw(nd)})});
 card.appendChild(acts([button('Add a goal','',function(){drafts.push({label:'',kind:'number',target:'',current:'',lower_is_better:false,start_date:'',due_date:''});draw()}),sv,button('Cancel','',function(){redraw(d)}),msg]))}

/* ---------- Settings ---------- */
var S_GROUPS=[
 ['Season and goals',[
  ['season_start','Season start','date','Production, labor and the revenue goal count from here.'],
  ['sales_start','Count sales from','date','Sales, quotes and close rate count from here. Empty means the season start.'],
  ['season_end','Season end','date'],['revenue_goal','Revenue goal ($)','num'],['close_rate_goal','Close rate goal (%)','pct'],['review_goal_monthly','Reviews per month','num']]],
 ['Crew and selling',[
  ['daily_capacity','Crew capacity ($ installed per day)','num'],
  ['backlog_low_days','Keep selling below (days of work)','num','Under this the crew is running out of booked work.'],
  ['backlog_high_days','Stop selling above (days of work)','num','Over this the crew is overbooked.']]],
 ['Labor',[
  ['labor_rate_target','Labor rate target (%)','pct'],
  ['labor_tracking_start','Count labor and margin from','date','The day crews started using timesheets.'],
  ['labor_fixed_weekly','Fixed weekly pay ($ per week)','num','Added for every week since the date above, whatever the hours.'],
  ['labor_fixed_until','Fixed weekly pay ends','date','The last day it counts. Empty while it is still going.'],
  ['labor_hourly_rate','Fallback $ per hour','num','Only for someone with no rate below or in Jobber.'],
  ['labor_rates','Pay rates per hour','text','Name=rate, comma separated. * is everyone else. Example: Tyler=25, Carlos=0, *=23'],
  ['labor_excluded','Left out of labor','text','Names as in Jobber, comma separated (not employees).']]],
 ['Sales team targets',[
  ['sales_quotes_per_day','Quotes each person sends per day','num','0 means no target.'],
  ['sales_revenue_per_week','Revenue each person sells per week ($)','num','0 means no target.'],
  ['sales_revenue_min','Weekly minimum for each rep ($)','num','0 means no minimum.'],
  ['review_start','First review week starts on','date','Reviews run in 7 day blocks from this day.']]],
 ['Lead sources and reviews',[
  ['lead_tag_rules','Lead source from tags','text','"tag text = Lead source", comma separated, most important first. The first rule that matches any of a client\'s tags decides. "tag = (jobber)" means use Jobber\'s Lead source field.'],
  ['spend_map','Budget line = lead source','text','For a budget line named differently from its lead source. Example: Google LSA = Google'],
  ['google_place_id','Google Place ID (for reviews)','text','Starts ChIJ. With it the review count updates itself every night.']]]];
var C_FIELDS=[
 ['weekly_allowance','Weekly allowance until the new terms ($)','num','The old rate. It still counts for every day before the new terms, so do not set it to 0 to stop it.'],
 ['threshold','Threshold per cycle until the new terms ($)','num','Still applies to sales that qualified before the new terms.'],
 ['cycle_days','Cycle length (days)','num'],
 ['change_from','New terms start on','date','From this day the two boxes after it replace the allowance and threshold.'],
 ['after_allowance','Weekly allowance from then ($)','num','Empty keeps it as it is. 0 stops it.'],
 ['after_threshold','Threshold per cycle from then ($)','num','Empty keeps it. 0 means commission from the first dollar.'],
 ['company_rate','Commission on company leads (%)','pct'],['self_rate','Commission on self generated leads (%)','pct'],
 ['accelerator','Accelerator milestone ($ cumulative)','num','Sales above this earn the higher rates.'],
 ['company_rate_accel','Company leads above the milestone (%)','pct'],['self_rate_accel','Self generated above the milestone (%)','pct'],
 ['term_end','Agreement ends','date'],
 ['cycle_starts','Cycle start dates','text','Optional. Dates each cycle starts for everyone, like 2026-11-13, 2026-12-13. Add one each month. Empty counts cycles from each rep\'s start date.'],
 ['self_sources','Lead sources that count as self generated','text','Names as in Jobber, comma separated. Anything else is a company lead.']];
function shown(kind,v){if(kind==='pct')return v==null||v===''?'':String(Math.round(Number(v)*10000)/100);if(kind==='num')return v==null||v===''?'':String(Number(v));return v==null?'':String(v)}
function fieldSet(fields,values,keep){var box=el('div','sb-form');box.style.alignItems='flex-start';fields.forEach(function(f){
  var x=input(f[2]==='pct'?'num':f[2],shown(f[2],values[f[0]]),f[2]==='text'?null:f[2]==='date'?null:120);keep[f[0]]=x;
  var l=field(f[1],x,f[2]==='text'?'sb-plan-wide':null);if(f[3]){var h=el('span',null,f[3]);h.style.fontWeight='400';h.style.maxWidth=f[2]==='text'?'none':'230px';h.style.whiteSpace='normal';l.appendChild(h)}box.appendChild(l)});return box}
function read(keep){var o={};Object.keys(keep).forEach(function(k){o[k]=keep[k].value});return o}
/* A list of lines that can be added to, changed and removed. cols: [key, label, kind, width]. */
function lines(rows,cols,empty){var box=el('div');
 function draw(){box.textContent='';if(!rows.length)box.appendChild(el('div','sb-plan-hint',empty));
  rows.forEach(function(r,i){var kids=cols.map(function(c){
    if(c[2]==='check'){var ck=el('input');ck.type='checkbox';ck.checked=r[c[0]]!==false;ck.onchange=function(){r[c[0]]=ck.checked};var lk=el('label','sb-plan-ck');lk.appendChild(ck);lk.appendChild(document.createTextNode(c[1]));return lk}
    var x=input(c[2],r[c[0]],c[3]);x.oninput=function(){r[c[0]]=x.value};return field(c[1],x)});
   kids.push(button('Remove','sm',function(){rows.splice(i,1);draw()}));box.appendChild(el('div','sb-plan-row',null,kids))})}
 draw();return {node:box,draw:draw}}
function settingsTab(p){sbLoad(p,sbGet('plan/settings'),function(d){drawSettings(p,d)})}
function drawSettings(p,d){
 function redraw(nd){var y=scrollTop();p.textContent='';drawSettings(p,nd);keepScroll(y)}
 function saver(text,path,bodyFn){var msg=el('span','sb-plan-hint');var bt=button(text,'pri',function(){save(bt,msg,sbPost(path,bodyFn()),redraw)});return {bt:bt,msg:msg}}
 var s=d.settings,keep={};

 /* The settings row */
 var kids=[];S_GROUPS.forEach(function(g){kids.push(el('div','sb-lab',g[0]));kids[kids.length-1].style.margin='16px 0 8px';kids.push(fieldSet(g[1],s,keep))});
 var tagIn=input('text','');tagIn.placeholder='Tags to try, comma separated';var tagOut=el('div');
 var tagBt=button('Check these tags','sm',function(){tagOut.textContent='';sbPost('plan/tags',{tags:tagIn.value,rules:keep.lead_tag_rules.value}).then(function(r){
   if(!r.tags.length){tagOut.appendChild(hint('Type one or more tags first.'));return}
   tagOut.appendChild(sbTable(['Tag in Jobber','Lead source','Lighting'],r.tags.map(function(t){return [t.tag,t.source||(t.status?'Not a source':t.lighting?'-':'Not mapped'),t.lighting||(t.status?'Not a product':'-')]})))}).catch(function(e){tagOut.appendChild(hint(e.message))})});
 kids.push(el('div','sb-form',null,[field('Try the tag rules above ('+d.tagRules+' saved)',tagIn,'sb-plan-wide'),tagBt]));kids[kids.length-1].style.marginTop='12px';kids.push(tagOut);
 var s1=saver('Save settings','plan/settings',function(){return {fields:read(keep)}});kids.push(acts([s1.bt,s1.msg]));
 p.appendChild(sbCard('Goals and settings',kids));

 /* Payroll labor */
 var pay=d.payroll.map(function(r){return {id:r.id,from_date:r.from_date,to_date:r.to_date,amount:String(r.amount),note:r.note||''}});
 var pl=lines(pay,[['from_date','From','date'],['to_date','Until','date'],['amount','On site labor ($)','num',110],['note','Note','text',180]],'No payroll lines yet.');
 var s2=saver('Save payroll lines','plan/payroll',function(){return {rows:pay}});
 p.appendChild(sbCard('On site labor from payroll (Gusto)',[hint('The real cost of the on site crew for a stretch of days. For those days it replaces the timesheet estimate in Labor rate and Margin. Add a line after each payroll run.'),pl.node,
  acts([button('Add a payroll line','',function(){var last=pay[pay.length-1],next='';if(last&&last.to_date){var t=Date.parse(last.to_date+'T00:00:00Z');if(!isNaN(t))next=new Date(t+86400000).toISOString().slice(0,10)}pay.push({from_date:next,to_date:'',amount:'',note:''});pl.draw()}),s2.bt,s2.msg])]));

 p.appendChild(sbCard('Sales team pay',[hint('The sales agreement and who is on the team are under Sales, on the Commission and pay tab.')]));

 /* Marketing budget */
 var bud=d.budget.map(function(r){return {id:r.id,channel:r.channel,amount:String(Number(r.amount)||0),detail:r.detail||''}});
 var total=el('b',null,sbMoney(d.budgetTotal));
 var bl=lines(bud,[['channel','Channel','text',190],['amount','Budget ($)','num',110],['detail','Detail','text',220]],'No budget lines yet.');
 function addUp(){total.textContent=sbMoney(bud.reduce(function(a,r){return a+(parseFloat(String(r.amount).replace(/[$,]/g,''))||0)},0))}
 bl.node.addEventListener('input',addUp);bl.node.addEventListener('click',function(){setTimeout(addUp,0)});
 var s4=saver('Save marketing budget','plan/budget',function(){return {rows:bud}});
 var tot=el('p','sb-plan-hint','Total budget ');tot.appendChild(total);tot.appendChild(document.createTextNode('. The plan, not what has been spent ('+sbMoney(d.spent)+' entered this season).'));
 p.appendChild(sbCard('Marketing budget',[bl.node,tot,acts([button('Add a channel','',function(){bud.push({channel:'',amount:'0',detail:''});bl.draw()}),s4.bt,s4.msg])]));

 /* Last season */
 var LS=[['revenue_sold','Revenue sold ($)'],['revenue_completed','Work completed ($)'],['jobs_sold','Jobs sold'],['jobs_completed','Jobs completed'],['labor_cost','Labor cost ($)']],cells=[];
 var lt=sbTable(['Month'].concat(LS.map(function(c){return c[1]})),d.lastSeason.map(function(r,i){cells[i]={};return [monthName(r.month)].concat(LS.map(function(c){var x=input('num',r[c[0]]);x.setAttribute('aria-label',c[1]+', '+monthName(r.month));cells[i][c[0]]=x;return x}))}));
 lt.classList.add('sb-plan-t');
 var s5=saver('Save last season','plan/lastseason',function(){return {rows:d.lastSeason.map(function(r,i){var o={month:r.month};LS.forEach(function(c){o[c[0]]=cells[i][c[0]].value});return o})}});
 p.appendChild(sbCard('Last season\'s figures (from the books)',[hint('Last season\'s real totals for each month, for the year over year comparison. An empty box uses Jobber\'s own record.'),lt,acts([s5.bt,s5.msg])]));

 /* How the numbers are worked out */
 var rate=Number(s.labor_hourly_rate)||0;
 var how=[
  ['Where it comes from','Jobber: clients, quotes, jobs, job costs, timesheets, payments and lead sources. Reviews, marketing spend, the budget, the plans, your own goals and yellow slips are typed in here.'],
  ['The season',sbDay(s.season_start)+' to '+sbDay(s.season_end)+'. Everything counts on the day it happened, Sacramento time. Sales, quotes and close rate count from '+sbDay(s.sales_start||s.season_start)+'.'],
  ['Revenue vs goal','Jobs whose end date is in the season, up to today. Green at 95% or more of where the calendar says we should be, orange from 75%, red below.'],
  ['Close rate','Quotes approved over quotes sent. A sale later cancelled comes back out of sold but still counts as a quote sent.'],
  ['Labor rate','Labor cost over the revenue of jobs with timesheets, from '+(s.labor_tracking_start?sbDay(s.labor_tracking_start):'the day timesheets started')+'. Hours are priced at the pay rates above, then Jobber\'s rate, then the fallback ('+(rate?sbMoney(rate)+' an hour':'not set')+'). A payroll line replaces the estimate for its days.'],
  ['Margin','Revenue of finished jobs with costs, less their labor, materials and expenses.'],
  ['Backlog','Work scheduled to end after today, over the crew\'s daily capacity. Jobs need an end date in Jobber to count.'],
  ['Average job','Revenue sold over jobs sold this season.'],
  ['Returning customers','Jobs sold to a client who already had a job before the season began. They always count as existing customers, whatever their lead source says.'],
  ['Lead sources','Read from a client\'s Jobber tags first, using the tag rules above, then Jobber\'s Lead source field. A $0 sale never counts.'],
  ['Channels','Spend is the budget line with the same name as the source, so it is the plan and not money spent. Return is revenue over spend.'],
  ['Install speed','Hours on a finished job over the people who logged time, then the middle value across jobs. Lower is faster.'],
  ['Sales pay','An estimate from Jobber to match the sales agreement, not payroll. A sale counts once it is approved and the deposit is in.'],
  ['Forecast','This year is sold so far plus the rest of the season at the last 4 weeks\' pace. Next year is leads x close rate x average job, plus returning revenue, each moved by your percentages.'],
  ['What it cannot know','Materials with no cost in Jobber, labor on jobs with no timesheets, work booked outside Jobber, and tax, discounts or chargebacks inside quote totals.']];
 var ul=el('ul','sb-plan-how');how.forEach(function(h){var li=el('li');li.appendChild(el('b',null,h[0]+': '));li.appendChild(document.createTextNode(h[1]));ul.appendChild(li)});
 p.appendChild(sbCard('How the numbers are worked out',[ul]));
}

sbTab('sales','forecast','Forecast',forecastTab,20);
sbTab('goals','goals','Goals',goalsTab,0);
sbTab('goals','edit','Settings',settingsTab,5);
`;
