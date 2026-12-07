/** Browser code for the KPIs, Trends and Christmas vs permanent tabs. It runs after the dashboard's own script, so el, api, sbTab and the sb helpers are there. No backticks and no dollar-brace inside. */
export const JS = String.raw`
var KC={brand:'var(--brand)',mute:'var(--mute)',warn:'var(--warn)',blue:'var(--blue)'};
var KT={green:'g',orange:'o',red:'r'};
function kN0(v){return Math.round(Number(v)||0).toLocaleString('en-US')}
function kN1(v){return sbNum(v)}
function kOr(v,f){return v==null?'-':f(v)}
function kNote(t,warn){var n=el('div','sb-note',t);n.style.marginTop='10px';if(warn)n.style.color='var(--warn)';return n}
function kK(a,b,c,d,e){var k=sbK(a,b,c,d,e),n=k.querySelector('.n');if(n)n.style.fontSize='clamp(20px,6.2vw,30px)';return k}
function kNotReady(p,d){p.appendChild(el('div','empty',d.why||'Not ready yet.'))}

/* ---- KPIs ---- */
function kKpis(p,said){
 sbLoad(p,sbGet('kpis/plan'),function(d){
  if(!d.ready){kNotReady(p,d);return}
  var form=d.form,timer=null,seq=0;
  var head=el('div'),tables=el('div'),lower=el('div'),srcFoot=el('div'),msg=el('span','sub',said||''),cells=[];
  function changed(){msg.textContent='Not saved yet';clearTimeout(timer);timer=setTimeout(preview,500)}
  function preview(){var n=++seq;sbPost('kpis/plan',{form:form}).then(function(r){if(n!==seq||!p.isConnected)return;fill(r)}).catch(function(e){if(n!==seq)return;msg.textContent=e.message})}
  function save(){clearTimeout(timer);seq++;msg.textContent='Saving...';sbPost('kpis/plan',{form:form,save:true}).then(function(){if(!p.isConnected)return;kKpis(p,'Plan saved.')}).catch(function(e){msg.textContent='Could not save: '+e.message})}
  function field(k,label,type,hint){var i=el('input','sb-in');i.type=type||'number';if(i.type==='number'){i.step='any';i.inputMode='decimal';i.style.width='130px'}i.value=form[k];
   i.oninput=function(){form[k]=i.value;changed()};var l=el('label',null,label,[i]);if(hint){var h=el('span',null,hint);h.style.fontWeight='500';l.appendChild(h)}return l}
  var a=d.actuals||{};
  var f1=el('div','sb-form',null,[field('start_date','Plan starts','date'),field('weeks','Weeks'),field('revenue_target','New revenue target ($)'),field('avg_ticket','Average ticket ($)',null,a.avgJob?'Season so far '+sbMoney(a.avgJob):null),field('rep_goal','Minimum per rep ($)')]);
  var f2=el('div','sb-form',null,[field('lead_to_appt','Leads that book (%)'),field('appt_to_quote','Appointments quoted (%)'),field('quote_to_sold','Quotes that sell (%)',null,a.closeRate?'Jobber this season '+sbPct(a.closeRate):null)]);f2.style.marginTop='12px';
  var sv=el('button','btn pri','Save plan');sv.onclick=save;var sv2=el('button','btn pri','Save plan');sv2.onclick=save;
  var srow=el('div','btnrow',null,[sv,msg]);srow.style.alignItems='center';
  var inputs=sbCard('Plan inputs',[f1,f2,srow]);

  var srcRows=(d.sources||[]).map(function(s,i){var inp=el('input','sb-in');inp.type='number';inp.step='any';inp.inputMode='decimal';inp.style.width='80px';inp.value=s.share;inp.setAttribute('aria-label','Share of leads for '+s.name);
   inp.oninput=function(){form.source_mix[i].share=inp.value;changed()};
   var c={};['leads','week','todate','actual','season','jobs','revenue','budget','per'].forEach(function(k){c[k]=el('span')});cells.push(c);
   var nm=el('span',null,s.name);nm.style.cssText='display:inline-block;white-space:normal;max-width:170px;min-width:90px';
   return [nm,inp,c.leads,c.week,c.todate,c.actual,c.season,c.jobs,c.revenue,c.budget,c.per]});
  var srcCard=sbCard('Where the leads come from',[srcRows.length?sbTable(['Source','Share %','Leads','Per week','Plan to date','Actual','Season so far','Jobs','Revenue','Budget','Budget per lead'],srcRows):el('div','empty','No lead sources yet. Add channels to the marketing budget.'),srcFoot]);

  function stepRows(N,t,w,dd,c,weekFmt){return [['Leads','leads'],['Appointments set','appts'],['Quotes sent','quotes'],['Jobs sold','jobs'],['Revenue sold','revenue']].map(function(x){var k=x[1],m=k==='revenue';
   return [x[0],{hi:1,v:m?sbMoney(N[t][k]):kN0(N[t][k])},m?sbMoney(N[w][k]):(k==='jobs'?kN1(N[w][k]):weekFmt(N[w][k])),m?sbMoney(N[dd][k]):kN1(N[dd][k]),m?sbMoney(N[c][k]):kN1(N[c][k])]})}
  function bar(t){var b=el('div','sb-bar '+t.tone),fl=el('i'),mk=el('b');fl.style.width=Math.max(0,Math.min(100,t.pct*100))+'%';mk.style.left=Math.min(100,(t.goal?t.pace/t.goal:0)*100)+'%';mk.title='On pace';b.appendChild(fl);b.appendChild(mk);b.style.margin='8px 0 14px';return b}
  function trackLine(t){var l=el('div',null,null,[el('b',null,t.name+' ')]);l.appendChild(document.createTextNode(sbMoney(t.sold)+' of '+sbMoney(t.goal)+' ('+sbPct(t.pct)+'). On pace is '+sbMoney(t.pace)+'.'));return l}

  function fill(r){
   var N=r.nums,P=r.plan;
   head.textContent='';var g=el('div','grid g4');
   g.appendChild(kK('Target',sbMoney(P.revenue_target),r.weeks+' weeks, '+sbDay(r.start)+' to '+sbDay(r.end)+'.'));
   g.appendChild(kK('Jobs needed',kN0(N.team.jobs),kN1(N.teamPerWeek.jobs)+' a week at '+sbMoney(P.avg_ticket)+' a job.'));
   g.appendChild(kK('Each rep',sbMoney(P.rep_goal),kN0(N.rep.jobs)+' jobs, '+kN1(N.repPerWeek.jobs)+' a week.'));
   g.appendChild(kK('Leads that become a sale',sbPct(N.endToEnd),kN0(N.team.leads)+' leads needed.'));head.appendChild(g);
   if(N.gap>0)head.appendChild(kNote(N.repCount+' reps at '+sbMoney(P.rep_goal)+' is '+sbMoney(N.repsTotal)+', '+sbPct(N.gapShare)+' of the target. The other '+sbMoney(N.gap)+' has to come from somewhere else, or each rep needs a higher goal.',true));
   tables.textContent='';var hs=['Step','Total','Per week','Per working day','Per calendar day'];
   tables.appendChild(sbCard('What the whole team needs',[sbTable(hs,stepRows(N,'team','teamPerWeek','teamPerDay','teamPerCalDay',kN0))]));
   var rr=stepRows(N,'rep','repPerWeek','repPerDay','repPerCalDay',kN1);rr[0][0]='Leads worked';
   tables.appendChild(sbCard('What each rep needs to hit '+sbMoney(P.rep_goal),[sbTable(hs,rr),kNote('Working days are 5 a week. Calendar days count every day.')]));
   (r.sources||[]).forEach(function(s,i){var c=cells[i];if(!c)return;c.leads.textContent=kOr(s.leads,kN0);c.week.textContent=kOr(s.leadsPerWeek,kN0);c.todate.textContent=kOr(s.planToDate,kN0);
    c.actual.className='tag '+(KT[s.tone]||'g');c.actual.textContent=String(s.actual);c.season.textContent=String(s.season);c.jobs.textContent=kOr(s.jobs,kN0);c.revenue.textContent=kOr(s.revenue,sbMoney);c.budget.textContent=sbMoney(s.budget);c.per.textContent=kOr(s.budgetPerLead,sbMoney)});
   srcFoot.textContent='';var u=r.unmatched||{};
   if(u.plan>0||u.season>0)srcFoot.appendChild(kNote('Not matched to a source above: '+u.plan+' since the plan started, '+u.season+' this season.'));
   if(u.season>0)srcFoot.appendChild(kNote(u.seasonNotSet+' new clients this season have no lead source in Jobber'+(u.seasonOther?' and '+u.seasonOther+' have one that matches nothing above':'')+'.',true));
   srcFoot.appendChild(kNote('Shares add up to '+kN1(N.mixTotal)+'%'+(N.mixTotal===100?'.':', they should add up to 100%.')+' Sources are the marketing budget channels.',N.mixTotal!==100));
   lower.textContent='';var W=r.weekRows||[];
   function cell(x,f){return el('span','tag '+(KT[x.tone]||'g'),f(x.actual)+' of '+f(x.plan))}
   lower.appendChild(sbCard('Week by week, actual of plan',[W.length?sbTable(['Week','New clients','Appointments','Quotes','Jobs sold','Revenue sold'],W.map(function(w){return ['Week '+w.week+', '+sbDay(w.start),cell(w.leads,kN0),cell(w.appts,kN0),cell(w.quotes,kN0),cell(w.jobs,kN1),cell(w.revenue,sbMoney)]})):el('div','empty','The plan has not started yet.'),kNote('The current week is judged on the days so far.')]));
   var T=r.tracking,kids=[trackLine(T.team),bar(T.team)];
   if(!T.reps.length)kids.push(kNote('Add the reps to the sales team and each one shows here.'));
   T.reps.forEach(function(t){kids.push(trackLine(t));kids.push(bar(t))});
   var b2=el('div','btnrow',null,[sv2]);kids.push(b2);
   lower.appendChild(sbCard('How we are tracking, '+sbPct(r.share)+' of the way through',kids));
  }
  var miss=el('div');miss.style.marginTop='16px';lower.style.marginTop='16px';tables.style.marginTop='16px';
  if(!d.hasSaved)p.appendChild(kNote('No plan saved yet. These are the starting numbers.',true));
  p.appendChild(head);var ic=inputs;ic.style.marginTop='16px';p.appendChild(ic);p.appendChild(tables);srcCard.style.marginTop='16px';p.appendChild(srcCard);p.appendChild(miss);p.appendChild(lower);
  fill(d);kMissing(miss);
 });
}
function kMissing(box){sbGet('kpis/missing').then(function(m){if(!box.isConnected||!m.ready)return;var L=m.list||[];var dt=el('details','card');var sm=el('summary',null,L.length+' new client'+(L.length===1?'':'s')+' without a lead source');sm.style.cursor='pointer';sm.style.fontWeight='700';dt.appendChild(sm);
  if(!L.length)dt.appendChild(kNote('Every new client this season has a lead source.'));
  else{dt.appendChild(kNote('Open each one in Jobber and pick where they came from.'));dt.appendChild(sbTable(['Client','Added','Fix it'],L.map(function(c){var a='-';if(/^https:\/\//.test(c.url||'')){a=el('a',null,'Open in Jobber');a.href=c.url;a.target='_blank';a.rel='noopener noreferrer';a.style.color='var(--blue)'}return [c.name||'Name not loaded yet',sbDay(c.day),a]})))}
  box.appendChild(dt)}).catch(function(e){if(box.isConnected)box.appendChild(kNote('Could not load the list of clients without a lead source: '+e.message,true))})}

/* ---- charts ---- */
function kMc(n){var a=Math.abs(n);if(a>=1e6)return '$'+(n/1e6).toFixed(a>=1e7?0:1).replace(/\.0$/,'')+'M';if(a>=1e3)return '$'+(n/1e3).toFixed(a>=1e4?0:1).replace(/\.0$/,'')+'K';return '$'+Math.round(n)}
var KF={moneyc:kMc,money:function(v){return sbMoney(v)},count:function(v){return String(Math.round(v))},pct:function(v){return Math.round(v*100)+'%'}};
function kNice(max,target){target=target||4;if(!(max>0))return [0,1];var raw=max/target,pow=Math.pow(10,Math.floor(Math.log(raw)/Math.LN10+1e-9)),step=0;[1,2,2.5,5,10].forEach(function(m){if(!step&&m*pow>=raw)step=m*pow});if(!step)step=10*pow;
 var t=[];for(var v=0;v<=max+step*0.999;v+=step)t.push(Math.round(v*1e6)/1e6);return t.filter(function(x,i){return i===0||t[i-1]<max})}
function kThin(ticks,pos,min){min=min||52;var out=[];ticks.forEach(function(t){if(!out.length||pos(t.i)-pos(out[out.length-1].i)>=min)out.push(t)});var last=ticks[ticks.length-1];
 if(last&&out[out.length-1]!==last){while(out.length>1&&pos(last.i)-pos(out[out.length-1].i)<min)out.pop();out.push(last)}return out}
function kSvg(tag,attrs){var e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(var k in attrs)e.setAttribute(k,attrs[k]);return e}
function kTxt(x,y,anchor,t,strong){var e=kSvg('text',{x:x,y:y,'text-anchor':anchor,'font-size':11});e.style.fill=strong?'var(--ink)':'var(--mute)';if(strong)e.style.fontWeight='700';e.textContent=t;return e}
function kLine(x1,y1,x2,y2,col,dash){var e=kSvg('line',{x1:x1,y1:y1,x2:x2,y2:y2,'stroke-width':1});e.style.stroke=col;if(dash)e.setAttribute('stroke-dasharray',dash);return e}
function kKey(s,bar){var i=el('i');i.style.cssText='display:inline-block;width:12px;height:'+(bar?'10px':'3px')+';border-radius:2px;vertical-align:middle;margin-right:6px;background:'+KC[s.color];return i}
function kDraw(box,c){
 var W=Math.max(240,box.clientWidth||560),H=220,M={t:12,r:18,b:26,l:50},n=c.x.length,f=KF[c.fmt],bar=c.type==='bar',S=c.series;
 var top=c.ref?c.ref.value:0,low=0;S.forEach(function(s){s.values.forEach(function(v){if(v!=null&&v>top)top=v;if(v!=null&&v<low)low=v})});
 var yt=kNice(top),yTop=yt[yt.length-1]||1,yLo=0;if(low<0){var nt=kNice(-low,2);yLo=-nt[nt.length-1];yt=nt.slice(1).reverse().map(function(v){return -v}).concat(yt)}
 var iw=W-M.l-M.r,ih=H-M.t-M.b,band=iw/Math.max(1,n);
 function px(i){return bar?M.l+band*i+band/2:M.l+(n>1?i/(n-1)*iw:iw/2)}
 function py(v){return M.t+ih-(v-yLo)/(yTop-yLo)*ih}
 var svg=kSvg('svg',{width:W,height:H,viewBox:'0 0 '+W+' '+H,role:'img','aria-label':c.title,tabindex:0});svg.style.display='block';svg.style.touchAction='pan-y';svg.style.outline='none';
 yt.forEach(function(t){svg.appendChild(kLine(M.l,py(t),W-M.r,py(t),t===0&&yLo<0?'var(--mute)':'var(--line)'));svg.appendChild(kTxt(M.l-8,py(t)+4,'end',f(t)))});
 kThin(c.ticks,px).forEach(function(t){svg.appendChild(kTxt(px(t.i),H-8,bar?'middle':(t.i===0?'start':t.i===n-1?'end':'middle'),t.label))});
 if(c.ref){svg.appendChild(kLine(M.l,py(c.ref.value),W-M.r,py(c.ref.value),'var(--mute)','4 4'));svg.appendChild(kTxt(M.l+6,py(c.ref.value)-6,'start',c.ref.label))}
 var groups=[],hov=kSvg('g',{'pointer-events':'none'});
 if(bar){var gap=2,bw=Math.max(3,Math.min(24,(band*0.7-gap*(S.length-1))/S.length)),gw=bw*S.length+gap*(S.length-1);
  c.x.forEach(function(_,i){var g=kSvg('g',{}),gx=M.l+band*i+(band-gw)/2;S.forEach(function(s,k){var v=s.values[i]||0,h=Math.max(0,py(0)-py(v));if(h<=0)return;var x0=gx+k*(bw+gap),y0=py(v),r=Math.min(4,bw/2,h);
    var pth=kSvg('path',{d:'M'+x0+','+(y0+h)+' V'+(y0+r)+' Q'+x0+','+y0+' '+(x0+r)+','+y0+' H'+(x0+bw-r)+' Q'+(x0+bw)+','+y0+' '+(x0+bw)+','+(y0+r)+' V'+(y0+h)+' Z'});pth.style.fill=KC[s.color];g.appendChild(pth)});groups.push(g);svg.appendChild(g)})}
 else{S.forEach(function(s){var dd='',pen=false;s.values.forEach(function(v,i){if(v==null){pen=false;return}dd+=(pen?'L':'M')+px(i).toFixed(1)+','+py(v).toFixed(1);pen=true});
   var pth=kSvg('path',{d:dd,fill:'none','stroke-width':2,'stroke-linejoin':'round','stroke-linecap':'round'});pth.style.stroke=KC[s.color];svg.appendChild(pth)});
  S.forEach(function(s){var i=-1;for(var k=s.values.length-1;k>=0;k--)if(s.values[k]!=null){i=k;break}if(i<0)return;svg.appendChild(kDot(px(i),py(s.values[i]),s));
   if(s.endLabel)svg.appendChild(kTxt(px(i)-8,py(s.values[i])-10,'end',f(s.values[i]),true))})}
 svg.appendChild(hov);
 var tip=el('div');tip.style.cssText='position:absolute;top:18px;display:none;pointer-events:none;background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:6px 9px;font-size:12.5px;box-shadow:var(--shadow);white-space:nowrap;z-index:2';
 var cur=null;
 function show(i){cur=i;hov.textContent='';if(bar)groups.forEach(function(g,k){g.setAttribute('opacity',k===i?1:0.55)});
  else{hov.appendChild(kLine(px(i),M.t,px(i),M.t+ih,'var(--mute)'));S.forEach(function(s){if(s.values[i]!=null)hov.appendChild(kDot(px(i),py(s.values[i]),s))})}
  tip.textContent='';var tt=el('div',null,c.x[i]);tt.style.fontWeight='700';tip.appendChild(tt);
  S.forEach(function(s){if(!bar&&s.values[i]==null)return;var row=el('div',null,null,[kKey(s,bar),el('b',null,f(s.values[i]||0)+' ')]);row.appendChild(document.createTextNode(s.label));tip.appendChild(row)});
  tip.style.display='block';tip.style.left=px(i)+'px';tip.style.transform=px(i)>W*0.6?'translate(calc(-100% - 12px),0)':'translate(12px,0)'}
 function hide(){cur=null;hov.textContent='';tip.style.display='none';groups.forEach(function(g){g.setAttribute('opacity',1)})}
 function at(e){var r=svg.getBoundingClientRect(),rel=(e.clientX-r.left)/r.width*W,i=bar?Math.floor((rel-M.l)/band):Math.round((rel-M.l)/iw*(n-1));show(Math.max(0,Math.min(n-1,i)))}
 svg.addEventListener('pointermove',at);svg.addEventListener('pointerdown',at);svg.addEventListener('pointerleave',hide);svg.addEventListener('blur',hide);
 svg.addEventListener('keydown',function(e){if(e.key==='ArrowRight'){e.preventDefault();show(Math.min(n-1,(cur==null?-1:cur)+1))}if(e.key==='ArrowLeft'){e.preventDefault();show(Math.max(0,(cur==null?n:cur)-1))}if(e.key==='Escape')hide()});
 box.appendChild(svg);box.appendChild(tip);
}
function kDot(x,y,s){var d=kSvg('circle',{cx:x,cy:y,r:5,'stroke-width':2});d.style.fill=KC[s.color];d.style.stroke='var(--panel)';return d}
var KLIVE=[],KRZ=null;
function kResize(){clearTimeout(KRZ);KRZ=setTimeout(function(){KLIVE=KLIVE.filter(function(x){return x.box.isConnected});KLIVE.forEach(function(x){x.draw()})},200)}
function kChartCard(c){
 var box=el('div'),table=false,f=KF[c.fmt],bar=c.type==='bar';box.style.position='relative';
 var tg=el('button','btn sm','Table');var card=el('div','card',null,[el('div','sb-h',null,[el('h3',null,c.title),c.empty?null:tg])]);
 if(c.empty){card.appendChild(el('div','empty',c.empty));return {card:card,draw:function(){},box:box}}
 if(c.series.length>1){var lg=el('div','sub');c.series.forEach(function(s){var it=el('span',null,null,[kKey(s,bar)]);it.appendChild(document.createTextNode(s.label));it.style.marginRight='14px';it.style.whiteSpace='nowrap';lg.appendChild(it)});lg.style.marginBottom='6px';card.appendChild(lg)}
 card.appendChild(box);if(c.note)card.appendChild(kNote(c.note));
 function draw(){box.textContent='';box.style.maxHeight=table?'320px':'';box.style.overflowY=table?'auto':'';
  if(table)box.appendChild(sbTable([''].concat(c.series.map(function(s){return s.label})),c.x.map(function(l,i){return [l].concat(c.series.map(function(s){return s.values[i]==null?'':f(s.values[i])}))})));else kDraw(box,c)}
 tg.onclick=function(){table=!table;tg.textContent=table?'Chart':'Table';draw()};
 return {card:card,draw:draw,box:box};
}

/* ---- Trends ---- */
function kTrends(p){
 sbLoad(p,sbGet('kpis/trends'),function(d){
  if(!d.ready){kNotReady(p,d);return}
  var g=el('div','grid g4');
  g.appendChild(kK('Completed this season',sbMoney(d.nowThis),'Same day last season '+sbMoney(d.nowLast)+'.',d.ahead>=0?sbMoney(d.ahead)+' ahead':sbMoney(-d.ahead)+' behind',d.ahead>=0?'g':'r'));
  g.appendChild(kK('Sold last season',sbMoney(d.lastSold),kN1(d.lastSoldJobs)+' jobs sold in Jobber, '+sbDay(d.prevStart)+' to '+sbDay(d.prevEnd)+'.'));
  p.appendChild(g);
  var grid=el('div');grid.style.cssText='display:grid;gap:16px;margin-top:16px;grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr))';p.appendChild(grid);
  var made=(d.charts||[]).map(function(c){var x=kChartCard(c);x.card.style.minWidth='0';grid.appendChild(x.card);return x});
  made.forEach(function(x){x.draw()});
  KLIVE=KLIVE.filter(function(x){return x.box.isConnected}).concat(made);
  if(!window.kResizeOn){window.kResizeOn=1;window.addEventListener('resize',kResize)}
 });
}

/* ---- Christmas vs permanent ---- */
var KR='inseason';
function kProducts(p){
 sbLoad(p,sbGet('kpis/products'),function(d){
  if(!d.ready){kNotReady(p,d);return}
  var seg=el('div','seg'),lab=el('span','sub'),body=el('div');lab.style.marginLeft='12px';
  function pc(v,t){return t>0?Math.round(v/t*100)+'%':'-'}function m0(v){return v==null?'-':sbMoney(v)}
  function draw(){seg.textContent='';d.ranges.forEach(function(r){var b=el('button',r.key===KR?'on':'',r.label);b.onclick=function(){KR=r.key;draw()};seg.appendChild(b)});
   var r=d.ranges.filter(function(x){return x.key===KR})[0]||d.ranges[0],T=r.totals;lab.textContent=sbDay(r.from)+' to '+sbDay(r.to);body.textContent='';
   body.appendChild(sbTable(['Lighting','New leads','% of leads','Jobs sold','Revenue','% of revenue','Avg job'],r.rows.map(function(x){return [x.product,String(x.leads),pc(x.leads,T.leads),{hi:1,v:String(x.sold)},{hi:1,v:m0(x.revenue)},pc(x.revenue,T.revenue),m0(x.avgJob)]}),['Total',String(T.leads),'100%',String(T.sold),m0(T.revenue),'100%',m0(T.avgJob)]))}
  var top=el('div',null,null,[seg,lab]);top.style.marginBottom='12px';
  p.appendChild(sbCard('Christmas and permanent lights',[top,body,kNote('From each client\'s Jobber tags. Christmas, holiday or early bird tags are Christmas. Permanent or roof tags are Permanent. Both together are Both. Bistro or patio, event and commercial tags have their own rows. Not tagged is mostly returning customers. The total is every job closed in the period, so it matches the Sales team tab.')]));
  draw();
 });
}
sbTab('sales','kpis','KPIs',function(p){kKpis(p)},10);
sbTab('sales','trends','Trends',function(p){kTrends(p)},11);
sbTab('sales','products','Christmas vs permanent',function(p){kProducts(p)},12);
`;
