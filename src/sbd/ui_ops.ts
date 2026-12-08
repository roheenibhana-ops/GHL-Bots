/** Browser code for the scoreboard pages. It runs after the dashboard's own script, so el, api, sbTab and the sb helpers are there. No backticks and no dollar-brace inside. */
export const JS = String.raw`
var NS='http://www.w3.org/2000/svg';
function S(tag,at,kids){var e=document.createElementNS(NS,tag);for(var k in (at||{}))e.setAttribute(k,at[k]);(kids||[]).forEach(function(x){if(x)e.appendChild(x)});return e}
function p0(v){return Math.round((Number(v)||0)*100)+'%'}
function hrs(v){return v!=null?Number(v).toFixed(1)+' hrs':'n/a'}
function btn(label,cls,fn){var b=el('button',cls||'btn',label);b.type='button';b.onclick=fn;return b}
function inp(type,value){var i=el('input','sb-in');i.type=type;if(value!=null)i.value=value;return i}
function fld(label,control){return el('label',null,label,[control])}
function addD(iso,n){var d=new Date(iso+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
function css(){if(document.getElementById('sb-ops-css'))return;var s=document.createElement('style');s.id='sb-ops-css';s.textContent=[
'.sb-ops-tv{background:#0b1633;color:#fff;border-radius:16px;overflow:hidden;--g:#ffe9a8;--m:#c9d6f7}',
'.sb-ops-tv.full{border-radius:0;display:flex;flex-direction:column;height:100%}.sb-ops-tv.full .sb-ops-stage{flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center}.sb-ops-tv.full .sb-ops-scene{flex:1;aspect-ratio:auto;min-height:0}.sb-ops-tv.full .sb-ops-btns{opacity:.4}',
'.sb-ops-top{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;padding:12px 18px}.sb-ops-brand{font-weight:800;font-size:22px;color:var(--g)}.sb-ops-date{font-size:14px;color:var(--m)}',
'.sb-ops-title{flex:1;text-align:center;font-size:clamp(20px,2.6vw,44px);font-weight:800}.sb-ops-btns{display:flex;gap:8px;flex-wrap:wrap}.sb-ops-btns button{background:none;color:var(--m);border:1px solid #3a4c82;border-radius:9px;padding:6px 12px;font:inherit;font-size:13px;cursor:pointer}',
'.sb-ops-grid{display:grid;gap:14px;padding:8px 18px 18px;grid-template-columns:repeat(auto-fit,minmax(240px,1fr))}',
'.sb-ops-c{background:#101d45;border:1px solid #243a78;border-radius:18px;padding:22px 26px;display:flex;flex-direction:column;justify-content:center;min-height:36vh}.sb-ops-c.mid{align-items:center;text-align:center}.sb-ops-tv.full .sb-ops-c{min-height:60vh}',
'.sb-ops-lab{text-transform:uppercase;letter-spacing:.08em;font-size:clamp(13px,1.5vw,24px);color:#9fb2e8;margin-bottom:8px}.sb-ops-huge{font-weight:800;color:var(--g);font-size:clamp(40px,6.4vw,112px);line-height:1}.sb-ops-sm{font-size:clamp(15px,2vw,32px);color:var(--m);margin-top:6px}',
'.sb-ops-bar{position:relative;height:clamp(14px,2vw,34px);background:#24366b;border-radius:99px;margin-top:14px;width:100%}.sb-ops-bar.slim{height:clamp(10px,1.4vw,22px);margin-top:6px}.sb-ops-bar i{display:block;height:100%;background:linear-gradient(90deg,#ffb703,#ffe9a8);border-radius:99px;transition:width 1s}.sb-ops-bar i.last{background:rgba(255,255,255,.25)}.sb-ops-bar u{position:absolute;top:-6px;width:4px;height:calc(100% + 12px);background:#fff;opacity:.8;border-radius:2px}',
'.sb-ops-chip{display:inline-block;padding:6px 18px;border-radius:999px;font-weight:800;font-size:clamp(15px,1.9vw,30px);background:#2f5fbf;color:#e6efff;margin-top:10px}.sb-ops-chip.ahead,.sb-ops-chip.reached{background:#1f6b3a;color:#dcffe6}.sb-ops-chip.close{background:#8a5a12;color:#fff1d0}.sb-ops-chip.behind{background:#8e2a35;color:#ffe4e7}',
'.sb-ops-facts{display:grid;gap:18px;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));margin-top:14px;width:100%}.sb-ops-facts b{display:block;color:var(--g);font-size:clamp(26px,3.6vw,60px);line-height:1.05}.sb-ops-facts span{display:block;font-size:clamp(13px,1.5vw,24px);color:var(--m);margin-top:4px}',
'.sb-ops-pair .sb-ops-huge{font-size:clamp(30px,4.2vw,72px);margin-top:6px}.sb-ops-up .sb-ops-huge{color:#6ff0a0}.sb-ops-down .sb-ops-huge{color:#ff8f8f}.sb-ops-foot{text-align:center;color:#9fb2e8;font-size:clamp(13px,1.5vw,24px);padding:0 24px 16px}',
'.sb-ops-lb{display:grid;gap:14px}.sb-ops-lb>div{display:flex;gap:14px;align-items:center}.sb-ops-lb>div>div{flex:1;min-width:0}.sb-ops-rank{flex:none;width:clamp(32px,3.4vw,54px);height:clamp(32px,3.4vw,54px);border-radius:50%;display:grid;place-items:center;font-weight:800;border:2px solid #3a4c82}.sb-ops-rank.first{background:#ffb703;border-color:#ffb703;color:#0b1633}.sb-ops-lbh{display:flex;justify-content:space-between;gap:12px;font-size:clamp(17px,2.1vw,34px)}.sb-ops-lbh span{font-weight:800;color:var(--g)}',
'.sb-ops-nav{display:flex;justify-content:center;gap:10px;padding:12px}.sb-ops-nav button{width:46px;height:8px;padding:0;border:0;border-radius:99px;background:#2b3d78;cursor:pointer}.sb-ops-nav button.on{background:var(--g)}',
'.sb-ops-scene{position:relative;aspect-ratio:16/9;background:#0b1633}.sb-ops-scene svg{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:manipulation;user-select:none}',
'.sb-ops-banner{position:absolute;left:50%;top:4%;transform:translateX(-50%);text-align:center;padding:8px 24px;border-radius:18px;background:rgba(7,13,36,.72);border:2px solid #ffd45c;max-width:84%}.sb-ops-banner.behind,.sb-ops-banner.close{border-color:#ff9f6b}.sb-ops-banner.party{border-color:#7ee0ff;box-shadow:0 0 40px 8px rgba(255,212,92,.55)}.sb-ops-banner b{display:block;font-size:clamp(18px,3.2vw,52px);line-height:1.1}.sb-ops-banner.party b{color:#ffd45c}.sb-ops-banner span{font-size:clamp(12px,1.6vw,26px);color:var(--g)}',
'.sb-ops-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:2px;text-align:center}.sb-ops-stats>div{background:#101d45;padding:12px 8px}.sb-ops-stats b{display:block;color:var(--g);font-size:clamp(28px,4.4vw,72px);line-height:1}.sb-ops-stats span{display:block;margin-top:6px;font-size:clamp(12px,1.6vw,26px);color:var(--m)}',
'@keyframes sb-ops-tw{0%,100%{opacity:.25}50%{opacity:1}}@keyframes sb-ops-fall{from{transform:translateY(0)}to{transform:translateY(950px)}}@keyframes sb-ops-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-9px)}}@keyframes sb-ops-pulse{0%,100%{opacity:1}50%{opacity:.55}}',
'@keyframes sb-ops-gal{0%,100%{transform:rotate(-24deg)}50%{transform:rotate(24deg)}}@keyframes sb-ops-burst{0%{transform:scale(.2);opacity:1}70%{opacity:1}100%{transform:scale(1.9);opacity:0}}@keyframes sb-ops-conf{from{transform:translateY(0) rotate(0deg)}to{transform:translateY(980px) rotate(520deg)}}',
'.sb-ops-star{animation:sb-ops-tw 4s ease-in-out infinite}.sb-ops-snow{animation:sb-ops-fall linear infinite;opacity:.85}.sb-ops-bob{animation:sb-ops-bob 2.2s ease-in-out infinite}.sb-ops-pulse{animation:sb-ops-pulse 2.6s ease-in-out infinite}.sb-ops-leg{transform-box:fill-box;transform-origin:50% 0;animation:sb-ops-gal .9s ease-in-out infinite}.sb-ops-leg.b{animation-delay:-.45s}.sb-ops-fast .sb-ops-leg{animation-duration:.35s}',
'.sb-ops-burst{transform-origin:0 0;animation:sb-ops-burst 1.6s ease-out forwards}.sb-ops-conf{animation:sb-ops-conf 4s linear forwards}.sb-ops-hit{cursor:pointer}',
'@media (max-width:700px){.sb-ops-tv:not(.full) .sb-ops-scene{aspect-ratio:auto;display:flex;flex-direction:column-reverse}.sb-ops-tv:not(.full) .sb-ops-scene svg{position:relative;height:auto;aspect-ratio:16/9}.sb-ops-tv:not(.full) .sb-ops-banner{position:static;transform:none;max-width:none;border-radius:0;border-width:2px 0}.sb-ops-title{flex-basis:100%;order:3;text-align:left}.sb-ops-c{min-height:0;padding:18px}}',
'@media (prefers-reduced-motion:reduce){.sb-ops-tv *{animation:none!important;transition:none!important}}',
'.sb-ops-chips{display:flex;gap:6px;flex-wrap:wrap;margin:10px 0}.sb-ops-msg{color:var(--mute);font-size:13px;margin-top:8px;min-height:18px}.sb-ops-alert{border-color:var(--bad);background:var(--bad2);color:var(--bad);font-weight:600}.sb-ops-wide{flex:1 1 240px}.sb-ops-wide input{width:100%}.sb-ops-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:10px}'
].join('');document.head.appendChild(s)}

/* ---------- Warehouse screen ---------- */
var SLIDES=[['santa','Season progress',26],['sales','Sales this week',20],['sources','Lead sources',16],['production','Season production',20],['yoy','Year over year',18],['labor','Labor efficiency',18]];
function tvCard(mid,kids){return el('div','sb-ops-c'+(mid?' mid':''),null,kids)}
function tvLab(t){return el('div','sb-ops-lab',t)}
function tvChip(k,t){return el('span','sb-ops-chip '+k,t)}
function tvFact(n,l){var b=el('b');if(n&&n.nodeType)b.appendChild(n);else b.textContent=n;return el('div',null,null,[b,el('span',null,l)])}
function tvBar(pct,mark,slim){var b=el('div','sb-ops-bar'+(slim?' slim':''));var i=el('i');i.style.width=Math.min(100,Math.max(0,(Number(pct)||0)*100))+'%';b.appendChild(i);if(mark!=null){var u=el('u');u.style.left=Math.min(100,mark*100)+'%';b.appendChild(u)}return b}
function tvGauge(value,mark,tone,big,sub){var r=150,arc=Math.PI*r,v=Math.max(0,Math.min(1,Number(value)||0)),d='M 50 190 A 150 150 0 0 1 350 190';
 var g=S('svg',{viewBox:'0 0 400 240',role:'img','aria-label':big+' '+(sub||'')});g.style.width='100%';g.style.maxWidth='640px';
 g.appendChild(S('path',{d:d,fill:'none',stroke:'#24366b','stroke-width':34,'stroke-linecap':'round'}));
 g.appendChild(S('path',{d:d,fill:'none',stroke:tone==='bad'?'#ff6b6b':tone==='warn'?'#ffb703':'#35d07f','stroke-width':34,'stroke-linecap':'round','stroke-dasharray':(arc*v)+' '+arc}));
 if(mark!=null){var a=mark*Math.PI;g.appendChild(S('line',{x1:200-Math.cos(a)*(r-26),y1:190-Math.sin(a)*(r-26),x2:200-Math.cos(a)*(r+26),y2:190-Math.sin(a)*(r+26),stroke:'#ffe9a8','stroke-width':6,'stroke-linecap':'round'}))}
 var t=S('text',{x:200,y:168,'text-anchor':'middle','font-size':74,'font-weight':800,fill:'#fff'});t.textContent=big;g.appendChild(t);
 if(sub){var t2=S('text',{x:200,y:226,'text-anchor':'middle','font-size':17,fill:'#c9d6f7'});t2.textContent=sub;g.appendChild(t2)}return g}
function slideSales(d){var t=d.team,lb=el('div','sb-ops-lb');
 (d.reps||[]).slice(0,6).forEach(function(r,i){lb.appendChild(el('div',null,null,[el('span','sb-ops-rank'+(i===0&&r.pct>0?' first':''),String(i+1)),el('div',null,null,[el('div','sb-ops-lbh',null,[el('b',null,r.name),el('span',null,p0(r.pct))]),tvBar(r.pct,null,true)])]))});
 if(!(d.reps||[]).length)lb.appendChild(el('div','sb-ops-sm','No sales recorded this week yet.'));
 return el('div','sb-ops-grid',null,[
  tvCard(false,[tvLab('Team sales this week'),el('div','sb-ops-huge',sbMoney(t.sold)),el('div','sb-ops-sm','of the '+sbMoney(t.goal)+' weekly goal'),tvBar(t.pct,t.share),el('div',null,null,[tvChip(t.pace.key,t.pace.text)]),el('div','sb-ops-sm',p0(t.pct)+' of the goal'),
   el('div','sb-ops-facts',null,[tvFact(sbMoney(t.remaining),'left to sell this week'),tvFact(String(t.jobsToday),'jobs sold today')])]),
  tvCard(false,[tvLab('Progress to each person\'s weekly target'),lb])])}
function slideProduction(d){var q=d.production,jt=d.jobTime,tone=q.pace.key==='behind'?'bad':q.pace.key==='close'?'warn':'good',facts=el('div','sb-ops-facts');
 if(jt&&(jt.christmas.jobs>0||jt.permanent.jobs>0)){facts.appendChild(tvFact(hrs(jt.christmas.hours),'install speed, Christmas'));facts.appendChild(tvFact(hrs(jt.permanent.hours),'install speed, permanent'))}
 else facts.appendChild(tvFact(hrs(jt?jt.hours:null),'install speed per job'));
 facts.appendChild(tvFact(String(q.weekJobs),'jobs finished this week'));facts.appendChild(tvFact(String(Math.abs(Math.round((q.pct-q.expected)*100))),'points '+(q.pct>=q.expected?'ahead of':'behind')+' where we should be'));
 return el('div','sb-ops-grid',null,[tvCard(true,[tvLab('Production toward the season goal'),tvGauge(q.pct,q.expected,tone,p0(q.pct),'of the season target done'),tvChip(q.pace.key,q.pace.text)]),tvCard(false,[tvLab('Where we are'),facts])])}
function tvPair(label,v,low,o){o=o||{};var ratio=v==null?null:1+v,top=ratio==null?1:Math.max(1,ratio),good=v==null?null:low?v<=0:v>=0;
 var size=v==null?'':Math.abs(v)>=10?'999%+':Math.abs(Math.round(v*100))+'%';
 var c=el('div','sb-ops-c mid sb-ops-pair '+(v==null?'':good?'sb-ops-up':'sb-ops-down'),null,[tvLab(label),el('div','sb-ops-huge',v==null?'n/a':(v>=0?'Up ':'Down ')+size),
  el('div','sb-ops-sm',v==null?(o.empty||'nothing to compare yet'):low?(v<=0?o.better:o.worse):v>=0?'ahead of last year':'behind last year')]);
 if(o.now!=null)c.appendChild(el('div','sb-ops-sm',Number(o.now).toFixed(1)+' hrs a typical job'+(o.then!=null?' vs '+Number(o.then).toFixed(1)+' last year':' this year')));
 var a=tvBar(ratio==null?0:Math.max(0.02,ratio/top)),b=tvBar(1/top);b.firstChild.className='last';b.style.marginTop='8px';c.appendChild(a);c.appendChild(b);return c}
function slideYoy(d){var y=d.yoy,sp=function(k){return {better:'faster than last year',worse:'slower than last year',empty:'no timesheets from last year yet',now:y.speed[k].now,then:y.speed[k].then}};
 return el('div',null,null,[el('div','sb-ops-grid',null,[tvPair('Sales',y.sales),tvPair('Production',y.production),tvPair('Install speed, Christmas',y.speed.christmas.v,true,sp('christmas')),tvPair('Install speed, permanent',y.speed.permanent.v,true,sp('permanent'))]),
  el('div','sb-ops-foot','Top bar this year, bottom bar the same days last year. '+(y.usedBooks?'Last season comes from the books where they were entered, and from Jobber for the rest.':'Last season comes from Jobber.'))])}
function slideSources(d){var m=d.missing,none=m&&m.missing===0,n=el('div','sb-ops-huge',m?String(m.missing):'n/a');n.style.color=none?'#6ff0a0':'#ff8f8f';
 return el('div','sb-ops-grid',null,[tvCard(true,[tvLab('New clients with no lead source'),n,m?tvChip(none?'ahead':'behind',none?'All clear':'Needs fixing'):null]),
  tvCard(false,[tvLab('Why it matters'),el('div','sb-ops-facts',null,[tvFact(m&&m.total>0?p0(m.missing/m.total):'n/a','of this season\'s new clients have no source'),tvFact(m?String(m.total):'n/a','new clients this season')]),el('div','sb-ops-sm','Pick where each new client came from when you add them in Jobber. It tells us which marketing is working.')])])}
function slideLabor(d){var l=d.labor,tone=l.rate==null?'good':l.ok?'good':'bad',tr={improving:['Improving','ahead'],declining:['Getting worse','behind'],steady:['Holding steady','on']}[l.trend]||['Building up','on'];
 return el('div','sb-ops-grid',null,[tvCard(true,[tvLab('Labor cost as a share of revenue'),l.rate==null?el('div','sb-ops-sm','Timesheets are still building up'):tvGauge(l.rate/0.7,l.target/0.7,tone,p0(l.rate),'target '+p0(l.target)+' or lower'),l.rate!=null?tvChip(l.ok?'ahead':'behind',l.ok?'Within target':'Over target'):null]),
  tvCard(false,[tvLab('Compared with last season'),el('div','sb-ops-facts',null,[tvFact(l.rate==null?'n/a':p0(l.rate),'labor share this season'),tvFact(d.lastLabor==null?'n/a':p0(d.lastLabor),'labor share last season (estimate)'),tvFact(tvChip(tr[1],tr[0]),'weekly labor trend')])])])}
var SLIDE={sales:slideSales,production:slideProduction,yoy:slideYoy,sources:slideSources,labor:slideLabor};

/* The Santa picture: the sleigh flies along the trail as the season's completed work grows, a star marks where it should be by today. No dollar amounts. Static drawing only goes in as markup, never data. */
function rnd(seed){var x=seed;return function(){x=(x*16807)%2147483647;return x/2147483647}}
function tree(x,y,s){return '<g transform="translate('+x+' '+y+') scale('+s+')"><rect x="-5" y="0" width="10" height="22" fill="#3b2a22"/><polygon points="0,-92 40,-34 -40,-34" fill="#1d5a45"/><polygon points="0,-66 50,0 -50,0" fill="#1a4d3c"/><polygon points="0,-92 14,-70 -14,-70" fill="#f3f7ff"/><polygon points="0,-66 22,-34 -22,-34" fill="#f3f7ff" opacity="0.9"/></g>'}
function deer(x,nose){return '<g transform="translate('+x+' 0)"><rect class="sb-ops-leg" x="-26" y="8" width="7" height="32" rx="3" fill="#6d4429"/><rect class="sb-ops-leg b" x="-12" y="8" width="7" height="32" rx="3" fill="#7d5233"/><rect class="sb-ops-leg b" x="14" y="8" width="7" height="32" rx="3" fill="#6d4429"/><rect class="sb-ops-leg" x="26" y="8" width="7" height="32" rx="3" fill="#7d5233"/>'
 +'<ellipse cx="0" cy="0" rx="40" ry="19" fill="#8a5a3a"/><ellipse cx="2" cy="6" rx="30" ry="10" fill="#c79a6f" opacity="0.55"/><path d="M 34 -8 L 52 -26" stroke="#8a5a3a" stroke-width="13" stroke-linecap="round"/><ellipse cx="58" cy="-30" rx="15" ry="12" fill="#98633f"/>'
 +(nose?'<circle data-nose="1" class="sb-ops-pulse" cx="68" cy="-27" r="7" fill="#ff3b30"/>':'<circle cx="68" cy="-27" r="4.5" fill="#2b1a12"/>')
 +'<circle cx="56" cy="-35" r="2.6" fill="#1c1210"/><path d="M 52 -41 L 46 -64 M 46 -64 L 38 -60 M 46 -64 L 50 -76 M 58 -41 L 66 -66 M 66 -66 L 74 -62 M 66 -66 L 62 -78" stroke="#d9c7a0" stroke-width="4" stroke-linecap="round" fill="none"/><path d="M -38 -4 Q -52 -10 -48 -20" stroke="#8a5a3a" stroke-width="7" stroke-linecap="round" fill="none"/></g>'}
var SLEIGH='<rect x="-90" y="-110" width="410" height="170" fill="transparent"/><g class="sb-ops-bob"><path d="M 52 -6 L 118 -8 L 214 -8 L 292 -8" stroke="#f6e7b4" stroke-width="3" fill="none"/>'+deer(150,false)+deer(262,true)
 +'<path d="M -62 12 Q -72 -30 -28 -36 L 42 -36 Q 66 -30 58 10 Q 40 34 -24 34 Z" fill="#c0242f"/><path d="M -60 8 Q -22 24 56 6" stroke="#ffd45c" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M -82 44 Q 10 56 72 38 q 14 -4 4 -20" stroke="#ffd45c" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M -30 34 L -34 46 M 30 34 L 28 48" stroke="#ffd45c" stroke-width="4"/>'
 +'<ellipse cx="-34" cy="-46" rx="26" ry="22" fill="#7a4a2a"/><circle cx="-34" cy="-70" r="7" fill="#ffd45c"/><circle cx="12" cy="-48" r="19" fill="#d8232f"/><circle cx="12" cy="-74" r="12" fill="#f5cfa4"/><path d="M 2 -66 Q 12 -46 22 -66 Q 12 -56 2 -66 Z" fill="#ffffff"/><path d="M 0 -78 Q 12 -104 30 -80 Z" fill="#d8232f"/><rect x="-1" y="-82" width="32" height="6" rx="3" fill="#ffffff"/><circle cx="32" cy="-92" r="6" fill="#ffffff"/><circle cx="16" cy="-76" r="1.8" fill="#1c1210"/><path d="M 26 -46 L 52 -66" stroke="#d8232f" stroke-width="9" stroke-linecap="round"/><circle cx="54" cy="-68" r="6" fill="#ffffff"/>'
 +'<rect data-act="santa" x="-14" y="-108" width="76" height="100" fill="transparent"/><rect data-act="dasher" x="112" y="-70" width="90" height="110" fill="transparent"/><rect data-act="rudolph" x="224" y="-80" width="100" height="120" fill="transparent"/></g>';
var TRAIL='M 330 700 C 520 470, 700 820, 900 610 S 1100 420, 1215 450';
var WORDS={done:['Santa made it! Merry Christmas, team!','Every single present delivered'],ahead:['Santa\'s flying ahead of schedule!','Great work, keep the reindeer fed'],on:['Right on schedule, keep it going!','Every job gets the sleigh closer'],close:['Santa\'s a little behind schedule','Let\'s give the reindeer a push today'],behind:['The reindeer need a hand!','Every quote, every sale, every job gets us closer']};
function scene(host,d,soundOn){
 var svg=S('svg',{viewBox:'0 0 1600 900',preserveAspectRatio:'xMidYMid slice',role:'img'}),r=rnd(42),r2=rnd(7),i,m='';
 m+='<defs><linearGradient id="sbo-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#070d24"/><stop offset="0.55" stop-color="#14275a"/><stop offset="1" stop-color="#3a3d78"/></linearGradient><linearGradient id="sbo-snow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f8ff"/><stop offset="1" stop-color="#b9c9ea"/></linearGradient>'
  +'<radialGradient id="sbo-moon" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fffbe6"/><stop offset="1" stop-color="#fffbe6" stop-opacity="0"/></radialGradient><radialGradient id="sbo-glow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#ffe9a8" stop-opacity="0.95"/><stop offset="1" stop-color="#ffe9a8" stop-opacity="0"/></radialGradient></defs><rect width="1600" height="900" fill="url(#sbo-sky)"/>';
 for(i=0;i<110;i++)m+='<circle class="sb-ops-star" cx="'+(r()*1600).toFixed(0)+'" cy="'+(r()*430).toFixed(0)+'" r="'+(0.8+r()*2.2).toFixed(1)+'" fill="#fff" style="animation-delay:'+(r()*5).toFixed(1)+'s"/>';
 m+='<circle cx="1330" cy="150" r="120" fill="url(#sbo-moon)"/><circle cx="1330" cy="150" r="52" fill="#fffbe6"/><circle cx="1314" cy="140" r="8" fill="#e9e2bf" opacity="0.6"/><circle cx="1346" cy="166" r="11" fill="#e9e2bf" opacity="0.5"/>'
  +'<path d="M 0 640 Q 300 520 560 610 T 1100 580 T 1600 560 L 1600 900 L 0 900 Z" fill="#26356b"/><path d="M 0 700 Q 380 600 760 690 T 1600 650 L 1600 900 L 0 900 Z" fill="#33437d"/><path d="M 0 770 Q 400 700 800 770 T 1600 740 L 1600 900 L 0 900 Z" fill="url(#sbo-snow)"/>';
 [[60,760,0.9],[250,790,1.1],[520,745,0.8],[640,790,1],[1010,760,1],[1130,780,0.8],[1290,745,1.1],[1540,770,1]].forEach(function(t){m+=tree(t[0],t[1],t[2])});
 m+='<g transform="translate(20 575) scale(0.92)" data-act="warehouse" class="sb-ops-hit"><rect x="0" y="70" width="210" height="110" fill="#566a92"/><polygon points="-10,72 105,18 220,72" fill="#3f5078"/><rect x="70" y="106" width="70" height="74" fill="#2c3a5e"/><rect class="sb-ops-pulse" x="82" y="118" width="46" height="62" fill="#ffd77a"/><rect class="sb-ops-pulse" x="14" y="94" width="34" height="26" fill="#ffd77a"/><rect class="sb-ops-pulse" x="162" y="94" width="34" height="26" fill="#ffd77a"/><text x="105" y="62" text-anchor="middle" font-size="20" font-weight="800" fill="#fff" letter-spacing="3">WAREHOUSE</text></g>'
  +'<g transform="translate(1290 250)" data-act="workshop" class="sb-ops-hit"><circle data-glow="1" cx="140" cy="20" r="150" fill="url(#sbo-glow)"/><rect x="20" y="120" width="240" height="140" fill="#8a5a3a"/><polygon points="0,126 140,40 280,126" fill="#c0242f"/><polygon points="0,126 140,40 280,126 270,134 140,56 10,134" fill="#f3f7ff" opacity="0.95"/><rect x="196" y="60" width="34" height="56" fill="#6d4429"/><rect x="192" y="54" width="42" height="10" fill="#f3f7ff"/><rect x="106" y="170" width="68" height="90" fill="#3b2a22"/><rect class="sb-ops-pulse" x="40" y="150" width="46" height="46" fill="#ffd77a"/><rect class="sb-ops-pulse" x="194" y="150" width="46" height="46" fill="#ffd77a"/><path data-bigstar="1" d="M 140 8 l 10 22 l 24 3 l -18 16 l 5 24 l -21 -12 l -21 12 l 5 -24 l -18 -16 l 24 -3 z" fill="#ffd45c"/></g>';
 svg.innerHTML=m;
 var path=S('path',{d:TRAIL,fill:'none',stroke:'#ffffff','stroke-opacity':0.28,'stroke-width':5,'stroke-dasharray':'2 16','stroke-linecap':'round'}),lit=S('path',{d:TRAIL,fill:'none',stroke:'#ffd45c','stroke-width':6,'stroke-linecap':'round',opacity:0.9});
 var gifts=[0,1,2,3].map(function(n){return S('g',{'data-act':'gift'+n,'class':'sb-ops-hit'})});
 var ghost=S('g',{'class':'sb-ops-pulse'});ghost.innerHTML='<circle r="54" fill="url(#sbo-glow)"/><path d="M 0 -30 l 8 18 l 19 2 l -15 14 l 5 19 l -17 -10 l -17 10 l 5 -19 l -15 -14 l 19 -2 z" fill="#ffe9a8" stroke="#fff" stroke-width="2"/><text x="30" y="9" text-anchor="start" font-size="24" font-weight="800" fill="#ffe9a8">on schedule</text><path d="M 0 30 L 0 120" stroke="#ffe9a8" stroke-width="2" stroke-dasharray="4 8" opacity="0.55"/>';
 var sleigh=S('g',{'data-act':'sleigh','class':'sb-ops-hit'});sleigh.innerHTML=SLEIGH;
 var bubble=S('g',{'pointer-events':'none'}),fx=S('g',{'pointer-events':'none'}),snow=S('g',{'pointer-events':'none'});
 for(i=0;i<80;i++)snow.appendChild(S('circle',{'class':'sb-ops-snow',cx:(r2()*1600).toFixed(0),cy:-10,r:(2+r2()*4).toFixed(1),fill:'#fff',style:'animation-duration:'+(9+r2()*10).toFixed(1)+'s;animation-delay:-'+(r2()*12).toFixed(1)+'s'}));
 [path,lit].concat(gifts,[ghost,sleigh,bubble,fx,snow]).forEach(function(x){svg.appendChild(x)});
 var head=el('b'),sub=el('span'),banner=el('div','sb-ops-banner',null,[head,sub]),box=el('div','sb-ops-scene',null,[svg,banner]);
 var n1=el('b'),n2=el('b'),n3=el('b'),l3=el('span'),stats=el('div','sb-ops-stats',null,[el('div',null,null,[n1,el('span',null,'jobs sold this week')]),el('div',null,null,[n2,el('span',null,'new leads this week')]),el('div',null,null,[n3,l3])]);
 host.appendChild(box);host.appendChild(stats);
 var len=path.getTotalLength(),shown=0,target=0,pace=0,raf=0,sayN=0,party=0,prevSold=null,prevNew=null,audio=null,words=WORDS.on,key='on',giftLit=[null,null,null,null],COL=['#e63946','#2a9d8f','#f4a261','#7b5cff'];
 function at(t){var a=path.getPointAtLength(len*t),b=path.getPointAtLength(Math.min(len,len*t+6));return {x:a.x,y:a.y,a:Math.max(-14,Math.min(14,Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI))}}
 function place(){var s=at(shown);sleigh.setAttribute('transform','translate('+s.x+' '+(s.y-54)+') rotate('+s.a+') scale(1.25) translate(-120 0)');lit.setAttribute('stroke-dasharray',(len*shown)+' '+len);
  [0.2,0.4,0.6,0.8].forEach(function(t,n){var on=shown>=t;if(giftLit[n]===on)return;giftLit[n]=on;var q=at(t),c=on?COL[n]:'#4a5878',rb=on?'#ffe9a8':'#6b7a9b';gifts[n].setAttribute('transform','translate('+q.x+' '+(q.y+78)+')');
   gifts[n].innerHTML='<rect x="-20" y="-20" width="40" height="34" rx="4" fill="'+c+'"/><rect x="-3.5" y="-20" width="7" height="34" fill="'+rb+'"/><rect x="-20" y="-6" width="40" height="7" fill="'+rb+'"/><path d="M 0 -20 Q -16 -38 -4 -30 M 0 -20 Q 16 -38 4 -30" stroke="'+rb+'" stroke-width="4" fill="none" stroke-linecap="round"/>'})}
 function fly(){cancelAnimationFrame(raf);var from=shown,t0=performance.now();if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches){shown=target;place();return}
  function step(now){if(!svg.isConnected)return;var t=Math.min(1,(now-t0)/3200),e=t<0.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;shown=from+(target-from)*e;place();if(t<1)raf=requestAnimationFrame(step)}raf=requestAnimationFrame(step)}
 function bell(notes){if(!soundOn())return;try{audio=audio||new (window.AudioContext||window.webkitAudioContext)();notes.forEach(function(f,n){var o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime+n*0.16;o.type='sine';o.frequency.value=f;g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(0.25,t+0.02);g.gain.exponentialRampToValueAtTime(0.0001,t+0.9);o.connect(g);g.connect(audio.destination);o.start(t);o.stop(t+1)})}catch(e){}}
 function burst(x,y,kind){var n=kind==='firework'?16:10,g=S('g',{'class':'sb-ops-burst'}),w=S('g',{transform:'translate('+x+' '+y+')'},[g]),k;for(k=0;k<n;k++)g.appendChild(S('line',{x1:14,y1:0,x2:kind==='firework'?70:38,y2:0,stroke:['#ffd45c','#ff6b6b','#7ee0ff','#ffffff','#9dff8a'][k%5],'stroke-width':kind==='firework'?6:5,'stroke-linecap':'round',transform:'rotate('+(k/n*360)+')'}));fx.appendChild(w);setTimeout(function(){if(w.parentNode)w.parentNode.removeChild(w)},1800)}
 function speak(text,ms){var id=++sayN,s=at(shown),w=Math.max(180,text.length*16.8);bubble.textContent='';bubble.setAttribute('transform','translate('+Math.min(1450,Math.max(170,s.x+30))+' '+(s.y-235)+')');
  bubble.appendChild(S('rect',{x:-w/2,y:-40,width:w,height:58,rx:18,fill:'#fff'}));bubble.appendChild(S('path',{d:'M -10 17 L 6 40 L 14 17 Z',fill:'#fff'}));var t=S('text',{'text-anchor':'middle',y:0,'font-size':27,'font-weight':800,fill:'#c0242f'});t.textContent=text;bubble.appendChild(t);
  setTimeout(function(){if(sayN===id)bubble.textContent=''},ms||4500)}
 function boost(ms){sleigh.setAttribute('class','sb-ops-hit sb-ops-fast');setTimeout(function(){sleigh.setAttribute('class','sb-ops-hit')},ms)}
 function words2(){banner.className='sb-ops-banner '+(party?'party':key);head.textContent=party?party:words[0];sub.textContent=party?'Nice work, team!':words[1]}
 function celebrate(text){party=text;words2();var k;for(k=0;k<6;k++)setTimeout(function(){burst(1240+Math.random()*360,120+Math.random()*260,'firework')},k*380);
  var c=S('g'),q=rnd(101);for(k=0;k<46;k++)c.appendChild(S('rect',{'class':'sb-ops-conf',x:((k*137.5+q()*60)%1600).toFixed(0),y:-30,width:(10+q()*8).toFixed(0),height:(16+q()*10).toFixed(0),fill:['#ffd45c','#ff6b6b','#7ee0ff','#ffffff','#9dff8a','#c79bff'][k%6],style:'animation-delay:'+(q()*2.2).toFixed(1)+'s;animation-duration:'+(3+q()*2.5).toFixed(1)+'s'}));fx.appendChild(c);
  bell([1046,1318,1568,2093]);boost(5000);setTimeout(function(){party=0;if(c.parentNode)c.parentNode.removeChild(c);words2()},6500)}
 svg.addEventListener('pointerdown',function(e){var pt=svg.createSVGPoint();pt.x=e.clientX;pt.y=e.clientY;var cm=svg.getScreenCTM();if(!cm)return;var q=pt.matrixTransform(cm.inverse()),hit=e.target.closest?e.target.closest('[data-act]'):null,act=hit?hit.getAttribute('data-act'):'sky',pick=function(a){return a[Math.floor(Math.random()*a.length)]};
  if(act==='santa'){burst(q.x,q.y,'confetti');speak(pick(['Ho ho ho! A present for you!','Merry Christmas, crew!','Look out below!','Santa loves a good install!']),3200);bell([784,988,1175])}
  else if(act==='rudolph'){var nose=svg.querySelector('[data-nose]');if(nose){nose.setAttribute('r',13);setTimeout(function(){nose.setAttribute('r',7)},3500)}speak('Follow my nose!',3200);bell([1175,1568])}
  else if(act==='dasher'){speak('Dasher says hi!',3000);burst(q.x,q.y,'spark')}
  else if(act==='sleigh'){boost(4000);burst(q.x,q.y,'spark');speak('Hold on tight! Ho ho ho!',3500);bell([659,784,988])}
  else if(act.indexOf('gift')===0){burst(q.x,q.y-20,'confetti');speak(['Hot cocoa for the team!','A well earned break!','Great job, crew!','Nice work, everyone!'][Number(act.slice(4))]||'Surprise!',3200);bell([880,1175])}
  else if(act==='workshop'){burst(1430,330,'firework');burst(1500,280,'firework');speak('That\'s where we\'re headed!',3500);bell([1046,1397])}
  else if(act==='warehouse'){burst(q.x,q.y,'spark');speak('That\'s us! Let\'s get loaded up!',3500)}
  else burst(q.x,q.y,'spark')});
 var lines=['Ho ho ho!','Keep those jobs coming!','Mind the quality, check the list twice!','Every callback fixed makes the nice list!','Almost time to light up the neighbourhood!','Rudolph says: good teamwork!'],li=0;
 var chat=setInterval(function(){if(!svg.isConnected){clearInterval(chat);return}speak(lines[li++%lines.length],4200)},16000);
 function update(nd){var a=nd.santa;target=Math.max(0,Math.min(1,Number(a.progress)||0));pace=Math.max(0,Math.min(1,Number(a.pace)||0));
  var ratio=target>0&&pace>0?target/pace:1;key=target>=1?'done':ratio>=1.12?'ahead':ratio>=0.95?'on':(a.status==='orange'||ratio>=0.75)?'close':'behind';words=WORDS[key];words2();
  var g=at(pace);ghost.setAttribute('transform','translate('+g.x+' '+(g.y-190)+')');svg.querySelector('[data-glow]').setAttribute('opacity',0.18+target*0.7);svg.querySelector('[data-bigstar]').setAttribute('opacity',0.45+target*0.55);
  svg.setAttribute('aria-label','Santa\'s sleigh flying toward the workshop. '+words[0]);
  n1.textContent=String(a.jobsThisWeek);n2.textContent=String(a.newThisWeek);n3.textContent=String(a.daysToChristmas);l3.textContent=(a.daysToChristmas===1?'day':'days')+' until Christmas Eve';
  // A new sale or client arrives while the picture is up: celebrate it (counts only, never dollars).
  if(prevSold!=null&&a.soldCount>prevSold)celebrate('Another job sold!');prevSold=a.soldCount;
  if(prevNew!=null&&a.newCount>prevNew){burst(330,560,'spark');speak('A new lead! Time to send a quote!',5000);bell([784,988])}prevNew=a.newCount;
  fly()}
 place();update(d);return {update:update,bell:bell}}

function tvTab(p){css();sbLoad(p,sbGet('ops/warehouse'),function(d){tv(p,d)})}
function tv(p,D){
 var idx=0,paused=false,sound=false,timer=null,sc=null,ticks=0;
 var date=el('div','sb-ops-date'),title=el('div','sb-ops-title'),stage=el('div','sb-ops-stage'),nav=el('div','sb-ops-nav');
 var bPause=btn('Pause',' ',function(){paused=!paused;bPause.textContent=paused?'Resume':'Pause';arm()});
 var bSound=btn('Sound off',' ',function(){sound=!sound;bSound.textContent=sound?'Sound on':'Sound off';if(sound&&sc)setTimeout(function(){if(sc)sc.bell([880,1108])},50)});
 var bFull=btn('Full screen',' ',function(){var fe=document.fullscreenElement||document.webkitFullscreenElement;if(fe){(document.exitFullscreen||document.webkitExitFullscreen).call(document)}else{var rq=wrap.requestFullscreen||wrap.webkitRequestFullscreen;if(rq)rq.call(wrap);else toast('This browser cannot go full screen. Add the page to the home screen instead.')}});
 var wrap=el('div','sb-ops-tv',null,[el('div','sb-ops-top',null,[el('div',null,null,[el('div','sb-ops-brand','Santa\'s Lights'),date]),title,el('div','sb-ops-btns',null,[bPause,bSound,bFull])]),stage,nav]);
 function clock(){var n=new Date();date.textContent=n.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',timeZone:'America/Los_Angeles'})+', '+n.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',timeZone:'America/Los_Angeles'})}
 function draw(){var k=SLIDES[idx][0];title.textContent=SLIDES[idx][1];stage.textContent='';sc=null;nav.textContent='';
  SLIDES.forEach(function(s,i){var b=btn('',i===idx?'on':' ',function(){show(i)});b.title=s[1];b.setAttribute('aria-label',s[1]);nav.appendChild(b)});
  try{if(k==='santa')sc=scene(stage,D,function(){return sound});else stage.appendChild(SLIDE[k](D))}catch(e){stage.appendChild(el('div','sb-ops-sm',e.message))}}
 // One timeout per slide, so a long slide's time never carries over and skips the next one.
 function arm(){clearTimeout(timer);if(paused)return;timer=setTimeout(function(){if(wrap.isConnected)show(idx+1)},SLIDES[idx][2]*1000)}
 function show(i){idx=(i+SLIDES.length)%SLIDES.length;draw();arm()}
 function onKey(e){var t=e.target&&e.target.tagName;if(t==='INPUT'||t==='TEXTAREA'||t==='SELECT')return;if(e.key==='ArrowRight')show(idx+1);if(e.key==='ArrowLeft')show(idx-1)}
 function onFull(){var on=(document.fullscreenElement||document.webkitFullscreenElement)===wrap;wrap.className='sb-ops-tv'+(on?' full':'');bFull.textContent=on?'Exit full screen':'Full screen'}
 // Fresh numbers every 60 seconds while the screen is in the page; everything stops once it is gone.
 var beat=setInterval(function(){if(!wrap.isConnected||!p.isConnected){clearInterval(beat);clearTimeout(timer);window.removeEventListener('keydown',onKey);document.removeEventListener('fullscreenchange',onFull);document.removeEventListener('webkitfullscreenchange',onFull);return}
  clock();if(++ticks%4===0)sbGet('ops/warehouse').then(function(d){if(!wrap.isConnected)return;D=d;if(sc)sc.update(d);else draw()}).catch(function(){})},15000);
 window.addEventListener('keydown',onKey);document.addEventListener('fullscreenchange',onFull);document.addEventListener('webkitfullscreenchange',onFull);
 p.appendChild(wrap);clock();show(0)}
sbTab('prod','screen','Warehouse screen',tvTab,5);

/* ---------- Yellow slips ---------- */
var MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
var REASONS=['Bulb out','Extension cord wasn\'t glued down (tripping hazard)','Timer not installed correctly','Tools left behind'];
function slipsTab(p){css();var month=null,note='',form={employee:'',date:'',text:''};
 function load(){sbLoad(p,sbGet('ops/slips',{month:month}),draw)}
 function draw(d){var msg=el('div','sb-ops-msg',note);note='';
  function act(b,after){msg.textContent='Saving...';sbPost('ops/slips',b).then(function(){if(!p.isConnected)return;if(after)after();load()}).catch(function(e){msg.textContent='Could not save: '+e.message})}
  var seg=el('div','seg',null,[btn('Earlier',' ',function(){month=d.earlier;load()}),el('button','on',MONTHS[Number(d.month.slice(5,7))-1]+' '+d.month.slice(0,4)),btn('Later',' ',function(){month=d.later;load()}),btn('This month',' ',function(){month=null;load()})]);
  var T=d.table,heads=['Employee'].concat(T.weeks.map(function(w){return sbDay(w.from)+(w.from===w.to?'':' to '+Number(w.to.slice(8)))}),['Month total']);
  var rows=T.rows.map(function(r){var tone={green:['g','OK'],orange:['o','Close to the limit'],red:['r','Escalate']}[r.tone];return [r.name].concat(r.perWeek.map(String),[{hi:1,v:el('span',null,r.total+' of '+d.threshold+' ',[el('span','tag '+tone[0],tone[1])])}])});
  var main=sbCard('Yellow slips: '+T.total+' this month',[seg,el('div','sb-note','One slip for each callback. At '+d.threshold+' in a month it goes to '+d.escalate_to+'.'),
   T.rows.length?sbTable(heads,rows,['All employees'].concat(T.weekTotals.map(String),[String(T.total)])):el('div','empty','No employees yet. Add them below.'),
   el('div','sb-note','Weeks run Saturday to Friday, counting only the days inside the month. Red at '+d.threshold+' or more, orange from '+(d.threshold-2)+'.')]);
  if(d.over.length)p.appendChild(el('div','card sb-card sb-ops-alert','Escalate: '+d.over.map(function(r){return r.name+' has '+r.total}).join('; ')+' yellow slips this month. Tell '+d.escalate_to+'.'));
  p.appendChild(main);
  var who=el('select','sb-in');d.employees.forEach(function(n){var o=el('option',null,n);o.value=n;who.appendChild(o)});if(form.employee&&d.employees.indexOf(form.employee)>=0)who.value=form.employee;
  var when=inp('date',form.date||d.today),why=inp('text',form.text);why.placeholder='e.g. bulb out';
  var chips=el('div','sb-ops-chips',null,REASONS.map(function(r){return btn(r,'btn sm',function(){why.value=r})}));
  var add=btn('Add yellow slip','btn pri',function(){form={employee:who.value,date:when.value,text:''};var dt=when.value;act({do:'add',employee:who.value,date:dt,note:why.value},function(){note='Added a yellow slip for '+who.value+'.';if(dt<d.range.from||dt>d.range.to)month=dt})});add.disabled=!d.employees.length;
  p.appendChild(sbCard('Add a yellow slip',[el('div','sb-form',null,[fld('Employee',who),fld('Date of the callback',when),(function(){var f=fld('Reason why (required)',why);f.className='sb-ops-wide';return f})()]),chips,add,msg]));
  if(d.why.length)p.appendChild(sbCard('Why slips happened this month',[sbTable(['Reason','Slips'],d.why.map(function(w){return [w.text,String(w.n)]}))]));
  p.appendChild(sbCard('Slips this month, newest first',[d.slips.length?sbTable(['Date','Employee','Reason why',''],d.slips.map(function(s){
   return [sbDay(s.date),s.employee,s.note||'No reason recorded',btn('Remove','btn sm',function(){if(confirm('Remove '+s.employee+'\'s slip from '+sbDay(s.date)+'?'))act({do:'remove',id:s.id})})]})):el('div','empty','None recorded this month.')]));
  var nn=inp('text','');nn.placeholder='e.g. Chris L.';var thr=inp('number',d.threshold);thr.min=1;thr.style.width='90px';var to=inp('text',d.escalate_to);
  var people=el('div','sb-ops-chips',null,d.employees.map(function(n){return btn(n+'  ✕','btn sm',function(){if(confirm('Take '+n+' off the list? Their recorded slips are kept.'))act({do:'removeEmployee',name:n})})}));
  p.appendChild(sbCard('Employees and the escalation rule',[
   el('div','sb-form',null,[fld('Add an employee',nn),btn('Add employee','btn',function(){if(nn.value.trim())act({do:'addEmployee',name:nn.value})})]),people,el('div','sb-note','Tap a name to take it off the list.'),
   el('div','sb-form',null,[fld('Escalate at (slips in a month)',thr),(function(){var f=fld('Who to tell',to);f.className='sb-ops-wide';return f})(),btn('Save the rule','btn pri',function(){act({do:'rule',threshold:thr.value,escalate_to:to.value},function(){note='Saved.'})})])]));
 }
 load()}
sbTab('prod','slips','Yellow slips',slipsTab,6);

/* ---------- Daily hand entry ---------- */
function entryTab(p){css();var date=null,note='';
 function load(){sbLoad(p,sbGet('ops/entry',{date:date}),function(d){
  var when=inp('date',d.date),rev=inp('number',d.reviews?String(d.reviews):''),lab=inp('number',d.labor?String(d.labor):''),msg=el('div','sb-ops-msg',note);note='';
  rev.min=0;rev.step=1;rev.inputMode='numeric';lab.min=0;lab.step='0.01';lab.inputMode='decimal';
  when.onchange=function(){if(when.value){date=when.value;load()}};
  var save=btn('Save '+(d.date===d.today?'today':sbDay(d.date)),'btn pri',function(){save.disabled=true;msg.textContent='Saving...';
   sbPost('ops/entry',{date:d.date,reviews:rev.value,labor:lab.value}).then(function(){if(!p.isConnected)return;note='Saved.';date=d.date;load()}).catch(function(e){save.disabled=false;msg.textContent='Could not save: '+e.message})});
  p.appendChild(sbCard('Daily entry',[el('div','sb-form',null,[fld('Date',when),fld('Reviews',rev),fld('Labor $ (optional)',lab),save]),msg,
   el('div','sb-note','Enter the day\'s review total. Saving again replaces that day\'s number. Labor and materials on the scoreboard come from Jobber; the labor box is only kept as a hand record.')]))})}
 load()}
sbTab('today','entry','Daily entry',entryTab,5);

/* ---------- Refresh and upkeep ---------- */
var TYPES=['clients','requests','quotes','jobs','payments'];
function upkeepTab(p){css();sbLoad(p,sbGet('ops/upkeep'),function(d){
 var all=[],busyNow=false;function B(label,cls,fn){var b=btn(label,cls,function(){if(!busyNow)fn()});all.push(b);return b}
 function busy(on){busyNow=on;all.forEach(function(b){b.disabled=on})}
 function fail(m,what){return function(e){busy(false);m.textContent=what+': '+e.message}}
 // (a) Refresh from Jobber, one record type per call.
 var since=inp('date',d.weekAgo),m1=el('div','sb-ops-msg'),out=el('div');
 function windows(from,end){var w=[],a=from;while(a<end){var n=addD(a,14),b=n<end?n:end;w.push([a,b]);a=b}return w}
 function jobs(wins,types,extra){var j=[];wins.forEach(function(w){types.forEach(function(t){j.push({type:t,since:w[0],until:w[1],extra:extra||''})})});return j}
 function run(list){busy(true);out.textContent='';var i=0,total=0,by={},order=[];
  function table(){out.textContent='';out.appendChild(sbTable(['Record type','Read from Jobber','Stored'],order.map(function(t){return [t,String(by[t].read),{hi:1,v:String(by[t].stored)}]})))}
  function next(){if(!p.isConnected)return;if(i>=list.length){busy(false);m1.textContent='Done. Stored '+total+' records from Jobber.';return}
   var j=list[i],span=j.type+(j.until?' '+sbDay(j.since)+' to '+sbDay(j.until):' since '+sbDay(j.since));m1.textContent='Reading '+span+' ('+(i+1)+' of '+list.length+', '+total+' stored so far)...';
   api('/admin/dash/sbd-sync?account='+sbU()+'&types='+j.type+'&write=1&since='+j.since+(j.until?'&until='+j.until:'')+j.extra).then(function(r){if(!p.isConnected)return;
    if(!by[j.type]){by[j.type]={read:0,stored:0};order.push(j.type)}by[j.type].read+=r.total_rows||0;by[j.type].stored+=r.stored||0;total+=r.stored||0;table();
    var err=(r.errors||[])[0];if(err){busy(false);m1.textContent='Stopped at '+span+': '+(typeof err==='string'?err:JSON.stringify(err))+' Nothing from that step was stored.';return}
    i++;next()}).catch(fail(m1,'Stopped at '+span))}
  next()}
 var row=el('div','sb-ops-row',null,[
  d.salesStart?B('Refresh sales details','btn',function(){run(jobs(windows(d.salesStart,d.tomorrow),['quotes'],'&by=updated'))}):null,
  d.salesStart?B('Refresh leads','btn',function(){run(jobs(windows(d.salesStart,d.tomorrow),['clients']))}):null,
  d.salesStart&&d.seasonStart&&d.salesStart<d.seasonStart?B('Pull leads from January','btn',function(){run(jobs(windows(d.salesStart,d.seasonStart),['clients']))}):null,
  d.seasonStart?B('Re-pull the whole season','btn',function(){run(jobs(windows(d.seasonStart,d.tomorrow),TYPES))}):null,
  d.seasonStart?B('Re-pull last season','btn',function(){run(jobs(windows(d.lastFrom,d.lastTo),TYPES))}):null]);
 p.appendChild(sbCard('Refresh from Jobber',[el('div','sb-form',null,[fld('Changes since',since),B('Refresh from Jobber now','btn pri',function(){run(TYPES.map(function(t){return {type:t,since:since.value||d.weekAgo,extra:''}}))})]),row,m1,out,
  el('div','sb-note','The app reads Jobber by itself every hour. The longer pulls go two weeks at a time.')]));
 // (b) Sales and clients deleted in Jobber.
 var cs=inp('date',d.salesStart||d.seasonStart||''),m2=el('div','sb-ops-msg'),o2=el('div');
 function clean(write){busy(true);o2.textContent='';m2.textContent='Checking Jobber for deleted sales and clients...';var q={since:cs.value,write:write?1:null},res={};
  sbGet('ops/reconcile',{since:q.since,write:q.write,part:'sales'}).then(function(a){res=a;return sbGet('ops/reconcile',{since:q.since,write:q.write,part:'clients'})}).then(function(b){if(!p.isConnected)return;busy(false);
   var sales=res.error?null:res.deleted_in_jobber||0,cl=b.clients_error?null:b.clients_deleted_in_jobber||0,probs=[res.error,b.clients_error].filter(Boolean);
   o2.appendChild(sbTable(['','In Jobber','Counted here','Deleted in Jobber'],[['Sales',res.error?'-':String(res.quotes_in_jobber)+' quotes',res.error?'-':String(res.counted_as_sold),{hi:1,v:sales==null?'-':String(sales)}],['New clients',b.clients_error?'-':String(b.clients_in_jobber),b.clients_error?'-':String(b.clients_counted),{hi:1,v:cl==null?'-':String(cl)}]]));
   if(sales)o2.appendChild(el('div','sb-note','Quote numbers: '+(res.missing||[]).join(', ')));
   if(write)m2.textContent=(sales||cl?'Done. '+[sales?sales+' deleted sale'+(sales===1?'':'s')+' no longer counted as closed':null,cl?cl+' deleted client'+(cl===1?'':'s')+' removed from the lead counts':null].filter(Boolean).join(', ')+'.':'Nothing deleted: every counted sale and client still exists in Jobber.')+(probs.length?' '+probs.join(' '):'');
   else{m2.textContent=(sales||cl?'Nothing has been changed yet.':'Nothing deleted: every counted sale and client still exists in Jobber.')+(probs.length?' '+probs.join(' '):'');
    if(sales||cl)o2.appendChild(el('div','sb-ops-row',null,[B('Stop counting them','btn dng',function(){clean(true)})]))}
  }).catch(fail(m2,'Could not clean up'))}
 p.appendChild(sbCard('Deleted sales and clients',[el('div','sb-form',null,[fld('Check from',cs),B('Check Jobber','btn',function(){clean(false)})]),m2,o2,el('div','sb-note','Never changes more than 60 at once, and only when every page of Jobber could be read.')]));
 // (c) Google reviews.
 var m3=el('div','sb-ops-msg');
 p.appendChild(sbCard('Google reviews',[el('div','sb-ops-row',null,[B('Check Google reviews','btn',function(){busy(true);m3.textContent='Asking Google for the review count...';
  sbGet('ops/reviews').then(function(r){busy(false);m3.textContent=r.ok?'Google shows '+r.total+' reviews'+(r.rating?' ('+r.rating+' stars)':'')+'. '+(r.newToday?r.newToday+' new since the last reading, added to today.':'No new ones since the last reading (the first reading is only the starting point).'):(r.skipped||r.error||'Could not check reviews.')}).catch(fail(m3,'Could not check reviews'))})]),m3]));
 // Year end: lock in where every client first came from.
 var m4=el('div','sb-ops-msg'),o4=el('div');
 function lockAll(done,round){sbPost('ops/lock',{}).then(function(r){if(!p.isConnected)return;done+=r.locked||0;if(r.left>0&&round<10){m4.textContent='Locking in lead sources ('+done+' so far)...';lockAll(done,round+1)}else{busy(false);m4.textContent='Locked in the lead source of '+done+' client'+(done===1?'':'s')+' (clients already locked were left alone).'+(r.left>0?' '+r.left+' still to do: press it again.':'')}}).catch(fail(m4,'Could not lock them in'))}
 p.appendChild(sbCard('Lead sources at year end',[el('div','sb-ops-row',null,[B('Lock in lead sources','btn',function(){busy(true);m4.textContent='Counting...';o4.textContent='';
  sbGet('ops/lock').then(function(r){busy(false);if(!r.waiting){m4.textContent='Nothing to lock: every client added before '+sbDay(r.cutoff)+', '+r.cutoff.slice(0,4)+' with a lead source is already locked.';return}
   m4.textContent='Lock in the lead source of '+r.waiting+' client'+(r.waiting===1?'':'s')+' added before '+sbDay(r.cutoff)+', '+r.cutoff.slice(0,4)+'? Do this at the end of the year, after the missing sources are fixed. It cannot be undone from here.';
   o4.appendChild(el('div','sb-ops-row',null,[B('Yes, lock them in','btn dng',function(){o4.textContent='';busy(true);m4.textContent='Locking in lead sources...';lockAll(0,0)}),B('Cancel','btn',function(){o4.textContent='';m4.textContent=''})]))}).catch(fail(m4,'Could not count them'))})]),m4,o4,
  el('div','sb-note','Locked sources are the ones the year on year comparison uses.')]));
 // (d) The tags clients really have in Jobber.
 var m5=el('div','sb-ops-msg'),o5=el('div'),ts=inp('date',d.seasonStart||'');
 function drawTags(s,only){o5.textContent='';o5.appendChild(el('div','sb-note','Read '+s.clients+' clients created since '+sbDay(s.since)+'. '+s.withTags+' have at least one tag.'+(s.tagsSupported?'':' Jobber does not give us tags on clients, so only the lead source field can be used.')+(s.error?' Stopped early: '+s.error+'.':'')));
  if(s.tagsSupported){var cb=inp('checkbox');cb.className='';cb.checked=only;cb.onchange=function(){drawTags(s,cb.checked)};var lb=el('label','sb-ops-row',null,[cb,el('span',null,'Show only tags that are not mapped yet ('+s.open+')')]);o5.appendChild(lb);
   var list=s.tags.filter(function(t){return !only||t.open});
   o5.appendChild(list.length?sbTable(['Tag in Jobber','Clients','Lead source','Lighting'],list.map(function(t){return [t.label,String(t.clients),t.source||(t.status?'Not a source':t.lighting?'-':'Not mapped'),t.lighting||(t.status?'Not a product':'-')]})):el('div','empty',s.tags.length?'Every tag is mapped.':'No client has any tag.'))}
  var st=sbTable(['Lead source field','Clients'],s.sources.map(function(x){return [x.source,String(x.clients)]}));st.style.marginTop='16px';o5.appendChild(st)}
 p.appendChild(sbCard('Jobber tags',[el('div','sb-form',null,[fld('Clients created since',ts),B('Show my Jobber tags','btn',function(){busy(true);o5.textContent='';m5.textContent='Reading clients from Jobber...';
  sbGet('ops/tags',{since:ts.value}).then(function(s){busy(false);m5.textContent='';drawTags(s,false)}).catch(fail(m5,'Could not read the tags'))})]),m5,o5]));
})}
sbTab('goals','upkeep','Refresh and upkeep',upkeepTab,20);
`;
