/** Browser code for the scoreboard's Marketing tabs: Channels, Lead sources, New leads and Spend. It runs after the dashboard's own script, so el, api, sbTab and the sb helpers are there. No backticks and no dollar-brace inside. */
export const JS = String.raw`
var RANGES=[['inseason','In season'],['year','Year to date'],['offseason','Out of season']];
var range='inseason',planPeriod='quiet';
function money(v){if(v==null)return '-';var n=Number(v)||0;if(Math.abs(n)<10&&Math.round(n)!==n)return '$'+n.toFixed(2);return sbMoney(n)}
function pc(v,t){return t>0?Math.round(v/t*100)+'%':'-'}
function cr(v){return v==null?'-':Math.round(v*100)+'%'}
function x1(v){return v==null?'-':(Math.round(v*10)/10)+'x'}
function n0(v){return Math.round(v).toLocaleString('en-US')}
function n1(v){return String(Math.round(v*10)/10)}
function cell(main,subs,red){var d=el('div',null,null,[el('div',null,main)]);(subs||[]).forEach(function(s){if(s)d.appendChild(el('div','sub',s))});if(red)d.style.color='var(--bad)';return d}
function seg(opts,cur,pick){var s=el('div','seg');s.style.maxWidth='100%';s.style.overflowX='auto';opts.forEach(function(o){var b=el('button',o[0]===cur?'on':'',o[1]);b.style.whiteSpace='nowrap';b.onclick=function(){pick(o[0])};s.appendChild(b)});return s}
function head(segEl,text){var h=el('div',null,null,[segEl,el('span','sub',text)]);h.style.cssText='display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:16px';return h}
function link(url,text){if(!url||!/^https?:\/\//.test(url))return null;var a=el('a',null,text);a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.style.color='var(--blue)';return a}
function openCell(n,v,old){return n?cell(String(n),[money(v)+(old?', '+old+' over 30 days':'')]):'-'}
function days(a,b){return a===b?sbDay(a):sbDay(a)+' to '+sbDay(b)}
function note(text){return el('div','sb-note',text)}

/* Channels */
function channels(p){sbLoad(p,sbGet('marketing/channels'),function(d){drawChannels(p,d)})}
function drawChannels(p,d){
 p.textContent='';var R=d.ranges[range]||d.ranges.inseason,t=R.tot;
 p.appendChild(head(seg(RANGES,range,function(k){range=k;drawChannels(p,d)}),days(R.from,R.to)));
 var rows=R.channels.map(function(c){return [c.channel,String(c.leads),pc(c.leads,t.leads),{hi:1,v:String(c.sold)},cr(c.closeRate),openCell(c.openCount,c.openValue,c.openOld),{hi:1,v:money(c.revenue)},pc(c.revenue,t.revenue),cell(money(c.spend),null,c.over),cell(x1(c.returnOnSpend),null,c.over)]});
 var openTot=t.openCount?t.openCount+' ('+money(t.openValue)+(t.openOld?', '+t.openOld+' over 30 days':'')+')':'-';
 var c1=sbCard('By channel',[R.channels.length?sbTable(['Channel','New leads','% of leads','Jobs sold','Close rate','Open quotes','Revenue','% of revenue','Spend','Return'],rows,['Total',String(t.leads),'100%',String(t.sold),cr(t.closeRate),openTot,money(t.revenue),'100%',money(R.spendMatched),'']):el('div','empty','No leads or sales in this period.')]);
 var ns=R.noSource;if(ns.newJobs+ns.earlierJobs>0)c1.appendChild(note(ns.earlierJobs+' jobs ('+money(ns.earlierRevenue)+') from clients added earlier with no lead source count as Existing customers. '+ns.newJobs+' ('+money(ns.newRevenue)+') from new clients with none show as Not set: choose a lead source in Jobber.'));
 p.appendChild(c1);
 var srows=R.sources.map(function(r){var ns2=r.source==='Not set';var nm=cell(r.source,[ns2||r.channel===r.source?null:r.channel]);if(ns2)nm.style.color='var(--mute)';
  return [nm,String(r.leads),pc(r.leads,t.leads),{hi:1,v:String(r.sold)},cr(r.closeRate),openCell(r.openCount,r.openValue,r.openOld),{hi:1,v:cell(money(r.revenue),[r.avgJob!=null?money(r.avgJob)+' a job':null])},pc(r.revenue,t.revenue),cell(money(r.spend),[r.costPerLead!=null?money(r.costPerLead)+' a lead':null,r.costPerSale!=null?money(r.costPerSale)+' a sale':null],r.over),cell(x1(r.returnOnSpend),null,r.over),r.verdict[1]?el('span','tag '+(r.verdict[0]||''),r.verdict[1]):'']});
 var c2=sbCard('By lead source, most revenue first',[R.sources.length?sbTable(['Lead source','New leads','% of leads','Jobs sold','Close rate','Open quotes','Revenue','% of revenue','Spend','Return','Verdict'],srows,['Total',String(t.leads),'100%',String(t.sold),cr(t.closeRate),openTot,money(t.revenue),'100%',money(R.spendMatched),'','']):el('div','empty','No leads or sales in this period.')]);
 if(R.unmatched.length)c2.appendChild(note(money(R.unmatchedTotal)+' of the budget has no leads yet, so it shows as its own row: '+R.unmatched.map(function(u){return u.line+' ('+money(u.amount)+')'}).join(', ')+'. If a line is only named differently from its lead source, add it in Settings under Budget line = lead source.'));
 c2.appendChild(note('Spend is the budget line with the same name, not money actually spent. Close rate is jobs sold over new leads, blank under 5 leads. Open quotes are still waiting for an answer. Return is revenue over spend: Strong 5x or more, OK 2x to 5x, Weak under 2x. A $0 sale never counts.'));
 p.appendChild(c2);
 var pcard=sbCard('Where the leads would come from',[]);p.appendChild(pcard);drawPlan(pcard,d);
}
function growthNow(d){var g={},k,s={};try{s=(JSON.parse(localStorage.getItem('sbd-mkt-growth')||'null')||{}).growth||{}}catch(e){s={}}for(k in d.plan.growth)g[k]=d.plan.growth[k];for(k in s)g[k]=s[k];return g}
function drawPlan(card,d){
 var P=d.plan,base=planPeriod==='quiet'?P.quiet:P.year,growth=growthNow(d);
 while(card.childNodes.length>1)card.removeChild(card.lastChild);
 card.appendChild(head(seg([['quiet','Quiet months'],['year','Whole year so far']],planPeriod,function(k){planPeriod=k;drawPlan(card,d)}),days(base.from,base.to)));
 var box=el('div');card.appendChild(box);
 sbLoad(box,sbPost('marketing/plan',{channels:base.channels,months:base.months,growth:growth,needJobs:P.need.needJobs,needLeads:P.need.needLeads,avgJob:P.need.avgJob}),function(pl){
  var rows=pl.rows.map(function(r){var inp=el('input','sb-in');inp.type='number';inp.inputMode='decimal';inp.value=growth[r.channel]==null?0:growth[r.channel];inp.style.width='76px';inp.setAttribute('aria-label','Growth, '+r.channel);
   inp.onchange=function(){growth[r.channel]=inp.value===''?'':Number(inp.value);try{localStorage.setItem('sbd-mkt-growth',JSON.stringify({growth:growth}))}catch(e){}drawPlan(card,d)};
   return [r.channel,n1(r.now),r.close?Math.round(r.close*100)+'%':'-',r.costPerLead!=null?money(r.costPerLead):'free',inp,n1(r.then),{hi:1,v:n1(r.jobs)},r.extraSpend!=null?money(r.extraSpend):'-']});
  box.appendChild(pl.rows.length?sbTable(['Channel','Leads a month now','Close rate','Cost per lead','Grow by (%)','Leads a month then','Jobs a month','Extra spend a month'],rows,['Total',n1(pl.leadsNow),'','','',n1(pl.leadsThen),n1(pl.jobsThen),money(pl.extraSpend)]):el('div','empty','No leads in this period.'));
  var g=el('div','grid g4');g.style.marginTop='16px';
  if(P.need.needJobs!=null)g.appendChild(sbK('Crews need',n0(P.need.needJobs)+' jobs','A month'+(P.need.needLeads!=null?', about '+n0(P.need.needLeads)+' leads.':'.')));
  g.appendChild(sbK('This plan gives',n1(pl.jobsThen)+' jobs','A month, from '+n1(pl.leadsThen)+' leads.',pl.shortJobs==null?null:(pl.shortJobs>0?n1(pl.shortJobs)+' jobs a month short':'Covers it'),pl.shortJobs>0?'r':'g'));
  if(pl.revenueThen!=null)g.appendChild(sbK('Revenue a month',money(pl.revenueThen),'At '+money(P.need.avgJob)+' a job.'));
  box.appendChild(g);
  box.appendChild(note('All work, new customers only. Quiet months are before the season, when permanent work has to be found. Extra spend is only for channels that cost money, at today’s cost per lead. The crew figures come from the forecast'+(P.need.fromSaved?'.':' (starting guesses until a forecast is saved).')));
 });
}

/* Lead sources */
function p1(v){return Math.round(v*1000)/10+'%'}
var showAllMissing=false;
function sources(p){sbLoad(p,sbGet('marketing/leadsources'),function(d){drawSources(p,d)})}
function drawSources(p,d){
 p.textContent='';var R=d.ranges[range]||d.ranges.inseason;
 p.appendChild(head(seg([RANGES[0],RANGES[2],RANGES[1]],range,function(k){range=k;drawSources(p,d)}),days(R.from,R.to)));
 var kids=[];
 if(R.notSet.leads>0){var w=el('div',null,null,[el('span','tag o',R.notSet.leads+(R.notSet.leads===1?' lead has':' leads have')+' no lead source yet'+(R.notSet.jobs>0?', and '+R.notSet.jobs+(R.notSet.jobs===1?' sale':' sales')+' came from clients with none':''))]);w.style.marginBottom='10px';kids.push(w)}
 var rows=R.rows.map(function(r){var nm=el('div',null,r.source);var bar=el('div'),fill=el('i');bar.style.cssText='height:4px;background:var(--line);border-radius:2px;margin-top:5px;min-width:90px';fill.style.cssText='display:block;height:4px;border-radius:2px;background:var(--brand);width:'+(r.leads/R.top*100)+'%';bar.appendChild(fill);nm.appendChild(bar);if(r.source==='Not set')nm.style.color='var(--mute)';
  return [nm,{hi:1,v:String(r.leads)},p1(r.leadShare),String(r.jobs),money(r.revenue),p1(r.revenueShare)]});
 kids.push(R.rows.length?sbTable(['Lead source','New leads','Share of leads','Jobs sold','Revenue sold','Share of revenue'],rows,['Total',String(R.totals.leads),'100%',String(R.totals.jobs),money(R.totals.revenue),'100%']):el('div','empty','No leads in this period.'));
 kids.push(note('New leads are clients added to Jobber in the period. Jobs and revenue are sales closed in the period, under the lead source of their client. A $0 sale never counts.'));
 p.appendChild(sbCard('Where the leads came from',kids));
 var M=d.missing||[],shown=showAllMissing?M:M.slice(0,50);
 var mk=[el('div','sub','New clients since '+(d.seasonStart?sbDay(d.seasonStart):'the season started')+'. Open each one in Jobber and pick where they came from. The list shrinks after the next refresh.')];
 if(!M.length)mk.push(el('div','empty','Every new client this season has a lead source.'));
 else{mk.push(sbTable(['Client','Added','Fix it'],shown.map(function(c){return [c.name||'Name not loaded yet',sbDay(c.day),link(c.url,'Open in Jobber')||'-']})));
  if(M.length>shown.length){var b=el('button','btn sm','Show all '+M.length);b.style.marginTop='10px';b.onclick=function(){showAllMissing=true;drawSources(p,d)};mk.push(b)}}
 p.appendChild(sbCard('Clients missing a lead source ('+M.length+')',mk));
}

/* New leads */
var nlFrom=null,nlTo=null;
function newLeads(p){sbLoad(p,sbGet('marketing/newleads',{from:nlFrom,to:nlTo}),function(d){drawNewLeads(p,d)})}
function drawNewLeads(p,d){
 nlFrom=d.from;nlTo=d.to;
 var cur='';d.presets.forEach(function(x){if(x[1]===d.from&&x[2]===d.to&&!cur)cur=x[0]});
 var sg=seg(d.presets.map(function(x){return [x[0],x[0]]}),cur,function(k){d.presets.forEach(function(x){if(x[0]===k){nlFrom=x[1];nlTo=x[2]}});newLeads(p)});sg.style.marginBottom='12px';p.appendChild(sg);
 var f=el('input','sb-in'),t=el('input','sb-in'),msg=el('span','sub','');f.type='date';t.type='date';f.value=d.from;t.value=d.to;f.max=d.to;t.min=d.from;t.max=d.today;
 function go(){if(!f.value||!t.value)return;if(f.value>t.value){msg.textContent='The first day is after the last day.';return}nlFrom=f.value;nlTo=t.value;newLeads(p)}
 f.onchange=go;t.onchange=go;
 var form=el('div','sb-form',null,[el('label',null,'From',[f]),el('label',null,'To',[t]),msg]);form.style.marginBottom='16px';p.appendChild(form);
 var g=el('div','grid g4');g.appendChild(sbK('New leads, '+days(d.from,d.to),String(d.total),''));g.appendChild(sbK('Sources',String(d.sourceCount),''));g.appendChild(sbK('No source yet',String(d.notSet),''));p.appendChild(g);
 p.appendChild(sbCard('Where they came from',[d.sources.length?sbTable(['Lead source','Leads','Share'],d.sources.map(function(s){var nm=el('span',null,s.source);if(s.source==='Not set')nm.style.color='var(--mute)';return [nm,{hi:1,v:String(s.count)},s.share+'%']}),['Total',String(d.total),'100%']):el('div','empty','No new leads in this period.')]));
 if(d.list.length)p.appendChild(sbCard('Who they were',[sbTable(['When','Client','Lead source'],d.list.map(function(l){var src=el('span',null,l.source);if(l.source==='Not set')src.style.color='var(--mute)';
  return [cell(sbDay(l.day),[l.time]),link(l.url,l.name||'Open in Jobber')||l.name||'-',src]})),note('A lead is a new client in Jobber, so a client already on the books is not counted again. A source reads Not set until someone chooses it in Jobber.')]));
}

/* Weekly marketing spend */
var spDate=null;
function spend(p,said){sbLoad(p,sbGet('marketing/spend',{date:spDate}),function(d){drawSpend(p,d,said)})}
function drawSpend(p,d,said){
 spDate=d.date;
 var g=el('div','grid g4');
 g.appendChild(sbK('Marketing budget',money(d.budget),d.weeks>0?'Over the '+d.weeks.toFixed(1)+' week season.':'No season dates set.'));
 g.appendChild(sbK('About a week',d.weeklyBudget>0?money(d.weeklyBudget):'-','Weeks with nothing saved start at this.'));
 g.appendChild(sbK('Entered this season',money(d.spentSeason),d.budget>0?pc(d.spentSeason,d.budget)+' of the budget.':''));p.appendChild(g);
 var dt=el('input','sb-in'),am=el('input','sb-in'),btn=el('button','btn pri','Save week'),msg=el('span','sub',said||'');
 dt.type='date';dt.value=d.date;am.type='number';am.inputMode='decimal';am.min='0';am.step='0.01';am.value=d.prefill;am.style.width='140px';
 dt.onchange=function(){if(dt.value){spDate=dt.value;spend(p)}};
 btn.onclick=function(){if(!dt.value){msg.textContent='Pick a date in the week.';return}btn.disabled=true;msg.textContent='Saving...';
  sbPost('marketing/spend',{date:dt.value,amount:am.value}).then(function(r){spend(p,'Saved '+money(r.amount)+' for the week of '+sbDay(r.week)+'.')}).catch(function(e){btn.disabled=false;msg.textContent='Could not save: '+e.message})};
 var form=el('div','sb-form',null,[el('label',null,'Any day in the week',[dt]),el('label',null,'Spend for the week ($)',[am]),btn,msg]);
 p.appendChild(sbCard('Marketing spend',[form,note('Week starting Monday '+sbDay(d.week)+(d.saved!=null?', '+money(d.saved)+' saved.':', nothing saved yet.')+' Saving again replaces that week.')]));
 var rows=d.list.map(function(w){var b=el('button','btn sm','Change');b.onclick=function(){spDate=w.week;spend(p)};return ['Week of '+sbDay(w.week)+', '+w.week.slice(0,4),{hi:1,v:money(w.amount)},b]});
 p.appendChild(sbCard('Weeks entered',[rows.length?sbTable(['Week','Spend',''],rows):el('div','empty','No weeks entered yet.')]));
}

sbTab('mkt','channels','Channels',channels,0);
sbTab('mkt','leadsources','Lead sources',sources,5);
sbTab('mkt','newleads','New leads',newLeads,6);
sbTab('mkt','spend','Spend',function(p){spend(p)},7);
`;
