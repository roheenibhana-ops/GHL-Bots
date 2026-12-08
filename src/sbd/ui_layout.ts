/**
 * The scoreboard's layout: the front page of Today, Sales and Marketing (one headline, people as cards, what needs a look),
 * with every older table kept one tap back, and the tabs gathered into fewer pages. It runs last, after every page has
 * registered its tabs. Browser code: no backticks and no dollar-brace inside.
 */
export const JS = String.raw`
var RAW={};Object.keys(SBT).forEach(function(s){SBT[s].forEach(function(t){RAW[s+'/'+t.k]=t})});window.SBRAW=RAW;
(function(){if(document.getElementById('sbx-css'))return;var s=document.createElement('style');s.id='sbx-css';s.textContent=[
'.seg.sb-tabs{background:transparent;border:0;padding:0;gap:4px;flex-wrap:wrap;box-shadow:none;margin-bottom:18px}',
'.seg.sb-tabs button{border-radius:999px;padding:10px 16px;font-weight:600;font-size:14px;min-height:40px}',
'.seg.sb-tabs button.on{background:var(--ink);color:var(--panel);box-shadow:none}',
'.card.sb-card,.card.sb-k,.card.sb-hero,.sbx-card{border-radius:20px}',
'.sbx-card{background:var(--panel);border:1px solid var(--line);padding:24px;min-width:0}',
'.sbx-top{display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin-bottom:16px}.sbx-top .seg{margin-left:auto}',
'.sbx-lab{font-size:13px;font-weight:600;color:var(--mute)}',
'.sbx-big{font-size:clamp(38px,6vw,64px);font-weight:800;letter-spacing:-.03em;line-height:1.08;margin-top:4px;font-variant-numeric:tabular-nums}',
'.sbx-big small{font-size:18px;font-weight:600;color:var(--mute);letter-spacing:0;margin-left:8px}',
'.sbx-bar{position:relative;height:14px;background:var(--line);border-radius:999px;margin-top:16px}.sbx-bar i{display:block;height:100%;border-radius:999px;background:var(--brand)}',
'.sbx-bar.o i{background:var(--warn)}.sbx-bar.r i{background:var(--bad)}.sbx-bar b{position:absolute;top:-5px;width:2px;height:24px;background:var(--ink)}.sbx-bar.s{height:8px;margin-top:0}',
'.sbx-under{display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;font-size:13px;color:var(--mute);margin-top:8px}',
'.sbx-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:20px}.sbx-stats b{display:block;font-size:26px;font-weight:800;font-variant-numeric:tabular-nums}.sbx-stats span{font-size:13px;color:var(--mute)}',
'.sbx-hero{display:flex;flex-wrap:wrap;gap:28px;align-items:center}.sbx-hero>div:first-child{flex:2 1 380px;min-width:0}.sbx-hero>.sbx-stats{flex:1 1 280px;grid-template-columns:repeat(3,minmax(0,1fr))}',
'.sbx-line{border-top:1px solid var(--line);margin-top:24px;padding-top:22px}',
'.sbx-h{font-size:15px;font-weight:700;margin:26px 0 12px}',
'.sbx-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px}',
'.sbx-rep{display:flex;flex-direction:column;gap:14px}.sbx-rep .hd{display:flex;align-items:center;gap:12px}.sbx-rep .rk{width:32px;height:32px;border-radius:50%;background:var(--line);font-weight:800;font-size:14px;display:flex;align-items:center;justify-content:center;flex:none}',
'.sbx-rep .rk.one{background:var(--brand);color:#fff}.sbx-rep .nm{font-size:17px;font-weight:700;min-width:0}.sbx-rep .amt{font-size:32px;font-weight:800;letter-spacing:-.02em;font-variant-numeric:tabular-nums}',
'.sbx-rep .ft{border-top:1px solid var(--line);padding-top:12px;font-size:13px;color:var(--mute)}.sbx-rep .ft b,.sbx-meta b{color:var(--ink)}.sbx-meta{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:13px;color:var(--mute)}',
'.sbx-pill{margin-left:auto;font-size:12px;font-weight:700;padding:5px 10px;border-radius:999px;white-space:nowrap}.sbx-pill.g{color:var(--brand);background:var(--brand2)}.sbx-pill.o{color:var(--warn);background:var(--warn2)}.sbx-pill.r{color:var(--bad);background:var(--bad2)}',
'.sbx-two{display:flex;flex-wrap:wrap;gap:16px;margin-top:16px}.sbx-two>*{flex:1 1 300px}.sbx-two>.w{flex:2 1 460px}',
'.sbx-chart{display:flex;align-items:flex-end;gap:6px;height:150px;border-bottom:1px solid var(--line)}.sbx-chart>div{flex:1 1 0;height:100%;display:flex;flex-direction:column;justify-content:flex-end}',
'.sbx-chart u{display:flex;flex-direction:column;justify-content:flex-end;background:var(--brand2);border-radius:6px 6px 0 0;text-decoration:none;min-height:2px}.sbx-chart u i{display:block;background:var(--brand);border-radius:6px 6px 0 0}',
'.sbx-look{display:flex;flex-direction:column;gap:14px;font-size:14px;line-height:1.45}.sbx-look>div{display:flex;gap:12px}.sbx-look i{flex:0 0 10px;height:10px;border-radius:50%;background:var(--brand);margin-top:5px}.sbx-look i.o{background:var(--warn)}.sbx-look i.r{background:var(--bad)}',
'.sbx-dot{display:inline-block;width:10px;height:10px;border-radius:50%;background:var(--brand);margin-right:8px}.sbx-dot.o{background:var(--warn)}.sbx-dot.r{background:var(--bad)}',
'.sbx-kn{font-size:32px;font-weight:800;letter-spacing:-.02em;margin-top:10px;font-variant-numeric:tabular-nums}.sbx-ks{font-size:13px;color:var(--mute);margin-top:6px}',
'.sbx-row{display:flex;flex-wrap:wrap;align-items:center;gap:10px 20px;border-top:1px solid var(--line);padding:16px 0}.sbx-row .n{flex:1 1 190px;min-width:0}.sbx-row .n b{display:block;font-size:16px}.sbx-row .n span{font-size:13px;color:var(--mute)}',
'.sbx-row .t{flex:3 1 260px;min-width:0;height:22px;background:var(--line);border-radius:6px}.sbx-row .t i{display:block;height:100%;background:var(--brand);border-radius:6px}.sbx-row .v{flex:0 0 96px;text-align:right;font-size:17px;font-weight:700;font-variant-numeric:tabular-nums}',
'.sbx-row .c{flex:0 0 110px;text-align:right;font-size:13px;font-weight:700;color:var(--mute)}.sbx-row .c.g{color:var(--brand)}.sbx-row .c.o{color:var(--warn)}.sbx-row .c.r{color:var(--bad)}',
'.sbx-kv{display:flex;justify-content:space-between;gap:12px;padding:12px 0;border-bottom:1px solid var(--line);font-size:14px}.sbx-kv:last-child{border-bottom:0}.sbx-kv span{color:var(--mute)}.sbx-kv b{font-variant-numeric:tabular-nums;text-align:right}',
'.sbx-fn{display:flex;align-items:center;gap:16px;margin-bottom:12px}.sbx-fn span{flex:0 0 100px;font-size:14px;color:var(--mute)}.sbx-fn div{flex:1 1 0;min-width:0}.sbx-fn i{display:block;height:26px;background:var(--brand);border-radius:8px;min-width:4px}.sbx-fn b{flex:0 0 70px;text-align:right;font-variant-numeric:tabular-nums}',
'details.sbx-fold{margin-top:16px;border:1px solid var(--line);border-radius:20px;background:var(--panel)}details.sbx-fold>summary{cursor:pointer;list-style:none;padding:18px 24px;font-weight:700;font-size:15px;display:flex;align-items:center;gap:10px;min-height:44px;box-sizing:border-box}',
'details.sbx-fold>summary::-webkit-details-marker{display:none}details.sbx-fold>summary:after{content:"Show";margin-left:auto;font-size:13px;font-weight:600;color:var(--brand)}details.sbx-fold[open]>summary:after{content:"Hide"}',
'details.sbx-fold>div{padding:0 16px 16px}details.sbx-fold[open]{background:transparent;border-color:transparent}details.sbx-fold[open]>summary{padding-left:8px}details.sbx-fold[open]>div{padding:0}',
'.sbx-p{margin:0 0 12px;font-size:14px;line-height:1.55}.sbx-p:last-child{margin-bottom:0}',
'.sbv #seg,.sbv #status{display:none}',
'details.sbx-tk>div>.sb-card>h3:first-child{display:none}details.sbx-tk[open]>div>.sb-card{margin-top:0}',
'@media(min-width:820px){.sbv .sb-plan-row{flex-wrap:nowrap;border-bottom:0;padding:5px 0}.sbv .sb-plan-row+.sb-plan-row label:not(.sb-plan-ck),.sbv :is(.page,.kiosk) .sb-form.sb-prow+.sb-prow label{font-size:0;gap:0}.sbv .sb-plan-row+.sb-plan-row label:not(.sb-plan-ck)>*,.sbv :is(.page,.kiosk) .sb-form.sb-prow+.sb-prow label>*{font-size:14px}',
'.sbv .sb-form.sb-prow{display:grid;grid-template-columns:minmax(160px,2fr) minmax(140px,1fr) minmax(140px,1fr) 140px auto;align-items:end;gap:12px;margin-top:8px}.sbv .sb-prow input[type=checkbox]{margin:10px 0}}',
'.sbv .page{max-width:1320px;margin:0 auto;width:100%;box-sizing:border-box}',
'.sbv :is(.page,.kiosk) .card{border-radius:20px;box-shadow:none}',
'.sbv :is(.page,.kiosk) .sb-card,.sbv :is(.page,.kiosk) .sb-k{padding:24px}',
'.sbv :is(.page,.kiosk) .card h3{font-size:15px;font-weight:700;text-transform:none;letter-spacing:0;color:var(--ink);margin:0 0 14px}',
'.sbv :is(.page,.kiosk) .sb-lab{text-transform:none;letter-spacing:0;font-size:13px;font-weight:600}',
'.sbv :is(.page,.kiosk) .grid{gap:16px}',
'.sbv :is(.page,.kiosk) .sb-k .n{font-size:32px}',
'.sbv :is(.page,.kiosk) .sb-t{font-size:14px}.sbv :is(.page,.kiosk) .sb-t th,.sbv :is(.page,.kiosk) .sb-t td{padding:13px 10px}',
'.sbv :is(.page,.kiosk) .sb-t thead th{text-transform:none;letter-spacing:0;font-size:13px;font-weight:600}',
'.sbv :is(.page,.kiosk) .sb-t tbody tr:hover>*{background:var(--bg)}',
'.sbv :is(.page,.kiosk) .sb-t tbody th{position:sticky;left:0;background:var(--panel);z-index:1}',
'.sbv :is(.page,.kiosk) .sb-in{border-radius:12px;padding:10px 12px;min-height:44px;box-sizing:border-box;background:var(--panel)}',
'.sbv :is(.page,.kiosk) .sb-in:focus{outline:2px solid var(--brand);outline-offset:1px;border-color:var(--brand)}',
'.sbv :is(.page,.kiosk) .sb-t .sb-in{min-height:36px;padding:6px 8px}',
'.sbv :is(.page,.kiosk) input[type=checkbox].sb-in{min-height:0;width:20px;height:20px;padding:0}',
'.sbv :is(.page,.kiosk) .sb-form{gap:14px}.sbv :is(.page,.kiosk) .sb-form label,.sbv :is(.page,.kiosk) .sb-plan-row label{font-size:13px}',
'.sbv :is(.page,.kiosk) .btn{border-radius:12px;min-height:44px;padding:10px 16px;box-sizing:border-box}.sbv :is(.page,.kiosk) .btn.sm{min-height:36px;padding:6px 12px;font-size:13px}',
'.sbv :is(.page,.kiosk) a.btn{display:inline-flex;align-items:center;text-decoration:none;color:var(--ink)}',
'.sbv :is(.page,.kiosk) .seg:not(.sb-tabs){border-radius:12px;padding:4px;background:var(--panel);max-width:100%;overflow-x:auto}',
'.sbv :is(.page,.kiosk) .seg:not(.sb-tabs) button{padding:8px 12px;border-radius:9px;font-size:13px;font-weight:600;white-space:nowrap}',
'.sbv :is(.page,.kiosk) .seg:not(.sb-tabs) button.on{background:var(--brand2);color:var(--brand);box-shadow:none;font-weight:700}',
'.sbv :is(.page,.kiosk) .tag{border-radius:999px;font-weight:700}',
'.sbv :is(.page,.kiosk) .sb-sales-cell.r{background:transparent;color:var(--mute)}',
'.sbv :is(.page,.kiosk) .sb-sales-track,.sbv :is(.page,.kiosk) .sb-bar{background:var(--line)}',
'.sbv :is(.page,.kiosk) .sb-sales-det,.sbv :is(.page,.kiosk) .sb-sales-edit{border-radius:14px}',
'.sbv :is(.page,.kiosk) .sb-ops-tv{border-radius:20px}',
'.sbv :is(.page,.kiosk) .sb-form.sb-sales-form{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));align-items:start}',
'.sbv :is(.page,.kiosk) .sb-note,.sbv :is(.page,.kiosk) .sub,.sbv :is(.page,.kiosk) .sb-plan-hint{font-size:13px;line-height:1.5}'
].join('\n');document.head.appendChild(s)})();

function pc(x){return x==null||!isFinite(x)?'-':Math.round(x*100)+'%'}
function card(kids,cls){return el('div','sbx-card'+(cls?' '+cls:''),null,kids)}
function h(t){return el('div','sbx-h',t)}
function stat(n,l){return el('div',null,null,[el('b',null,n),el('span',null,l)])}
function bar(pct,tone,mark,small){var b=el('div','sbx-bar'+(tone?' '+tone:'')+(small?' s':''));var i=el('i');i.style.width=Math.max(0,Math.min(100,(pct||0)*100))+'%';b.appendChild(i);if(mark!=null){var m=el('b');m.style.left='calc('+Math.min(100,mark*100)+'% - 1px)';b.appendChild(m)}return b}
function seg(opts,cur,pick){var s=el('div','seg');function draw(){s.textContent='';opts.forEach(function(o){var b=el('button',o[0]===cur?'on':'',o[1]);b.type='button';b.onclick=function(){cur=o[0];draw();pick(cur)};s.appendChild(b)})}draw();return s}
function look(items){return el('div','sbx-look',null,items.map(function(x){var t=el('span');t.appendChild(el('b',null,x[1]));if(x[2])t.appendChild(document.createTextNode(' '+x[2]));return el('div',null,null,[el('i',x[0]),t])}))}
function fold(title,id,open){var t=RAW[id];var d=el('details','sbx-fold');d.appendChild(el('summary',null,title));var b=el('div');d.appendChild(b);var done=false;
 function go(){if(done||!t)return;done=true;try{t.fn(b)}catch(e){b.appendChild(el('div','empty',e.message))}}d.addEventListener('toggle',function(){if(d.open)go()});if(open){d.open=true;setTimeout(go,0)}return d}
function page(parts){return function(p){parts.forEach(function(x){if(typeof x==='function'){var b=el('div');p.appendChild(b);x(b)}else if(RAW[x[1]])p.appendChild(fold(x[0],x[1],x[2]))})}}
function tab(k,l,fn){return {k:k,l:l,fn:fn,o:0}}
function keep(id,l){var t=RAW[id];return t?{k:t.k,l:l||t.l,fn:t.fn,o:0}:null}
var TONE={green:'g',orange:'o',red:'r'},TTXT={g:'On target',o:'Close',r:'Behind'};

/* ---- Sales: the team ---- */
var SPER='week';
function salesFront(p){sbLoad(p,Promise.all([sbGet('sales/team'),sbGet('sales/rep').catch(function(){return null})]),function(a){var d=a[0],rep=a[1],box=el('div');
 var top=el('div','sbx-top',null,[el('div','sbx-lab',''),seg([['today','Today'],['week','This week'],['inseason','Season'],['season','Year']],SPER,function(v){SPER=v;draw()})]);p.appendChild(top);p.appendChild(box);
 function draw(){box.textContent='';var v=d.table.views[SPER]||d.table.views.week,rows=v.rows.filter(function(r){return r.name!=='Unassigned'}).sort(function(x,y){return y.revenue-x.revenue});
  var un=v.rows.filter(function(r){return r.name==='Unassigned'})[0];
  var tot=rows.reduce(function(s,r){return {q:s.q+r.quotes,j:s.j+r.sold,r:s.r+r.revenue}},{q:0,j:0,r:0});
  top.firstChild.textContent=v.from===v.to?sbDay(v.from):sbDay(v.from)+' to '+sbDay(v.to);
  var left=el('div',null,null,[el('div','sbx-lab','Team sold')]),big=el('div','sbx-big',sbMoney(tot.r));left.appendChild(big);
  if(SPER==='week'&&rep&&rep.team&&rep.team.goal){var t=rep.team,tone=t.pace&&t.pace.key==='behind'?'r':t.pace&&t.pace.key==='close'?'o':'';big.appendChild(el('small',null,'of '+sbMoney(t.goal)));
   left.appendChild(bar(t.goal?tot.r/t.goal:0,tone,t.share));left.appendChild(el('div','sbx-under',null,[el('span',null,pc(t.goal?tot.r/t.goal:0)+' of the weekly target'+(t.pace?'. '+t.pace.text:'')),el('span',null,tot.r>=t.goal?'Target reached':sbMoney(t.goal-tot.r)+' to go')]))}
  box.appendChild(card([el('div','sbx-hero',null,[left,el('div','sbx-stats',null,[stat(sbNum(tot.q),'quotes sent'),stat(sbNum(tot.j),'jobs sold'),stat(tot.q?pc(tot.j/tot.q):'-','close rate')])])]));
  box.appendChild(h('The team'));var topRev=Math.max.apply(null,rows.map(function(r){return r.revenue}).concat([1]));
  box.appendChild(el('div','sbx-grid',null,rows.map(function(r,i){var tn=tot.r>0?(TONE[r.rTone]||''):'';
   var hd=el('div','hd',null,[el('div','rk'+(i===0&&r.revenue>0?' one':''),String(i+1)),el('div','nm',r.name),tn?el('span','sbx-pill '+tn,TTXT[tn]):null]);
   var meta=el('div','sbx-meta');[[sbNum(r.quotes),'quotes'],[sbNum(r.sold),'sold'],[pc(r.closeRate),'close']].forEach(function(m){var s=el('span');s.appendChild(el('b',null,m[0]));s.appendChild(document.createTextNode(' '+m[1]));meta.appendChild(s)});
   var ft=el('div','ft');if(v.showPay&&r.pay&&r.pay.total!=null){ft.appendChild(document.createTextNode('Pay for this period '));ft.appendChild(el('b',null,sbMoney(r.pay.total)))}else ft.textContent='Not on commission';
   return card([hd,el('div','amt',sbMoney(r.revenue)),bar(r.revenue/topRev,tn,null,true),meta,ft],'sbx-rep')})));
  var days=d.table.days.slice().reverse(),mx=1,ds=days.map(function(x){var q=0,s=0;Object.keys(x.by).forEach(function(n){q+=x.by[n].q;s+=x.by[n].s});mx=Math.max(mx,q,s);return {d:x.date,q:q,s:s}});
  var ch=el('div','sbx-chart');ch.setAttribute('role','img');ch.setAttribute('aria-label','Quotes sent and jobs sold each day for the last 14 days');
  ds.forEach(function(x){var top2=Math.max(x.q,x.s),u=el('u');u.style.height=(top2/mx*100)+'%';u.title=sbDay(x.d)+': '+x.q+' quotes, '+x.s+' sold';var i=el('i');i.style.height=(top2?x.s/top2*100:0)+'%';u.appendChild(i);ch.appendChild(el('div',null,null,[u]))});
  var items=[];(d.leaderboard.views.cycle.rows||[]).forEach(function(r){if(r.pending>0)items.push(['o',sbMoney(r.pending)+' sold, no deposit yet.',r.name+'.'])});
  Object.keys(d.leaderboard.facts||{}).forEach(function(n){var f=d.leaderboard.facts[n],s=0;days.forEach(function(x){if(x.by[n])s+=x.by[n].s});if(f.quotes14>=15&&s/f.quotes14<0.1)items.push(['r',n+': '+f.quotes14+' quotes, '+s+' sold.','Last 14 days.'])});
  var su=d.table.views.season.rows.filter(function(r){return r.name==='Unassigned'})[0];
  if(su&&su.quotes>0)items.push(['o',sbNum(su.quotes)+' quotes have no salesperson.','This year.']);else items.push(['','Every quote has a salesperson.','']);
  box.appendChild(el('div','sbx-two',null,[card([el('div','sbx-h','Last 14 days'),el('div','sbx-ks','Quotes sent each day. The dark part is what sold.'),ch,el('div','sbx-under',null,[el('span',null,sbDay(ds[0].d)),el('span',null,sbDay(ds[ds.length-1].d))])],'w'),card([el('div','sbx-h','Needs a look'),look(items)])]));
  box.querySelectorAll('.sbx-card>.sbx-h').forEach(function(x){x.style.marginTop='0'})}
 draw()})}

/* ---- Today ---- */
function owedCard(p){sbLoad(p,sbGet('money/owed'),function(d){if(d.error){p.appendChild(card([el('div','sbx-h','Money owed'),el('div','sbx-ks',d.error)]));return}
 function kv(l,v,tone){var b=el('b',null,v);if(tone)b.style.color='var(--red,#c0262d)';return el('div','sbx-kv',null,[el('span',null,l),b])}
 var late=d.buckets[0],hd=el('div','sbx-top',null,[el('div','sbx-lab','Money owed, from Jobber invoices')]);hd.style.marginBottom='0';if(late.count)hd.appendChild(el('span','sbx-pill r',late.count+' late'));
 var big=el('div','sbx-kn',sbMoney(d.total));var sm0=el('small',null,' on '+d.count+(d.count===1?' invoice':' invoices'));sm0.style.cssText='font-size:15px;font-weight:600;color:var(--mute);letter-spacing:0';big.appendChild(sm0);
 var kids=[hd,big];d.buckets.forEach(function(b){if(b.count||b.key==='late')kids.push(kv(b.label+' ('+b.count+')',sbMoney(b.total),b.key==='late'&&b.count))});
 var det=el('details'),sm=el('summary',null,'Show the invoices');sm.style.cssText='cursor:pointer;padding:12px 0;font-weight:600';det.appendChild(sm);
 d.invoices.forEach(function(i){var l=el('span');var a=el('a',null,i.client+', invoice '+i.number);if(i.url){a.href=i.url;a.target='_blank';a.rel='noopener'}l.appendChild(a);l.appendChild(document.createTextNode(i.due?(i.daysLate?', due '+sbDay(i.due)+', '+i.daysLate+' days late':', due '+sbDay(i.due)):''));det.appendChild(el('div','sbx-kv',null,[l,el('b',null,sbMoney(i.balance))]))});
 kids.push(det);if(d.invoiced>d.total)kids.push(el('div','sbx-ks','Jobber\'s Projected Income page shows '+sbMoney(d.invoiced)+' at the top. That adds up the full invoices, including what has already been paid. What is still owed is '+sbMoney(d.total)+', the Balance column.'));var c=card(kids);c.style.marginTop='16px';p.appendChild(c)})}
function todayFront(p){sbLoad(p,api('/admin/dash/sbd'+(sbU()==='dunzo'?'?unit=dunzo':'')),function(d){if(!d.ready){p.appendChild(el('div','empty',d.why||'Not ready yet.'));return}
 var s=d.score,r=s.revenue,inn=d.periods.inn,tn=TONE[r.status]||'',a=d.seasonAvg||{},jt=d.jobTime||{};
 var hd=el('div','sbx-top',null,[el('div','sbx-lab','Work completed this season'),el('span','sbx-pill '+(tn||'g'),r.statusText)]);hd.lastChild.style.marginLeft='0';hd.style.marginBottom='0';
 var big=el('div','sbx-big',sbMoney(r.installed));big.appendChild(el('small',null,'of '+sbMoney(r.goal)));
 var st=el('div','sbx-stats sbx-line',null,[stat(sbMoney(r.remaining),'to go'),stat(sbMoney(r.dailyPace),'needed per day'),stat(String(r.daysLeft),'days left'),stat(sbMoney(r.booked),'sold, not finished yet')]);
 p.appendChild(card([hd,big,bar(r.pct,tn,r.seasonShare),el('div','sbx-under',null,[el('span',null,pc(r.pct)+' of goal'),el('span',null,'The line is where the calendar says we should be ('+pc(r.seasonShare)+')')]),st]));
 p.appendChild(h('The four that matter'));
 function k(dot,lab,n,sub){var t=el('div','sbx-lab');t.appendChild(el('i','sbx-dot'+(dot?' '+dot:'')));t.appendChild(document.createTextNode(lab));return card([t,el('div','sbx-kn',n),el('div','sbx-ks',sub)])}
 var cg=Number(s.close.goal)||0,lt=Number(s.labor.target)||0;
 p.appendChild(el('div','sbx-grid',null,[
  k('', 'Sold this season',sbMoney(inn.revSold),sbNum(inn.jobs)+' jobs since '+sbDay(inn.from)+'.'),
  k(cg&&inn.closeRate*100<cg?'o':'','Close rate',pc(inn.closeRate),sbNum(inn.jobs)+' sold from '+sbNum(inn.quotes)+' quotes.'+(cg?' Goal '+cg+'%.':'')),
  k(s.labor.ok?'':'r','Labor rate',s.labor.tracked?sbPct(s.labor.rate):'-',lt?'Target is '+lt+'%.':'Labor against work completed.'),
  k(a.change!=null&&a.change<0?'o':'','Average job',sbMoney((a.now||{}).value),a.last&&a.last.value?'Last year '+sbMoney(a.last.value)+' over the same days.':'Since '+sbDay(inn.from)+'.')]));
 var leads=s.strip.leads||0,top=Math.max(leads,inn.quotes,inn.jobs,1);
 function fn(l,n){var i=el('i');i.style.width=(n/top*100)+'%';return el('div','sbx-fn',null,[el('span',null,l),el('div',null,null,[i]),el('b',null,sbNum(n))])}
 function kv(l,v){return el('div','sbx-kv',null,[el('span',null,l),el('b',null,v)])}
 var f=card([el('div','sbx-h','From lead to paid, this season'),fn('New leads',leads),fn('Quotes sent',inn.quotes),fn('Jobs sold',inn.jobs),kv('Work completed',sbMoney(inn.completed)),kv('Payments in',sbMoney(inn.payments))],'w');
 var o=card([el('div','sbx-h','Also today'),kv('New leads today',String((s.recentLeads||{}).today||0)),kv('Returning customers',sbNum(s.returning.jobs)+' jobs, '+pc(s.returning.pct)),kv('Hours per job',jt.hours!=null?String(jt.hours):'-'),kv('Google reviews this season',s.reviews.count+' of '+s.reviews.goal),kv('Backlog',s.backlog.message||'-')]);
 p.appendChild(el('div','sbx-two',null,[f,o]));var ow=el('div');p.appendChild(ow);owedCard(ow);p.querySelectorAll('.sbx-card>.sbx-h').forEach(function(x){x.style.marginTop='0'});
 var sy=(d.syncs||[]).map(function(x){return x.what+' '+ago(x.at)}).join(', ');if(sy)p.appendChild(el('div','sb-note','Read from Jobber: '+sy+'.'))})}

/* ---- Marketing: channels ---- */
var MPER='inseason';
function mktFront(p){sbLoad(p,sbGet('marketing/channels'),function(d){var box=el('div');var top=el('div','sbx-top',null,[el('div','sbx-lab',''),seg([['inseason','Season'],['year','Year'],['offseason','Out of season']],MPER,function(v){MPER=v;draw()})]);p.appendChild(top);p.appendChild(box);
 function draw(){box.textContent='';var R=d.ranges[MPER]||d.ranges.inseason,cs=(R.channels||[]).slice().sort(function(a,b){return b.revenue-a.revenue});top.firstChild.textContent=sbDay(R.from)+' to '+sbDay(R.to);
  var T=cs.reduce(function(s,c){return {l:s.l+c.leads,j:s.j+c.sold,r:s.r+c.revenue,o:s.o+(c.openValue||0),old:s.old+(c.openOld||0)}},{l:0,j:0,r:0,o:0,old:0});
  var ex=cs.filter(function(c){return c.channel==='Existing customers'})[0];
  box.appendChild(card([el('div','sbx-stats',null,[stat(sbNum(T.l),'new leads'),stat(sbNum(T.j),'jobs sold'+(ex?', '+sbNum(ex.sold)+' from existing customers':'')),stat(sbMoney(T.r),'revenue'),stat(sbMoney(T.o),'in open quotes, '+sbNum(T.old)+' over 30 days old')])]));
  var mx=Math.max.apply(null,cs.map(function(c){return c.revenue}).concat([1]));
  var list=card([el('div','sbx-h','Where the money came from')]);list.firstChild.style.marginTop='0';
  cs.forEach(function(c){var i=el('i');i.style.width=(c.revenue/mx*100)+'%';var cr=c.closeRate,tn=cr==null?'':cr>=0.2?'g':cr<0.1?'r':'o';
   list.appendChild(el('div','sbx-row',null,[el('div','n',null,[el('b',null,c.channel),el('span',null,sbNum(c.leads)+' leads, '+sbNum(c.sold)+' jobs')]),el('div','t',null,[i]),el('div','v',sbMoney(c.revenue)),el('div','c '+tn,cr==null?(c.channel==='Existing customers'?'Repeat work':'-'):pc(cr)+' close')]))});
  list.style.marginTop='16px';box.appendChild(list);
  function para(b,t){var x=el('p','sbx-p');x.appendChild(el('b',null,b));x.appendChild(document.createTextNode(' '+t));return x}
  var real=cs.filter(function(c){return c.leads>=20&&c.closeRate!=null}),good=real.filter(function(c){return c.closeRate>=0.2}).sort(function(a,b){return b.closeRate-a.closeRate}).slice(0,2),bad=real.filter(function(c){return c.closeRate<0.1});
  var w=card([el('div','sbx-h','Working')]),n=card([el('div','sbx-h','Not working')]),t=card([el('div','sbx-h','To tidy')]);
  good.forEach(function(c){w.appendChild(para(c.channel+' closes '+pc(c.closeRate)+'.',sbNum(c.leads)+' leads became '+sbNum(c.sold)+' jobs and '+sbMoney(c.revenue)+(c.spend?' on '+sbMoney(c.spend)+' of budget.':'.')))});if(!good.length)w.appendChild(para('Nothing closes over 20% yet.',''));
  bad.forEach(function(c){n.appendChild(para(c.channel+' closes '+pc(c.closeRate)+'.',sbNum(c.leads)+' leads, '+sbNum(c.sold)+' jobs, '+sbMoney(c.revenue)+(c.spend?' back on '+sbMoney(c.spend)+' of budget.':'.')+(c.openCount?' '+sbNum(c.openCount)+' quotes are still open, '+sbNum(c.openOld)+' over 30 days old.':'')))});if(!bad.length)n.appendChild(para('No channel is closing under 10%.',''));
  var ns=cs.filter(function(c){return c.channel==='Not set'})[0];t.appendChild(ns&&ns.leads?para(sbNum(ns.leads)+' new clients have no lead source.','Open Lead sources below to see who.'):para('Every new client has a lead source.',''));
  if(T.old)t.appendChild(para(sbNum(T.old)+' open quotes are over 30 days old.','They are worth chasing or closing off.'));
  [w,n,t].forEach(function(x){x.firstChild.style.marginTop='0'});box.appendChild(el('div','sbx-two',null,[w,n,t]))}
 draw()})}

/* ---- Fewer pages: every older page is still here, some one tap back ---- */
function only(a){return a.filter(Boolean)}
SBT.today=[tab('board','Today',page([todayFront,['Add today\'s reviews and labor','today/entry'],['Full scoreboard','today/board']]))];
SBT.sales=only([tab('team','Team',page([salesFront,['Leaderboard and the full tables','sales/leaderboard'],['Weekly review','sales/week'],['Season totals','sales/team']])),keep('sales/jobs','Jobs'),keep('sales/pay','Pay'),
 tab('plan','Plan',page([['KPIs','sales/kpis',true],['Forecast','sales/forecast']])),tab('trends','Trends',page([['Trends','sales/trends',true],['Christmas vs permanent','sales/products',true]])),keep('sales/rep','Reps\' page')]);
SBT.mkt=only([tab('channels','Channels',page([mktFront,['Channel table and where the leads would come from','mkt/channels'],['Lead sources','mkt/leadsources']])),keep('mkt/newleads'),keep('mkt/spend')]);
SBT.prod=only([keep('prod/numbers','Numbers'),keep('prod/screen'),keep('prod/slips')]);
/* Setup forms that sit beside the numbers are tucked away until asked for. */
var TUCK={'The sales agreement':'Change the sales agreement and who is on the team','Earlier base pay settings':'Earlier base pay settings','Plan inputs':'Change the plan','On site labor from payroll (Gusto)':'On site labor from payroll (Gusto)','Marketing budget':'Marketing budget','Last season\'s figures (from the books)':'Last season\'s figures (from the books)','How the numbers are worked out':'How the numbers are worked out'},TOPEN={},tq=0;
function tuck(){document.querySelectorAll('.sbv .sb-card:not([data-tk])').forEach(function(c){c.setAttribute('data-tk','1');var h=c.firstElementChild;if(!h||h.tagName!=='H3')return;var t=h.textContent;if(t.indexOf('How we are tracking')===0&&c.parentNode){var rt=c.parentNode.parentNode,pl=rt&&rt.querySelector(':scope>details.sbx-tk');if(pl){rt.querySelectorAll(':scope>.sbx-trk').forEach(function(o){o.remove()});c.classList.add('sbx-trk');c.style.marginTop='16px';rt.insertBefore(c,pl)}return}if(!TUCK[t]||!c.parentNode)return;
 var d=el('details','sbx-fold sbx-tk');d.appendChild(el('summary',null,TUCK[t]));var b=el('div');d.appendChild(b);c.parentNode.insertBefore(d,c);b.appendChild(c);d.open=!!TOPEN[t];d.addEventListener('toggle',function(){TOPEN[t]=d.open})})}
if(window.MutationObserver)new MutationObserver(function(){if(tq)return;tq=1;requestAnimationFrame(function(){tq=0;tuck()})}).observe(document.body,{childList:true,subtree:true});
SBT.goals=only([keep('goals/goals'),keep('goals/edit'),keep('goals/links'),keep('goals/upkeep','Upkeep')]);
`;
