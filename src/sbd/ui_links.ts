/** Browser code for the Share links tab. Runs after the dashboard's own script. No backticks and no dollar-brace inside. */
export const JS = String.raw`
function copyBtn(text){var b=el('button','btn sm','Copy');b.type='button';b.onclick=function(){function done(){b.textContent='Copied';setTimeout(function(){b.textContent='Copy'},1500)}
 try{navigator.clipboard.writeText(text).then(done,function(){toast('Select the text and copy it by hand.')})}catch(e){toast('Select the text and copy it by hand.')}};return b}
function box(text){var i=el('input','sb-in');i.readOnly=true;i.value=text;i.style.flex='1';i.style.minWidth='220px';i.onfocus=function(){i.select()};return i}
function linksTab(p){
 function draw(d){p.textContent='';var kids=[el('p','sb-note','Each link opens one screen with no login. Anyone who has a link can open it, so only give it to the people it is for. If one gets out, make a new link and the old one stops working.')];
  d.links.forEach(function(l){var url=location.origin+l.path;var again=el('button','btn sm','Make a new link');again.type='button';var sure=false;
   again.onclick=function(){if(!sure){sure=true;again.textContent='The old link will stop. Press again to confirm';return}again.disabled=true;sbPost('links/list',{view:l.view}).then(draw).catch(function(e){toast(e.message)})};
   var open=el('a','btn sm','Open');open.href=url;open.target='_blank';open.rel='noopener';
   var row=el('div','sb-form',null,[box(url),copyBtn(url),open,again]);row.style.marginTop='6px';
   var w=el('div',null,null,[el('b',null,l.title),el('div','sb-note',l.what),row]);w.style.marginTop='18px';kids.push(w)});
  p.appendChild(sbCard('Links for one screen',kids));
  var furl=location.origin+d.feed.path;var again2=el('button','btn sm','Make a new key');again2.type='button';var sure2=false;
  again2.onclick=function(){if(!sure2){sure2=true;again2.textContent='The feed stops until the new key is put in. Press again to confirm';return}again2.disabled=true;sbPost('links/list',{view:'slipfeed'}).then(draw).catch(function(e){toast(e.message)})};
  var r1=el('div','sb-form',null,[box(furl),copyBtn(furl)]),r2=el('div','sb-form',null,[box(d.feed.key),copyBtn(d.feed.key),again2]);r1.style.marginTop='6px';r2.style.marginTop='6px';
  p.appendChild(sbCard('Yellow slips from the Word tracker',[el('p','sb-note','To send slips here instead of the old scoreboard, change two things in the Microsoft flow: the address it posts to, and the value of its x-ingest-secret header. Everything else in the flow stays the same.'),
   el('div','sb-lab','Address'),r1,el('div','sb-lab','x-ingest-secret'),r2]));}
 sbLoad(p,sbGet('links/list'),draw)}
sbTab('goals','links','Share links',linksTab,15);
`;
