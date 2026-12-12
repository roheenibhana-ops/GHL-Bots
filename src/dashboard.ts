/** The control panel page. Plain HTML, CSS and JavaScript so it needs nothing else. All customer text is written with textContent, never as HTML. */
export const DASH_HTML = String.raw`<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>The Nest</title>
<style>
:root{--bg:#f4f5f7;--panel:#fff;--ink:#14171c;--mute:#6a7280;--line:#e5e8ee;--brand:#0b7a4b;--brand2:#e8f5ee;--warn:#b45309;--warn2:#fef3e2;--bad:#c0262d;--bad2:#fdecee;--blue:#1d5fd1;--blue2:#e8f0fd;--me:#e6efff;--vio:#6d3fd6;--vio2:#f0eafd;--shadow:0 1px 2px rgba(16,24,40,.06),0 4px 14px rgba(16,24,40,.05)}
@media(prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#0e1116;--panel:#171b22;--ink:#eef1f6;--mute:#9aa3b2;--line:#262c36;--brand:#34c57f;--brand2:#12281d;--warn:#f0a84a;--warn2:#2c2111;--bad:#ff7076;--bad2:#2e1618;--blue:#6ea2ff;--blue2:#16233b;--me:#1a2a47;--vio:#b79cff;--vio2:#221a3a;--shadow:none}}
:root[data-theme=dark]{--bg:#0e1116;--panel:#171b22;--ink:#eef1f6;--mute:#9aa3b2;--line:#262c36;--brand:#34c57f;--brand2:#12281d;--warn:#f0a84a;--warn2:#2c2111;--bad:#ff7076;--bad2:#2e1618;--blue:#6ea2ff;--blue2:#16233b;--me:#1a2a47;--vio:#b79cff;--vio2:#221a3a;--shadow:none}
.wfm{position:fixed;inset:0;z-index:80;background:rgba(10,14,20,.55);display:flex;align-items:flex-start;justify-content:center;padding:28px 16px;overflow:auto;backdrop-filter:blur(3px)}
.wfb{background:var(--panel);border-radius:20px;width:100%;max-width:640px;box-shadow:0 20px 60px rgba(0,0,0,.35);border:1px solid var(--line)}
.wfh{display:flex;gap:14px;align-items:center;padding:18px 20px;border-bottom:1px solid var(--line);position:sticky;top:0;background:var(--panel);border-radius:20px 20px 0 0;z-index:2}
.wfh .nm{font-weight:700;font-size:18px}.wfh .x{margin-left:auto;border:0;background:var(--bg);width:36px;height:36px;border-radius:50%;cursor:pointer;font-size:18px;color:var(--ink)}
.wfk{display:flex;gap:14px;flex-wrap:wrap;padding:12px 20px 0;font-size:12.5px;color:var(--mute)}.wfk span:before{content:'';display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;background:var(--c);vertical-align:-1px}
.wff{padding:18px 20px 24px}
.wfn{position:relative;border-radius:14px;padding:12px 14px;border:1.5px solid var(--c);background:var(--b);margin-bottom:26px}
.wfn:after{content:'';position:absolute;left:28px;bottom:-21px;width:2px;height:15px;background:var(--line)}
.wfn:before{content:'';position:absolute;left:23.5px;bottom:-26px;border:5.5px solid transparent;border-top:7px solid var(--mute);border-bottom:0}
.wfn:last-child{margin-bottom:0}.wfn:last-child:after,.wfn:last-child:before{display:none}
.wfn.start{--c:var(--brand);--b:var(--brand2)}.wfn.step{--c:var(--line);--b:var(--panel)}.wfn.check{--c:var(--warn);--b:var(--warn2)}.wfn.hand{--c:var(--blue);--b:var(--blue2);cursor:pointer}.wfn.end{--c:var(--vio);--b:var(--vio2)}
.wfn .k{font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--c);margin-bottom:3px}.wfn.step .k{color:var(--mute)}
.wfn .t{font-weight:650;font-size:15px;line-height:1.3}.wfn .d{color:var(--mute);font-size:13.5px;margin-top:3px;line-height:1.4}
.wfn .sy{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}.wfn .sy i{font-style:normal;font-size:11.5px;font-weight:600;padding:2px 9px;border-radius:99px;background:var(--bg);border:1px solid var(--line);color:var(--ink)}
.wfbr{margin-top:9px;display:grid;gap:6px}.wfbr div{display:flex;gap:8px;align-items:flex-start;font-size:13px;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:7px 10px}
.wfbr b{color:var(--warn);white-space:nowrap}.wfbr em{font-style:normal;color:var(--mute)}.wfbr span{flex:1}
.wfgo{color:var(--brand);font-weight:700;font-size:12px;margin:-18px 0 8px 44px;position:relative}
.jgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin-top:12px}.jph{border:3px solid var(--line);border-radius:14px;padding:6px;background:var(--bg)}.jph.on{border-color:var(--brand)}.jph img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:9px;display:block;cursor:pointer}.jph .jk{font-size:12px;font-weight:700;margin:6px 2px 4px;color:var(--mute)}.jph.on .jk{color:var(--brand)}.jph select{width:100%;box-sizing:border-box;border:1px solid var(--line);border-radius:8px;padding:4px 6px;background:var(--panel);color:var(--ink);font:inherit;font-size:12.5px}.jph .jn{font-size:12px;color:var(--bad);font-weight:700;margin-top:4px;white-space:normal}.jph .jc{font-size:12px;color:var(--mute);margin-top:4px;white-space:normal}
.card.ops h3{margin-top:26px}.card.ops>h3:first-child{margin-top:0}.card.ops>.sub{white-space:normal}.opipe{display:grid;grid-template-columns:repeat(6,1fr);gap:8px}.ostep{background:var(--bg);border-radius:14px;padding:12px;text-align:center}.ostep .on{font-size:26px;font-weight:800}.ostep .ol{font-size:12px;color:var(--mute)}.ostep.wait{background:var(--warn2);}.ostep.wait .on{color:var(--warn)}.ostep.done{background:var(--brand2)}.ostep.done .on{color:var(--brand)}.ops .row{cursor:pointer}
@media(max-width:700px){.opipe{grid-template-columns:repeat(3,1fr)}}
.rprice{margin-top:16px;border-top:1px solid var(--line);padding-top:14px}.rpt{display:block;font-size:16px}.rpf{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:12px 0}.rpi{display:flex;flex-direction:column;gap:4px;min-width:0;font-size:12.5px;color:var(--mute);font-weight:600}.rpi input,.rpi select{width:100%;box-sizing:border-box;min-width:0;border:1px solid var(--line);border-radius:10px;padding:8px 10px;background:var(--bg);color:var(--ink);font:inherit;font-weight:400}.rpi input[type=checkbox]{width:20px;flex:none;height:20px;padding:0}
.rpg{background:var(--bg);border-radius:12px;padding:10px 12px;margin-top:8px}.rpgh{display:flex;gap:10px;font-weight:700}.rpgh .tag{margin-left:8px}.rpl{display:flex;gap:10px;align-items:baseline;padding:6px 0;border-top:1px solid var(--line);font-size:14px}.rpl:first-of-type{border-top:0}.rpl .sub{white-space:nowrap}.rpamt{font-variant-numeric:tabular-nums;font-weight:600;min-width:80px;text-align:right}
.rptot{display:flex;gap:10px;margin-top:12px;padding:12px;border-radius:12px;background:var(--brand2,#e8f5ee);font-weight:800;font-size:17px}
.rpneed,.rpmgr,.rpnote{margin-top:10px;border-radius:12px;padding:10px 14px}.rpneed{background:var(--blue2,#e8f0fe)}.rpmgr{background:var(--bad2,#fdecea)}.rpnote{background:var(--bg)}.rpneed ul,.rpmgr ul,.rpnote ul{margin:6px 0 0 18px;padding:0}
@media(max-width:700px){.rpf{grid-template-columns:1fr 1fr}.rpl{flex-wrap:wrap}.rpl>.grow{flex:1 1 100%}.rpl>.sub{flex:1}}
.rprice>.sub{white-space:normal}
.cday{display:flex;align-items:center;gap:12px;font-weight:800;font-size:16px;padding:4px 4px 10px;border-bottom:2px solid var(--line)}.ctags{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}@media(max-width:640px){.ccmain .row{flex-wrap:wrap}.ccmain .row .ctags{flex-basis:100%;justify-content:flex-start;padding-left:52px}.ccmain .row .sub{white-space:normal}}.ccal{display:flex;gap:22px;align-items:flex-start;flex-wrap:wrap}.ccside{flex:0 0 250px;max-width:100%}.ccmain{flex:1 1 380px;min-width:0}.cchd{display:flex;align-items:center;gap:8px;font-weight:800;text-align:center;margin-bottom:8px}.ccgrid{display:grid;grid-template-columns:repeat(7,1fr);gap:4px}.ccw{font-size:11px;font-weight:700;color:var(--mute);text-align:center;padding:2px 0}.ccd{position:relative;aspect-ratio:1;border:1px solid transparent;border-radius:10px;background:none;color:var(--mute);font:inherit;font-size:13px;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1.1;padding:0}.ccd:hover{background:var(--bg)}.ccd.has{color:var(--ink);font-weight:800;background:var(--brand2)}.ccd.has small{font-size:10px;font-weight:700;color:var(--brand)}.ccd.has::after{content:"";position:absolute;bottom:4px;left:50%;width:6px;height:6px;margin-left:-3px;border-radius:50%;background:#f59e0b}.ccd.on.has::after{background:#fff}.ccd.today{border-color:var(--line)}.ccd.on{background:var(--brand);color:#fff;border-color:var(--brand)}.ccd.on small{color:#fff}.cday .sub{font-weight:600}.row.on{background:var(--bg)}.csteps{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}.cst{font-size:12.5px;font-weight:700;padding:4px 10px;border-radius:99px;background:var(--bg);color:var(--mute);border:1px solid var(--line)}.cst.done{background:var(--brand2);color:var(--brand);border-color:var(--brand2)}.cst.next{background:var(--blue2);color:var(--blue);border-color:var(--blue)}
.rcard{border:1px solid var(--line);border-radius:16px;padding:16px;margin-top:14px;background:var(--panel)}.rch{display:flex;gap:12px;align-items:flex-start}.rch .nm{font-weight:700;font-size:16px;white-space:normal}.rch .sub{white-space:normal}
.rphs{display:flex;gap:10px;margin-top:12px}.rph{position:relative;display:block;width:92px;height:120px;border-radius:10px;overflow:hidden;border:1px solid var(--line)}.rph img{width:100%;height:100%;object-fit:cover}.rph span{position:absolute;left:6px;bottom:6px;background:rgba(0,0,0,.6);color:#fff;font-size:11px;font-weight:600;padding:2px 7px;border-radius:99px}
.rsec{margin-top:14px}.rsec>b{display:block;font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:var(--mute);margin-bottom:8px}.rsec .chips{display:flex;flex-wrap:wrap;gap:6px}
.rgr{display:grid;grid-template-columns:repeat(6,1fr);gap:8px}.rg{background:var(--bg);border-radius:12px;padding:10px 6px;text-align:center}.gl{width:38px;height:38px;border-radius:50%;display:inline-grid;place-items:center;font-weight:800;font-size:17px;color:#fff}.gA{background:#1f8a4c}.gB{background:#2a9d8f}.gC{background:#d4a017}.gD{background:#e76f51}.gF{background:#c0392b}.gNA{background:#9aa0a6;font-size:12px}.gX{background:none;border:2px dashed var(--line);color:var(--mute)}.ga{font-weight:600;font-size:12.5px;margin-top:6px}.gw{font-size:11.5px;color:var(--mute)}
.rrec{display:flex;gap:12px;padding:10px 0;border-top:1px solid var(--line)}.rrec:first-of-type{border-top:0}.ra{width:130px;flex:none;font-weight:700}.rw{margin-top:6px;font-style:italic;color:var(--ink)}
.rflags{margin-top:14px;background:var(--warn2,#fff4e5);border-radius:12px;padding:12px 14px}.rflags b{color:var(--warn)}.rflags ul{margin:6px 0 0 18px;padding:0}.rflags li{margin:3px 0}
@media(max-width:700px){.rgr{grid-template-columns:repeat(3,1fr)}.rrec{flex-direction:column;gap:6px}.ra{width:auto}}
.pgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:10px;margin-top:12px}
.pth{position:relative;border-radius:12px;overflow:hidden;border:3px solid transparent;cursor:pointer;aspect-ratio:1;background:var(--line)}.pth img{width:100%;height:100%;object-fit:cover;display:block}
.pth.on{border-color:var(--brand)}.pth.on:after{content:'\2713';position:absolute;top:6px;right:6px;background:var(--brand);color:#fff;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font-size:13px;font-weight:700}
.rfind{border:1px solid var(--line);border-radius:14px;padding:12px;margin:10px 0;display:grid;grid-template-columns:96px 1fr;gap:12px}.rfind img{width:96px;height:96px;object-fit:cover;border-radius:10px}
.rfind input,.rfind textarea,.rep input.w,.rep textarea{width:100%;border:1px solid var(--line);border-radius:10px;padding:8px 10px;background:var(--bg);color:var(--ink);font:inherit;margin-bottom:6px}.rfind textarea,.rep textarea{min-height:58px;resize:vertical}
.rprev{width:100%;height:70vh;border:1px solid var(--line);border-radius:14px;background:#fff;margin-top:12px}
@media(max-width:640px){.rfind{grid-template-columns:1fr}}
.tsum{display:flex;gap:18px;flex-wrap:wrap;align-items:flex-end;margin-bottom:12px}.tsum b{font-size:30px;font-variant-numeric:tabular-nums}.tsum span{color:var(--mute);font-size:13px;display:block}
.tcase{display:grid;grid-template-columns:28px 1fr auto;gap:12px;padding:12px 0;border-top:1px solid var(--line);align-items:start}
.tcase .num{color:var(--mute);font-size:12.5px;font-weight:700;padding-top:2px}.tcase .do{font-weight:650}.tcase .ex{color:var(--mute);font-size:13.5px;margin-top:2px}.tcase .ex b{color:var(--ink);font-weight:600}
.tcase .tbd{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}.tcase .nt{margin-top:6px;font-size:13px;color:var(--bad);background:var(--bad2);border-radius:8px;padding:6px 9px}
.tbtn{display:flex;gap:6px}.tbtn button{border:1.5px solid var(--line);background:var(--panel);color:var(--mute);border-radius:10px;padding:6px 11px;font-weight:700;font-size:13px;cursor:pointer}
.tbtn .p.on{background:var(--brand);border-color:var(--brand);color:#fff}.tbtn .f.on{background:var(--bad);border-color:var(--bad);color:#fff}
.tcase.pass{opacity:.72}.twhat{background:var(--blue2);color:var(--ink);border-radius:12px;padding:10px 12px;font-size:14px;margin:8px 0 4px}.twhat b{color:var(--blue)}
.thead{display:flex;justify-content:space-between;gap:12px;align-items:center;cursor:pointer}.thead h3{margin:0}.thead .ct{font-size:13px;color:var(--mute);white-space:nowrap}
@media(max-width:640px){.tcase{grid-template-columns:1fr}.tcase .num{display:none}}
.fgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px;margin-top:12px}
.fcard{border:1px solid var(--line);border-radius:14px;padding:14px;background:var(--panel);cursor:pointer;transition:transform .12s,box-shadow .12s}.fcard:hover{transform:translateY(-2px);box-shadow:var(--shadow)}
.fcard .nm{font-weight:700}.fcard .apps{display:flex;align-items:center;gap:5px;margin:8px 0}.fcard .apps span{color:var(--mute);font-size:13px}
.abadge{width:26px;height:26px;border-radius:8px;display:inline-grid;place-items:center;color:#fff;font-weight:800;font-size:11px;flex:none}
.zflow{display:flex;flex-direction:column;align-items:center;padding:18px 0}
.znode{width:100%;max-width:440px;border:1.5px solid var(--line);border-radius:14px;background:var(--panel);padding:12px 14px;box-shadow:var(--shadow)}
.znode.trig{border-color:var(--brand)}.znode .top{display:flex;align-items:center;gap:9px;font-size:12.5px;color:var(--mute);font-weight:650}
.znode .tt{font-weight:700;font-size:15px;margin-top:7px}.znode .dd{color:var(--mute);font-size:13.5px;margin-top:3px;line-height:1.4}
.zarrow{width:2px;height:26px;background:var(--vio);position:relative}.zarrow:after{content:'';position:absolute;left:-5px;bottom:-2px;border:6px solid transparent;border-top:8px solid var(--vio);border-bottom:0}
.zpaths{display:flex;gap:14px;align-items:flex-start;justify-content:center;flex-wrap:wrap;width:100%;margin-top:0}
.zpath{flex:1;min-width:230px;max-width:340px;display:flex;flex-direction:column;align-items:center;border-top:2px solid var(--vio);padding-top:0}
.zpath .lab{background:var(--vio2);color:var(--vio);font-weight:700;font-size:12px;padding:4px 11px;border-radius:99px;margin:10px 0 0}
.frun{border-top:1px solid var(--line);padding:11px 0}.frun .hd{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.frun .hd b{font-weight:700}.frun ol{margin:6px 0 0;padding-left:20px;color:var(--mute);font-size:13.5px}.frun li{margin:2px 0}
.plan-h{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap;margin-bottom:12px}
.plan-h h3{margin:0}.plan-h .sub{color:var(--mute);font-size:13px;margin-top:4px}
.plan-big{font-size:26px;font-weight:700;font-variant-numeric:tabular-nums}.plan-big small{font-size:13px;font-weight:500;color:var(--mute);margin-left:6px}
.pbar{display:flex;height:12px;border-radius:99px;overflow:hidden;background:var(--line);gap:2px}
.pbar i{display:block;height:100%;transition:width .6s}.pbar .s{background:var(--brand)}.pbar .a{background:var(--vio)}.pbar .w{background:var(--blue)}.pbar .h{background:var(--warn)}
.srct{margin-top:12px;display:grid;gap:6px}.srow{display:grid;grid-template-columns:2.4fr repeat(5,1fr);gap:8px;align-items:center;padding:10px 12px;border-radius:10px;background:var(--bg,#f6f7f9)}.srow.sh{background:none;padding:0 12px;font-size:12px;color:var(--mute);text-transform:uppercase;letter-spacing:.04em}.snm{display:flex;align-items:center;gap:8px;font-weight:600}.snm i{width:10px;height:10px;border-radius:50%;flex:none}.snum{font-variant-numeric:tabular-nums;font-weight:600}.snum.bad{color:var(--bad,#c0392b)}
@media(max-width:700px){.srow{grid-template-columns:repeat(3,1fr)}.srow.sh{display:none}.snm{grid-column:1/-1}.snum::before{content:attr(data-l);display:block;font-size:11px;font-weight:400;color:var(--mute)}}
.pleg{display:flex;gap:16px;flex-wrap:wrap;margin:10px 0 16px;font-size:13px;color:var(--mute)}.pleg b{color:var(--ink);font-variant-numeric:tabular-nums}
.pleg span:before{content:'';display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:6px;background:var(--c)}
.pdays{display:grid;grid-template-columns:repeat(auto-fill,minmax(132px,1fr));gap:10px}
.pday{border-radius:14px;padding:12px;border:1px solid transparent;background:var(--b);color:var(--c);position:relative;min-width:0}
.pday.done{--c:var(--brand);--b:var(--brand2)}.pday.today{--c:var(--blue);--b:var(--blue2);border-color:var(--blue)}.pday.next{--c:var(--vio);--b:var(--vio2)}.pday.off{--c:var(--warn);--b:var(--warn2)}
.pday .d{font-size:12px;font-weight:600;display:flex;justify-content:space-between;gap:6px;white-space:nowrap}
.pday .d em{font-style:normal;font-weight:700;text-transform:uppercase;font-size:10px;letter-spacing:.04em}
.pday .n{font-size:24px;font-weight:700;margin:6px 0 2px;color:var(--ink);font-variant-numeric:tabular-nums}.pday .n small{font-size:13px;font-weight:500;color:var(--mute)}
.pday .m{height:6px;border-radius:99px;background:color-mix(in srgb,var(--c) 22%,transparent);overflow:hidden}.pday .m i{display:block;height:100%;background:var(--c);border-radius:99px;transition:width .6s}
.pday.today .d em:before{content:'';display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--blue);margin-right:5px;animation:pp 1.6s infinite}
@keyframes pp{0%,100%{opacity:1}50%{opacity:.25}}
*{box-sizing:border-box}html,body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
button,input,select,textarea{font:inherit;color:inherit}
.app{display:grid;grid-template-columns:232px 1fr;min-height:100vh}
body.mini .app{grid-template-columns:72px 1fr}body.mini .side{padding:18px 10px;align-items:center}body.mini .logo{font-size:0;gap:0;padding:6px 0 16px}body.mini .navh{display:none}body.mini .nav{justify-content:center;padding:11px 0;width:48px}body.mini .nav span,body.mini .nav b{display:none}body.mini .nav{font-size:0}body.mini #nav{display:flex;flex-direction:column;align-items:center;gap:2px}
.app{transition:grid-template-columns .2s ease}

.side{background:var(--panel);border-right:1px solid var(--line);padding:18px 12px;position:sticky;top:0;height:100vh;display:flex;flex-direction:column;gap:4px}
.logo{display:flex;align-items:center;gap:10px;padding:6px 10px 16px;font-weight:750;font-size:15.5px;line-height:1.15;letter-spacing:-.01em;color:var(--ink)}
.logo i{width:34px;height:34px;border-radius:10px;background:var(--brand);display:grid;place-items:center;color:#fff;font-style:normal;font-size:17px;font-weight:800;flex:none}
.nav{display:flex;align-items:center;gap:11px;padding:10px 12px;border-radius:10px;color:var(--mute);cursor:pointer;border:0;background:none;text-align:left;font-weight:550;width:100%}
#nav{flex:1;min-height:0;overflow-y:auto;scrollbar-width:thin}.side>.spacer{display:none}.side>.nav{flex:none}.nav:hover{background:var(--bg);color:var(--ink)}.nav.on{background:var(--brand2);color:var(--brand)}
.nav svg{width:19px;height:19px;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
.nav b{margin-left:auto;background:var(--bad);color:#fff;border-radius:99px;font-size:11px;padding:1px 7px}
.spacer{flex:1}
.navh{font-size:11px;font-weight:750;text-transform:uppercase;letter-spacing:.07em;color:var(--mute);opacity:.75;padding:14px 12px 4px}.navh:first-child{padding-top:2px}
.main{min-width:0;display:flex;flex-direction:column;overflow-x:hidden}
.top{display:flex;align-items:center;gap:12px;padding:14px 26px;border-bottom:1px solid var(--line);background:var(--panel);position:sticky;top:0;z-index:5}
.top h1{margin:0;font-size:19px;letter-spacing:-.01em}
.pill{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border-radius:99px;font-weight:600;font-size:13px}
.pill i{width:8px;height:8px;border-radius:50%;background:currentColor}
.ok{background:var(--brand2);color:var(--brand)}.wr{background:var(--warn2);color:var(--warn)}.bd{background:var(--bad2);color:var(--bad)}.bl{background:var(--blue2);color:var(--blue)}
.btn{border:1px solid var(--line);background:var(--panel);padding:8px 14px;border-radius:10px;cursor:pointer;font-weight:600}
.btn:hover{background:var(--bg)}.btn.pri{background:var(--brand);border-color:var(--brand);color:#fff}.btn.pri:hover{filter:brightness(1.08)}
.btn.dng{background:var(--bad);border-color:var(--bad);color:#fff}
:root[data-theme=dark] .btn.dng,:root:not([data-theme=light]) .btn.dng{color:#1a0a0b}
.theme{width:40px;padding:8px 0;text-align:center}
.sb-top{display:none;text-decoration:none;color:var(--ink)}
a.nav{text-decoration:none}
.seg{display:inline-flex;background:var(--bg);border:1px solid var(--line);border-radius:12px;padding:3px;gap:2px}
.seg button{border:0;background:none;padding:6px 14px;border-radius:9px;font-weight:650;color:var(--mute);cursor:pointer;font-size:13.5px}
.seg button.on{background:var(--panel);color:var(--ink);box-shadow:var(--shadow)}
.org{display:grid;gap:16px}.units{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px}
.top-card{text-align:center;border:2px solid var(--brand)}.top-card .av{margin:0 auto 8px;width:46px;height:46px}
.stem{width:2px;height:22px;background:var(--line);margin:-6px auto 0}
.team{font-size:12px;font-weight:700;color:var(--mute);text-transform:uppercase;letter-spacing:.05em;margin:14px 0 2px}
.dim{opacity:1}
.mcard.tool{cursor:default}.mcard.tool:hover{transform:none}.tname{font-weight:700;color:var(--ink);text-decoration:underline;text-decoration-color:var(--line);text-underline-offset:3px;margin-right:8px}.tname:hover{color:var(--brand)}.mcard.tool .sub2{white-space:normal;margin-top:5px;line-height:1.4}.tnote{margin-top:7px;font-size:12.5px;color:var(--mute);border-left:3px solid var(--line);padding-left:9px;line-height:1.4}
.oc{display:flex;flex-direction:column;align-items:center;margin-top:12px;padding:26px 18px;overflow-x:auto}
.onode{display:flex;gap:10px;align-items:center;padding:7px 11px 7px 7px;border:1px solid var(--line);border-radius:14px;background:var(--panel);cursor:pointer;transition:transform .12s,box-shadow .12s,border-color .12s;min-width:0}
.onode:hover{transform:translateY(-2px);box-shadow:var(--shadow);border-color:var(--brand)}.onode:hover .avl{transform:rotate(-4deg) scale(1.08)}
.otag{display:inline-block;font-size:10.5px;padding:1px 8px;white-space:nowrap;margin-top:4px}
.onode.big .otag{font-size:12px}.oc-key .otag{margin-top:0}
.onode .nm{font-size:14px;line-height:1.2}.onode .sub2{font-size:12px;line-height:1.25}.onode .sdot{flex:none}
.onode.big{padding:12px 18px 12px 12px;border:2px solid var(--brand);box-shadow:var(--shadow)}.onode.big .nm{font-size:17px}.onode.big .sub2{font-size:13.5px}
.oc-branch{display:grid;grid-template-columns:1fr 1fr;gap:18px;width:100%;position:relative;padding-top:24px;margin-top:24px}
.oc-branch:before{content:"";position:absolute;top:0;left:25%;right:25%;height:2px;background:var(--line)}
.oc-branch:after{content:"";position:absolute;top:-24px;left:50%;width:2px;height:24px;background:var(--line);margin-left:-1px}
.oc-branch.one{grid-template-columns:1fr}.oc-branch.one:before{display:none}
.oc-col{display:flex;flex-direction:column;align-items:center;position:relative;min-width:0}
.oc-col:before{content:"";position:absolute;top:-24px;left:50%;width:2px;height:24px;background:var(--line);margin-left:-1px}
.oc-branch.one>.oc-col:before{display:none}
.oc-co{text-align:center;padding:10px 20px;border-radius:14px;background:var(--brand2);border:1px solid var(--brand);color:var(--brand)}.oc-co .sub2{color:inherit;opacity:.8}
.oc-pill{font-size:12px;font-weight:750;text-transform:uppercase;letter-spacing:.05em;color:var(--mute);background:var(--bg);border:1px solid var(--line);padding:5px 12px;border-radius:99px}
.oc-list{align-self:stretch;margin:10px 0 0 18px;border-left:2px solid var(--line);display:flex;flex-direction:column;gap:8px;padding:8px 0 2px}
.oc-item{position:relative;margin-left:16px}.oc-item:before{content:"";position:absolute;left:-16px;top:50%;width:16px;height:2px;background:var(--line)}
.oc-shared{width:100%;margin-top:26px;padding-top:20px;border-top:2px dashed var(--line);display:flex;flex-direction:column;align-items:center;gap:12px}
.oc-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;width:100%}
.oc-key{display:flex;gap:18px;flex-wrap:wrap;margin-top:18px}
@media(max-width:1700px){.oc-branch.wide{grid-template-columns:1fr}.oc-branch.wide:before{display:none}.oc-branch.wide>.oc-col{margin-top:24px}}
.otag{white-space:nowrap}
.oc-dirs{display:flex;flex-direction:column;gap:34px}.oc-half{display:flex;flex-direction:column;align-items:center}.oc .oc2{padding:22px 18px}.oteam-panel{margin-top:18px;border:2px solid var(--cc);border-radius:22px;padding:16px;position:relative}.oteam-row{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:12px}.oteam-row.one{grid-template-columns:1fr}.oteam-row.one .oteam-g{grid-template-columns:repeat(auto-fill,minmax(220px,1fr))}.oteam-row .oteam-g{grid-template-columns:repeat(auto-fill,minmax(200px,1fr))}.oteam-ttl{grid-column:1/-1;font-weight:800;color:var(--cc);text-align:center;font-size:15px}.od{white-space:nowrap}.oc2-hd{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:6px}.oc2-hd .sub{white-space:normal}
.otree{overflow-x:auto;padding:4px 0 8px}.otree ul{display:flex;justify-content:center;position:relative;margin:0;padding:26px 0 0}.otree>ul{padding-top:0}
.otree li{list-style:none;position:relative;padding:26px 10px 0;display:flex;flex-direction:column;align-items:center;min-width:0}
.otree li::before,.otree li::after{content:"";position:absolute;top:0;right:50%;width:50%;height:26px;border-top:2px solid var(--line)}
.otree li::after{right:auto;left:50%;border-left:2px solid var(--line)}
.otree li:only-child{padding-top:0}.otree li:only-child::before,.otree li:only-child::after{display:none}
.otree li:first-child::before,.otree li:last-child::after{border:0}
.otree li:last-child::before{border-right:2px solid var(--line);border-radius:0 12px 0 0}.otree li:first-child::after{border-radius:12px 0 0 0}
.otree ul ul::before{content:"";position:absolute;top:0;left:50%;height:26px;border-left:2px solid var(--line)}
.otree>ul>li{padding-top:0}.otree>ul>li::before,.otree>ul>li::after{display:none}
.otree li.open::before,.otree li.open::after{border-color:var(--brand)}.otree li.open>ul::before{border-color:var(--brand)}
.onode2{display:flex;align-items:center;gap:12px;background:var(--panel);border:1.5px solid var(--line);border-radius:18px;padding:12px 16px;text-align:left;position:relative;box-shadow:0 1px 2px rgba(0,0,0,.04)}
.onode2.ceo{border:2px solid #1e3a5f;padding:14px 20px}.onode2.ceo .avl{border:3px solid #fff;box-shadow:0 2px 10px rgba(0,0,0,.18);border-radius:50%}
.onode2.dir{cursor:pointer;min-width:250px;transition:border-color .15s,box-shadow .15s}.onode2.dir:hover{border-color:var(--brand);box-shadow:0 6px 18px rgba(0,0,0,.07)}.onode2.dir.on{border:2px solid var(--brand);box-shadow:0 6px 20px rgba(0,0,0,.08)}
.on-nm{font-weight:800;font-size:16px}.onode2.ceo .on-nm{font-size:18px}.on-rl{font-size:13px;color:var(--mute);margin:1px 0 4px}
.on-info{position:absolute;top:8px;right:8px;width:22px;height:22px;border-radius:50%;border:1px solid var(--line);background:var(--bg);color:var(--mute);font:700 12px/20px Georgia,serif;font-style:italic;cursor:pointer;padding:0}.on-info:hover{color:var(--brand);border-color:var(--brand)}
.on-wrap{display:flex;flex-direction:column;align-items:center;gap:8px}
.on-toggle{border:1.5px solid var(--brand);color:var(--brand);background:var(--panel);border-radius:99px;padding:5px 14px;font:inherit;font-size:13px;font-weight:700;cursor:pointer}.on-toggle.on,.on-toggle:hover{background:var(--brand);color:#fff}
.od{display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:700;color:var(--mute)}.od::before{content:"";width:8px;height:8px;border-radius:50%;background:#94a3b8}
.od-live::before,i.od-live{background:#16a34a}.od-external::before,i.od-external{background:#2563eb}.od-planned::before,i.od-planned{background:#f59e0b}.od-human::before{background:#1e3a5f}
.od-live{color:#15803d}.od-external{color:#1d4ed8}.od-planned{color:#b45309}.od-human{color:#1e3a5f}
.oco{display:flex;align-items:center;gap:10px;border:1.5px solid var(--line);background:var(--panel);border-radius:16px;padding:10px 14px;cursor:pointer;font:inherit;color:var(--ink);text-align:left;min-width:230px;transition:border-color .15s,box-shadow .15s}
.oco:hover{border-color:var(--cc);box-shadow:0 6px 18px rgba(0,0,0,.07)}.oco.on{border:2px solid var(--cc)}
.oco-mk{width:34px;height:34px;border-radius:10px;background:var(--cc);color:#fff;font-weight:900;font-size:13px;display:grid;place-items:center;flex:none}
.oco-tx{display:flex;flex-direction:column;flex:1}.oco-tx small{color:var(--mute);font-size:12px}.oco-ch{color:var(--mute);font-size:14px}
.oteam{background:var(--bg);border-radius:18px;padding:14px;min-width:300px}
.oteam-hd{display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin-bottom:10px}.oteam-hd b{font-size:13px;text-transform:uppercase;letter-spacing:.06em}.oteam-hd span{font-size:12px;color:var(--mute)}
.oteam-g{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.oteam-g.wide{grid-template-columns:repeat(auto-fill,minmax(220px,1fr));margin-top:12px}
.otile{display:flex;align-items:center;gap:10px;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:8px 10px;cursor:pointer;text-align:left;font:inherit;color:var(--ink);min-width:0;transition:border-color .15s,transform .15s}
.otile:hover{border-color:var(--brand);transform:translateY(-1px)}.ot-tx{min-width:0}.ot-nm{font-weight:800;font-size:14px}.ot-rl{font-size:12px;color:var(--mute);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:150px}
.oshared{margin-top:22px;border-top:1px dashed var(--line);padding-top:16px}
.oshared-hd{width:100%;display:flex;justify-content:space-between;align-items:center;background:var(--bg);border:0;border-radius:14px;padding:12px 14px;font:inherit;color:var(--ink);cursor:pointer}.oshared-hd span{font-size:13px;color:var(--mute);white-space:pre}
.okey{display:flex;flex-wrap:wrap;gap:16px;margin-top:16px;font-size:12.5px;color:var(--mute)}.okey span{display:inline-flex;align-items:center;gap:6px}.okey i{width:9px;height:9px;border-radius:50%;display:inline-block}
@media(max-width:760px){.onode2.dir{min-width:0;flex-direction:column;text-align:center;padding:12px 10px}.onode2.dir .on-tx{text-align:center}.oco{min-width:0;flex-direction:column;text-align:center;padding:10px 8px}.oco-tx{align-items:center}
 .otree li{padding-left:4px;padding-right:4px}.otree ul ul>li{flex:1 1 0;min-width:0}.otree .on-wrap,.otree .onode2.dir,.otree .oco{width:100%;box-sizing:border-box}.on-toggle{white-space:nowrap;font-size:12px;padding:5px 10px}.onode2.dir .on-rl{font-size:12px}.oteam{min-width:0;padding:12px}.oteam-g{grid-template-columns:1fr}.ot-rl{max-width:220px}
 .oteam-panel{padding:12px}.oteam-row{grid-template-columns:1fr}}
.oc-help{text-align:center;margin-bottom:14px;white-space:normal}.oc-tap{cursor:pointer;transition:box-shadow .15s,transform .15s}.oc-tap:hover{transform:translateY(-1px);box-shadow:0 4px 14px rgba(0,0,0,.08)}.onode.on,.oc-co.on,.oc-pill.on{outline:3px solid var(--brand);outline-offset:2px}.oc-prof{margin-left:8px;align-self:center}
.oc-dirrow{grid-template-columns:1fr 1fr!important;max-width:820px;margin-left:auto;margin-right:auto}.oc-dirrow:before{display:block!important;left:25%;right:25%}
.oc-cos{grid-template-columns:1fr 1fr!important;max-width:820px;margin-left:auto;margin-right:auto}.oc-cos:before{display:block!important;left:25%;right:25%}.oc-cos.left:after{left:25%}.oc-cos.right:after{left:75%}
.oc-teams{grid-template-columns:1fr 1fr!important;max-width:900px;margin-left:auto;margin-right:auto}.oc-teams.one{grid-template-columns:1fr!important;max-width:460px}.oc-teams:before{display:block!important;left:25%;right:25%}.oc-teams.one:before{display:none!important}
button.oc-pill{font:inherit;font-size:12px;font-weight:750}
@media(max-width:600px){.oc-dirrow,.oc-cos,.oc-teams{grid-template-columns:1fr 1fr!important}.oc-teams{grid-template-columns:1fr!important}.oc-dirrow .onode.big{flex-direction:column;align-items:center;text-align:center}.oc-prof{margin:6px 0 0}}
.oc3{display:flex;flex-direction:column;align-items:center}.oc3 .oc-company{padding:12px 28px}.oc3 .oc-company b{font-size:17px}.oc-vline{width:2px;height:24px;background:var(--line)}.oc3 .oc-split{width:100%;grid-template-columns:2fr 1fr!important;margin-top:24px}.oc3 .oc-split:before{left:33%;right:16.6%}.oc3 .oc-half>.oc-branch{margin-top:20px}.oc3 .oc-half>.oc-branch:not(.one){grid-template-columns:1fr 1fr}
@media(max-width:900px){.oc3 .oc-split{grid-template-columns:1fr!important}.oc3 .oc-half+.oc-half{border-top:2px dashed var(--line);padding-top:24px}}
@media(max-width:640px){.oc3 .oc-half>.oc-branch:not(.one){grid-template-columns:minmax(0,1fr)!important;gap:8px}.oc3 .oc-branch:before{display:none!important}.oc3 .oc-half>.oc-branch>.oc-col{margin-top:14px}.oc.card{padding:14px 10px}}
.oc-split{grid-template-columns:1.6fr 1fr!important;gap:28px;align-items:start}.oc-split:before{display:block!important;left:31%;right:25%}.oc-half>.oc-top{margin:0}.oc-branch.cos{grid-template-columns:1fr!important}.oc-branch.cos:before{display:none!important}.oc-branch.cos>.oc-col{margin-top:24px}.oc-split .oc-branch.three{grid-template-columns:1fr 1fr 1fr}
@media(max-width:900px){.oc-split{grid-template-columns:1fr!important}.oc-split:before{display:none!important}.oc-split>.oc-half+.oc-half{border-top:2px dashed var(--line);padding-top:24px}}.oc-ceo{border-color:#1e3a5f}.oc-note{margin-top:6px;text-align:center}
.oc-branch.three{grid-template-columns:1fr 1fr 1fr}.oc-branch.three:before{left:16.6%;right:16.6%}
@media(max-width:600px){.oc-branch,.oc-branch.three{grid-template-columns:1fr}.oc-branch:before{display:none}}

.mono{width:42px;height:42px;border-radius:12px;color:#fff;display:grid;place-items:center;font-weight:800;font-size:17px;flex:none;box-shadow:inset 0 -3px 0 rgba(0,0,0,.18),0 2px 6px rgba(0,0,0,.15)}
.sst{display:inline-flex;align-items:center;gap:7px;font-size:12.5px;font-weight:650;color:var(--mute);white-space:nowrap;margin-top:7px}
.sysgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:14px;margin-top:14px;align-items:start}
.mcard.sys{padding:16px;gap:14px;align-items:flex-start}.mcard.sys .mono{width:46px;height:46px}.sdot{width:9px;height:9px;border-radius:50%;background:var(--mute)}
.sdot.ok{background:var(--brand);box-shadow:0 0 0 3px var(--brand2)}.sdot.bad{background:var(--bad);box-shadow:0 0 0 3px var(--bad2)}.sdot.run{background:var(--blue)}.sdot.plan{background:var(--warn)}
.sdet{padding:10px 12px;margin-top:6px;background:var(--bg);border-radius:12px;font-size:13.5px;line-height:1.45}.mcard.sys .sub2{white-space:normal}
.journey{display:flex;align-items:flex-start;gap:0;margin-top:18px;overflow-x:auto;padding-bottom:4px}
.jstep{text-align:center;min-width:132px;flex:1}.jdot{width:34px;height:34px;border-radius:50%;color:#fff;display:grid;place-items:center;font-weight:750;margin:0 auto 6px;box-shadow:0 2px 8px rgba(0,0,0,.15)}
.jt{font-weight:700}.jline{height:2px;background:var(--line);width:34px;margin-top:17px;flex:none}
.lanes{display:grid;grid-template-columns:repeat(auto-fit,minmax(255px,1fr));gap:14px;margin-top:14px;align-items:start}
.lane{background:var(--panel);border:1px solid var(--line);border-radius:16px;overflow:hidden;box-shadow:var(--shadow)}
.lhead{display:flex;justify-content:space-between;align-items:center;padding:12px 14px 4px}.lb{padding:0 14px 8px;font-size:12.5px}
.rcard{padding:11px 14px;border-top:1px solid var(--line);cursor:pointer;transition:background .1s}.rcard:hover{background:var(--bg)}
.rtop{display:flex;gap:10px;align-items:center}.remo{font-size:22px}.rdet{margin-top:8px;color:var(--mute);font-size:13.5px;line-height:1.45}
@media(max-width:900px){.jstep{min-width:110px}}

.top-card .avl{margin:0 auto 8px}
.avl{width:64px;height:64px;border-radius:18px;display:grid;place-items:center;font-size:24px;flex:none;filter:drop-shadow(0 4px 7px rgba(0,0,0,.22));transition:transform .18s}.avl svg{display:block}
.mcard:hover .avl,.top-card:hover .avl{transform:translateY(-3px) rotate(-4deg) scale(1.08)}
.mgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px;margin-top:6px}
.mcard{display:flex;gap:11px;align-items:center;padding:11px 12px;border:1px solid var(--line);border-radius:14px;background:var(--panel);cursor:pointer;transition:transform .12s,box-shadow .12s,border-color .12s}
.mcard:hover{transform:translateY(-2px);box-shadow:var(--shadow);border-color:var(--brand)}.mcard.live{background:var(--panel)}
.sub2{color:var(--mute);font-size:13px}.hov{transition:box-shadow .12s}.hov:hover{box-shadow:0 8px 26px rgba(0,0,0,.1)}
.prof{display:flex;gap:16px;align-items:flex-start}.prof .acts{display:flex;gap:8px;flex:none}.studio-head .prof{align-items:center}
.studio{display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);gap:16px;align-items:start}
.chatcard{display:flex;flex-direction:column;height:calc(100vh - 300px);min-height:520px}
.bchat{flex:1;overflow:auto;display:flex;flex-direction:column;gap:8px;padding:4px 2px 10px}
.bb{max-width:94%;padding:9px 13px;border-radius:14px;white-space:pre-wrap;word-wrap:break-word}.bb.bot{background:var(--bg);border:1px solid var(--line);align-self:flex-start}.bb.me{background:var(--brand);color:#fff;align-self:flex-end}
.chatcard .chips{margin:8px 0}.chatcard .compose{border:0;padding:8px 0 0;background:none}.chatcard .compose textarea{height:62px}
.rightcard{min-height:520px}.tabs2{display:flex;gap:6px;flex-wrap:wrap;border-bottom:1px solid var(--line);margin:-4px 0 14px;padding-bottom:10px}
.tabs2 button{border:0;background:none;padding:7px 12px;border-radius:9px;color:var(--mute);font-weight:650;cursor:pointer}.tabs2 button.on{background:var(--brand2);color:var(--brand)}
textarea.big{width:100%;min-height:380px;margin-top:12px;border:1px solid var(--line);border-radius:12px;padding:12px;background:var(--bg);line-height:1.5;font-size:13.5px}
.btnrow{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}
.seg2{display:inline-flex;background:var(--bg);border:1px solid var(--line);border-radius:11px;padding:3px;gap:2px}.seg2 button{border:0;background:none;padding:6px 13px;border-radius:8px;font-weight:650;color:var(--mute);cursor:pointer;text-transform:capitalize}.seg2 button.on{background:var(--brand);color:#fff}
.diff{margin-top:10px;border:1px solid var(--line);border-radius:10px;overflow:hidden;font-size:12.5px}.dl{padding:6px 10px;white-space:pre-wrap;word-wrap:break-word}.dl.add{background:var(--brand2);color:var(--brand)}.dl.del{background:var(--bad2);color:var(--bad)}.dl.same{color:var(--mute);background:var(--bg)}
.row2{display:flex;gap:12px;align-items:center;padding:12px 0;border-bottom:1px solid var(--line)}.row2:last-child{border:0}
.pk{border:1px solid var(--line);border-radius:12px;padding:12px;margin-bottom:10px}.pk .two{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px}.pk .col{background:var(--bg);border-radius:10px;padding:10px}.pk .nm .tag{margin-left:8px}.pk .nm{white-space:normal}.pk .sub{white-space:normal}
.lock{width:30px;text-align:center}
@media(max-width:900px){.studio{grid-template-columns:minmax(0,1fr)}.chatcard{height:auto;min-height:380px}.bchat{max-height:300px}.prof{flex-wrap:wrap}.pk .two{grid-template-columns:1fr}}
.btn.sm{padding:5px 10px;font-size:13px;border-radius:8px}
.btn[disabled]{opacity:.5;cursor:default}
.page{padding:24px 26px 60px;max-width:1280px;width:100%;min-width:0}
.grid{display:grid;gap:16px}.grid>*{min-width:0}.g4{grid-template-columns:repeat(4,minmax(0,1fr))}.g2{grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr)}
.card{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:18px;box-shadow:var(--shadow)}
.card h3{margin:0 0 12px;font-size:14px;color:var(--mute);font-weight:650;text-transform:uppercase;letter-spacing:.05em}
.kpi .n{font-size:34px;font-weight:750;letter-spacing:-.03em;line-height:1.1}.kpi .l{color:var(--mute);margin-top:4px;font-size:13.5px}
.banner{display:flex;align-items:center;gap:14px;padding:16px 18px;border-radius:16px;margin-bottom:16px;font-weight:600}
.banner .t{flex:1}.banner small{display:block;font-weight:450;opacity:.85;margin-top:2px}
.row{display:flex;align-items:center;gap:12px;padding:11px 4px;border-bottom:1px solid var(--line);cursor:pointer}
.row:last-child{border:0}.row:hover{background:var(--bg)}
.av{width:38px;height:38px;border-radius:50%;background:var(--brand2);color:var(--brand);display:grid;place-items:center;font-weight:700;flex:none}
.grow{flex:1;min-width:0}.nm{font-weight:650}.sub{color:var(--mute);font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cg-nav{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.cg-nav .dt{font-weight:800;font-size:17px;margin:0 6px}.cg-kpis{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px;margin-top:14px}.cg-k{background:var(--bg);border-radius:14px;padding:12px 8px;text-align:center}.cg-k .n{font-size:28px;font-weight:800;line-height:1.1}.cg-k .l{font-size:12px;color:var(--mute);margin-top:3px}.cg-k.bad{background:var(--bad2)}.cg-k.bad .n{color:var(--bad)}.cg-k.good{background:var(--brand2)}.cg-k.good .n{color:var(--brand)}.cg-k.mid{background:var(--warn2)}.cg-k.mid .n{color:var(--warn)}
.uh-t{width:100%;border-collapse:collapse;font-size:14px}.uh-t th{font-size:12px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--mute);text-align:left;padding:8px;border-bottom:1px solid var(--line);white-space:nowrap}.uh-t td{padding:10px 8px;border-bottom:1px solid var(--line);vertical-align:top}.uh-t td.c{text-align:center}.uh-t td.uh-w{min-width:200px;max-width:380px}
.ll-t .sub{white-space:normal;overflow:visible;text-overflow:clip}
.ll-t td{max-width:420px}.uh-r{cursor:pointer}.uh-d td{background:var(--bg);white-space:normal}.uh-x{width:34px;height:34px;border-radius:10px;border:0;font-size:18px;font-weight:800;cursor:pointer}.uh-x.y{background:var(--brand2);color:var(--brand)}.uh-x.n{background:var(--bad2);color:var(--bad)}.cs-ph{max-width:420px;display:flex;flex-direction:column;gap:10px;margin-top:12px}.cs-b{background:var(--blue,#1d5fd1);color:#fff;border-radius:16px 16px 4px 16px;padding:10px 12px;white-space:pre-wrap;word-break:break-word;font-size:13px;line-height:1.45}
.cg-g.sm{width:36px;height:36px;font-size:17px;border-radius:10px}
.cg-g{width:54px;height:54px;border-radius:14px;display:flex;flex-direction:column;align-items:center;justify-content:center;font-weight:800;font-size:24px;flex:none;line-height:1;background:var(--bg);color:var(--mute)}.cg-g small{font-size:11px;font-weight:600;margin-top:2px}.cg-g.A,.cg-g.B{background:var(--brand2);color:var(--brand)}.cg-g.C{background:var(--warn2);color:var(--warn)}.cg-g.D,.cg-g.F{background:var(--bad2);color:var(--bad)}.cg-g.x{font-size:20px}
.cg-row{align-items:flex-start}.cg-row .nm{white-space:normal}.cg-row .sub{white-space:normal}.cg-dots{display:flex;gap:4px;flex-wrap:wrap;margin-top:7px}.cg-d{font-size:11.5px;font-weight:600;padding:2px 8px;border-radius:99px;background:var(--bg);color:var(--mute)}.cg-d.hit{background:var(--brand2);color:var(--brand)}.cg-d.partial{background:var(--warn2);color:var(--warn)}.cg-d.miss{background:var(--bad2);color:var(--bad)}
.cg-x{display:grid;grid-template-columns:minmax(0,2.1fr) minmax(0,1fr);gap:14px;padding:4px 4px 18px;border-bottom:1px solid var(--line)}.cg-t{border:1px solid var(--line);border-radius:14px;overflow:hidden}.cg-th,.cg-tr{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.cg-th>div{padding:8px 12px;font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--mute);background:var(--bg)}.cg-sh{grid-column:1/-1;display:flex;justify-content:space-between;gap:10px;padding:8px 12px;font-weight:700;border-top:1px solid var(--line)}.cg-sh.hit{background:var(--brand2);color:var(--brand)}.cg-sh.partial{background:var(--warn2);color:var(--warn)}.cg-sh.miss{background:var(--bad2);color:var(--bad)}.cg-sh.na{background:var(--bg);color:var(--mute)}.cg-tr>div{padding:9px 12px;font-size:13.5px;white-space:pre-line;line-height:1.45}.cg-tr>div:first-child{color:var(--mute);border-right:1px solid var(--line)}
.cg-o{background:var(--bg);border-radius:14px;padding:14px;align-self:start}.cg-o .big{font-size:20px;font-weight:800;margin-bottom:6px}.cg-o h4{margin:14px 0 4px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:var(--mute)}.cg-o p{margin:0;font-size:14px;line-height:1.45}.cg-o .q{border-left:3px solid var(--bad);padding-left:10px;font-style:italic}
.cg-bar{display:grid;grid-template-columns:150px minmax(0,1fr) 44px;gap:10px;align-items:center;font-size:13.5px;padding:5px 0}.cg-bar .tr{height:10px;border-radius:99px;background:var(--bg);overflow:hidden}.cg-bar .fl{height:100%;border-radius:99px;background:var(--bad)}.cg-bar .pc{text-align:right;font-weight:700;font-variant-numeric:tabular-nums}
@media(max-width:820px){.cg-kpis{grid-template-columns:repeat(3,minmax(0,1fr))}.cg-x{grid-template-columns:minmax(0,1fr)}.cg-bar{grid-template-columns:110px minmax(0,1fr) 40px}}
.sb-lab{font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--mute)}
.sb-hero{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(0,1fr);gap:26px;align-items:center;padding:24px}
.sb-hd{display:flex;align-items:center;gap:12px;justify-content:space-between}
.sb-big{font-size:56px;font-weight:800;letter-spacing:-.035em;line-height:1;font-variant-numeric:tabular-nums;margin-top:12px}.sb-big small{font-size:18px;font-weight:600;color:var(--mute);letter-spacing:0;margin-left:10px}
.sb-bar{position:relative;height:16px;border-radius:99px;background:var(--bg);margin:18px 0 8px}.sb-bar i{position:absolute;left:0;top:0;bottom:0;border-radius:99px;background:var(--brand)}.sb-bar.orange i{background:var(--warn)}.sb-bar.red i{background:var(--bad)}.sb-bar b{position:absolute;top:-6px;bottom:-6px;width:3px;margin-left:-1px;border-radius:2px;background:var(--ink)}
.sb-scale{display:flex;justify-content:space-between;gap:12px;font-size:12.5px;color:var(--mute)}
.sb-side{display:grid;grid-template-columns:1fr 1fr;gap:10px}.sb-side div{background:var(--bg);border-radius:14px;padding:13px 14px}.sb-side b{display:block;font-size:22px;font-weight:800;font-variant-numeric:tabular-nums;letter-spacing:-.02em}.sb-side span{font-size:12.5px;color:var(--mute)}
.sb-k{display:flex;flex-direction:column;gap:4px}.sb-k .n{font-size:30px;font-weight:800;letter-spacing:-.03em;line-height:1.15;font-variant-numeric:tabular-nums;margin-top:6px}.sb-k .l{color:var(--mute);font-size:13px;line-height:1.35;flex:1}.sb-k .tag{align-self:flex-start;margin-top:6px}
.sb-fun{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;margin-top:12px}.sb-st{position:relative;background:var(--bg);border-radius:14px;padding:14px 12px}.sb-st b{display:block;font-size:24px;font-weight:800;font-variant-numeric:tabular-nums;letter-spacing:-.02em}.sb-st span{font-size:12.5px;color:var(--mute)}.sb-st em{display:block;font-style:normal;font-size:12px;font-weight:700;color:var(--brand);margin-top:4px;min-height:15px}
.sb-foot{display:flex;gap:18px;flex-wrap:wrap;margin-top:12px;font-size:13.5px;color:var(--mute)}.sb-foot b{color:var(--ink);font-variant-numeric:tabular-nums}
.sb-tw{overflow-x:auto}.sb-t{width:100%;border-collapse:collapse;font-size:14.5px}.sb-t th,.sb-t td{padding:10px 8px;text-align:right;border-bottom:1px solid var(--line);font-variant-numeric:tabular-nums;white-space:nowrap}.sb-t th:first-child,.sb-t td:first-child{text-align:left}.sb-t thead th{font-size:12px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--mute)}.sb-t thead small{display:block;font-weight:500;text-transform:none;letter-spacing:0;margin-top:2px}.sb-t tbody tr:last-child td,.sb-t tbody tr:last-child th{border-bottom:0}.sb-t tbody th{font-weight:600}.sb-t td.hi{font-weight:800}.sb-t tfoot td{font-weight:800;border-top:2px solid var(--line);border-bottom:0}
.sb-rev{display:flex;align-items:center;gap:10px;justify-content:flex-end}.sb-rev i{display:block;height:8px;border-radius:99px;background:var(--brand);opacity:.75;min-width:2px}
.sb-h{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:6px}.sb-h h3{margin:0}
.sb-tabs{margin-bottom:16px;max-width:100%;overflow-x:auto;white-space:nowrap}.sb-tabs button{white-space:nowrap}.sb-card+.sb-card,.sb-card+.grid,.grid+.sb-card{margin-top:16px}.sb-in{border:1px solid var(--line);border-radius:10px;padding:8px 10px;background:var(--bg);color:var(--ink);font:inherit;min-width:0}.sb-form{display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end}.sb-form label{display:flex;flex-direction:column;gap:4px;font-size:12.5px;font-weight:600;color:var(--mute)}
.sb-note{color:var(--mute);font-size:13px;margin-top:16px;line-height:1.5}.sb-note a{color:var(--blue)}
@media(max-width:820px){.sb-hero{grid-template-columns:minmax(0,1fr);padding:18px}.sb-big{font-size:42px}.sb-fun{grid-template-columns:repeat(2,minmax(0,1fr))}}
.tag{display:inline-block;font-size:12px;font-weight:600;padding:2px 9px;border-radius:99px;background:var(--bg);color:var(--mute)}
.tag.qlink{text-decoration:underline;cursor:pointer}
.tag.g{background:var(--brand2);color:var(--brand)}.tag.o{background:var(--warn2);color:var(--warn)}.tag.r{background:var(--bad2);color:var(--bad)}.tag.b{background:var(--blue2);color:var(--blue)}
.dot{width:9px;height:9px;border-radius:50%;background:var(--bad);flex:none}
.chips{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px}
.chip{padding:6px 13px;border-radius:99px;border:1px solid var(--line);background:var(--panel);cursor:pointer;font-weight:600;font-size:13.5px;color:var(--mute)}
.chip.on{background:var(--ink);color:var(--bg);border-color:var(--ink)}
.split{display:grid;grid-template-columns:360px 1fr;gap:16px;height:calc(100vh - 170px);min-height:480px}
.split .card{padding:0;overflow:hidden;display:flex;flex-direction:column}
.list{overflow:auto;padding:6px 12px}.thread{flex:1;overflow:auto;padding:18px;display:flex;flex-direction:column;gap:8px;background:var(--bg)}
.b{max-width:76%;padding:9px 13px;border-radius:16px;white-space:pre-wrap;word-wrap:break-word;line-height:1.4}
.b.in{background:var(--panel);border:1px solid var(--line);align-self:flex-start;border-bottom-left-radius:5px}
.b.out{background:var(--me);align-self:flex-end;border-bottom-right-radius:5px}
.b.hum{background:var(--brand2);align-self:flex-end;border-bottom-right-radius:5px}
.b.sys{border:1px dashed var(--line);font-size:13px}.b .att{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}.b .att img{width:88px;height:88px;object-fit:cover;border-radius:10px;display:block}.b .att a{font-size:12.5px;word-break:break-all}
.meta{font-size:11.5px;color:var(--mute);margin:-4px 6px 2px}.meta.r{text-align:right;align-self:flex-end}
.chead{padding:14px 18px;border-bottom:1px solid var(--line);display:flex;gap:12px;align-items:center;flex-wrap:wrap}
.facts{display:flex;gap:7px;flex-wrap:wrap;margin-top:6px}
.compose{display:flex;gap:10px;padding:12px;border-top:1px solid var(--line);background:var(--panel)}
.compose textarea{flex:1;resize:none;border:1px solid var(--line);border-radius:12px;padding:10px 12px;background:var(--bg);height:44px}
.empty{color:var(--mute);text-align:center;padding:50px 20px}
.sw{position:relative;width:46px;height:26px;flex:none}.sw input{opacity:0;width:0;height:0}
.sw span{position:absolute;inset:0;background:#c5cbd6;border-radius:99px;cursor:pointer;transition:.15s}
.sw span:before{content:"";position:absolute;left:3px;top:3px;width:20px;height:20px;background:#fff;border-radius:50%;transition:.15s}
.sw input:checked+span{background:var(--brand)}.sw input:checked+span:before{transform:translateX(20px)}
.set{display:flex;gap:16px;align-items:center;padding:14px 0;border-bottom:1px solid var(--line)}.set:last-child{border:0}
.set .grow b{display:block}.set .grow span{color:var(--mute);font-size:13.5px}
.set select,.set input[type=number],.set input[type=text]{padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:var(--bg);min-width:120px}
.mate{display:flex;gap:14px;align-items:flex-start;padding:14px 0;border-bottom:1px solid var(--line)}.mate:last-child{border:0}
.mate .av{border-radius:12px}
.mate .sub{white-space:normal;overflow:visible}
pre{white-space:pre-wrap;word-wrap:break-word;background:var(--bg);border:1px solid var(--line);border-radius:12px;padding:14px;font-size:12.5px;max-height:420px;overflow:auto}
.bar{height:10px;border-radius:99px;background:var(--bg);overflow:hidden}.bar i{display:block;height:100%;background:var(--brand);border-radius:99px}
.fun{display:grid;grid-template-columns:150px 1fr 54px;gap:12px;align-items:center;padding:8px 0}
.gate{position:fixed;inset:0;background:var(--bg);display:none;place-items:center;z-index:50}.gate.on{display:grid}
.gate .card{width:min(400px,92vw);text-align:center;padding:30px}.gate input{width:100%;padding:12px;border:1px solid var(--line);border-radius:12px;margin:14px 0;background:var(--bg)}
.err{color:var(--bad);font-weight:600;margin-top:8px}
.toast{position:fixed;bottom:22px;left:50%;transform:translateX(-50%);background:var(--ink);color:var(--bg);padding:11px 18px;border-radius:12px;font-weight:600;z-index:60;display:none;box-shadow:var(--shadow)}
.tabs{display:none}
@media(max-width:900px){
 .app,body.mini .app{grid-template-columns:minmax(0,1fr)}.side{display:none}.page{padding:16px 14px 96px}.top{padding:12px 14px;flex-wrap:wrap}
 .g4{grid-template-columns:repeat(2,minmax(0,1fr))}.g2{grid-template-columns:minmax(0,1fr)}.split{grid-template-columns:1fr;height:auto}.units{grid-template-columns:minmax(0,1fr)}
 .split .thread{min-height:320px;max-height:60vh}.fun{grid-template-columns:110px 1fr 44px}
 .sb-top{display:inline-block}
 .set{flex-wrap:wrap;gap:10px}.set .grow{flex:1 1 60%;min-width:0}.set select,.set input[type=number],.set input[type=text]{flex:1 1 100%;width:100%;min-width:0}
 .tabs{display:flex;position:fixed;bottom:0;left:0;right:0;background:var(--panel);border-top:1px solid var(--line);z-index:9;padding:6px 4px calc(6px + env(safe-area-inset-bottom,0px));justify-content:flex-start;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none}.tabs::-webkit-scrollbar{display:none}
 .tabs button{border:0;background:none;color:var(--mute);font-size:10.5px;font-weight:600;display:flex;flex-direction:column;align-items:center;gap:2px;padding:4px 2px;flex:0 0 70px;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 .tabs button.on{color:var(--brand)}.tabs svg{width:22px;height:22px;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
}
.kiosk{max-width:1280px;margin:0 auto;padding:16px max(16px,env(safe-area-inset-right,0px)) 40px max(16px,env(safe-area-inset-left,0px))}.kiosk.tv{max-width:none;padding:0}.kiosk-h{display:flex;align-items:baseline;gap:12px;margin:4px 0 16px;font-size:20px}.kiosk-h span{color:var(--mute);font-size:15px}
.rp-day{border:1px solid var(--line,#e3e3e3);border-radius:10px;margin:12px 0;overflow:hidden}.rp-h{display:flex;flex-wrap:wrap;gap:4px 12px;justify-content:space-between;padding:10px 12px;background:var(--soft,#f6f7f6)}.rp-m{color:var(--mute,#666);font-size:13px}.rp-stop{display:flex;gap:12px;padding:9px 12px;border-top:1px solid var(--line,#eee)}.rp-stop.fx{opacity:.65}.rp-t{flex:none;width:64px;font-variant-numeric:tabular-nums;color:var(--mute,#666)}.rp-mid{min-width:0}.rp-why{font-size:12.5px;color:var(--mute,#666);margin-top:2px}.rp-rules{font-size:13px;color:var(--mute,#666);margin-top:14px;line-height:1.6}.td .kpi .n{font-size:26px}.td-hd{display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:flex-start}.td-hd h2{margin:0}.td-draft{font-size:12.5px;font-weight:600;padding:5px 11px;border-radius:99px;background:var(--warn2);color:var(--warn)}.td-strip{display:flex;gap:6px;overflow-x:auto;padding:14px 2px 12px;scrollbar-width:thin}.td-chip{position:relative;flex:none;min-width:62px;border:1px solid var(--line);border-radius:12px;padding:7px 8px 9px;background:var(--panel);color:var(--ink);cursor:pointer;text-align:center;font:inherit;overflow:hidden}.td-chip b{display:block;font-size:20px;line-height:1.15}.td-chip small{display:block;color:var(--mute);font-size:11px}.td-chip:hover{border-color:var(--mute)}.td-chip.on{background:var(--ink);border-color:var(--ink);color:var(--bg)}.td-chip.on small{color:inherit;opacity:.75}.td-cb{position:absolute;left:0;right:0;bottom:0;height:4px}.td-flag{position:absolute;top:6px;right:6px;width:7px;height:7px;border-radius:50%;background:var(--bad)}.td-wrap{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:18px;align-items:start}@media(max-width:960px){.td-wrap{grid-template-columns:minmax(0,1fr)}}.td-mcol{position:sticky;top:12px}@media(max-width:960px){.td-mcol{position:relative;top:0}}.td-map{height:640px;border-radius:14px;overflow:hidden;border:1px solid var(--line);background:var(--bg);z-index:0}@media(max-width:960px){.td-map{height:380px}}.td-leg{display:flex;align-items:center;gap:10px;margin-top:8px;font-size:12.5px;color:var(--mute)}.td-grad{flex:1;height:8px;border-radius:99px}.mpw{background:none;border:0}.mp{width:26px;height:26px;border-radius:50%;color:#fff;font:700 12px/22px system-ui,sans-serif;text-align:center;border:2px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.4);box-sizing:border-box}.td-side h3{margin:0 0 2px}.td-cal{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;margin-top:12px}.td-day{text-align:left;font:inherit;color:var(--ink);background:var(--panel);border:1px solid var(--line);border-top:4px solid;border-radius:10px;padding:8px 10px;cursor:pointer}.td-day:hover{box-shadow:var(--shadow);border-color:var(--mute)}.td-dd{font-weight:700;margin-bottom:4px}.td-dr{display:flex;align-items:center;gap:6px;font-size:12.5px;color:var(--mute)}.td-dr span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.td-dr b{color:var(--ink)}.td-dot{flex:none;width:8px;height:8px;border-radius:50%}.td-dh{display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between;align-items:center;margin-bottom:12px}.td-nav{display:flex;gap:6px}.td-crew{border:1px solid var(--line);border-radius:14px;margin-bottom:16px;overflow:hidden;background:var(--panel)}.td-ch{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:12px}.td-ch a{text-decoration:none}.td-sw{flex:none;width:14px;height:14px;border-radius:4px}.td-tl{display:flex;gap:1px;height:10px;margin:0 12px 10px;border-radius:99px;overflow:hidden;background:var(--line)}.td-tl i{display:block;min-width:2px}.td-tl i.dr{background:repeating-linear-gradient(90deg,var(--mute) 0 2px,transparent 2px 4px);opacity:.5}.td-st{display:flex;gap:10px;padding:10px 12px;border-top:1px solid var(--line);cursor:pointer;transition:background .15s}.td-st:hover{background:var(--bg)}.td-st.hi{background:var(--brand2)}.td-n{flex:none;width:26px;height:26px;border-radius:50%;color:#fff;font-weight:700;font-size:12px;display:flex;align-items:center;justify-content:center}.td-top{display:flex;flex-wrap:wrap;gap:2px 10px;justify-content:space-between}.td-tm{font-variant-numeric:tabular-nums;color:var(--mute);font-size:12.5px}.td-drv{font-size:11.5px;color:var(--mute);padding:3px 12px 3px 47px;border-top:1px dashed var(--line)}.td-pills{margin-top:2px}.tp{display:inline-block;font-size:11.5px;padding:2px 8px;border-radius:99px;margin:4px 4px 0 0;background:var(--bg);color:var(--mute)}.tp.first{background:var(--bad2);color:var(--bad)}.tp.hoa{background:var(--warn2);color:var(--warn)}.tp.t{background:var(--blue2);color:var(--blue)}.td-q{font-size:12.5px;margin-top:8px;padding:8px 10px;border-radius:8px;background:var(--warn2);line-height:1.45}.td-qh{font-weight:700;font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:var(--warn);margin-bottom:2px}.td-notes{margin-top:18px;font-size:13.5px;color:var(--mute);line-height:1.6}.td-notes summary{cursor:pointer;font-weight:600;color:var(--ink)}.leaflet-container{font:inherit}.td-map.dk .leaflet-tile-pane{filter:invert(1) hue-rotate(180deg) brightness(.85) contrast(.9)}.td-map:not(.dk) .leaflet-tile-pane{filter:saturate(.75)}.td-title{font-size:19px;font-weight:700}.leaflet-tooltip.td-tip{padding:0;border:1px solid var(--line);border-radius:12px;background:var(--panel);color:var(--ink);box-shadow:0 8px 28px rgba(0,0,0,.22);white-space:normal;width:340px;max-width:80vw}.leaflet-tooltip.td-tip:before{border-top-color:var(--panel)}.tt{padding:12px 14px;font-size:13px;line-height:1.45}.tt-h{display:flex;align-items:center;gap:8px;font-size:15.5px}.tt-n{flex:none;width:24px;height:24px;border-radius:50%;color:#fff;font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center}.tt-m{font-weight:600;margin-top:4px}.tt-a{color:var(--mute)}.tt-p{margin-top:2px}.tt .td-q{margin-top:8px;font-size:12.5px}.tt-more{margin-top:8px;font-size:12.5px;font-weight:600;color:var(--blue)}.td-st.hi{box-shadow:inset 4px 0 0 var(--blue)}.tt-f{margin-top:8px;font-size:12px;color:var(--mute)}.mshop{width:30px;height:30px;border-radius:8px;background:#14171c;color:#fff;font:700 17px/26px system-ui,sans-serif;text-align:center;border:2px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,.45);box-sizing:border-box}.td-drv.first{border-top:0}.page.wide{max-width:1880px}.td-wrap.day{grid-template-columns:minmax(0,1fr)}.td-wrap.day .td-mcol{position:relative;top:0}.td-wrap.day .td-map{height:560px}.td-dh .td-title{font-size:24px}.td-crews{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,460px),1fr));gap:18px;align-items:start}.td-crews .td-crew{margin:0}.td-wrap.day .td-st{padding:13px 16px}.td-wrap.day .td-st b{font-size:16.5px}.td-wrap.day .td-st .sub{font-size:14.5px}.td-wrap.day .td-tm{font-size:14px;font-weight:600;color:var(--ink)}.td-wrap.day .td-n{width:30px;height:30px;font-size:13px}.td-wrap.day .td-ch{padding:14px 16px}.td-wrap.day .td-ch b{font-size:17px}.td-wrap.day .tp{font-size:12.5px}.td-wrap.day .td-q{font-size:13.5px}.td-wrap.day .td-drv{padding-left:56px}.td-vt{display:inline-flex;margin-top:16px;padding:3px;border-radius:10px;background:var(--bg);border:1px solid var(--line)}.td-vb{font:inherit;font-weight:600;font-size:13.5px;border:0;background:none;color:var(--mute);padding:6px 14px;border-radius:8px;cursor:pointer}.td-vb.on{background:var(--panel);color:var(--ink);box-shadow:var(--shadow)}.td-n.sm{width:20px;height:20px;font-size:11px;margin-top:4px}.td-gm{color:var(--blue);text-decoration:none;font-weight:600}.td-ch .sub,.td-dh .sub{white-space:normal}.td-ch .grow{flex:1 1 200px}.leaflet-popup-content{font-size:13px;line-height:1.45}.sb-navr{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;margin-bottom:16px;padding-bottom:14px;border-bottom:1px solid var(--line)}.sb-navl{font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--mute)}.sb-nav{display:flex;flex-wrap:wrap;gap:6px}.sb-nav button{font:inherit;font-size:14px;font-weight:600;border:1px solid var(--line);background:var(--panel);color:var(--ink);padding:8px 14px;border-radius:999px;cursor:pointer}.sb-nav button:hover{border-color:var(--mute)}.sb-nav button.on{background:var(--brand);border-color:var(--brand);color:#fff}.mk-hr{display:flex;gap:10px;align-items:center}.mk-leg{display:flex;flex-wrap:wrap;gap:6px 16px;margin:16px 0 8px;font-size:12.5px;color:var(--mute)}.mk-leg span{display:inline-flex;align-items:center;gap:6px}.mk-leg i{width:12px;height:12px;border-radius:3px;display:inline-block}.mk-leg .mk-dash i{border:2px dashed var(--mute);box-sizing:border-box}.mk-g{display:grid;grid-template-columns:minmax(150px,260px) minmax(560px,1fr);gap:4px 12px;align-items:center;overflow-x:auto}.mk-months{display:grid;grid-template-columns:repeat(12,1fr);font-size:11.5px;font-weight:600;color:var(--mute);text-align:center;min-width:560px}.mk-yh{font-weight:700;font-size:18px}.mk-sec{font-weight:700;font-size:12px;text-transform:uppercase;letter-spacing:.05em;margin-top:14px}.mk-secr{border-bottom:1px solid var(--line);align-self:end;margin-top:14px}.mk-l{cursor:pointer;padding:5px 8px;border-radius:8px;display:flex;flex-wrap:wrap;gap:2px 8px;align-items:center;font-size:13.5px;min-width:0}.mk-l:hover,.mk-l.on{background:var(--bg)}.mk-l b{font-weight:600}.mk-st{font-size:11px;padding:1px 7px;border-radius:99px;background:var(--bg);color:var(--mute)}.mk-st.running{background:var(--good2,#e3f4ea);color:var(--good,#1a7f45)}.mk-st.ready{background:var(--blue2);color:var(--blue)}.mk-st.draft{background:var(--warn2);color:var(--warn)}.mk-tr{position:relative;height:30px;display:grid;grid-template-columns:repeat(12,1fr);min-width:560px;cursor:pointer}.mk-tr>i{border-left:1px solid var(--line)}.mk-now{position:absolute;top:-4px;bottom:-4px;width:2px;background:var(--bad);z-index:2}.mk-bar{position:absolute;top:4px;height:22px;border-radius:6px;border:2px solid;box-sizing:border-box;color:#fff;font-size:11.5px;font-weight:600;line-height:18px;padding:0 7px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.mk-bar.idea{border-style:dashed}.mk-ed{grid-column:1/-1;display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px;padding:14px;margin:4px 0 10px;border:1px solid var(--line);border-radius:12px;background:var(--bg)}.mk-f{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--mute);font-weight:600;min-width:0}.mk-f.wide{grid-column:1/-1}.mk-f input,.mk-f select,.mk-f textarea,.mk-mt textarea,.mk-ti,.mk-tx,.mk-hs,.mk-sts{font:inherit;font-size:14px;font-weight:400;color:var(--ink);background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:7px 9px;box-sizing:border-box;width:100%}.mk-fb{grid-column:1/-1;display:flex;gap:8px;justify-content:flex-end}.mk .grow{flex:1;min-width:0}.mk h3{margin:22px 0 8px}.mk-pil{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px}.mk-pc{border:1px solid var(--line);border-radius:12px;padding:12px;background:var(--panel)}.mk-pc .sub{white-space:normal;margin-top:4px}.mk-ps{float:right;font-weight:700;font-size:13px;color:var(--vio)}.mk-rt{display:grid;gap:6px}.mk-rr{display:grid;grid-template-columns:minmax(150px,220px) minmax(110px,160px) minmax(0,1fr);gap:10px;align-items:center;padding:8px 10px;border:1px solid var(--line);border-radius:10px}.mk-rr .sub{white-space:normal}.mk-rc{display:flex;gap:8px;align-items:center}.mk-rc i{width:10px;height:10px;border-radius:50%;flex:none}.mk-ro{font-weight:600;font-size:13px}@media(max-width:700px){.mk-rr{grid-template-columns:1fr}}.mk-mt{display:grid;gap:6px;margin-top:10px}.mk-mr{display:grid;grid-template-columns:110px repeat(var(--mkc,2),minmax(0,1fr));gap:8px;align-items:start}.mk-mr.hd{font-weight:700;font-size:13px}.mk-mm{font-weight:600;padding-top:8px}.mk-mt textarea{font-size:13px;resize:vertical}@media(max-width:700px){.mk-mr{grid-template-columns:1fr}}.mk-pb{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;margin-top:16px}.mk-pb .grow{flex:1 1 240px}.mk-posts{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),1fr));gap:14px}.mk-post{border:1px solid var(--line);border-radius:14px;padding:12px;background:var(--panel);display:flex;flex-direction:column;gap:8px}.mk-post.approved{border-color:var(--blue)}.mk-post.posted{opacity:.65}.mk-ph{display:flex;gap:10px;align-items:center}.mk-ph .sub{white-space:normal}.mk-av{flex:none;width:36px;height:36px;border-radius:50%;color:#fff;font-weight:700;font-size:13px;display:flex;align-items:center;justify-content:center}.mk-sts{width:auto}.mk-ti{font-weight:600}.mk-tx{resize:vertical;min-height:120px;line-height:1.5}.mk-hs{font-size:13px;color:var(--blue)}.mk-photo{font-size:12.5px;color:var(--mute);padding:6px 9px;border-radius:8px;background:var(--bg)}.mk-warn{font-size:12.5px;padding:6px 9px;border-radius:8px;background:var(--bad2);color:var(--bad)}.mk-pf{display:flex;gap:8px;align-items:center}.mk .td-hd .sub{white-space:normal}@media(max-width:700px){.mk-g{grid-template-columns:120px minmax(0,1fr)}.mk-l{font-size:12.5px;padding:4px}.mk-g>.mk-months,.mk-g>.mk-tr{min-width:480px}}.uh{display:flex;flex-direction:column;gap:16px;min-width:0}
.uh-hd{display:flex;gap:14px 20px;align-items:center;justify-content:space-between;flex-wrap:wrap}.uh-hd>div:first-child{flex:1 1 380px;min-width:0}
.uh-title{margin:0;font-size:23px;font-weight:800;letter-spacing:-.02em;line-height:1.2}.uh-lede{margin:2px 0 0;color:var(--mute);font-size:14px;line-height:1.5;max-width:640px}.uh-watch{margin:4px 0 0;color:var(--mute);font-size:12.5px}.uh-watch .dot{margin-right:6px}.uh-new.uh-auto{background:var(--warn)}
.uh-scan{display:flex;align-items:center;gap:10px;font-size:12.5px;color:var(--mute);background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:5px 5px 5px 12px;max-width:100%;box-sizing:border-box;min-width:0}.uh-st{min-width:0;line-height:1.35}.uh-scan .btn{flex:none}
.uh-scan .dot{width:8px;height:8px;border-radius:50%;background:var(--brand);flex:none}.uh-scan .dot.run{background:var(--warn);animation:uhp 1.2s infinite}@keyframes uhp{50%{opacity:.25}}
.uh-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr)) minmax(0,1.6fr);gap:12px}
.uh-k{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:13px 15px;box-shadow:var(--shadow);min-width:0;text-align:left;font:inherit;color:var(--ink);cursor:pointer;transition:border-color .15s}.uh-k:hover{border-color:var(--mute)}.uh-k.on{border-color:var(--ink)}.uh-k.uh-gr{cursor:default}.uh-k.uh-gr:hover{border-color:var(--line)}
.uh-k .n{font-size:28px;font-weight:800;letter-spacing:-.03em;line-height:1.1;font-variant-numeric:tabular-nums}.uh-k .l{font-size:12.5px;color:var(--mute);margin-top:3px;font-weight:600}.uh-k.bad .n{color:var(--bad)}.uh-k.warn .n{color:var(--warn)}.uh-k.good .n{color:var(--brand)}
.uh-gb{display:flex;height:10px;border-radius:99px;overflow:hidden;background:var(--bg);margin:11px 0 9px;gap:2px}.uh-gb i{display:block;height:100%}
.uh-gl{display:flex;gap:6px 12px;flex-wrap:wrap;font-size:12.5px;color:var(--mute);font-weight:650}.uh-gl b{color:var(--ink);margin-left:4px;font-variant-numeric:tabular-nums}.uh-gl span:before{content:'';display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:5px;background:var(--c)}
.uh-gA,.uh-gB{--c:var(--brand)}.uh-gC{--c:var(--warn)}.uh-gD{--c:#e2747a}.uh-gF{--c:var(--bad)}.uh-gb i{background:var(--c)}.uh-gl span{display:inline-flex;align-items:center}
.uh-card{background:var(--panel);border:1px solid var(--line);border-radius:16px;box-shadow:var(--shadow);min-width:0;overflow:hidden}
.uh-bar{display:flex;flex-direction:column;gap:10px;align-items:stretch;padding:12px 14px;border-bottom:1px solid var(--line)}
.uh-tabs{display:flex;gap:3px;flex-wrap:wrap;min-width:0;max-width:100%}.uh-tab{border:0;background:none;padding:6px 10px;border-radius:9px;font:inherit;font-size:13.5px;font-weight:650;color:var(--mute);cursor:pointer;display:inline-flex;gap:7px;align-items:center;white-space:nowrap;flex:none}.uh-tab:hover{background:var(--bg);color:var(--ink)}.uh-tab.on{background:var(--ink);color:var(--panel)}
.uh-tab .c{font-size:11.5px;font-weight:700;padding:1px 7px;border-radius:99px;background:var(--bg);color:var(--mute);font-variant-numeric:tabular-nums}.uh-tab.on .c{background:var(--panel);color:var(--ink)}.uh-tab.alert .c{background:var(--bad);color:#fff}
.uh-tools{display:flex;gap:8px;align-items:center;justify-content:flex-start;min-width:0}.uh-q{flex:1 1 200px;max-width:420px;min-width:0;border:1px solid var(--line);border-radius:10px;padding:8px 12px;background:var(--bg);color:var(--ink);font:inherit;font-size:14px}.uh-q:focus,.uh-add textarea:focus{outline:2px solid var(--blue2);border-color:var(--blue)}
.uh-me{border:1px solid var(--line);border-radius:10px;padding:7px 8px;background:var(--panel);color:var(--ink);font:inherit;font-size:13px;min-width:0}
.uh-row{display:grid;grid-template-columns:36px minmax(0,1.05fr) minmax(0,1.6fr) 124px minmax(0,1.35fr) 108px;gap:14px;align-items:start;padding:14px;cursor:pointer}
.uh-item{border-bottom:1px solid var(--line)}.uh-item.uh-hasnew>.uh-row{box-shadow:inset 3px 0 0 var(--bad)}.uh-item:last-child{border-bottom:0}.uh-item>.uh-row:hover,.uh-item.open>.uh-row{background:var(--bg)}.uh-item.done .uh-nm,.uh-item.done .uh-clamp{color:var(--mute)}
.uh-h{cursor:default;padding:9px 14px;font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--mute);border-bottom:1px solid var(--line)}
.uh-row .cg-g.sm{width:34px;height:34px;font-size:16px}
.uh-nm{font-weight:700;font-size:14.5px;line-height:1.3;word-break:break-word;display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px}.uh-new{display:inline-block;font-size:11px;font-weight:700;padding:1px 8px;border-radius:99px;background:var(--bad);color:#fff;vertical-align:1px;white-space:nowrap}
.uh-meta{font-size:12.5px;color:var(--mute);margin-top:3px;line-height:1.45}.uh-co{display:inline-flex;align-items:center;gap:6px}.uh-co:before{content:'';width:7px;height:7px;border-radius:50%;background:var(--c,var(--line))}.uh-co.dunzo{--c:var(--blue)}.uh-co.lights{--c:var(--brand)}
.uh-when{font-size:12px;color:var(--mute);font-weight:600;margin-bottom:3px;line-height:1.35}.uh-clamp{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:14px;line-height:1.45;word-break:break-word}.uh-none{font-size:13px;color:var(--mute)}
.uh-src{font-weight:700}.uh-src.in{color:var(--warn)}.uh-src.out{color:var(--blue)}.uh-src.note{color:var(--vio)}
.uh-sel{width:100%;border:1px solid var(--line);border-radius:99px;padding:5px 9px;font:inherit;font-size:13px;font-weight:650;background:var(--panel);color:var(--mute);cursor:pointer}.uh-sel.on{background:var(--blue2);color:var(--blue);border-color:transparent}.uh-sel.a1{background:var(--vio2);color:var(--vio)}.uh-sel.a2{background:var(--warn2);color:var(--warn)}
.uh-res{width:100%;border:1px solid var(--brand);background:var(--panel);color:var(--brand);border-radius:10px;padding:7px 10px;font:inherit;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap}.uh-res:hover{background:var(--brand);color:#fff}.uh-res.done{background:var(--brand2);border-color:transparent}.uh-res.done:hover{background:var(--bg);color:var(--mute)}.uh-res[disabled],.uh-sel[disabled]{opacity:.5}
.uh-ml{display:none}
.uh-more{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:12px;padding:2px 14px 16px 64px;background:var(--bg)}.uh-more>div{min-width:0}
.uh-sec{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:14px 16px;min-width:0}.uh-sec+.uh-sec{margin-top:12px}.uh-sec h4{margin:0 0 9px;font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--mute)}.uh-sec p{margin:0;font-size:14px;line-height:1.5}
.uh-qt{margin:10px 0 0;border-left:3px solid var(--bad);padding:2px 0 2px 12px;font-style:italic;font-size:14px;line-height:1.5}
.uh-alert{background:var(--bad2);color:var(--bad);border-radius:12px;padding:10px 12px;font-size:13.5px;line-height:1.45;margin-bottom:12px;word-break:break-word}.uh-alert b{display:block;margin-bottom:2px}
.uh-bud{display:flex;flex-wrap:wrap;gap:4px 6px;align-items:center;margin-top:5px}.uh-bt{font-size:12px;font-weight:650;color:var(--brand);background:var(--brand2);border-radius:99px;padding:1px 8px;white-space:nowrap}.uh-flags{display:inline-flex;flex-wrap:wrap;gap:4px 6px}.uh-flag{font-size:11px;font-weight:700;border-radius:99px;padding:1px 8px;white-space:nowrap}.uh-flag.top{background:var(--vio2);color:var(--vio)}.uh-flag.clark{background:var(--warn2);color:var(--warn)}
.uh-val{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.uh-vc{background:var(--bg);border-radius:10px;padding:8px 10px;min-width:0}.uh-vc .l{display:block;font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--mute)}.uh-vc b{display:block;font-size:17px;font-variant-numeric:tabular-nums;margin:2px 0}.uh-vc .s{display:block;font-size:12px;color:var(--mute);line-height:1.35;word-break:break-word}@media(max-width:520px){.uh-val{grid-template-columns:minmax(0,1fr)}}
.uh-fix{margin:0;padding-left:20px;font-size:14px;line-height:1.5}.uh-fix li+li{margin-top:6px}
.uh-iss{display:flex;gap:10px;align-items:flex-start;padding:9px 0;border-top:1px solid var(--line);font-size:13.5px;line-height:1.45}.uh-iss:first-child{border-top:0;padding-top:0}.uh-iss .cg-g{width:26px;height:26px;font-size:13px;border-radius:8px}
.uh-add{display:flex;flex-direction:column;gap:8px}.uh-add textarea{width:100%;box-sizing:border-box;min-height:62px;resize:vertical;border:1px solid var(--line);border-radius:10px;padding:9px 11px;background:var(--bg);color:var(--ink);font:inherit;font-size:14px}.uh-add .r{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12px;color:var(--mute)}
.uh-log{list-style:none;margin:14px 0 0;padding:0}.uh-log li{position:relative;padding:0 0 12px 18px;font-size:13.5px;line-height:1.45;word-break:break-word}.uh-log li:before{content:'';position:absolute;left:0;top:5px;width:8px;height:8px;border-radius:50%;background:var(--vio)}.uh-log li:after{content:'';position:absolute;left:3.5px;top:16px;bottom:2px;width:1px;background:var(--line)}.uh-log li:last-child{padding-bottom:0}.uh-log li:last-child:after{display:none}
.uh-log li.auto{color:var(--mute);font-size:12.5px}.uh-log li.auto:before{background:var(--line)}.uh-log li.msg:before{background:var(--warn)}.uh-log .w{font-size:12px;color:var(--mute);font-weight:650}
.uh-tgs{display:flex;gap:8px;flex-wrap:wrap}.uh-tg{border:1px solid var(--line);background:var(--panel);color:var(--mute);border-radius:99px;padding:6px 12px;font:inherit;font-size:13px;font-weight:650;cursor:pointer}.uh-tg.on{background:var(--brand2);color:var(--brand);border-color:transparent}.uh-sp{height:12px}
.uh-kv{font-size:13px;color:var(--mute);line-height:1.5;margin:8px 0}.uh-mb{display:block;margin:12px auto}.uh-empty{padding:44px 20px;text-align:center;color:var(--mute)}.uh-foot{font-size:12px;color:var(--mute);text-align:center}
@media(max-width:1100px){.uh-kpis{grid-template-columns:repeat(4,minmax(0,1fr))}.uh-kpis .uh-gr{grid-column:1/-1}}
@media(max-width:980px){.uh-more{grid-template-columns:minmax(0,1fr);padding-left:14px}.uh-h{display:none}.uh-row{grid-template-columns:36px minmax(0,1fr) auto;grid-template-areas:'g who act' 'g what what' 'g lt lt' 'g as as';gap:8px 12px}.uh-gc{grid-area:g}.uh-who{grid-area:who;min-width:0}.uh-act{grid-area:act}.uh-what{grid-area:what;min-width:0}.uh-lt{grid-area:lt;min-width:0;background:var(--bg);border-radius:10px;padding:8px 10px}.uh-item.open .uh-lt,.uh-item>.uh-row:hover .uh-lt{background:var(--panel)}.uh-as{grid-area:as;display:flex;align-items:center;gap:8px}.uh-ml{display:block;font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--mute);margin-bottom:3px}.uh-as .uh-ml{margin:0}.uh-sel{width:auto}.uh-res{width:auto}}
@media(max-width:700px){.uh-me{max-width:112px}.uh-kpis{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.uh-k .n{font-size:24px}.uh-scan{width:100%}.uh-bar{padding:10px}.uh-tabs{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;width:100%;-webkit-mask-image:linear-gradient(90deg,#000 85%,transparent);mask-image:linear-gradient(90deg,#000 85%,transparent);padding-right:24px;box-sizing:border-box}.uh-tabs::-webkit-scrollbar{display:none}.uh-tools{flex-basis:100%}.uh-q{max-width:none}.uh-row{padding:12px 10px}.uh-more{padding:2px 10px 14px}.uh-sec{padding:12px}}
.lb .uh-hd>div:first-child{flex:1 1 320px}.lb-meta{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;margin-top:8px;font-size:12.5px;color:var(--mute)}.lb-mode{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;padding:3px 10px;border-radius:99px;background:var(--bg);color:var(--mute);border:1px solid var(--line)}.lb-mode:before{content:'';width:7px;height:7px;border-radius:50%;background:currentColor}.lb-mode.preview{background:var(--blue2);color:var(--blue);border-color:transparent}.lb-mode.approve{background:var(--warn2);color:var(--warn);border-color:transparent}.lb-mode.live{background:var(--brand2);color:var(--brand);border-color:transparent}.lb-warn{color:var(--warn);font-weight:650}
.lb-act{display:flex;gap:8px;flex-wrap:wrap}.lb-act .btn{font-size:13px;padding:7px 12px}
.lb-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}.lb-kpis .uh-k{cursor:default}.lb-kpis .uh-k:hover{border-color:var(--line)}
.lb-day{background:var(--panel);border:1px solid var(--line);border-radius:16px;box-shadow:var(--shadow);overflow:hidden;min-width:0}.lb-day.today{box-shadow:inset 4px 0 0 var(--brand),var(--shadow)}
.lb-dh{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:baseline;justify-content:space-between;padding:14px 16px 10px}.lb-dt{font-size:19px;font-weight:800;letter-spacing:-.01em;display:flex;align-items:center;gap:8px;flex-wrap:wrap}.lb-rel{font-size:11.5px;font-weight:700;padding:2px 9px;border-radius:99px;background:var(--ink);color:var(--panel);letter-spacing:.02em}.lb-ds{font-size:13px;color:var(--mute)}
.lb-tot{display:flex;flex-wrap:wrap;gap:6px;padding:0 16px 14px}.lb-t{display:inline-flex;align-items:baseline;gap:6px;flex-wrap:wrap;font-size:13px;padding:5px 11px;border-radius:10px;background:var(--bg);border:1px solid var(--line);max-width:100%;box-sizing:border-box}.lb-t b{font-weight:800;font-variant-numeric:tabular-nums}.lb-t .k{font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--mute)}.lb-t.w{background:var(--warn2);border-color:transparent;color:var(--warn)}
.lb-jobs{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,330px),1fr));gap:12px;padding:0 16px 16px}
.lb-card{border:1px solid var(--line);border-radius:14px;background:var(--panel);padding:12px 14px;min-width:0;cursor:pointer;transition:border-color .15s;display:flex;flex-direction:column;gap:8px}.lb-card:hover{border-color:var(--mute)}.lb-card.open{border-color:var(--ink);grid-column:1/-1}
.lb-top{display:flex;gap:8px;align-items:baseline;justify-content:space-between;flex-wrap:wrap;font-size:12.5px;color:var(--mute)}.lb-tm{font-weight:800;color:var(--ink);font-variant-numeric:tabular-nums}.lb-no{font-size:11.5px;font-weight:700;padding:1px 8px;border-radius:99px;background:var(--bg);color:var(--mute);white-space:nowrap}
.lb-nm{font-size:16px;font-weight:800;line-height:1.25;word-break:break-word}.lb-ad{font-size:12.5px;color:var(--mute);margin-top:1px;word-break:break-word}
.lb-br{list-style:none;margin:0;padding:0;border-left:4px solid var(--brand);border-radius:2px;padding-left:10px}.lb-br li{display:grid;grid-template-columns:88px minmax(0,1fr);gap:8px;align-items:baseline;padding:3px 0}.lb-br .l{font-size:10.5px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;color:var(--mute)}.lb-br .v{display:flex;flex-wrap:wrap;gap:2px 10px;align-items:baseline;font-size:14.5px;min-width:0}.lb-br .v b{font-weight:800}.lb-br .v b.ft{color:var(--brand);font-size:16px}.lb-br .s{grid-column:2;font-size:12px;color:var(--mute)}
.lb-big{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px}.lb-big b{font-size:22px;font-weight:800;color:var(--brand);letter-spacing:-.02em;font-variant-numeric:tabular-nums}.lb-big span{font-weight:700}.lb-big b.unk{color:var(--mute)}.lb-sw{display:inline-block;width:11px;height:11px;border-radius:50%;margin-right:6px;vertical-align:-1px;box-shadow:inset 0 0 0 1px rgba(0,0,0,.18)}.lb-sw.WW{background:#f7c65c}.lb-sw.CC{background:#dcebff}.lb-sw.MC{background:conic-gradient(#e0362c 0 25%,#f2b705 0 50%,#1f9d55 0 75%,#2563eb 0)}
.lb-chips{display:flex;flex-wrap:wrap;gap:5px}.lb-chip{font-size:12px;font-weight:650;padding:2px 9px;border-radius:99px;background:var(--bg);border:1px solid var(--line)}.lb-chip.k{background:var(--blue2);color:var(--blue);border-color:transparent}
.lb-tag{display:inline-block;font-size:11px;font-weight:700;padding:1px 7px;border-radius:99px;background:var(--bg);color:var(--mute);white-space:nowrap}.lb-tag.photo{background:var(--warn2);color:var(--warn)}.lb-tag.estimate{background:var(--bad2);color:var(--bad)}.lb-tag.tm,.lb-tag.call{background:var(--blue2);color:var(--blue)}.lb-tag.sim{background:var(--warn2);color:var(--warn);outline:1px dashed currentColor;outline-offset:-1px}.lb-sim{margin:10px 0 0;font-size:13px;color:var(--mute);display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.lb-chk{border:1.5px dashed var(--warn);background:var(--warn2);border-radius:10px;padding:7px 10px;font-size:12.5px;line-height:1.45}.lb-chk b{color:var(--warn);font-size:10.5px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;margin-right:6px}
.lb-ft{display:flex;gap:12px;align-items:center;justify-content:space-between;font-size:12.5px;color:var(--mute);margin-top:auto}.lb-ft a{color:var(--blue);font-weight:700;text-decoration:none}.lb-ft .more{font-weight:650}
.lb-x{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:10px;border-top:1px solid var(--line);padding-top:10px;cursor:default}.lb-x .uh-sec{padding:10px 12px}.lb-x .uh-sec+.uh-sec{margin-top:0}.lb-x p{font-size:13px;line-height:1.5;margin:0 0 6px}.lb-x ul{margin:0;padding-left:18px;font-size:13px;line-height:1.5}.lb-house{display:flex;gap:6px;flex-wrap:wrap}.lb-house div{flex:1 1 70px;text-align:center;background:var(--bg);border-radius:10px;padding:6px}.lb-house>div>span{display:block;font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--mute)}.lb-house b{font-size:15px}.lb-pre{white-space:pre-wrap;font-size:12px;background:var(--bg);border-radius:8px;padding:8px;margin-top:4px;word-break:break-word}
.lb-un{background:var(--panel);border:1px solid var(--line);border-radius:16px;box-shadow:var(--shadow);overflow:hidden}.lb-un>summary{cursor:pointer;padding:14px 16px;font-weight:750;font-size:15px;list-style-position:inside}.lb-ur{display:flex;gap:10px;align-items:baseline;flex-wrap:wrap;padding:9px 16px;border-top:1px solid var(--line);font-size:13.5px}.lb-ur .grow{flex:1 1 180px;min-width:0}.lb-ur a{color:var(--blue);font-weight:700;text-decoration:none;font-size:12.5px}
.lb-txt{padding:4px 16px 14px;font-size:13px}.jl-row{padding:10px 0;border-top:1px solid var(--line)}.jl-row .sub,.lb-txt>.sub{white-space:normal;margin-top:3px}.jl-top{display:flex;gap:8px;align-items:baseline;justify-content:space-between}.jl-t{font-size:13.5px;line-height:1.45;min-width:0}.jl-chip{font-size:11.5px;font-weight:700;padding:2px 8px;border-radius:99px;background:var(--line);white-space:nowrap}.jl-row .btn{margin-top:6px}.jl-jobs>summary{cursor:pointer;font-size:12.5px;color:var(--blue);font-weight:700;margin-top:6px}.lb-txt>.btn{margin-top:10px}.lb-txt .cs-b{margin-top:6px}
.lb-empty{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:36px 20px;text-align:center;color:var(--mute)}
@media(max-width:700px){.lb-kpis{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.lb-dh,.lb-tot,.lb-jobs{padding-left:12px;padding-right:12px}.lb-dt{font-size:17px}.lb-br li{grid-template-columns:minmax(0,1fr);gap:0;padding:4px 0}.lb-br .s{grid-column:1}.lb-act{width:100%}.lb-act .btn{flex:1}}
</style></head><body>
<div class="gate" id="gate"><div class="card"><div class="logo" style="justify-content:center"><i>N</i>The Nest</div>
<div style="color:var(--mute)">Enter your admin token to open the control panel.</div>
<input id="tok" type="password" placeholder="Admin token" autocomplete="current-password"><button class="btn pri" id="enter" style="width:100%">Open</button><div class="err" id="gerr"></div></div></div>
<div class="app" id="app" style="display:none">
<aside class="side"><div class="logo"><i>N</i>The Nest</div><div id="nav"></div><div class="spacer"></div>
<button class="nav" id="mini" title="Shrink the menu"><svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/></svg>Shrink menu</button>
<button class="nav" id="lock"><svg viewBox="0 0 24 24"><rect x="4" y="11" width="16" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>Lock</button></aside>
<div class="main"><div class="top"><h1 id="title">Overview</h1><div class="seg" id="seg"></div><span class="pill ok" id="status"><i></i>Loading</span><span class="spacer"></span>
<a class="btn sb-top" href="https://santas-lights-scoreboard.roheeni-bhana.workers.dev/" target="_blank" rel="noopener">Old scoreboard</a><button class="btn theme" id="theme" title="Switch light or dark"></button><button class="btn" id="refresh">Refresh</button><button class="btn dng" id="panic">Pause everything</button></div>
<div class="page" id="page"></div></div></div>
<div class="tabs" id="tabs"></div><div class="toast" id="toast"></div>
<script>
var ICON={quotebot:'<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/><path d="M9 13h7M9 17h4"/>',mkplan:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M7 14h4M7 17h7"/>',routes:'<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h6a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h6"/>',sbsales:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M17 11l2 2 3-4"/>',sbmkt:'<path d="M4 10v4l10 5V5z"/><path d="M14 9a3 3 0 0 1 0 6"/><path d="M7 15v4"/>',sbprod:'<path d="M3 20h18"/><path d="M5 20V9l5 3V9l5 3V5h4v15"/>',sbgoals:'<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>',score:'<path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-7"/><path d="M22 20H2"/>',calls:'<path d="M6 3h3l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 4 5a2 2 0 0 1 2-2z"/>',flows:'<rect x="8" y="3" width="8" height="5" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/><rect x="14" y="16" width="7" height="5" rx="1.5"/><path d="M12 8v4M6.5 16v-2a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v2"/>',tests:'<path d="M9 4h6l1 2h3v14H5V6h3z"/><path d="M9 12l2 2 4-4"/><path d="M9 17h6"/>',reports:'<rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="3.5"/><path d="M8 6l1.5-2h5L16 6"/>',overview:'<path d="M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 8h6V4h-6z"/>',inbox:'<path d="M4 13l2-8h12l2 8v6H4z"/><path d="M4 13h5a3 3 0 0 0 6 0h5"/>',approve:'<path d="M5 12l4 4 10-10"/>',results:'<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',roadmap:'<path d="M5 19c4-1 3-6 7-7s3-6 7-7"/><circle cx="5" cy="19" r="1.6"/><circle cx="19" cy="5" r="1.6"/>',director:'<path d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.3 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z"/>',agents:'<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6"/><path d="M16 5a3 3 0 0 1 0 6M18 14c2 .7 3 2.6 3 5"/>',settings:'<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 0 0-2-1.2L14 3h-4l-.6 2.7a7 7 0 0 0-2 1.2l-2.3-1-2 3.4 2 1.5A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 2 1.2L10 21h4l.6-2.7a7 7 0 0 0 2-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z"/>',sim:'<path d="M4 5h16v11H9l-5 4z"/>',unhappy:'<circle cx="12" cy="12" r="9"/><path d="M8 16c1-1.5 2.4-2 4-2s3 .5 4 2"/><path d="M9 9.5h.01M15 9.5h.01"/>'};
var VIEWS=[['overview','Overview','Today'],['inbox','Inbox','Today'],['approve','Approvals','Today'],['director','Director reports','Today'],['score','Today','Scoreboard'],['sbsales','Sales','Scoreboard'],['sbmkt','Marketing','Scoreboard'],['sbprod','Production','Scoreboard'],['sbgoals','Goals and setup','Scoreboard'],['mkplan','Marketing plan','Sales and marketing'],['calls','Call grades','Sales and marketing'],['quotebot','Quote draft','Sales and marketing'],['unhappy','Unhappy customers','Sales and marketing'],['routes','Schedule plan','Production'],['reports','Job reports','Production'],['agents','Agents','The AI team'],['flows','Flows','The AI team'],['sim','Practice chat','The AI team'],['roadmap','Roadmap','Setup'],['tests','Test checklist','Setup'],['settings','Settings','Setup']];
var ACC='all';try{ACC=localStorage.getItem('acc')||'all'}catch(e){}
function accQ(){return ACC==='all'?'':'?account='+ACC}
function agCo(){return ACC==='lights'?'lights':'dunzo'}
function seg(){var s=$('seg');s.textContent='';var ag=view==='agents';[['all','All'],['dunzo','Dunzo'],['lights','Lights']].forEach(function(x){if(ag&&x[0]==='all')return;var on=ag?agCo()===x[0]:ACC===x[0];var b=el('button',on?'on':'',x[1]);b.onclick=function(){ACC=x[0];try{localStorage.setItem('acc',ACC)}catch(e){}seg();render()};s.appendChild(b)})}
var T=sessionStorage.getItem('t')||'',view='overview',S={},timer=null,openId=null,filter='all',pendingCount=0;
function $(i){return document.getElementById(i)}
function el(tag,cls,txt,kids){var e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;(kids||[]).forEach(function(k){if(k)e.appendChild(k)});return e}
function svg(n){var s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 24 24');s.innerHTML=ICON[n];return s}
function toast(m){var t=$('toast');t.textContent=m;t.style.display='block';setTimeout(function(){t.style.display='none'},2800)}
var KIOSK=location.pathname.match(/^\/board\/([a-z]+)\/([a-f0-9]+)$/);
function api(path,body){var o={headers:{'Authorization':'Bearer '+T,'Content-Type':'application/json'}};if(KIOSK){path=path.replace('/admin/dash/sbd/','/board/api/'+KIOSK[1]+'/'+KIOSK[2]+'/');o={headers:{'Content-Type':'application/json'}}}if(body!==undefined){o.method='POST';o.body=JSON.stringify(body)}
 var tries=0;
 // Cloudflare now and then answers with an error page, not data. A read is tried again twice by itself; a save or send never is, so nothing happens twice.
 function go(){return fetch(path,o).then(function(r){return r.text().then(function(t){var j;try{j=JSON.parse(t)}catch(e){if(body===undefined&&tries<2){tries++;return new Promise(function(ok){setTimeout(ok,1500*tries)}).then(go)}throw new Error(body===undefined?'The server was busy and did not answer. Press Refresh to try again.':'The server was busy and did not answer. Check whether it went through before trying again.')}return fin(r,j)})})}
 return go();
 function fin(r,j){return Promise.resolve(j).then(function(j){if(j&&typeof j.error==='string'&&/throttled/i.test(j.error))j.error='Jobber is busy, try again in a minute';if(r.status===401&&KIOSK)throw new Error(j.error||'This link no longer works.');if(r.status===401){lock();throw new Error('Wrong token')}if(!r.ok)throw new Error(j.error||('Error '+r.status));return j})}}
function ago(iso){var s=(Date.now()-new Date(iso).getTime())/1000;if(s<60)return 'just now';if(s<3600)return Math.floor(s/60)+'m ago';if(s<86400)return Math.floor(s/3600)+'h ago';return Math.floor(s/86400)+'d ago'}
function lock(){sessionStorage.removeItem('t');T='';$('app').style.display='none';$('gate').classList.add('on');clearInterval(timer)}
var MINI=false;try{MINI=localStorage.getItem('mini')==='1'}catch(e){}
function mini(){MINI=!MINI;try{localStorage.setItem('mini',MINI?'1':'0')}catch(e){}document.body.classList.toggle('mini',MINI);$('mini').title=MINI?'Show the full menu':'Shrink the menu'}
function nav(){var n=$('nav'),tb=$('tabs');n.textContent='';tb.textContent='';var grp='';VIEWS.forEach(function(v){
 if(v[2]!==grp){grp=v[2];n.appendChild(el('div','navh',grp))}
 var b=el('button','nav'+(v[0]===view?' on':''),null,[svg(v[0]),el('span',null,v[1])]);b.title=v[1];if(v[0]==='inbox'&&pendingCount)b.appendChild(el('b',null,String(pendingCount)));b.onclick=function(){go(v[0])};n.appendChild(b);
 var t=el('button',v[0]===view?'on':'',null,[svg(v[0]),el('span',null,v[1]==='Approvals'?'Approve':v[1]==='Practice chat'?'Practice':v[1]==='Director reports'?'Director':v[0]==='score'?'Scoreboard':v[0]==='sbgoals'?'Goals':v[0]==='mkplan'?'Plan':v[1])]);t.onclick=function(){go(v[0])};tb.appendChild(t)});var sl=el('a','nav');sl.id='sblink';sl.href='https://santas-lights-scoreboard.roheeni-bhana.workers.dev/';sl.target='_blank';sl.rel='noopener';sl.innerHTML='<svg viewBox="0 0 24 24"><path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';sl.appendChild(document.createTextNode('Old scoreboard'));n.appendChild(sl)}
function go(v){document.body.classList.toggle('mini',MINI);document.body.classList.toggle('sbv',v==='score'||v.indexOf('sb')===0);view=v;try{seg()}catch(e){}openId=null;ROPEN=null;FLOPEN=null;studioKey=null;studioMeta=null;ST=null;nav();var vw=VIEWS.filter(function(x){return x[0]===v})[0]||[0,'',''];$('title').textContent=(vw[2]==='Scoreboard'?'Scoreboard: ':'')+vw[1];render()}
function status(){var s=S.settings||{};var p=$('status'),pa=s.PAUSE_ALL==='true';
 var sending=s.SENDING_ENABLED==='true'&&Number(s.DAILY_CAP)>0;
 var txt,cls;if(pa){txt='Paused';cls='bd'}else if(s.BOT_MODE==='live'){txt=sending?'Live and sending':'Live';cls='ok'}else if(s.BOT_MODE==='test'){txt='Test mode';cls='wr'}else{txt='Bot is off';cls='bl'}
 p.className='pill '+cls;p.textContent='';p.appendChild(el('i'));p.appendChild(document.createTextNode(txt));
 var b=$('panic');b.textContent=pa?'Resume':'Pause everything';b.className='btn '+(pa?'pri':'dng')}
function load(){return api('/admin/dash/overview'+accQ()).then(function(o){S=o;pendingCount=o.conversations.withTeam;status();nav()})}
var renderN=0;
function render(){var p=$('page');p.textContent='';p.classList.remove('wide');if(p._sbObs){p._sbObs.disconnect();p._sbObs=null}clearInterval(timer);var myN=++renderN;
load().then(function(){if(myN!==renderN)return;({overview:vOverview,inbox:vInbox,approve:vApprove,reports:vReports,routes:vRoutes,mkplan:vMkplan,tests:vTests,flows:vFlows,results:vResults,director:vDirector,score:sbSection('today'),sbsales:sbSection('sales'),sbmkt:sbSection('mkt'),sbprod:sbSection('prod'),sbgoals:sbSection('goals'),calls:vCalls,quotebot:vQuoteBot,unhappy:vUnhappy,roadmap:vRoadmap,agents:vAgents,settings:vSettings,sim:vSim})[view](p)}).catch(function(e){p.appendChild(el('div','empty',e.message))})}
function sbMoney(n){return '$'+Math.round(Number(n)||0).toLocaleString('en-US')}
function sbPct(n){return (n!=null&&isFinite(n)?Math.round(n*1000)/10:0)+'%'}
function sbDay(iso){return new Date(iso+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'})}
function sbNum(n){return (Math.round((Number(n)||0)*10)/10).toLocaleString('en-US')}
var SBR='season';
var SBT={today:[],sales:[],mkt:[],prod:[],goals:[]},SBCUR={};
function sbTab(section,key,label,fn,order){SBT[section].push({k:key,l:label,fn:fn,o:order==null?50:order})}
var SB_DZ_HIDE={products:1,screen:1};
function sbYearWords(root){function fix(n){var t=n.nodeValue;if(!t||!/season/i.test(t))return;var u=t.replace(/\bIn season\b/g,'This year').replace(/\bin season\b/g,'this year').replace(/\bSeasons\b/g,'Years').replace(/\bseasons\b/g,'years').replace(/\bSeason\b/g,'Year').replace(/\bseason\b/g,'year');if(u!==t)n.nodeValue=u}
 function walk(n){if(n.nodeType===3){fix(n);return}if(n.nodeType!==1)return;if(n.placeholder&&/season/i.test(n.placeholder))n.placeholder=n.placeholder.replace(/season/g,'year').replace(/Season/g,'Year');for(var c=n.firstChild;c;c=c.nextSibling)walk(c)}
 walk(root);if(root._sbObs)return;root._sbObs=new MutationObserver(function(ms){ms.forEach(function(m){if(m.type==='characterData')fix(m.target);else for(var i=0;i<m.addedNodes.length;i++)walk(m.addedNodes[i])})});root._sbObs.observe(root,{childList:true,subtree:true,characterData:true})}
function sbSection(section){return function(p){var tabs=SBT[section].slice().sort(function(a,b){return a.o-b.o});if(sbU()==='dunzo'){tabs=tabs.filter(function(x){return !SB_DZ_HIDE[x.k]});sbYearWords(p)}var cur=SBCUR[section];try{cur=cur||localStorage.getItem('sbtab-'+section)}catch(e){}
 if(!tabs.some(function(x){return x.k===cur}))cur=tabs[0].k;var bar=el('div','seg sb-tabs'),body=el('div');
 function draw(){bar.textContent='';tabs.forEach(function(x){var b=el('button',x.k===cur?'on':'',x.l);b.onclick=function(){cur=x.k;SBCUR[section]=cur;try{localStorage.setItem('sbtab-'+section,cur)}catch(e){}draw()};bar.appendChild(b)});
  var old=body;body=el('div');old.parentNode?old.parentNode.replaceChild(body,old):0;var t=tabs.filter(function(x){return x.k===cur})[0];try{t.fn(body)}catch(e){body.appendChild(el('div','empty',e.message))}}
 var who=el('div','seg');who.style.marginBottom='14px';[['lights','Santa\'s Lights'],['dunzo','Dunzo Gutters']].forEach(function(x){var b=el('button',sbU()===x[0]?'on':'',x[1]);b.onclick=function(){if(sbU()===x[0])return;ACC=x[0];try{localStorage.setItem('acc',ACC)}catch(e){}try{seg()}catch(e){}render()};who.appendChild(b)});var sbn=el('div','sb-nav');[['score','Today'],['sbsales','Sales'],['sbmkt','Marketing'],['sbprod','Production'],['sbgoals','Goals and setup']].forEach(function(x){var b=el('button',view===x[0]?'on':'',x[1]);b.onclick=function(){go(x[0])};sbn.appendChild(b)});var sbr=el('div','sb-navr',null,[el('span','sb-navl','Scoreboard'),sbn]);p.appendChild(sbr);p.appendChild(who);if(tabs.length>1)p.appendChild(bar);p.appendChild(body);draw()}}
function sbU(){return ACC==='dunzo'?'dunzo':'lights'}
function sbGet(name,params){params=Object.assign({},params||{});if(sbU()==='dunzo')params.unit='dunzo';var q=Object.keys(params||{}).filter(function(k){return params[k]!=null&&params[k]!==''}).map(function(k){return encodeURIComponent(k)+'='+encodeURIComponent(params[k])}).join('&');return api('/admin/dash/sbd/'+name+(q?'?'+q:''))}
function sbPost(name,body){return api('/admin/dash/sbd/'+name+(sbU()==='dunzo'?(name.indexOf('?')<0?'?':'&')+'unit=dunzo':''),body||{})}
function sbLoad(p,promise,fn){p.textContent='';p.appendChild(el('div','empty','Adding it up...'));promise.then(function(d){if(!p.isConnected)return;p.textContent='';fn(d)}).catch(function(e){if(!p.isConnected)return;p.textContent='';p.appendChild(el('div','empty',e.message))})}
function sbCard(title,kids){var c=el('div','card sb-card',null,[title?el('h3',null,title):null].concat(kids||[]));return c}
function sbPage(fn){return function(p){p.appendChild(el('div','empty','Adding up the scoreboard...'));
 api('/admin/dash/sbd').then(function(d){if(!p.isConnected)return;p.textContent='';if(!d.ready){p.appendChild(el('div','empty',d.why||'Not ready yet.'));return}fn(p,d);
  var sy=(d.syncs||[]).map(function(x){return x.what+' '+ago(x.at)+(x.errors?' (had a problem)':'')}).join(', ');
  var note=el('div','sb-note','Santa\'s Lights only. Read straight from Jobber'+(sy?': '+sy:'')+'. This runs beside the old scoreboard until the numbers are proven to match. ');var ol=el('a',null,'Open the old scoreboard');ol.href='https://santas-lights-scoreboard.roheeni-bhana.workers.dev/';ol.target='_blank';ol.rel='noopener';note.appendChild(ol);p.appendChild(note);
 }).catch(function(e){if(!p.isConnected)return;p.textContent='';p.appendChild(el('div','empty',e.message))})}}
function sbTable(heads,rows,foot){var tb=el('tbody');function cells(r,tag){return r.map(function(c,i){var x=el(i===0&&tag==='td'?'th':tag,c&&c.hi?'hi':null);var v=c&&c.hi?c.v:c;if(v&&v.nodeType)x.appendChild(v);else x.textContent=v==null?'':String(v);return x})}
 rows.forEach(function(r){tb.appendChild(el('tr',null,null,cells(r,'td')))});var kids=[el('thead',null,null,[el('tr',null,null,heads.map(function(h){var x=el('th');if(h&&h.nodeType)x.appendChild(h);else x.textContent=h;return x}))]),tb];
 if(foot)kids.push(el('tfoot',null,null,[el('tr',null,null,foot.map(function(c){return el('td',null,c==null?'':String(c))}))]));return el('div','sb-tw',null,[el('table','sb-t',null,kids)])}
function sbBar(v,top){var bi=el('i');bi.style.width=Math.round((Number(v)||0)/(top||1)*70)+'px';return {hi:1,v:el('div','sb-rev',null,[bi,el('span',null,sbMoney(v))])}}
function sbK(lab,n,line,tg,tcls){return el('div','card sb-k',null,[el('div','sb-lab',lab),el('div','n',n),el('div','l',line),tg?el('span','tag '+(tcls||''),tg):null])}
sbTab('today','board','Scoreboard',function(p){sbPage(sbToday)(p)},0);sbTab('sales','team','Season totals',function(p){sbPage(sbSales)(p)},30);sbTab('prod','numbers','Production numbers',function(p){sbPage(sbProd)(p)},0);
function sbToday(p,d){
  var s=d.score,r=s.revenue,c=s.close,l=s.labor,m=s.margin,a=s.avgJob,b=s.backlog,v=s.reviews,ret=s.returning,st=s.strip,jt=d.jobTime||{},rl=s.recentLeads||{};
  var tone={green:'g',orange:'o',red:'r'}[r.status]||'';
  var bar=el('div','sb-bar '+r.status);var fill=el('i');fill.style.width=Math.max(0,Math.min(100,r.pct*100))+'%';var mark=el('b');mark.style.left=Math.min(100,r.seasonShare*100)+'%';mark.title='Where the calendar says the season should be';bar.appendChild(fill);bar.appendChild(mark);
  var side=el('div','sb-side',null,[el('div',null,null,[el('b',null,sbMoney(r.remaining)),el('span',null,'to go')]),el('div',null,null,[el('b',null,sbMoney(r.dailyPace)),el('span',null,'needed per day')]),el('div',null,null,[el('b',null,String(r.daysLeft)),el('span',null,'days left')]),el('div',null,null,[el('b',null,sbMoney(r.booked)),el('span',null,'sold, not finished yet')])]);
  var big=el('div','sb-big',sbMoney(r.installed));big.appendChild(el('small',null,'of '+sbMoney(r.goal)));
  p.appendChild(el('div','card sb-hero',null,[el('div',null,null,[el('div','sb-hd',null,[el('div','sb-lab','Work completed this season'),el('span','tag '+tone,r.statusText)]),big,bar,el('div','sb-scale',null,[el('span',null,Math.round(r.pct*100)+'% of goal'),el('span',null,'Marker: the calendar says '+Math.round(r.seasonShare*100)+'%')])]),side]));
  function k(lab,n,line,tg,tcls){return el('div','card sb-k',null,[el('div','sb-lab',lab),el('div','n',n),el('div','l',line),tg?el('span','tag '+(tcls||''),tg):null])}
  var g=el('div','grid g4');g.style.marginTop='16px';
  g.appendChild(k('Close rate',sbPct(c.rate),sbNum(c.jobs)+' sold of '+sbNum(c.quotes)+' quotes since '+sbDay(d.settings.sales_start)+'. Goal '+c.goal+'%.',c.ok?'At or above goal':'Below goal',c.ok?'g':'r'));
  var sa=d.seasonAvg||{now:{jobs:0},last:{jobs:0}};var ch=sa.change!=null&&sa.last.jobs>=5?(Math.abs(sa.change)<0.01?'Level with last season':(sa.change>=0?'Up ':'Down ')+Math.abs(Math.round(sa.change*100))+'% on last season'):null;
  g.appendChild(k('Average job',sa.now.jobs?sbMoney(sa.now.value):'-',sa.now.jobs?sbMoney(sa.now.revenue)+' sold across '+sbNum(sa.now.jobs)+' jobs since '+sbDay(sa.now.from)+'.'+(sa.last.jobs?' Same days last year '+sbMoney(sa.last.value)+' across '+sbNum(sa.last.jobs)+' jobs.':''):'No jobs sold yet this season.',ch,sa.change>-0.01?'g':'r'));
  g.appendChild(k('Labor rate',l.tracked?sbPct(l.rate):'Not tracked',l.tracked?sbMoney(l.labor)+' labor on '+sbMoney(l.costed)+' of jobs with timesheets. Target '+l.target+'% or less.':'Fills in as crews log time in Jobber.',l.tracked?(l.ok?'Within target':'Over target'):null,l.ok?'g':'r'));
  g.appendChild(k('Margin',m.tracked?sbPct(m.pct):'Not tracked',m.tracked?sbMoney(m.profit)+' profit on '+sbMoney(m.revenue)+' of jobs with costs.':'Needs finished jobs with timesheets or costs.'));
  g.appendChild(k('Backlog',b.days.toFixed(1)+' days',sbMoney(b.dollars)+' of work still to finish, at '+sbMoney(b.capacity)+' a day.',b.message,b.ok?'g':'o'));
  g.appendChild(k('Reviews this month',v.count+' / '+v.goal,v.need?'Need '+v.need+' more, about '+v.perDay.toFixed(1)+' a day.':'Monthly goal hit.',v.ok?'On pace':'Behind pace',v.ok?'g':'r'));
  g.appendChild(k('Returning customers',ret.known?sbPct(ret.pct):'-',ret.known?ret.jobs+' of '+ret.known+' jobs sold, '+sbMoney(ret.revenue)+' of the revenue.':'Shows once each client is checked.'));
  var kinds=[];if(jt.christmas&&jt.christmas.hours!=null)kinds.push('Christmas '+jt.christmas.hours.toFixed(1));if(jt.permanent&&jt.permanent.hours!=null)kinds.push('Permanent '+jt.permanent.hours.toFixed(1));
  g.appendChild(k('Install speed',jt.hours!=null?jt.hours.toFixed(1)+' hrs':'Not tracked',jt.hours!=null?'Typical hours per person on a job, '+jt.jobs+' jobs.'+(kinds.length?' '+kinds.join(', ')+'.':''):'Shows once finished jobs have timesheets.',jt.recentJobs?'Last 14 days '+jt.recentHours.toFixed(1)+' hrs':null));
  p.appendChild(g);
  var fun=el('div','sb-fun');function step(n,lab,conv){fun.appendChild(el('div','sb-st',null,[el('b',null,n),el('span',null,lab),el('em',null,conv||'')]))}
  var si=(d.periods||{}).inn||{quotes:0,jobs:0,revSold:0,payments:0};step(sbNum(st.leads),'New clients','');step(sbNum(si.quotes),'Quotes sent','');step(sbNum(si.jobs),'Jobs sold',si.quotes?Math.round(si.jobs/si.quotes*100)+'% of quotes':'');step(sbMoney(si.revSold),'Revenue sold',si.jobs?sbMoney(si.revSold/si.jobs)+' a job':'');step(sbMoney(si.payments),'Payments received','');
  var foot=el('div','sb-foot');function fb(lab,val){var x=el('span',null,lab+' ');x.appendChild(el('b',null,val));foot.appendChild(x)}
  fb('New clients today',String(rl.today||0));fb('Since Saturday',String(rl.sinceSaturday||0));if(d.budget>0){fb('Marketing budget',sbMoney(d.budget));if(st.leads)fb('Budget per new client',sbMoney(d.budget/st.leads))}
  var fc=el('div','card',null,[el('h3',null,'This season, '+sbDay(d.settings.season_start)+' to today'),fun,foot]);fc.style.marginTop='16px';p.appendChild(fc);
}
function sbSales(p,d){
  var two=el('div','grid');
  var reps=el('div','card');var rh=el('div','sb-h',null,[el('h3',null,'Sales team')]);var sg=el('div','seg');rh.appendChild(sg);reps.appendChild(rh);var rb=el('div','sb-tw');reps.appendChild(rb);
  function drawReps(){sg.textContent='';[['week','This week'],['season','Season'],['year','Year']].forEach(function(x){var bt=el('button',SBR===x[0]?'on':'',x[1]);bt.onclick=function(){SBR=x[0];drawReps()};sg.appendChild(bt)});
   rb.textContent='';var list=d.reps[SBR]||[];if(!list.length){rb.appendChild(el('div','empty','Nothing sold or quoted in this stretch yet.'));return}
   var top=Math.max.apply(null,list.map(function(x){return x.revenue}))||1,tq=0,ts=0,tr=0;
   var tb=el('tbody');list.forEach(function(x){tq+=x.quotes;ts+=x.sold;tr+=x.revenue;var bi=el('i');bi.style.width=Math.round(x.revenue/top*70)+'px';
    tb.appendChild(el('tr',null,null,[el('th',null,x.name),el('td',null,sbNum(x.quotes)),el('td',null,sbNum(x.sold)),el('td',null,x.closeRate==null?'-':sbPct(x.closeRate)),el('td','hi',null,[el('div','sb-rev',null,[bi,el('span',null,sbMoney(x.revenue))])]),el('td',null,x.avgJob==null?'-':sbMoney(x.avgJob))]))});
   var tf=el('tfoot',null,null,[el('tr',null,null,[el('td',null,'Everyone'),el('td',null,sbNum(tq)),el('td',null,sbNum(ts)),el('td',null,tq?sbPct(ts/tq):'-'),el('td',null,sbMoney(tr)),el('td',null,ts?sbMoney(tr/ts):'-')])]);
   rb.appendChild(el('table','sb-t',null,[el('thead',null,null,[el('tr',null,null,[el('th',null,'Who'),el('th',null,'Quotes'),el('th',null,'Sold'),el('th',null,'Close rate'),el('th',null,'Revenue sold'),el('th',null,'Average job')])]),tb,tf]))}
  drawReps();two.appendChild(reps);
  var P=d.periods||{},pc=el('div','card');pc.appendChild(el('h3',null,'Out of season and in season'));
  function span(x){return !x||x.to<x.from?'no days':sbDay(x.from)+' to '+sbDay(x.to)}function hd(lab,x){var h=el('th',null,lab);h.appendChild(el('small',null,span(x)));return h}
  var pb=el('tbody');[['revSold','Revenue sold',sbMoney],['jobs','Jobs sold',sbNum],['quotes','Quotes sent',sbNum],['closeRate','Close rate',function(x){return x==null?'-':sbPct(x)}],['avgJob','Average job',function(x){return x==null?'-':sbMoney(x)}],['payments','Payments received',sbMoney],['completed','Work completed',sbMoney]].forEach(function(x){
   pb.appendChild(el('tr',null,null,[el('th',null,x[1]),el('td',null,P.out?x[2](P.out[x[0]]):'-'),el('td','hi',P.inn?x[2](P.inn[x[0]]):'-'),el('td',null,P.year?x[2](P.year[x[0]]):'-')]))});
  pc.appendChild(el('div','sb-tw',null,[el('table','sb-t',null,[el('thead',null,null,[el('tr',null,null,[el('th',null,''),hd('Out of season',P.out),hd('In season',P.inn),hd('Year to date',P.year)])]),pb])]));two.appendChild(pc);
  p.appendChild(two);
}
function sbMkt(p,d){var S=d.sources||[],top=Math.max.apply(null,S.map(function(x){return x.revenue}).concat([1])),tl=0,tq=0,ts=0,tr=0;
 var rows=S.map(function(x){tl+=x.leads;tq+=x.quotes;ts+=x.sold;tr+=x.revenue;return [x.source,sbNum(x.leads),sbNum(x.quotes),sbNum(x.sold),x.closeRate==null?'-':sbPct(x.closeRate),sbBar(x.revenue,top),x.sold?sbMoney(x.revenue/x.sold):'-']});
 var c=el('div','card',null,[el('h3',null,'Where the work came from, '+sbDay(d.settings.season_start)+' to today'),S.length?sbTable(['Lead source','New clients','Quotes','Sold','Close rate','Revenue sold','Average job'],rows,['All sources',sbNum(tl),sbNum(tq),sbNum(ts),tq?sbPct(ts/tq):'-',sbMoney(tr),ts?sbMoney(tr/ts):'-']):el('div','empty','No new clients this season yet.')]);p.appendChild(c);
 var B=(d.config||{}).budget||[],bt=0;var br=B.map(function(x){bt+=Number(x.amount)||0;return [x.channel,x.detail||'',{hi:1,v:sbMoney(x.amount)}]});
 var c2=el('div','card',null,[el('h3',null,'Marketing budget'),B.length?sbTable(['Channel','What','Budget'],br,['Total','',sbMoney(bt)]):el('div','empty','No budget set.')]);c2.style.marginTop='16px';
 if(tl&&bt){var f=el('div','sb-foot');var x1=el('span',null,'Budget per new client ');x1.appendChild(el('b',null,sbMoney(bt/tl)));f.appendChild(x1);if(ts){var x2=el('span',null,'Budget per job sold ');x2.appendChild(el('b',null,sbMoney(bt/ts)));f.appendChild(x2)}c2.appendChild(f)}p.appendChild(c2)}
function sbProd(p,d){var s=d.score,l=s.labor,m=s.margin,b=s.backlog,jt=d.jobTime||{};var g=el('div','grid g4');
 g.appendChild(sbK('Labor rate',l.tracked?sbPct(l.rate):'Not tracked',l.tracked?sbMoney(l.labor)+' labor on '+sbMoney(l.costed)+' of jobs with timesheets. Target '+l.target+'% or less.':'Fills in as crews log time in Jobber.',l.tracked?(l.ok?'Within target':'Over target'):null,l.ok?'g':'r'));
 g.appendChild(sbK('Margin',m.tracked?sbPct(m.pct):'Not tracked',m.tracked?sbMoney(m.labor)+' labor, '+sbMoney(m.materials)+' materials, '+sbMoney(m.expenses)+' expenses on '+sbMoney(m.revenue)+' of jobs.':'Needs finished jobs with costs.'));
 var kinds=[];if(jt.christmas&&jt.christmas.hours!=null)kinds.push('Christmas '+jt.christmas.hours.toFixed(1)+' ('+jt.christmas.jobs+' jobs)');if(jt.permanent&&jt.permanent.hours!=null)kinds.push('Permanent '+jt.permanent.hours.toFixed(1)+' ('+jt.permanent.jobs+' jobs)');
 g.appendChild(sbK('Install speed',jt.hours!=null?jt.hours.toFixed(1)+' hrs':'Not tracked',jt.hours!=null?'Typical hours per person on a job. '+kinds.join(', ')+'.':'Shows once finished jobs have timesheets.',jt.recentJobs?'Last 14 days '+jt.recentHours.toFixed(1)+' hrs':null));
 g.appendChild(sbK('Backlog',b.days.toFixed(1)+' days',sbMoney(b.dollars)+' of work still to finish, at '+sbMoney(b.capacity)+' a day.',b.message,b.ok?'g':'o'));p.appendChild(g);
 var W=d.weeks||[],top=Math.max.apply(null,W.map(function(x){return x.done}).concat([1]));
 var rows=W.map(function(x){return ['Week of '+sbDay(x.week),sbBar(x.done,top),sbNum(x.hours),sbMoney(x.labor),x.costed?sbPct(x.labor/x.costed):'-',sbNum(x.jobs),sbMoney(x.sold)]});
 var c=el('div','card',null,[el('h3',null,'Week by week this season'),sbTable(['Week','Work completed','Crew hours','Labor','Labor rate','Jobs sold','Revenue sold'],rows)]);c.style.marginTop='16px';p.appendChild(c)}
function sbGoals(p,d){var s=(d.config||{}).settings||{},P=(d.config||{}).people||[];function dt(x){return x?sbDay(x)+', '+String(x).slice(0,4):'-'}
 var rows=[['Season',dt(s.season_start)+' to '+dt(s.season_end)],['Sales counted from',dt(s.sales_start)],['Revenue goal',sbMoney(s.revenue_goal)],['Close rate goal',sbPct(s.close_rate_goal)],['Labor rate target',sbPct(s.labor_rate_target)+' or less'],['Crew capacity',sbMoney(s.daily_capacity)+' a day'],['Healthy backlog',s.backlog_low_days+' to '+s.backlog_high_days+' days'],['Reviews goal',s.review_goal_monthly+' a month'],['Labor rate for hours with no rate',sbMoney(s.labor_hourly_rate)+' an hour'],['Pay rates',s.labor_rates||'-'],['Left out of labor',s.labor_excluded||'-'],['Sales targets',s.sales_quotes_per_day+' quotes a day, '+sbMoney(s.sales_revenue_per_week)+' a week']];
 var c=el('div','card',null,[el('h3',null,'Goals and settings'),sbTable(['Setting','Value'],rows)]);p.appendChild(c);
 var pr=P.map(function(x){return [x.name,sbMoney(x.base_monthly)+' a month',x.commission_rate?sbPct(x.commission_rate):'-',x.start_date?dt(x.start_date):'-',x.end_date?dt(x.end_date):'-']});
 var c2=el('div','card',null,[el('h3',null,'Sales people'),sbTable(['Who','Base','Commission','Started','Finished'],pr)]);c2.style.marginTop='16px';p.appendChild(c2);
 var c3=el('div','card',null,[el('h3',null,'Lead source rules'),el('div','sb-note',s.lead_tag_rules||'-')]);c3.style.marginTop='16px';p.appendChild(c3);
 p.appendChild(el('div','sb-note','Read only for now. These were copied from the old scoreboard on Dec 7. Changing them from here comes next.'))}
function kpi(n,l,tone){return el('div','card kpi',null,[el('div','n',String(n)),el('div','l',l)])}
function who(r){return (r.name||'C').charAt(0).toUpperCase()}
function vOverview(p){
 var s=S.settings,pa=s.PAUSE_ALL==='true',c=S.conversations,q=S.queue;
 var tone=pa?'bd':(s.BOT_MODE==='live'?'ok':'wr');
 var head=pa?'Everything is paused':(s.BOT_MODE==='live'?'The bot is live':s.BOT_MODE==='test'?'The bot is in test mode':'The bot is off');
 var sub=pa?'No replies and no promo texts are going out.':(s.BOT_MODE==='test'?'It only talks to contacts tagged bot-test. Switch to Live in Settings when you are ready.':(s.SENDING_ENABLED==='true'&&Number(s.DAILY_CAP)>0?'Promo texts: up to '+s.DAILY_CAP+' a day, '+s.WINDOW_START+'am to '+(Number(s.WINDOW_END)-12)+'pm.':'Promo texts are not being sent. Turn them on in Settings.'));
 var b=el('div','banner '+tone,null,[el('div','t',head,[el('small',null,sub)])]);p.appendChild(b);
 if(!S.settingsReady){p.appendChild(el('div','banner wr','Dashboard switches need one setup step: run supabase/006_settings.sql in Supabase. Everything else works.'))}
 var g=el('div','grid g4');g.appendChild(kpi(S.today.textsSent,'Texts sent today'));g.appendChild(kpi(S.today.replies,'Customer replies today'));g.appendChild(kpi(c.quotes,'Quotes created'));g.appendChild(kpi(c.approved,'Quotes approved'));p.appendChild(g);
 var two=el('div','grid g2');two.style.marginTop='16px';
 var left=el('div','card',null,[el('h3',null,'Needs you')]);var right=el('div','card',null,[el('h3',null,'Live activity')]);
 two.appendChild(left);two.appendChild(right);p.appendChild(two);
 var pc=el('div','card');pc.style.marginTop='16px';p.appendChild(pc);
 var qc=el('div','card');qc.style.marginTop='16px';qc.appendChild(el('h3',null,'Promo queue ('+s.BATCH_CAMPAIGN+')'));
 var qg=el('div','grid g4');[['Waiting for approval',q.waiting],['Approved, to send',q.approved],['Sent',q.sent],['Held or failed',q.held+q.failed]].forEach(function(x){qg.appendChild(el('div','kpi',null,[el('div','n',String(x[1])),el('div','l',x[0])]))});qc.appendChild(qg);p.appendChild(qc);
 if(S.sources&&S.sources.length){var sc=el('div','card');sc.style.marginTop='16px';sc.appendChild(el('h3',null,'Where they came from'));var sx=el('div','sub','Each list the promo goes to, by the database it came from. Replied counts people who answered and did not opt out.');sx.style.whiteSpace='normal';sc.appendChild(sx);
  var cols=['var(--brand)','var(--vio)','var(--blue)','var(--warn)'];
  var tb=el('div','srct');var hr=el('div','srow sh');['List','Sent','To send','Held back','Replied','Opted out'].forEach(function(h){hr.appendChild(el('div',null,h))});tb.appendChild(hr);
  S.sources.forEach(function(x,i){var r=el('div','srow');var nm=el('div','snm',null,[el('i')]);nm.firstChild.style.background=cols[i%4];nm.appendChild(document.createTextNode(x.source));r.appendChild(nm);
   [x.sent,x.toSend,x.held,x.replied,x.optedOut].forEach(function(v,k){var c=el('div','snum',String(v));c.setAttribute('data-l',['Sent','To send','Held back','Replied','Opted out'][k]);if(k===4&&x.sent&&v/x.sent>0.04)c.className='snum bad';r.appendChild(c)});tb.appendChild(r)});
  sc.appendChild(tb);p.appendChild(sc)}
 api('/admin/dash/inbox'+accQ()).then(function(d){var need=d.rows.filter(function(r){return r.status==='handed_off'||r.waiting}).slice(0,6);
  if(!need.length)left.appendChild(el('div','empty','Nothing needs you right now.'));
  need.forEach(function(r){left.appendChild(rowFor(r,true))})});
 function feed(){api('/admin/dash/activity'+accQ()).then(function(d){right.querySelectorAll('.row').forEach(function(x){x.remove()});
  d.rows.slice(0,10).forEach(function(m){var r=el('div','row',null,[el('div','av',m.direction==='inbound'?'C':'B'),el('div','grow',null,[el('div','nm',m.direction==='inbound'?(m.contact_name||'Customer'):'Bot'),el('div','sub',m.body||'')]),el('div','sub',ago(m.created_at))]);right.appendChild(r)})})}
 function plan(){api('/admin/dash/plan').then(function(d){pc.textContent='';var t=d.totals,done=t.sent,all=t.sent+t.toSend+t.waiting+t.held;
  var sub=!d.sending?'Sending is switched off, so nothing more is scheduled.':(d.finishLabel?'On track to finish '+d.finishLabel+'.':'Nothing left to send.');
  if(d.deadlineLabel)sub+=' Price good through '+d.deadlineLabel.replace(/^[A-Za-z]+, /,'')+'.';
  var hd=el('div','plan-h',null,[el('div',null,null,[el('h3',null,'Send plan'),el('div','sub',sub)]),el('div','plan-big',String(done),[el('small',null,'of '+(t.sent+t.toSend)+' sent')])]);pc.appendChild(hd);
  if(d.late)pc.appendChild(el('div','banner wr','At this pace the last texts go out after the deadline. Raise the daily limit or move the deadline in Settings.'));
  var bar=el('div','pbar');[['s',t.sent],['a',t.toSend],['w',t.waiting],['h',t.held]].forEach(function(x){if(!x[1])return;var i=el('i',x[0]);i.style.width=(x[1]/Math.max(1,all)*100)+'%';bar.appendChild(i)});pc.appendChild(bar);
  var lg=el('div','pleg');[['Sent',t.sent,'var(--brand)'],['Scheduled',t.toSend,'var(--vio)'],['Waiting for approval',t.waiting,'var(--blue)'],['Held back',t.held,'var(--warn)']].forEach(function(x){var sp=el('span',null,x[0]+' ',[el('b',null,String(x[1]))]);sp.style.setProperty('--c',x[2]);lg.appendChild(sp)});pc.appendChild(lg);
  var g=el('div','pdays');d.days.forEach(function(y){var off=y.state==='off';var tag=y.state==='done'?'Done':y.state==='today'?'Today':off?'Day off':'Coming';
   var n=el('div','n',off?'0':String(y.state==='next'?y.planned:y.sent));if(y.state!=='next'&&!off)n.appendChild(el('small',null,' / '+y.planned));
   var m=el('div','m',null,[el('i')]);m.firstChild.style.width=(y.planned?Math.min(100,y.sent/y.planned*100):0)+'%';
   g.appendChild(el('div','pday '+y.state,null,[el('div','d',y.label,[el('em',null,tag)]),n,m]))});pc.appendChild(g)}).catch(function(){})}
 plan();feed();timer=setInterval(function(){if(view==='overview'){feed();plan()}},15000)}
function rowFor(r,toInbox){var tone=r.status==='handed_off'?'o':(r.stage==='Approved'?'g':(r.stage==='Quote sent'?'b':''));
 var row=el('div','row',null,[el('div','av',who(r)),el('div','grow',null,[el('div','nm',r.name,[]),el('div','sub',(r.lastFrom==='inbound'?'Customer: ':(r.failed?'Failed: ':r.pending?'Waiting to send: ':(r.lastBy?r.lastBy+': ':'Bot: ')))+r.last)]),
  el('div',null,null,[el('span','tag '+tone,r.status==='handed_off'?'With the team':r.stage),el('div','sub',(r.account==='lights'?'Lights · ':'Dunzo · ')+ago(r.lastAt))]) ]);
 if(r.waiting)row.insertBefore(el('span','dot'),row.firstChild);
 row.onclick=function(){openId=r.contactId;view='inbox';nav();$('title').textContent='Inbox';render()};return row}
function vInbox(p){
 var wrap=el('div');var chips=el('div','chips');
 [['all','All'],['team','With the team'],['waiting','Customer waiting'],['quote','Quote sent'],['active','Active'],['agent','Agent texts'],['closed','Closed'],['done','Job done'],['optout','Opted out']].forEach(function(f){var c=el('button','chip'+(filter===f[0]?' on':''),f[1]);c.onclick=function(){filter=f[0];render()};chips.appendChild(c)});
 var split=el('div','split');var list=el('div','card'),lst=el('div','list');list.appendChild(lst);var thread=el('div','card');split.appendChild(list);split.appendChild(thread);wrap.appendChild(chips);wrap.appendChild(split);p.appendChild(wrap);
 thread.appendChild(el('div','empty','Pick a conversation to read it.'));
 api('/admin/dash/inbox'+accQ()).then(function(d){var rows=d.rows.filter(function(r){if(filter==='optout')return r.optedOut;if(r.optedOut)return false;if(filter==='done')return !!r.jobDone;if(r.jobDone)return false;return filter==='all'||(filter==='team'&&r.status==='handed_off')||(filter==='waiting'&&r.waiting)||(filter==='quote'&&(r.stage==='Quote sent'||r.stage==='Approved'))||(filter==='active'&&r.status==='active')||(filter==='agent'&&r.status==='agent')||(filter==='closed'&&r.status==='closed')});
  if(!rows.length)lst.appendChild(el('div','empty','No conversations here yet.'));
  rows.forEach(function(r){var x=rowFor(r);x.onclick=function(){openId=r.contactId;openConv(thread)};lst.appendChild(x)});if(openId)openConv(thread)})}
function openConv(box){box.textContent='';box.appendChild(el('div','empty','Loading...'));
 api('/admin/dash/conversation?contactId='+encodeURIComponent(openId)).then(function(d){box.textContent='';var c=d.contact||{};
  var head=el('div','chead');var info=el('div','grow',null,[el('div','nm',c.name||'Customer'),el('div','sub',(c.phone||'')+(c.email?'  '+c.email:'')),
   el('div','facts',null,[el('span','tag g',d.stage),d.known.homeSize?el('span','tag',d.known.homeSize):null,d.known.address?el('span','tag',d.known.address):null,d.known.quoteNumber?el('span','tag b','Quote #'+d.known.quoteNumber):null,c.dnd?el('span','tag r','Opted out'):null].concat((c.tags||[]).slice(0,8).map(function(t){return el('span','tag',t)})))]);
  head.appendChild(info);var paused=(c.tags||[]).some(function(t){return t==='bot-paused'||t==='bot-needs-human'});
  var a1=el('button','btn sm',paused?'Resume bot':'Pause bot');a1.onclick=function(){api('/admin/dash/contact-action',{contactId:openId,action:paused?'resume':'pause'}).then(function(){toast(paused?'Bot resumed':'Bot paused for this customer');openConv(box)}).catch(function(e){toast(e.message)})};
  var a2=el('button','btn sm','Mark handled');a2.onclick=function(){api('/admin/dash/contact-action',{contactId:openId,action:'handled'}).then(function(){toast('Marked handled');render()}).catch(function(e){toast(e.message)})};
  head.appendChild(a1);if(d.status!=='none')head.appendChild(a2);box.appendChild(head);
  var th=el('div','thread');if(d.note)th.appendChild(el('div','banner wr',d.note));
  if(!d.messages.length)th.appendChild(el('div','empty','No messages yet.'));
  d.messages.forEach(function(m){var out=m.direction==='outbound';var cls='b '+(out?(m.label==='You'||m.label==='Team'?'hum':'out'):'in')+(m.kind==='call'||m.kind==='email'?' sys':'');var bb=el('div',cls,m.body||'');
   if(m.attachments&&m.attachments.length){var at=el('div','att');m.attachments.forEach(function(u){var a=el('a');a.href=u;a.target='_blank';a.rel='noopener noreferrer';if(/\.(jpe?g|png|gif|webp|heic)(\?|$)/i.test(u)){var im=el('img');im.src=u;im.alt='Photo';im.loading='lazy';a.appendChild(im)}else a.textContent='Attachment';at.appendChild(a)});bb.appendChild(at)}
   th.appendChild(bb);var when=m.at||m.sent_at||m.created_at;var mt=el('div','meta'+(out?' r':''),(m.label||(out?'Bot':'Customer'))+' · '+ago(when)+(m.status==='failed'?' · failed':'')+(m.status==='pending_approval'?' · NOT SENT, waiting for approval':'')+(m.status==='approved'||m.status==='sending'?' · approved, about to send':'')+(m.status==='queued_hours'?' · waiting for sending hours':''));mt.title=new Date(when).toLocaleString('en-US',{timeZone:'America/Los_Angeles'})+' Pacific';th.appendChild(mt)});
  if(d.background)th.appendChild(el('div','meta','Background the bot has: '+d.background.slice(0,400)));
  box.appendChild(th);setTimeout(function(){th.scrollTop=th.scrollHeight},30);
  var ta=el('textarea');ta.placeholder='Reply as the team (pauses the bot for this customer)';var send=el('button','btn pri','Send');
  send.onclick=function(){var v=ta.value.trim();if(!v)return;send.disabled=true;api('/admin/dash/send',{contactId:openId,message:v}).then(function(){toast('Sent');openConv(box)}).catch(function(e){toast(e.message);send.disabled=false})};
  box.appendChild(el('div','compose',null,[ta,send]))}).catch(function(e){box.textContent='';box.appendChild(el('div','empty',e.message))})}
var RKIND='cards',ROPEN=null;
function vReports(p){
 if(ROPEN)return reportEditor(p,ROPEN);
 var top=el('div','card');p.appendChild(top);top.appendChild(el('h3',null,RKIND==='cards'?'Card not showing? Find the job':RKIND==='lights'?'Lighting design preview':'Report from photos only'));
 top.appendChild(el('div','sub','Pick a job from CompanyCam and the photos to use. An agent looks at them and drafts the report. You read it, fix anything, and approve it before the customer can see it.'));
 /* Only report cards for now (owner, 2026-12-03). The lighting preview and the report from photos are still in the code, just not offered. */RKIND='cards';
 top.querySelector('.sub').style.whiteSpace='normal';if(RKIND==='cards')top.querySelector('.sub').textContent='Report cards are read by themselves a minute after the photo goes into CompanyCam. If one is missing, search for the job here and read it by hand.';
 var q=el('input');q.placeholder='Search jobs by name or address';q.style.cssText='width:100%;border:1px solid var(--line);border-radius:12px;padding:10px 12px;background:var(--bg);color:var(--ink);font:inherit';top.appendChild(q);
 var res=el('div');top.appendChild(res);var tmr=null;
 function projects(){res.textContent='';if(RKIND==='cards'&&!q.value.trim())return;res.appendChild(el('div','empty','Looking...'));api('/admin/dash/cc-projects?q='+encodeURIComponent(q.value.trim())).then(function(d){res.textContent='';
   if(!d.connected){res.appendChild(el('div','banner wr',null,[el('div','t','CompanyCam is not connected yet',[el('small',null,'Add the access token in Settings, under Connections.')])]));var g=el('button','btn','Open Settings');g.onclick=function(){go('settings')};res.appendChild(g);return}
   if(!d.projects.length)res.appendChild(el('div','empty','No jobs found.'));
   var plist=RKIND==='cards'&&!q.value.trim()?d.projects.slice(0,5):d.projects;if(plist.length<d.projects.length)res.appendChild(el('div','sub','The 5 newest jobs. Search to find any other job.'));
   plist.forEach(function(x){var r=el('div','row',null,[el('div','av','P'),el('div','grow',null,[el('div','nm',x.name||'Untitled job'),el('div','sub',(x.address||'No address')+' \u00b7 '+x.photos+' photos')]),el('div','sub',x.last?ago(x.last):'')]);r.onclick=function(){if(RKIND==='cards')cardsFor(x);else photos(x)};res.appendChild(r)})}).catch(function(e){res.textContent='';res.appendChild(el('div','empty',e.message))})}
 function cardsFor(x){res.textContent='';var bk=el('button','btn sm','Back to jobs');bk.onclick=projects;res.appendChild(bk);res.appendChild(el('h3',null,x.name));res.appendChild(el('div','sub',(x.address||'')+' \u00b7 '+x.photos+' photos'));
  var rd=el('button','btn pri','Read the report cards');rd.style.marginTop='12px';res.appendChild(rd);var list=el('div');res.appendChild(list);
  function show(cards){list.textContent='';if(!cards.length){list.appendChild(el('div','empty','No report cards read for this job yet.'));return}cards.forEach(function(rc){list.appendChild(cardEl(rc))})}
  api('/admin/dash/cards?project='+encodeURIComponent(x.id)).then(function(d){show(d.cards)}).catch(function(e){list.appendChild(el('div','empty',e.message))});
  rd.onclick=function(){rd.disabled=true;rd.textContent='Reading the newest 20 photos, this takes about a minute...';api('/admin/dash/cards-read',{projectId:x.id}).then(function(d){rd.disabled=false;rd.textContent='Read them again';toast(d.cards.length?d.cards.length+' report card'+(d.cards.length>1?'s':'')+' on this job':'No report cards found in the newest '+d.looked+' photos');show(d.cards)}).catch(function(e){rd.disabled=false;rd.textContent='Read the report cards';toast(e.message)})}}
 function photos(x){res.textContent='';var bk=el('button','btn sm','Back to jobs');bk.onclick=projects;res.appendChild(bk);res.appendChild(el('h3',null,x.name));res.appendChild(el('div','sub','Tap the photos to use. '+(RKIND==='lights'?'Pick up to 6 that show the front of the house clearly.':'Pick up to 14 that show the gutters and downspouts.')));
  var max=RKIND==='lights'?6:14,sel={};var grid=el('div','pgrid');res.appendChild(grid);var go1=el('button','btn pri','Write the report');go1.style.marginTop='14px';go1.disabled=true;
  function count(){var n=Object.keys(sel).length;go1.disabled=!n;go1.textContent=n?'Write the report from '+n+' photo'+(n>1?'s':''):'Pick some photos'}
  api('/admin/dash/cc-photos?project='+encodeURIComponent(x.id)).then(function(d){if(!d.photos.length)grid.appendChild(el('div','empty','This job has no photos yet.'));d.photos.forEach(function(ph){var t=el('div','pth');var im=el('img');im.src=ph.thumb;im.loading='lazy';t.appendChild(im);t.title=ph.note||'';t.onclick=function(){if(sel[ph.id]){delete sel[ph.id];t.classList.remove('on')}else{if(Object.keys(sel).length>=max)return toast('That is the most photos for one report');sel[ph.id]=1;t.classList.add('on')}count()};grid.appendChild(t)});count()}).catch(function(e){grid.appendChild(el('div','empty',e.message))});
  go1.onclick=function(){go1.disabled=true;go1.textContent='Looking at the photos, this takes about a minute...';api('/admin/dash/report-create',{kind:RKIND,projectId:x.id,photoIds:Object.keys(sel)}).then(function(r){ROPEN=r.report.id;render()}).catch(function(e){toast(e.message);count()})};res.appendChild(go1)}
 q.oninput=function(){clearTimeout(tmr);tmr=setTimeout(projects,400)};projects();
 if(RKIND==='cards'){var cc=el('div','card');cc.style.marginBottom='16px';cc.appendChild(el('h3',null,'Report cards by day'));p.insertBefore(cc,top);api('/admin/dash/cards').then(function(d){if(!d.cards.length&&!(d.waiting||[]).length)cc.appendChild(el('div','empty','No report cards read yet.'));cardDays(cc,d.cards,d.noCards||[],d.waiting||[])}).catch(function(e){cc.appendChild(el('div','empty',e.message))});var lc=el('div','card');lc.style.marginBottom='16px';lc.appendChild(el('h3',null,'What sent quotes are teaching us'));p.insertBefore(lc,top);api('/admin/dash/card-learn').then(function(d){learnBox(lc,d)}).catch(function(e){lc.appendChild(el('div','empty',e.message))});return}
 var rc=el('div','card');rc.style.marginTop='16px';rc.appendChild(el('h3',null,'Reports'));p.appendChild(rc);
 api('/admin/dash/reports').then(function(d){if(!d.reports.length)rc.appendChild(el('div','empty','No reports yet.'));d.reports.forEach(function(r){var tone=r.status==='sent'?'g':r.status==='approved'?'b':'o';var row=el('div','row',null,[el('div','av',r.kind==='lights'?'L':'G'),el('div','grow',null,[el('div','nm',r.project_name||'Untitled job'),el('div','sub',(r.kind==='lights'?'Lighting design preview':'Gutter Health Report')+(r.address?' \u00b7 '+r.address:''))]),el('div',null,null,[el('span','tag '+tone,r.status==='sent'?'Sent':r.status==='approved'?'Approved':'Draft'),el('div','sub',ago(r.created_at))])]);row.onclick=function(){ROPEN=r.id;render()};rc.appendChild(row)})}).catch(function(e){rc.appendChild(el('div','empty',e.message))})}
var CAREAS=[['gutters','Gutters'],['downspouts','Downspouts'],['roofCleaning','Roof Cleaning'],['woodFascia','Wood Fascia'],['solarPanels','Solar Panels'],['pressureWashing','Pressure Washing']];
var GWORD={A:'Great',B:'Good',C:'Okay',D:'Poor',F:'Fix now',NA:'Does not apply'};
function cdate(d){if(!d)return 'No date';try{return new Date(d+'T12:00:00').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',year:'numeric'})}catch(e){return d}}
function stepsEl(rc){var pr=rc.priced||{needs:[1]};var ph=(rc.job_photos||[]).some(function(x){return x.chosen});
 var st=[['Read',true],['Checked',rc.status==='checked'],['Photos',ph],['Priced',!(pr.needs||[]).length],['Link approved',!!rc.shared],['Draft quote',!!rc.quote]];
 var nx=st.findIndex(function(x){return !x[1]});var bar=el('div','csteps');st.forEach(function(x,i){bar.appendChild(el('span','cst'+(x[1]?' done':i===nx?' next':''),(x[1]?'\u2714 ':(i+1)+'. ')+x[0]))});return bar}
function cardDay(rc){var t=rc.created_at?new Date(rc.created_at):null;if(t&&!isNaN(t))return t.toLocaleDateString('en-CA',{timeZone:'America/Los_Angeles'});return (rc.card||{}).date||''}
function cardRow(rc){var c=rc.card||{};var recs=(c.recommendations||[]).map(function(r){return r.area}).join(', ');var fix=((rc.priced||{}).needs||[]).length&&(rc.quote||(c.recommendations||[]).length);
 var tags=rc.earlier?backTags(rc.earlier):[statusTag(rc),rc.quote?quoteTag(rc.quote):null,reportTag(rc)];
 var row=el('div','row',null,[el('div','av',(rc.project_name||'?').trim().charAt(0).toUpperCase()),el('div','grow',null,[el('div','nm',rc.project_name||'Untitled job'),el('div','sub',vTime(rc.visitAt)+(rc.address||'No address')+(c.fromNotes?' · made from photos':'')+(recs?' · '+recs:' · nothing recommended'))]),el('div','ctags',null,tags)]);
 var open=el('div');open.hidden=true;var made=false;row.onclick=function(){if(!made){made=true;open.appendChild(cardEl(rc,true))}open.hidden=!open.hidden;row.classList.toggle('on',!open.hidden)};var w=el('div');w.appendChild(row);w.appendChild(open);return w}
function learnBox(box,d){var q=d.quotes||[];var read=q.filter(function(x){return x.changes});var sold=q.filter(function(x){return x.status==='approved'||x.status==='converted'}).length;var wait=q.filter(function(x){return x.status==='awaiting_response'||x.status==='changes_requested'}).length;var dr=q.filter(function(x){return x.status==='draft'}).length;
 var intro=el('div','sub','The app reads each quote back from Jobber after it is sent, and notes what was changed from its draft and what the customer bought. '+read.length+' sent so far: '+sold+' sold, '+wait+' waiting on the customer. '+dr+' still a draft.');intro.style.whiteSpace='normal';intro.style.marginBottom='8px';box.appendChild(intro);
 if(!read.length){box.appendChild(el('div','empty','Nothing to show until a quote made from a report card has been sent.'));return}
 function pl(n,w){return n+' '+w+(n===1?'':'s')}
 (d.lines||[]).forEach(function(l){var bits=['On '+pl(l.sent,'sent quote')];
  if(l.prices.length)bits.push('Price changed: '+l.prices.map(function(x){return money(x.from)+' to '+money(x.to)}).join(', '));
  if(l.added.length)bits.push('Added by hand '+pl(l.added.length,'time')+' ('+l.added.map(money).join(', ')+')');
  if(l.removed)bits.push('Taken off '+pl(l.removed,'time'));
  if(l.ticked)bits.push('Ticked as recommended '+pl(l.ticked,'time'));
  bits.push(l.bought?'Bought '+pl(l.bought,'time')+(l.boughtWhenTicked?' ('+l.boughtWhenTicked+' when ticked)':''):'Not bought yet');
  var tag=l.prices.length||l.added.length||l.removed?el('span','tag o','Edited by hand'):l.bought?el('span','tag g','Selling'):null;
  var nm=el('div',null,l.line);nm.style.fontWeight='700';var r=el('div','row',null,[el('div','grow',null,[nm,el('div','sub',bits.join('. ')+'.')]),tag]);r.style.cursor='default';box.appendChild(r)})}
function backTags(e){var t=[el('span','tag b','Visit back'),el('span','tag','From the report card of '+e.day)];if(e.quoteNumber){if(e.jobberWebUri){var a=el('a','tag g qlink','Quote #'+e.quoteNumber+' \u2197');a.href=e.jobberWebUri;a.target='_blank';a.rel='noopener';a.title='Open the quote from that report card in Jobber';a.onclick=function(ev){ev.stopPropagation()};t.push(a)}else t.push(el('span','tag g','Quote #'+e.quoteNumber))}return t}
function noCardRow(j){var row=el('div','row',null,[el('div','av',(j.name||'?').trim().charAt(0).toUpperCase()),el('div','grow',null,[el('div','nm',j.name||'Untitled job'),el('div','sub',vTime(j.visitAt)+(j.address||'No address')+' · '+j.photos+' job photo'+(j.photos===1?'':'s')+(j.earlier?', back for work from an earlier report card':j.offSchedule?', not on the Jobber schedule for the day':', card not photographed'))]),el('div','ctags',null,j.earlier?backTags(j.earlier):[j.offJobber?el('span','tag r','Taken off Jobber'):null,j.offSchedule&&!j.offJobber?el('span','tag','Photos only, not a scheduled job'):j.inspection?el('span','tag r','Paid inspection, no report'):el('span','tag r','No report card')])]);row.style.cursor='default';return row}
function quoteTag(q){var txt='Quote #'+q.quoteNumber+(q.total!=null?' · $'+Number(q.total).toLocaleString('en-US'):'');if(!q.jobberWebUri)return el('span','tag g',txt);var a=el('a','tag g qlink',txt+' ↗');a.href=q.jobberWebUri;a.target='_blank';a.rel='noopener';a.title='Open this quote in Jobber';a.onclick=function(e){e.stopPropagation()};return a}
function reportTag(rc){if(!rc.reportLink)return null;var a=el('a','tag b qlink','Report ↗');a.href=rc.reportLink;a.target='_blank';a.rel='noopener';a.title='Open the report the customer sees';a.onclick=function(e){e.stopPropagation()};return a}
function waitRow(v){return el('div','row',null,[el('div','av',(v.client||'?').trim().charAt(0).toUpperCase()),el('div','grow',null,[el('div','nm',v.client||'Scheduled job'),el('div','sub',vTime(v.at)+(v.street||'No address')+(v.removed?' · was on today’s schedule, since taken off Jobber':' · nothing from the crew yet'))]),el('div','ctags',null,[v.removed?el('span','tag r','Taken off Jobber'):null,el('span','tag','No photos yet')])])}
function vAt(x){return x.waiting?x.waiting.at:x.nocard?x.nocard.visitAt:x.visitAt}
function vTime(ms){if(!ms)return '';return new Date(ms).toLocaleTimeString('en-US',{timeZone:'America/Los_Angeles',hour:'numeric',minute:'2-digit'})+' · '}
// One tag says where the report is: sent, held, not sent and why, or waiting. The quote and the report are links beside it (owner, 2026-12-12: fewer tags).
function statusTag(rc){if(rc.offJobber)return el('span','tag r','Taken off Jobber');var c=rc.card||{};var x=rc.sent;var pd=function(d){return new Date(d).toLocaleDateString('en-CA',{timeZone:'America/Los_Angeles'})};
 if(x&&x.how){var ok=x.how.filter(function(h){return h.indexOf('not sent')<0}).map(function(h){return h.split(':')[0]});var e;
  if(ok.length){var d=new Date(x.at);var when=pd(x.at)===pd(Date.now())?d.toLocaleTimeString('en-US',{timeZone:'America/Los_Angeles',hour:'numeric',minute:'2-digit'}):d.toLocaleDateString('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric'});e=el('span','tag g','Sent '+when)}
  else{var why=x.how.join(' ');e=/held/i.test(why)?el('span','tag','Held, not sent'):/approved/i.test(why)?el('span','tag','Not needed, quote approved'):el('span','tag r','Could not be sent')}
  e.title=x.how.join(' | ');return e}
 if(rc.shared)return el('span','tag','Link ready, no send recorded');
 if(c.fromNotes)return Date.parse(rc.created_at||'')<Date.parse('2026-12-08T08:00:00Z')?el('span','tag','Not sent, from before auto send'):el('span','tag o','Sends 1 hour after the job closes');
 return el('span','tag o','Not sent yet')}
function cardDays(box,cards,noCards,waiting){var by={};cards.forEach(function(rc){var k=cardDay(rc);if(!k)return;(by[k]=by[k]||[]).push(rc)});(noCards||[]).forEach(function(j){var k=new Date(j.at).toLocaleDateString('en-CA',{timeZone:'America/Los_Angeles'});(by[k]=by[k]||[]).push({nocard:j})});
 var today=new Date().toLocaleDateString('en-CA',{timeZone:'America/Los_Angeles'});(waiting||[]).forEach(function(v){(by[today]=by[today]||[]).push({waiting:v})});var keys=Object.keys(by).sort();var sel=today;
 var ym=sel.slice(0,7);var lay=el('div','ccal');var side=el('div','ccside');var main=el('div','ccmain');lay.appendChild(side);lay.appendChild(main);box.appendChild(lay);
 function pad(n){return n<10?'0'+n:''+n}
 function shift(n){var y=+ym.slice(0,4),m=+ym.slice(5,7)-1+n;var d=new Date(Date.UTC(y,m,1));ym=d.getUTCFullYear()+'-'+pad(d.getUTCMonth()+1);cal()}
 function cal(){side.textContent='';var y=+ym.slice(0,4),m=+ym.slice(5,7)-1;var pv=el('button','btn sm','‹'),nx=el('button','btn sm','›');pv.onclick=function(){shift(-1)};nx.onclick=function(){shift(1)};
  side.appendChild(el('div','cchd',null,[pv,el('div','grow',new Date(Date.UTC(y,m,15)).toLocaleDateString('en-US',{timeZone:'UTC',month:'long',year:'numeric'})),nx]));
  var g=el('div','ccgrid');['S','M','T','W','T','F','S'].forEach(function(x){g.appendChild(el('div','ccw',x))});
  var first=new Date(Date.UTC(y,m,1)).getUTCDay(),n=new Date(Date.UTC(y,m+1,0)).getUTCDate();for(var i=0;i<first;i++)g.appendChild(el('div'));
  for(var d=1;d<=n;d++){(function(d){var k=ym+'-'+pad(d);var has=(by[k]||[]).length;var b=el('button','ccd'+(has?' has':'')+(k===sel?' on':'')+(k===today?' today':''),null,[el('span',null,''+d)]);b.onclick=function(){sel=k;cal();list()};g.appendChild(b)})(d)}
  side.appendChild(g);var td=el('button','btn sm','Today');td.style.marginTop='10px';td.onclick=function(){sel=today;ym=today.slice(0,7);cal();list()};side.appendChild(td)}
 function list(){main.textContent='';var l=by[sel]||[];if(sel===today&&l.some(function(x){return vAt(x)!=null})){l=l.slice().sort(function(a,b){var x=vAt(a),y=vAt(b);return (x==null?Infinity:x)-(y==null?Infinity:y)})}var dt=new Date(sel+'T12:00:00Z');main.appendChild(el('div','cday',null,[el('span','grow',dt.toLocaleDateString('en-US',{timeZone:'UTC',weekday:'long',month:'long',day:'numeric'})+(sel===today?' (today)':'')),el('span','sub',l.length+' customer'+(l.length===1?'':'s'))]));
  if(!l.length){main.appendChild(el('div','empty',sel===today?'No report cards yet today. They show here as the crew sends them in.':'No report cards came in on this day.'));return}l.forEach(function(rc){main.appendChild(rc.waiting?waitRow(rc.waiting):rc.nocard?noCardRow(rc.nocard):cardRow(rc))})}
 cal();list()}
function cardEl(rc,withJob){var c=rc.card||{},w=el('div','rcard');if(c.fromNotes&&!rc.shared){var hb=el('div','sub','No paper card was photographed, so this was made from the crew\u2019s photos and notes. The draft quote goes to Jobber. The customer gets this report by itself one hour after the job is closed, unless the paper card comes in first. Press the button to send it now.');hb.style.cssText='white-space:normal;margin-bottom:8px';var ok=el('button','btn sm','Send this report to the customer');ok.style.marginBottom='12px';ok.onclick=function(){ok.disabled=true;api('/admin/dash/card-notes-approve',{id:rc.id}).then(function(r){toast(r.said)}).catch(function(e){ok.disabled=false;toast(e.message)})};w.appendChild(hb);w.appendChild(ok)}
 var meta=[c.tech?'Tech '+c.tech:'',c.bucketsRemoved!=null?c.bucketsRemoved+' bucket'+(c.bucketsRemoved===1?'':'s')+' removed':'',c.nextVisit?'Next visit '+c.nextVisit:''].filter(Boolean).join(' \u00b7 ');
 var st=el('span','tag '+(rc.status==='checked'?'g':'o'),rc.status==='checked'?'Checked':'Needs checking');
 w.appendChild(stepsEl(rc));
 w.appendChild(el('div','rch',null,[el('div','grow',null,[el('div','nm',cdate(c.date)+(withJob&&rc.project_name?' \u00b7 '+rc.project_name:'')),el('div','sub',meta||'')]),st]));
 var ph=el('div','rphs');[['Front',rc.front],['Back',rc.back]].forEach(function(x){if(!x[1])return;var a=el('a','rph');a.href=x[1].full;a.target='_blank';a.rel='noopener';var im=el('img');im.src=x[1].thumb;im.loading='lazy';a.appendChild(im);a.appendChild(el('span',null,x[0]));ph.appendChild(a)});w.appendChild(ph);
 if((c.servicedToday||[]).length){var dn=el('div','rsec');dn.appendChild(el('b',null,'Done on the day'));var ch=el('div','chips');c.servicedToday.forEach(function(x){ch.appendChild(el('span','tag',x))});if(c.other)ch.appendChild(el('span','tag','Other: '+c.other));dn.appendChild(ch);w.appendChild(dn)}
 var gs=el('div','rsec');gs.appendChild(el('b',null,'Grades'));var gg=el('div','rgr');CAREAS.forEach(function(a){var g=(c.grades||{})[a[0]];var d=el('div','rg');d.appendChild(el('div','gl g'+(g||'X'),g==='NA'?'N/A':(g||'?')));d.appendChild(el('div','ga',a[1]));d.appendChild(el('div','gw',g?GWORD[g]:'Not marked'));gg.appendChild(d)});gs.appendChild(gg);w.appendChild(gs);
 var rs=el('div','rsec');rs.appendChild(el('b',null,'What we recommend'));if(!(c.recommendations||[]).length)rs.appendChild(el('div','sub','Nothing ticked on the back.'));
 (c.recommendations||[]).forEach(function(r){var q=[r.feet!=null?r.feet+' ft':'',r.count!=null?r.count+' of them':''].filter(Boolean).join(', ');var row=el('div','rrec',null,[el('div','ra',r.area),el('div','grow',null,[el('div','chips',null,(r.actions||[]).map(function(x){return el('span','tag b',x)}).concat(q?[el('span','tag',q)]:[])),r.why?el('div','rw','\u201c'+r.why+'\u201d'):el('div')])]);rs.appendChild(row)});w.appendChild(rs);
 if((rc.flags||[]).length){var fl=el('div','rflags');fl.appendChild(el('b',null,'Check these before it is used'));var ul=el('ul');rc.flags.forEach(function(f){ul.appendChild(el('li',null,f))});fl.appendChild(ul);w.appendChild(fl)}
 w.appendChild(photoEl(rc,function(nc){w.replaceWith(cardEl(nc,withJob))}));
 if(rc.priced)w.appendChild(priceEl(rc,function(nc){w.replaceWith(cardEl(nc,withJob))}));
 var bt=el('button','btn sm'+(rc.status==='checked'?'':' pri'),rc.status==='checked'?'Mark as needs checking':'Mark as checked');bt.onclick=function(){bt.disabled=true;api('/admin/dash/card-save',{id:rc.id,status:rc.status==='checked'?'draft':'checked'}).then(function(d){w.replaceWith(cardEl(d.card,withJob))}).catch(function(e){bt.disabled=false;toast(e.message)})};
 var pv=el('button','btn sm','Preview what the customer sees');var fr=el('iframe','rprev');fr.setAttribute('sandbox','allow-popups');fr.style.cssText='display:none;width:100%;height:900px;border:1px solid var(--line);border-radius:16px;margin-top:12px;background:#fff';
 pv.onclick=function(){if(fr.style.display==='block'){fr.style.display='none';pv.textContent='Preview what the customer sees';return}pv.disabled=true;api('/admin/dash/card-report',{id:rc.id}).then(function(d){fr.srcdoc=d.html;fr.style.display='block';pv.disabled=false;pv.textContent='Hide the preview';fr.scrollIntoView({behavior:'smooth'})}).catch(function(e){pv.disabled=false;toast(e.message)})};
 var ac=el('div','set',null,[el('div','grow'),pv,document.createTextNode(' '),bt]);w.appendChild(ac);w.appendChild(fr);
 w.appendChild(sendEl(rc,function(nc){w.replaceWith(cardEl(nc,withJob))}));return w}
function sendEl(rc,redraw){var box=el('div','rprice');box.appendChild(el('b','rpt','For the customer'));
 if(rc.status!=='checked'){box.appendChild(el('div','sub','Mark the card as checked first. Then you can approve the customer link and make the draft quote.'));return box}
 var link=rc.share_id?'https://report.dunzogutters.com/c/'+rc.share_id:'';
 var r1=el('div','rpg');r1.appendChild(el('div','rpgh',null,[el('div','grow','Customer report card link'),el('span','tag '+(rc.shared?'g':'o'),rc.shared?'Live':'Not approved')]));
 r1.appendChild(el('div','sub',rc.shared?'Anyone with this link can see the report card. Nothing has been sent to the customer.':'The link only works once you approve it. Approving does not send anything.'));
 if(rc.shared&&link){var li=el('input');li.className='w';li.readOnly=true;li.value=link;li.style.marginTop='8px';r1.appendChild(li);var cp=el('button','btn sm','Copy link');cp.onclick=function(){try{navigator.clipboard.writeText(link);toast('Copied')}catch(e){li.select();toast('Select and copy it')}};var op=el('a','btn sm','Open');op.href=link;op.target='_blank';r1.appendChild(el('div','set',null,[cp,document.createTextNode(' '),op]))}
 var sh=el('button','btn sm'+(rc.shared?'':' pri'),rc.shared?'Turn the link off':'Approve the customer link');sh.style.marginTop='8px';sh.onclick=function(){if(!rc.shared&&!confirm('Approve this report card? Anyone with the link will be able to see it. Nothing is sent.'))return;sh.disabled=true;api('/admin/dash/card-share',{id:rc.id,on:!rc.shared}).then(function(){rc.shared=!rc.shared;rc.share_id=rc.share_id||'x';api('/admin/dash/cards?project='+encodeURIComponent(rc.project_id)).then(function(d){var n=d.cards.filter(function(c){return c.id===rc.id})[0];if(n)redraw(n)})}).catch(function(e){sh.disabled=false;toast(e.message)})};r1.appendChild(sh);if(rc.shared){var tx=el('button','btn sm','Text it to the customer');tx.style.cssText='margin:8px 0 0 8px';tx.onclick=function(){tx.disabled=true;api('/admin/dash/card-send',{id:rc.id,dryRun:true}).then(function(d){if(!confirm('Text this to the customer at '+d.to+'?\n\n'+d.text)){tx.disabled=false;return}return api('/admin/dash/card-send',{id:rc.id}).then(function(){toast('Sent to '+d.to);tx.textContent='Sent'})}).catch(function(e){tx.disabled=false;toast(e.message)})};r1.appendChild(tx)}box.appendChild(r1);
 var r2=el('div','rpg');box.appendChild(r2);r2.appendChild(el('div','rpgh',null,[el('div','grow','Draft quote in Jobber'),el('span','tag '+(rc.quote?'g':'o'),rc.quote?'Draft #'+rc.quote.quoteNumber:'Not made')]));
 if(rc.quote){r2.appendChild(el('div','sub','Made as a draft. It is not sent: open it in Jobber to check it and send it when you are ready.'));var oj=el('a','btn sm','Open in Jobber');oj.href=rc.quote.jobberWebUri;oj.target='_blank';r2.appendChild(oj);return box}
 var out=el('div');r2.appendChild(out);var chk=el('button','btn sm pri','Check the draft quote');chk.style.marginTop='8px';r2.appendChild(chk);
 chk.onclick=function(){chk.disabled=true;chk.textContent='Checking Jobber...';api('/admin/dash/card-quote',{id:rc.id}).then(function(d){chk.remove();var pl=d.plan;out.textContent='';
  out.appendChild(el('div','sub','Customer: '+(pl.client?pl.client.name:'not found')+(pl.property?' \u00b7 '+pl.property.street:'')+' \u00b7 '+pl.photos+' photo'+(pl.photos===1?'':'s')+' in the team note'));
  pl.lines.forEach(function(l){out.appendChild(el('div','rpl',null,[el('div','grow',null,[el('div',null,(l.quantity>1?l.quantity+' x ':'')+l.name+' \u00b7 optional, not ticked'),el('div','sub',l.description)]),el('div','rpamt',money(l.unitPrice*l.quantity))]))});
  out.appendChild(el('div','rptot',null,[el('div','grow','If they pick everything'),el('div',null,money(pl.total))]));
  if(pl.notIncluded.length){var ni=el('div','rpmgr');ni.appendChild(el('b',null,'Not in the quote'));var u0=el('ul');pl.notIncluded.forEach(function(x){u0.appendChild(el('li',null,x))});ni.appendChild(u0);out.appendChild(ni)}
  if(!pl.ok){var pb=el('div','rpmgr');pb.appendChild(el('b',null,'Cannot make it yet'));var u1=el('ul');pl.problems.forEach(function(x){u1.appendChild(el('li',null,x))});pb.appendChild(u1);out.appendChild(pb);return}
  var mk=el('button','btn sm pri','Make the draft quote in Jobber');mk.style.marginTop='10px';mk.onclick=function(){if(!confirm('Make this as a DRAFT quote in Jobber? It is not sent to the customer.'))return;mk.disabled=true;mk.textContent='Making it...';api('/admin/dash/card-quote',{id:rc.id,create:true}).then(function(x){toast('Draft quote #'+x.quote.quoteNumber+' made, not sent');rc.quote=x.quote;redraw(rc)}).catch(function(e){mk.disabled=false;mk.textContent='Make the draft quote in Jobber';toast(e.message)})};out.appendChild(mk)}).catch(function(e){chk.disabled=false;chk.textContent='Check the draft quote';toast(e.message)})};
 return box}
var KINDW={problem:'Problem',before:'Before',after:'After',work:'Work',other:'Other'};
function photoEl(rc,redraw){var box=el('div','rprice'),ph=rc.job_photos||[];box.appendChild(el('b','rpt','Photos for the customer'));
 box.appendChild(el('div','sub',ph.length?'Green ones go in the report, under the part of the home they show. Tap a photo to add or take it out. Change the part if it is wrong.':'An agent looks at the CompanyCam photos from this visit and picks the clearest shot of each problem, plus before and after shots.'));
 var go1=el('button','btn sm'+(ph.length?'':' pri'),ph.length?'Pick again from CompanyCam':'Pick photos from CompanyCam');go1.style.marginTop='10px';
 go1.onclick=function(){if(ph.length&&!confirm('Pick again? Your changes to the photos on this card will be replaced.'))return;go1.disabled=true;go1.textContent='Looking at the photos, about a minute...';api('/admin/dash/card-photos',{id:rc.id}).then(function(d){redraw(d.card)}).catch(function(e){go1.disabled=false;go1.textContent='Pick photos from CompanyCam';toast(e.message)})};box.appendChild(go1);
 if(!ph.length)return box;
 var sorted=ph.slice().sort(function(a,b){return (b.chosen?1:0)-(a.chosen?1:0)});var grid=el('div','jgrid');
 function change(x,ch){api('/admin/dash/card-photos-save',{id:rc.id,changes:[Object.assign({id:x.id},ch)]}).then(function(d){redraw(d.card)}).catch(function(e){toast(e.message)})}
 sorted.forEach(function(x){var t=el('div','jph'+(x.chosen?' on':''));var im=el('img');im.src=x.thumb;im.loading='lazy';im.title=x.caption||'';im.onclick=function(){change(x,{chosen:!x.chosen})};t.appendChild(im);
  t.appendChild(el('div','jk',(x.chosen?'\u2714 In the report \u00b7 ':'')+(KINDW[x.kind]||x.kind)));
  var sel=el('select');[['none','Not a part of the home']].concat(CAREAS).forEach(function(a){var o=el('option',null,a[1]);o.value=a[0];if(a[0]===x.area)o.selected=true;sel.appendChild(o)});sel.onchange=function(){change(x,{area:sel.value})};t.appendChild(sel);
  if(x.caption)t.appendChild(el('div','jc',x.caption));if(x.notice)t.appendChild(el('div','jn','For the team: '+x.notice));grid.appendChild(t)});
 var nts=ph.filter(function(x){return x.notice});if(nts.length){var nb=el('div','rpmgr');nb.appendChild(el('b',null,'The photos show something else (not in the report)'));var ul=el('ul');nts.forEach(function(x){ul.appendChild(el('li',null,x.notice))});nb.appendChild(ul);box.appendChild(nb)}
 box.appendChild(grid);return box}
function money(n){return '$'+Number(n).toLocaleString('en-US',{minimumFractionDigits:Number(n)%1?2:0,maximumFractionDigits:2})}
function priceEl(rc,redraw){var f=rc.quote_facts||{},pr=rc.priced,box=el('div','rprice');box.appendChild(el('b','rpt','Price it'));
 box.appendChild(el('div','sub','From the Dunzo price book. Fill in what the card does not say and the price updates. Nothing goes to the customer from here.'));
 var form=el('div','rpf');function inp(label,key,type,opts){var w=el('label','rpi');w.appendChild(el('span',null,label));var i;
  if(type==='select'){i=el('select');opts.forEach(function(o){var op=el('option',null,o[1]);op.value=o[0];if(String(f[key]==null?'':f[key])===o[0])op.selected=true;i.appendChild(op)})}
  else if(type==='check'){i=el('input');i.type='checkbox';i.checked=f[key]===true}
  else{i=el('input');i.type='number';i.min='0';i.value=f[key]==null?'':f[key];i.placeholder='not set'}
  i.onchange=function(){f[key]=type==='check'?i.checked:type==='select'?(i.value===''?null:(key==='stories'?Number(i.value):i.value)):(i.value===''?null:Number(i.value));save()};w.appendChild(i);form.appendChild(w)}
 inp('Stories','stories','select',[['','Not set'],['1','1 story'],['2','2 story']]);inp('Home sq ft','homeSqft','num');inp('Roof sq ft','roofSqft','num');
 inp('Roof walkable','walkable','select',[['','From stories'],['yes','Yes'],['no','No']]);inp('Extra travel hours each way','extraTravelHours','num');inp('Complex access, add 30%','complexAccess','check');inp('Maintenance plan, 10% off','recurring','check');
 box.appendChild(form);
 function save(){api('/admin/dash/card-price',{id:rc.id,facts:f}).then(function(d){redraw(d.card)}).catch(function(e){toast(e.message)})}
 pr.groups.forEach(function(g){var gb=el('div','rpg');gb.appendChild(el('div','rpgh',null,[el('div','grow',g.group,g.later?[el('span','tag o','Card says later')]:[]),el('div','rpamt',money(g.subtotal))]));
  g.lines.forEach(function(l){gb.appendChild(el('div','rpl',null,[el('div','grow',l.item),el('div','sub',l.unit?(l.qty+' '+l.unit+' \u00d7 '+money(l.rate)):''),el('div','rpamt',money(l.amount))]))});
  if(g.minimumApplied)gb.appendChild(el('div','sub',g.minimumApplied));box.appendChild(gb)});
 box.appendChild(el('div','rptot',null,[el('div','grow','Total if they pick everything'),el('div',null,money(pr.total))]));
 function list(cls,title,items){if(!items.length)return;var d=el('div',cls);d.appendChild(el('b',null,title));var ul=el('ul');items.forEach(function(x){ul.appendChild(el('li',null,x))});d.appendChild(ul);box.appendChild(d)}
 list('rpneed','Still needed to price it',pr.needs);list('rpmgr','Needs a manager',pr.management);list('rpnote','Notes',pr.notes);
 return box}
function reportEditor(p,id){var bk=el('button','btn sm','Back to reports');bk.onclick=function(){ROPEN=null;render()};p.appendChild(bk);var c=el('div','card rep');c.style.marginTop='14px';p.appendChild(c);c.appendChild(el('div','empty','Loading...'));
 function draw(d){var r=d.report,b=JSON.parse(JSON.stringify(r.body));c.textContent='';var gut=r.kind==='gutter';
  var tone=r.status==='sent'?'g':r.status==='approved'?'b':'o';c.appendChild(el('div','prof',null,[el('div','grow',null,[el('div','nm',r.project_name||'Untitled job'),el('div','sub2',(gut?'Gutter Health Report':'Lighting design preview')+(r.address?' \u00b7 '+r.address:'')),el('span','tag '+tone,r.status==='sent'?'Sent to the customer':r.status==='approved'?'Approved, not sent':'Draft, only you can see it')])]));
  function field(label,val,set,big){var w=el('div');w.appendChild(el('b',null,label));var i=el(big?'textarea':'input');i.className='w';i.value=val||'';i.oninput=function(){set(i.value)};w.appendChild(i);return w}
  c.appendChild(field('Headline',b.headline,function(v){b.headline=v}));c.appendChild(field('Summary',b.summary,function(v){b.summary=v},true));
  if(gut){c.appendChild(field('What we recommend, one per line',(b.next||[]).join('\n'),function(v){b.next=v.split('\n').map(function(x){return x.trim()}).filter(Boolean)},true));
   c.appendChild(el('h3',null,'What we found ('+b.findings.length+')'));var fl=el('div');c.appendChild(fl);
   b.findings.forEach(function(f){var ph=r.photos[f.photo-1];var im=el('img');if(ph)im.src=ph.thumb||ph.url;var w1=el('input');w1.value=f.where;w1.placeholder='Where';w1.oninput=function(){f.where=w1.value};var w2=el('textarea');w2.value=f.what;w2.oninput=function(){f.what=w2.value};var w3=el('textarea');w3.value=f.advice;w3.placeholder='What to do';w3.oninput=function(){f.advice=w3.value};
    var lv=el('select');[['good','Looking good'],['watch','Keep an eye on it'],['fix','Needs attention']].forEach(function(o){var op=el('option',null,o[1]);op.value=o[0];if(o[0]===f.level)op.selected=true;lv.appendChild(op)});lv.onchange=function(){f.level=lv.value};
    var rm=el('button','btn sm','Remove');var box=el('div','rfind',null,[im,el('div',null,null,[w1,w2,w3,el('div',null,null,[lv,document.createTextNode(' '),rm])])]);rm.onclick=function(){b.findings.splice(b.findings.indexOf(f),1);box.remove()};fl.appendChild(box)})}
  else{c.appendChild(el('h3',null,'Views with lights drawn on ('+b.designs.length+')'));b.designs.forEach(function(dn){var ph=r.photos[dn.photo-1];var im=el('img');if(ph)im.src=ph.thumb||ph.url;var w2=el('textarea');w2.value=dn.note;w2.oninput=function(){dn.note=w2.value};var rm=el('button','btn sm','Remove this view');var box=el('div','rfind',null,[im,el('div',null,null,[w2,rm])]);rm.onclick=function(){b.designs.splice(b.designs.indexOf(dn),1);box.remove()};c.appendChild(box)});
   c.appendChild(field('What we would light, one per line as Part: detail',(b.takeoff||[]).map(function(t){return t.part+(t.detail?': '+t.detail:'')}).join('\n'),function(v){b.takeoff=v.split('\n').map(function(x){var k=x.indexOf(':');return k<0?{part:x.trim(),detail:''}:{part:x.slice(0,k).trim(),detail:x.slice(k+1).trim()}}).filter(function(t){return t.part})},true));
   c.appendChild(field('Ideas to add, one per line',(b.ideas||[]).join('\n'),function(v){b.ideas=v.split('\n').map(function(x){return x.trim()}).filter(Boolean)},true))}
  var fr=el('iframe','rprev');fr.setAttribute('sandbox','');fr.style.display='none';
  function save(approve,then){api('/admin/dash/report-save',{id:r.id,body:b,approve:approve}).then(function(x){toast(approve===true?'Approved':approve===false?'Back to draft':'Saved');if(then)then(x);else draw(x)}).catch(function(e){toast(e.message)})}
  var sv=el('button','btn','Save');sv.onclick=function(){save()};
  var pv=el('button','btn','Save and preview');pv.onclick=function(){save(undefined,function(){api('/admin/dash/report-preview?id='+r.id).then(function(x){fr.srcdoc=x.html;fr.style.display='block';fr.scrollIntoView({behavior:'smooth'})})})};
  var acts=el('div','set',null,[el('div','grow'),sv,pv]);
  if(r.status==='draft'){var ap=el('button','btn pri','Approve');ap.onclick=function(){if(confirm('Approve this report? Once approved, anyone with its link can see it.'))save(true)};acts.appendChild(ap)}
  else if(r.status==='approved'){var un=el('button','btn','Back to draft');un.onclick=function(){save(false)};acts.appendChild(un)}
  c.appendChild(acts);
  if(r.status!=='draft'){var lk=el('input');lk.className='w';lk.readOnly=true;lk.value=d.link;var cp=el('button','btn','Copy link');cp.onclick=function(){try{navigator.clipboard.writeText(d.link);toast('Copied')}catch(e){lk.select();toast('Select and copy it')}};
   c.appendChild(el('div','set',null,[el('div','grow',null,[el('b',null,'Link for the customer'),lk]),cp]));
   var ph2=el('input');ph2.placeholder='Customer mobile number';ph2.value=(r.contact&&r.contact.phone)||'';ph2.style.minWidth='200px';var sd=el('button','btn pri',r.status==='sent'?'Text it again':'Text it to the customer');
   sd.onclick=function(){if(!ph2.value.trim())return toast('Add the mobile number first');if(!confirm('Text this report to '+ph2.value.trim()+' from '+(r.account==='lights'?'Santa\'s Lights':'Dunzo Gutters')+'?'))return;sd.disabled=true;api('/admin/dash/report-send',{id:r.id,phone:ph2.value.trim()}).then(function(){toast('Sent');api('/admin/dash/report?id='+r.id).then(draw)}).catch(function(e){toast(e.message);sd.disabled=false})};
   c.appendChild(el('div','set',null,[el('div','grow',null,[el('b',null,'Send by text'),el('span',null,'Sends one short text with the link, from the company\'s own number. Nothing is sent until you press this.')]),ph2,sd]))}
  c.appendChild(fr)}
 api('/admin/dash/report?id='+encodeURIComponent(id)).then(draw).catch(function(e){c.textContent='';c.appendChild(el('div','empty',e.message))})}
var TFILT='all',TOPEN={};
function vTests(p){var top=el('div','card');p.appendChild(top);var list=el('div');p.appendChild(list);
 function draw(d){var all=[],M=d.marks;d.sections.forEach(function(sec){sec.cases.forEach(function(x){all.push(x)})});
  var pass=all.filter(function(x){return M[x.id]&&M[x.id].s==='pass'}).length,fail=all.filter(function(x){return M[x.id]&&M[x.id].s==='fail'}).length,todo=all.length-pass-fail;
  top.textContent='';top.appendChild(el('h3',null,'Test checklist for the whole app'));var intro=el('div','sub','Every function, what it does, and every case to try. Press Pass or Fail as you go. Your ticks are saved, so you can stop and come back. A blue tag means Claude already checked that case on the live system. An orange tag means it matters most that a person looks.');intro.style.whiteSpace='normal';top.appendChild(intro);
  var sm=el('div','tsum');sm.style.marginTop='14px';[[pass,'passed','var(--brand)'],[fail,'failed','var(--bad)'],[todo,'still to do','var(--ink)'],[all.length,'cases in total','var(--mute)']].forEach(function(x){var b=el('b',null,String(x[0]));b.style.color=x[2];sm.appendChild(el('div',null,null,[b,el('span',null,x[1])]))});top.appendChild(sm);
  var bar=el('div','pbar');[['s',pass],['h',0],['w',0]].forEach(function(){});var i1=el('i','s');i1.style.width=(pass/all.length*100)+'%';var i2=el('i');i2.style.cssText='background:var(--bad);width:'+(fail/all.length*100)+'%';bar.appendChild(i1);bar.appendChild(i2);top.appendChild(bar);
  var ch=el('div','chips');ch.style.margin='14px 0 0';[['all','All'],['todo','Still to do'],['fail','Failed'],['pass','Passed'],['care','Needs your eyes'],['claude','Claude checked']].forEach(function(f){var c=el('button','chip'+(TFILT===f[0]?' on':''),f[1]);c.onclick=function(){TFILT=f[0];draw(d)};ch.appendChild(c)});top.appendChild(ch);
  list.textContent='';
  d.sections.forEach(function(sec){var show=sec.cases.filter(function(x){var m=M[x.id]&&M[x.id].s;return TFILT==='all'||(TFILT==='todo'&&!m)||(TFILT==='fail'&&m==='fail')||(TFILT==='pass'&&m==='pass')||(TFILT==='care'&&x.care)||(TFILT==='claude'&&x.v)});if(!show.length)return;
   var sp=sec.cases.filter(function(x){return M[x.id]&&M[x.id].s==='pass'}).length,sf=sec.cases.filter(function(x){return M[x.id]&&M[x.id].s==='fail'}).length;
   var card=el('div','card');card.style.marginTop='16px';var open=TOPEN[sec.key]!==false;
   var hd=el('div','thead',null,[el('h3',null,sec.title),el('div','ct',sp+' of '+sec.cases.length+' passed'+(sf?', '+sf+' failed':''))]);hd.onclick=function(){TOPEN[sec.key]=!open;draw(d)};card.appendChild(hd);
   var mb=el('div','pbar');mb.style.cssText='height:6px;margin-top:8px';var a1=el('i','s');a1.style.width=(sp/sec.cases.length*100)+'%';var a2=el('i');a2.style.cssText='background:var(--bad);width:'+(sf/sec.cases.length*100)+'%';mb.appendChild(a1);mb.appendChild(a2);card.appendChild(mb);
   if(open){var w=el('div','twhat');w.appendChild(el('b',null,'What it does: '));w.appendChild(document.createTextNode(sec.what));card.appendChild(w);
    show.forEach(function(x){var m=M[x.id]||{};var row=el('div','tcase'+(m.s==='pass'?' pass':''));var mid=el('div');mid.appendChild(el('div','do',x.do));var ex=el('div','ex');ex.appendChild(el('b',null,'Should happen: '));ex.appendChild(document.createTextNode(x.expect));mid.appendChild(ex);
     var bd=el('div','tbd');if(x.v)bd.appendChild(el('span','tag b','Claude checked, '+x.v));if(x.care)bd.appendChild(el('span','tag o','Needs your eyes'));if(bd.children.length)mid.appendChild(bd);if(m.s==='fail'&&m.note)mid.appendChild(el('div','nt',m.note));
     function mark(st){var note='';if(st==='fail'){note=prompt('What went wrong? A few words helps when it is fixed.',m.note||'');if(note===null)return}api('/admin/dash/checklist',{id:x.id,state:m.s===st?'':st,note:note}).then(draw).catch(function(e){toast(e.message)})}
     var bp=el('button','p'+(m.s==='pass'?' on':''),'Pass');bp.onclick=function(){mark('pass')};var bf=el('button','f'+(m.s==='fail'?' on':''),'Fail');bf.onclick=function(){mark('fail')};
     row.appendChild(el('div','num',String(sec.cases.indexOf(x)+1)));row.appendChild(mid);row.appendChild(el('div','tbtn',null,[bp,bf]));card.appendChild(row)})}
   list.appendChild(card)});
  if(!list.children.length)list.appendChild(el('div','empty','Nothing in this view.'))}
 api('/admin/dash/checklist').then(draw).catch(function(e){list.appendChild(el('div','empty',e.message))})}
var FLOPEN=null,APPC={GoHighLevel:['G','#1d6fe5'],Jobber:['J','#4aa83a'],Quo:['Q','#6b46e5'],CompanyCam:['CC','#0a66ff'],Scoreboard:['SB','#e08a1d'],AI:['AI','#d97757'],Filter:['IF','#6a7280'],Clock:['\u23f1','#b45309'],You:['YOU','#0b7a4b']};
function abadge(app){var c=APPC[app]||['?','#888'];var b=el('span','abadge',c[0]);b.style.background=c[1];b.title=app;return b}
function znode(st,n,trig){var nd=el('div','znode'+(trig?' trig':''));nd.appendChild(el('div','top',null,[abadge(st.app),el('span',null,(trig?'When this happens':'Step '+n)+' \u00b7 '+(st.app==='Filter'?'A check':st.app==='Clock'?'Timing':st.app))]));nd.appendChild(el('div','tt',st.title));if(st.detail)nd.appendChild(el('div','dd',st.detail));return nd}
function zdraw(box,steps,start){var n=start;steps.forEach(function(st){box.appendChild(el('div','zarrow'));box.appendChild(znode(st,n));n++;
  if(st.paths){box.appendChild(el('div','zarrow'));var ps=el('div','zpaths');st.paths.forEach(function(pt){var col=el('div','zpath');col.appendChild(el('div','lab',pt.label));n=zdraw(col,pt.steps,n);ps.appendChild(col)});box.appendChild(ps)}});return n}
function vFlows(p){if(FLOPEN)return flowDetail(p);
 var top=el('div','card');p.appendChild(top);top.appendChild(el('h3',null,'Flows: the app\'s own copy of every Zap and every GoHighLevel agent'));
 var intro=el('div','sub','Each flow below does the job of one Zap or one GoHighLevel agent. In watch mode, every minute the app looks at what just happened in Jobber, GoHighLevel and Quo, and writes down what each flow would have done. Nothing is changed in any system and no Zap is touched. Nothing is texted to anyone. When a flow has matched for a while, the Zap or agent it replaces can be switched off.');intro.style.whiteSpace='normal';top.appendChild(intro);
 var body=el('div');p.appendChild(body);
 api('/admin/dash/flows').then(function(d){var fl=d.flows.filter(function(f){return ACC==='all'||f.account===ACC});
  var seen=0,chk=0,mt=0;fl.forEach(function(f){seen+=f.stats.seen;chk+=f.stats.checked;mt+=f.stats.match});
  var zl=fl.filter(function(f){return f.canGoLive});var nl=zl.filter(function(f){return f.live}).length;var dn=0,fd=0;fl.forEach(function(f){dn+=f.stats.done||0;fd+=f.stats.failed||0});
  top.appendChild(el('div','banner '+(nl?'ok':d.watching?'b':'wr'),null,[el('div','t',nl?(nl===zl.length?'Live: the app is doing the job of every Zap':'Live: '+nl+' of '+zl.length+' Zap flows'):d.watching?'Watching only. Nothing is live.':'Watching is switched off',[el('small',null,(nl?dn+' things done for real so far'+(fd?', '+fd+' failed':'')+'. ':'')+(d.lastLook?'Last looked '+ago(d.lastLook)+'. It looks every minute.':'It has not looked yet.'))])]));
  var lv=el('button','btn '+(nl===zl.length?'':'pri'),nl===zl.length?'Put every Zap flow back to watching':'Switch every Zap flow live');lv.onclick=function(){var on=nl!==zl.length;if(!confirm(on?'Switch every Zap flow live? The app will update GoHighLevel, Jobber and CompanyCam for real, the way the Zaps did. It never texts anyone. When Zapier comes back, switch those Zaps off, or both will do the same job.':'Put every flow back to watching? The app stops doing their jobs.'))return;lv.disabled=true;api('/admin/dash/flow-live',{key:'all',on:on}).then(function(){toast(on?'Every Zap flow is live':'Back to watching');render()}).catch(function(e){lv.disabled=false;toast(e.message)})};top.appendChild(lv);
  var sm=el('div','tsum');[[fl.filter(function(f){return f.kind!=='agent'}).length,'Zaps rebuilt'],[fl.filter(function(f){return f.kind==='agent'}).length,'GHL agents rebuilt'],[seen,'real events seen'],[chk,'checked against the Zap'],[mt,'matched the Zap']].forEach(function(x){sm.appendChild(el('div',null,null,[el('b',null,String(x[0])),el('span',null,x[1])]))});top.appendChild(sm);
  var lk=el('button','btn','Look now');lk.onclick=function(){lk.disabled=true;lk.textContent='Looking...';api('/admin/dash/flow-look',{}).then(function(r){toast(r.seen+' new event'+(r.seen===1?'':'s')+(r.errors&&r.errors.length?', with '+r.errors.length+' problem'+(r.errors.length>1?'s':''):''));if(r.errors&&r.errors.length)console.log(r.errors);render()}).catch(function(e){toast(e.message);lk.disabled=false;lk.textContent='Look now'})};top.appendChild(lk);
  [['dunzo','Dunzo Gutters'],['lights','Santa\'s Lights']].forEach(function(co){var ag=fl.filter(function(f){return f.account===co[0]&&f.kind==='agent'});if(ag.length)group(co[1]+': agents coming across from GoHighLevel',ag);var list=fl.filter(function(f){return f.account===co[0]&&f.kind!=='agent'&&f.key.indexOf('sb_')!==0});if(list.length)group(co[1]+': flows replacing Zaps',list)});
  var sbl=fl.filter(function(f){return f.key.indexOf('sb_')===0});if(sbl.length)group('Scoreboard: flows replacing Zaps',sbl);
  function group(title,list){var c=el('div','card');c.style.marginTop='16px';c.appendChild(el('h3',null,title+' ('+list.length+')'));var g=el('div','fgrid');
   list.forEach(function(f){var apps=[f.trigger.app];(function walk(ss){ss.forEach(function(x){if(x.app!=='Filter'&&apps.indexOf(x.app)<0)apps.push(x.app);if(x.paths)x.paths.forEach(function(pp){walk(pp.steps)})})})(f.steps);
    var row=el('div','apps');apps.forEach(function(a,i){if(i)row.appendChild(el('span',null,'\u2192'));row.appendChild(abadge(a))});
    var st=f.stats,line=f.live?((st.done||0)+' done'+(st.pending?' \u00b7 '+st.pending+' waiting':'')+(st.failed?' \u00b7 '+st.failed+' failed':'')+(st.skipped?' \u00b7 '+st.skipped+' skipped':'')):(st.seen?(st.seen+' seen'+(st.checked?' \u00b7 '+st.match+' of '+st.checked+' matched the Zap':'')):'Nothing seen yet');
    var cd=el('div','fcard',null,[el('div','nm',f.title+(f.ours?' \u00b7 '+f.ours:'')),row,el('div','sub',line),el('span','tag '+(f.live?'g':'o'),f.agentMode==='approve'?'On: texts wait for your approval':f.agentMode==='auto'?'On: running by itself':f.live?'Live':f.kind==='agent'?(f.agentMode==='off'?'Off: watching only':'Not moved yet'):'Watching')]);cd.querySelector('.sub').style.whiteSpace='normal';cd.lastChild.style.marginTop='8px';cd.lastChild.style.display='inline-block';
    cd.onclick=function(){FLOPEN={f:f};render()};g.appendChild(cd)});c.appendChild(g);body.appendChild(c)}
 }).catch(function(e){body.appendChild(el('div','empty',e.message))})}
function flowDetail(p){var f=FLOPEN.f;var bk=el('button','btn sm','Back to all flows');bk.onclick=function(){FLOPEN=null;render()};p.appendChild(bk);
 var c=el('div','card');c.style.marginTop='14px';p.appendChild(c);
 c.appendChild(el('div','prof',null,[el('div','grow',null,[el('div','nm',f.title+' \u00b7 '+(f.account==='lights'?'Santa\'s Lights':'Dunzo Gutters')),el('div','sub2',(f.kind==='agent'?'Run by '+f.ours+'. Replaces the GoHighLevel agent: ':'Replaces the Zap: ')+f.zap),el('span','tag '+(f.live?'g':'o'),f.live?'Live: doing this for real':'Watching, not live')])]));
 if(f.canGoLive){var sw=el('button','btn sm '+(f.live?'':'pri'),f.live?'Put back to watching':'Switch this flow live');sw.style.marginTop='10px';sw.onclick=function(){var on=!f.live;if(on&&!confirm('Switch '+f.title+' live? From the next event, the app does this for real in both companies, the way the Zap did. It never texts anyone.'))return;sw.disabled=true;api('/admin/dash/flow-live',{key:f.key,on:on}).then(function(){f.live=on;toast(on?'Live':'Back to watching');render()}).catch(function(e){sw.disabled=false;toast(e.message)})};c.appendChild(sw)}
 if(f.agentMode){var rep=f.key==='ag_audit'||f.key==='ag_rehash';var bx=el('div');bx.style.marginTop='10px';(rep?[['off','Off'],['auto','On']]:[['off','Off: watch only'],['approve','Approve: texts wait for me'],['auto','Auto: sends by itself']]).forEach(function(o){var b=el('button','btn sm '+(f.agentMode===o[0]?'pri':''),o[1]);b.style.marginRight='8px';b.onclick=function(){if(f.agentMode===o[0])return;if(o[0]==='auto'&&!rep&&!confirm('Let '+f.ours+' send texts to customers by itself, for both companies? Switch the matching GoHighLevel agent off first, or a customer could hear from both.'))return;b.disabled=true;api('/admin/dash/agent-mode',{key:f.key,mode:o[0]}).then(function(){f.agentMode=o[0];f.live=o[0]!=='off';toast('Saved. This switch covers both companies.');render()}).catch(function(e){b.disabled=false;toast(e.message)})};bx.appendChild(b)});c.appendChild(bx);var hn=el('div','sub',rep?'It only writes a report on the Director page. It never texts anyone.':'On Approve, every text it writes waits on the Approvals page. Before any text goes it checks they have not opted out, it is between 8am and 8pm, and nobody (GoHighLevel or the team) has already said the same thing.');hn.style.whiteSpace='normal';hn.style.marginTop='6px';c.appendChild(hn)}
 var w=el('div','twhat');w.appendChild(el('b',null,'What it does: '));w.appendChild(document.createTextNode(f.what));c.appendChild(w);
 var z=el('div','zflow');z.appendChild(znode(f.trigger,0,true));zdraw(z,f.steps,1);c.appendChild(z);
 var lg=el('div','card');lg.style.marginTop='16px';p.appendChild(lg);lg.appendChild(el('h3',null,'What it has seen'));var note=el('div','sub',f.live?'Each real event, and what the app did about it. Done means it was done for real. The last line under each one says exactly what happened.':'Each real event, and what this flow would have done. Nothing was changed. Where it can, the app then checks where the lead ended up, to see if the Zap did the same.');note.style.whiteSpace='normal';lg.appendChild(note);
 api('/admin/dash/flow-runs?flow='+encodeURIComponent(f.key)+'&account='+f.account).then(function(d){if(!d.runs.length)lg.appendChild(el('div','empty','Nothing seen yet. It shows up here the next time this happens for real.'));
  d.runs.forEach(function(r){var row=el('div','frun');var hd=el('div','hd',null,[el('b',null,r.subject||'Unknown'),el('span','sub',r.summary),el('span','sub',ago(r.plan.at||r.created_at))]);
   var MD={done:['Done','g'],failed:['Failed','r'],skipped:['Skipped',''],pending:['Waiting to run','b'],running:['Running','b']};if(MD[r.mode])hd.appendChild(el('span','tag '+MD[r.mode][1],MD[r.mode][0]));else if(r.verdict==='match')hd.appendChild(el('span','tag g','Matched the Zap'));else if(r.verdict==='moved')hd.appendChild(el('span','tag b','Lead has moved on'));else if(r.verdict==='unknown')hd.appendChild(el('span','tag','Could not check'));
   row.appendChild(hd);var ol=document.createElement('ol');r.plan.steps.forEach(function(x){var li=document.createElement('li');li.textContent=(r.mode==='watch'?'Would: ':'')+x;if(x.indexOf('STOP')===0){li.textContent=x;li.style.color='var(--bad)';li.style.fontWeight='650'}ol.appendChild(li)});row.appendChild(ol);
   if(r.verdict_note){var vn=el('div','sub',r.verdict_note);vn.style.whiteSpace='normal';vn.style.marginTop='4px';row.appendChild(vn)}lg.appendChild(row)})}).catch(function(e){lg.appendChild(el('div','empty',e.message))})}
function vApprove(p){
 var q=S.queue,s=S.settings;
 var g=el('div','grid g4');g.appendChild(kpi(q.waiting,'Waiting for your approval'));g.appendChild(kpi(q.approved,'Approved, going out'));g.appendChild(kpi(q.sent,'Already sent'));g.appendChild(kpi(q.held,'Held back for safety'));p.appendChild(g);
 var c=el('div','card');c.style.marginTop='16px';c.appendChild(el('h3',null,'Approve a batch'));
 c.appendChild(el('div','sub','Read a few of the drafts below, then approve the next batch. Approved texts go out at the daily limit ('+s.DAILY_CAP+' a day), spread across '+s.WINDOW_START+'am to '+(Number(s.WINDOW_END)-12)+'pm. Sending is '+(s.SENDING_ENABLED==='true'?'ON':'OFF')+'.'));
 var n=el('input');n.type='number';n.value='20';n.style.cssText='width:90px;padding:9px;border:1px solid var(--line);border-radius:10px;background:var(--bg);margin:14px 10px 0 0';
 var ap=el('button','btn pri','Approve next');ap.style.marginTop='14px';ap.onclick=function(){api('/admin/pilot/approve-batch',{campaign:s.BATCH_CAMPAIGN,count:Number(n.value)}).then(function(r){toast('Approved '+r.approved);render()}).catch(function(e){toast(e.message)})};
 var st=el('button','btn dng','Stop, un-approve everything');st.style.cssText='margin:14px 0 0 10px';st.onclick=function(){if(confirm('Put every approved, unsent text back on hold?'))api('/admin/pilot/unapprove',{campaign:s.BATCH_CAMPAIGN}).then(function(){toast('All put back on hold');render()}).catch(function(e){toast(e.message)})};
 c.appendChild(n);c.appendChild(ap);c.appendChild(st);p.appendChild(c);
 var fu=el('div','card');fu.style.marginTop='16px';fu.appendChild(el('h3',null,'Follow ups from Dash'));fu.appendChild(el('div','sub','Dash is '+(s.DASH_MODE==='off'?'OFF. Switch him on in Settings.':s.DASH_MODE==='approve'?'ON, and his messages wait here for you to approve.':'ON, and sending by himself.')));p.appendChild(fu);
 api('/admin/dash/followups').then(function(d){var wait=d.rows.filter(function(r){return r.status==='pending_approval'}),rest=d.rows.filter(function(r){return r.status!=='pending_approval'});
  if(!d.rows.length){fu.appendChild(el('div','empty','No follow ups yet.'));return}
  wait.forEach(function(m){var ta=el('textarea');ta.value=m.body;ta.style.cssText='width:100%;min-height:64px;border:1px solid var(--line);border-radius:10px;padding:8px 10px;background:var(--bg);margin-top:6px';
   var ok=el('button','btn sm pri','Approve'),no=el('button','btn sm','Skip');ok.style.marginRight='8px';
   ok.onclick=function(){api('/admin/dash/followup-action',{id:m.id,action:'approve',body:ta.value}).then(function(){toast('Approved. It sends in the next few minutes.');render()}).catch(function(e){toast(e.message)})};
   no.onclick=function(){api('/admin/dash/followup-action',{id:m.id,action:'skip'}).then(function(){toast('Skipped');render()}).catch(function(e){toast(e.message)})};
   fu.appendChild(el('div','pk',null,[el('div','nm',(m.contact_name||'Customer')+'  '+(m.phone_e164||''),[]),el('div','sub',m.segment==='quote'?'Sitting on a quote':'Never answered the offer'),ta,(function(){var w=el('div');w.style.marginTop='8px';w.appendChild(ok);w.appendChild(no);return w})()]))});
  rest.slice(0,15).forEach(function(m){fu.appendChild(el('div','row',null,[el('div','av',(m.contact_name||'C').charAt(0).toUpperCase()),el('div','grow',null,[el('div','nm',m.contact_name||'Customer'),el('div','sub',m.body||'')]),el('span','tag '+(m.status==='sent'?'g':m.status==='approved'?'b':''),m.status==='approved'?'Going out':m.status)]))})}).catch(function(e){fu.appendChild(el('div','empty',e.message))});
 var nl=el('div','card');nl.style.marginTop='16px';nl.appendChild(el('h3',null,'This week\'s newsletters'));var nls=el('div','sub','Written every Sunday evening, New Zealand time, from your past issues and the crew\'s CompanyCam photos, and saved straight into GoHighLevel as an email template. You read it and schedule it there under Emails. The app never schedules or sends a newsletter. Change the words here and save again if you want to.');nls.style.whiteSpace='normal';nl.appendChild(nls);p.appendChild(nl);
 api('/admin/dash/newsletters').then(function(d){[['dunzo','Dunzo Gutters'],['lights','Santa\'s Lights']].forEach(function(co){if(ACC!=='all'&&ACC!==co[0])return;var bx=el('div','pk');nl.appendChild(bx);var r=(d[co[0]]||[])[0];
  var wr=el('button','btn sm',r?'Write a different one':'Write this week\'s now');var nt=el('input');nt.placeholder='Optional: anything it should mention this week';nt.style.cssText='width:100%;border:1px solid var(--line);border-radius:10px;padding:8px 10px;background:var(--bg);margin:8px 0';
  wr.onclick=function(){if(r&&!confirm('Write a fresh issue for '+co[1]+'? The current draft is kept in the history.'))return;wr.disabled=true;wr.textContent='Writing, about a minute...';api('/admin/dash/newsletter-write',{account:co[0],note:nt.value}).then(function(x){toast(x.subject?'Written: '+x.subject:x.status);render()}).catch(function(e){wr.disabled=false;wr.textContent='Try again';toast(e.message)})};
  if(!r){bx.appendChild(el('div','nm',co[1]));bx.appendChild(el('div','empty','Nothing written yet.'));bx.appendChild(nt);bx.appendChild(wr);return}
  var b=r.body,is=b.issue;bx.appendChild(el('div','nm',co[1]+'  \u00b7  week of '+b.week,[el('span','tag '+(b.status==='saved'?'g':'o'),b.status==='saved'?'Saved in GoHighLevel':'Draft')]));
  var sj=el('input');sj.value=is.subject;var pv=el('input');pv.value=is.preview||'';[sj,pv].forEach(function(x){x.style.cssText='width:100%;border:1px solid var(--line);border-radius:10px;padding:8px 10px;background:var(--bg);margin-top:6px'});
  bx.appendChild(el('div','sub','Subject line'));bx.appendChild(sj);bx.appendChild(el('div','sub','Preview line (shown beside the subject in the inbox)'));bx.appendChild(pv);
  if(b.problems&&b.problems.length){var pb=el('div','rpmgr');pb.textContent='Cannot be saved yet: '+b.problems.join(' ');bx.appendChild(pb)}
  var fr=el('iframe');fr.setAttribute('sandbox','');fr.style.cssText='width:100%;height:560px;border:1px solid var(--line);border-radius:12px;margin-top:10px;background:#fff';fr.srcdoc=b.html;bx.appendChild(fr);
  var ed=el('details');ed.style.marginTop='10px';ed.appendChild(el('summary',null,'Change the words'));var areas=[];is.sections.forEach(function(s,i){var h=el('input');h.value=s.heading;h.style.cssText='width:100%;border:1px solid var(--line);border-radius:10px;padding:8px 10px;background:var(--bg);margin-top:10px;font-weight:600';var ta=el('textarea');ta.value=s.paragraphs.join('\n\n');ta.style.cssText='width:100%;min-height:120px;border:1px solid var(--line);border-radius:10px;padding:8px 10px;background:var(--bg);margin-top:6px';ed.appendChild(h);ed.appendChild(ta);areas.push([h,ta])});bx.appendChild(ed);
  function cur(){return {subject:sj.value,preview:pv.value,signoff:is.signoff||'',sections:is.sections.map(function(s,i){return {heading:areas[i][0].value,paragraphs:areas[i][1].value.split(/\n\s*\n/).map(function(x){return x.trim()}).filter(Boolean),bullets:s.bullets||[],photo:s.photo||null,button:s.button||null}})}}
  var sv=el('button','btn sm','Save my changes'),ok=el('button','btn sm pri',b.status==='saved'?'Save my changes to GoHighLevel':'Save to GoHighLevel');[sv,ok,wr].forEach(function(x){x.style.margin='10px 8px 0 0'});
  sv.onclick=function(){sv.disabled=true;api('/admin/dash/newsletter-edit',{id:r.id,issue:cur()}).then(function(){toast('Saved');render()}).catch(function(e){sv.disabled=false;toast(e.message)})};
  ok.onclick=function(){ok.disabled=true;ok.textContent='Saving...';api('/admin/dash/newsletter-edit',{id:r.id,issue:cur()}).then(function(){return api('/admin/dash/newsletter-save',{id:r.id})}).then(function(x){toast('In GoHighLevel as: '+x.name);render()}).catch(function(e){ok.disabled=false;ok.textContent='Try again';toast(e.message)})};
  bx.appendChild(sv);bx.appendChild(ok);bx.appendChild(nt);bx.appendChild(wr);
  if(b.status==='saved')bx.appendChild(el('div','sub','Next: in GoHighLevel open Marketing, Emails, Campaigns, create a campaign from this template, paste the subject above, pick your list and schedule it.'))})}).catch(function(e){nl.appendChild(el('div','empty',e.message))});
 var ag=el('div','card');ag.style.marginTop='16px';ag.appendChild(el('h3',null,'Texts from the agents (moved from GoHighLevel)'));var ags=el('div','sub','Photo requests, quote follow ups and thank yous. Each agent has its own switch on the Flows page: on Approve, its texts wait here for you.');ags.style.whiteSpace='normal';ag.appendChild(ags);p.appendChild(ag);
 api('/admin/dash/followups?campaign=agent').then(function(d){var SEG={'approved':'Thank you for approving the quote','photos:request':'Asking a new lead for photos','photos:remind':'Photo reminder','photos:thanks':'Thank you for the photos','photos:ghost':'Outside the area: a polite no, then tagged ghost and moved to Lost','followup:confirm':'Checking the quote arrived','followup:nudge':'Follow up on an open quote','followup:answer':'Answer to their reply','upgrade:nudge':'Upgrades they left, 60 days on','rebook:cancelled':'Rebook after a cancelled visit','rebook:noshow':'Rebook after a missed visit','details':'Quote details to a new lead','clean:nudge':'Six month clean reminder'};var wait=d.rows.filter(function(r){return r.status==='pending_approval'}),rest=d.rows.filter(function(r){return r.status!=='pending_approval'});
  if(!d.rows.length){ag.appendChild(el('div','empty','Nothing yet.'));return}
  wait.forEach(function(m){var ta=el('textarea');ta.value=m.body;ta.style.cssText='width:100%;min-height:64px;border:1px solid var(--line);border-radius:10px;padding:8px 10px;background:var(--bg);margin-top:6px';
   var ok=el('button','btn sm pri','Approve'),no=el('button','btn sm','Skip');ok.style.marginRight='8px';
   ok.onclick=function(){api('/admin/dash/followup-action',{id:m.id,action:'approve',body:ta.value}).then(function(){toast('Approved. It sends in the next few minutes, after one more safety check.');render()}).catch(function(e){toast(e.message)})};
   no.onclick=function(){api('/admin/dash/followup-action',{id:m.id,action:'skip'}).then(function(){toast('Skipped');render()}).catch(function(e){toast(e.message)})};
   ag.appendChild(el('div','pk',null,[el('div','nm',(m.contact_name||'Customer')+'  '+(m.phone_e164||'')+'  \u00b7  '+(m.account==='lights'?'Santa\'s Lights':'Dunzo Gutters'),[]),el('div','sub',SEG[m.segment]||llSeg(m.segment)||m.segment||''),ta,(function(){var w=el('div');w.style.marginTop='8px';w.appendChild(ok);w.appendChild(no);return w})()]))});
  rest.slice(0,15).forEach(function(m){ag.appendChild(el('div','row',null,[el('div','av',(m.contact_name||'C').charAt(0).toUpperCase()),el('div','grow',null,[el('div','nm',(m.contact_name||'Customer')+' \u00b7 '+(SEG[m.segment]||llSeg(m.segment)||'')),el('div','sub',m.body||'')]),el('span','tag '+(m.status==='sent'?'g':m.status==='approved'?'b':''),m.status==='approved'?'Going out':m.status)]))})}).catch(function(e){ag.appendChild(el('div','empty',e.message))});
 var sl=el('div','card');sl.style.marginTop='16px';sl.appendChild(el('h3',null,'Sent so far (newest first)'));p.appendChild(sl);
 api('/admin/dash/sent').then(function(d){if(!d.rows.length){sl.appendChild(el('div','empty','Nothing sent yet.'));return}
  d.rows.forEach(function(m){var when=m.sent_at?new Date(m.sent_at).toLocaleString('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' Pacific':'';
   var row=el('div','row',null,[el('div','av',(m.contact_name||'C').charAt(0).toUpperCase()),el('div','grow',null,[el('div','nm',(m.contact_name||'Customer')+'  '+(m.phone_e164||'')),el('div','sub',m.body||'')]),el('div',null,null,[el('span','tag '+(m.status==='sent'?(m.replied?'g':'b'):'r'),m.status==='sent'?(m.replied?'Replied':'Sent'):m.status),el('div','sub',when)])]);
   row.onclick=function(){openId=m.contact_id;view='inbox';nav();$('title').textContent='Inbox';render()};sl.appendChild(row)})}).catch(function(e){sl.appendChild(el('div','empty',e.message))});
 var l=el('div','card');l.style.marginTop='16px';l.appendChild(el('h3',null,'Drafts waiting (oldest first)'));p.appendChild(l);
 api('/admin/pending?campaign='+encodeURIComponent(s.BATCH_CAMPAIGN)).then(function(d){if(!d.messages.length)l.appendChild(el('div','empty','No drafts waiting.'));
  d.messages.slice(0,40).forEach(function(m){var rj=el('button','btn sm','Skip this one');rj.onclick=function(){api('/admin/reject',{id:m.id}).then(function(){toast('Skipped');render()}).catch(function(e){toast(e.message)})};
   l.appendChild(el('div','row',null,[el('div','av',(m.contact_name||'C').charAt(0).toUpperCase()),el('div','grow',null,[el('div','nm',m.contact_name||'Customer'),el('div','sub',m.body)]),rj]))})}).catch(function(e){l.appendChild(el('div','empty',e.message))})}
function vResults(p){if(ACC==='lights'){p.appendChild(el('div','card',null,[el('h3',null,'Santa\'s Lights results'),el('div','empty','Lights results are not tracked yet. The funnel here is for the Dunzo promo. Switch to Dunzo or All to see it.')]));return}
 var c=el('div','card');c.appendChild(el('h3',null,'Loading results'));p.appendChild(c);
 api('/admin/stats?campaign='+encodeURIComponent((S.settings||{}).BATCH_CAMPAIGN||'pilot-2')).then(function(d){c.textContent='';c.appendChild(el('h3',null,'Campaign '+d.campaign));
  var f=d.funnel,t=d.texts,r=d.replies;var base=Math.max(1,t.sent||1);
  var rows=[['Promo texts sent',t.sent||0],['Replied',r.replied||0],['Chose home size',f.chosenHomeSize],['Confirmed address',f.confirmedAddress],['Gave email',f.gaveEmail],['Quote created',f.quotesCreated],['Quote approved',f.quotesApproved]];
  rows.forEach(function(x){var pct=Math.min(100,Math.round(x[1]/base*100));var bar=el('div','bar',null,[(function(){var i=el('i');i.style.width=pct+'%';return i})()]);c.appendChild(el('div','fun',null,[el('div',null,x[0]),bar,el('b',null,String(x[1]))]))});
  c.appendChild(el('div','sub','Reply rate '+r.replyRate+' · Approval rate of repliers '+f.approvalRateOfReplies+' · With the team '+d.outcomes.handedToTeam+' · STOP requests '+d.outcomes.stopRequests));
  var jq=d.jobberQuoteStatuses||{};c.appendChild(el('div','sub','Jobber quote statuses: '+(Object.keys(jq).length?Object.keys(jq).map(function(k){return k+' '+jq[k]}).join(', '):'none yet')))}).catch(function(e){c.textContent='';c.appendChild(el('div','empty',e.message))})}
var CGDAY=null,CGOPEN=null;
function cgPhone(x){var d=String(x||'').replace(/\D/g,'').slice(-10);return d.length===10?'('+d.slice(0,3)+') '+d.slice(3,6)+'-'+d.slice(6):(x||'Unknown number')}
function cgTime(iso){return new Date(iso).toLocaleTimeString('en-US',{timeZone:'America/Los_Angeles',hour:'numeric',minute:'2-digit'})}
function cgDur(n){n=Number(n)||0;return n<60?n+' sec':Math.round(n/60)+' min'}
function cgShift(day,by){var d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+by);return d.toISOString().slice(0,10)}
function cgName(c){return (c.body&&c.body.customer)||cgPhone(c.phone)}
function cgCo(c){return ACC!=='all'?null:c.company==='dunzo'?'Dunzo':c.company==='lights'?'Santa\u2019s Lights':null}
function cgMeta(c){return [cgCo(c),cgTime(c.at),c.direction==='incoming'?'↙ Called in':'↗ Called out',c.who,c.status==='talked'||c.status==='short'?cgDur(c.duration):null].filter(Boolean).join(' · ')}
function cgBox(c){var g=el('div','cg-g '+(c.graded?c.grade:'x'));if(c.graded){g.appendChild(document.createTextNode(c.grade));g.appendChild(el('small',null,String(c.score)))}else g.textContent='–';return g}
function cgDetail(c){var b=c.body||{};var x=el('div','cg-x');var t=el('div','cg-t');t.appendChild(el('div','cg-th',null,[el('div',null,'Expected (the playbook)'),el('div',null,'Actual (this call)')]));
 (b.steps||[]).forEach(function(s){var tr=el('div','cg-tr');tr.appendChild(el('div','cg-sh '+s.result,null,[el('span',null,(s.result==='hit'?'✓ ':s.result==='miss'?'✗ ':s.result==='partial'?'◐ ':'')+s.label),el('span',null,s.result==='na'?'Did not apply':s.points+' / '+s.of)]));tr.appendChild(el('div',null,s.expected));tr.appendChild(el('div',null,s.actual||(s.result==='hit'?'Done.':s.result==='miss'?'Not done.':'')));t.appendChild(tr)});
 x.appendChild(t);var o=el('div','cg-o');o.appendChild(el('h4',null,'Outcome'));o.firstChild.style.marginTop='0';o.appendChild(el('div','big',b.outcome||'Unknown'));if(b.outcomeNote)o.appendChild(el('p',null,b.outcomeNote));
 if(b.summary){o.appendChild(el('h4',null,'What happened'));o.appendChild(el('p',null,b.summary))}
 if(b.best){o.appendChild(el('h4',null,'Done well'));o.appendChild(el('p',null,b.best))}
 if(b.fix){o.appendChild(el('h4',null,'Fix next time'));o.appendChild(el('p',null,b.fix))}
 if(b.moment){o.appendChild(el('h4',null,'Where it slipped'));o.appendChild(el('p','q','“'+b.moment+'”'))}
 x.appendChild(o);return x}
function cgRow(c,box){var b=c.body||{};var dots=el('div','cg-dots');(b.steps||[]).forEach(function(s){if(s.result!=='na')dots.appendChild(el('span','cg-d '+s.result,s.label))});
 var won=['Booked','Quote to send','Photos requested'].indexOf(b.outcome)>=0;
 var row=el('div','row cg-row',null,[cgBox(c),el('div','grow',null,[el('div','nm',cgName(c)+(b.cardTitle?' · '+b.cardTitle:'')),el('div','sub',cgMeta(c)),dots]),el('div','ctags',null,[b.outcome?el('span','tag '+(won?'g':b.outcome==='Not interested'||b.outcome==='No clear next step'?'r':'o'),b.outcome):null])]);
 box.appendChild(row);var open=CGOPEN===c.id;var d=open?cgDetail(c):null;if(d)box.appendChild(d);
 row.onclick=function(){if(d){box.removeChild(d);d=null;CGOPEN=null}else{d=cgDetail(c);box.insertBefore(d,row.nextSibling);CGOPEN=c.id}}}
var RPTAB='td',RPTABZ='auto';
function vRoutes(p){
 p.classList.add('wide');
 var co=ACC==='lights'?'lights':'dunzo';
 if(co==='dunzo'){var tz=el('div','cg-nav');p.appendChild(tz);[['auto','The app’s schedule'],['wait','Not booked yet'],['mat','Materials'],['ci','Check ins']].forEach(function(x){var b=el('button','btn sm'+(RPTABZ===x[0]?' on':''),x[1]);if(RPTABZ===x[0]){b.style.background='var(--ink,#111)';b.style.color='var(--bg,#fff)'}b.onclick=function(){RPTABZ=x[0];render()};tz.appendChild(b)});tz.style.marginBottom='10px';if(RPTABZ==='auto'){vDzAuto(p);return}if(RPTABZ==='ci'){vCheckin(p);return}if(RPTABZ==='mat'){vMaterials(p);return}}
 if(co==='lights'){var tb=el('div','cg-nav');p.appendChild(tb);[['td','Takedowns from Jan 2'],['load','Lights load'],['wait','Not booked yet']].forEach(function(x){var b=el('button','btn sm'+(RPTAB===x[0]?' on':''),x[1]);if(RPTAB===x[0]){b.style.background='var(--ink,#111)';b.style.color='var(--bg,#fff)'}b.onclick=function(){RPTAB=x[0];render()};tb.appendChild(b)});tb.style.marginBottom='10px';if(RPTAB==='td'){vTakedowns(p);return}if(RPTAB==='load'){vLightsLoad(p);return}}
 var c=el('div','card ops td');p.appendChild(c);
 var hd=el('div','td-hd');c.appendChild(hd);
 hd.appendChild(el('div',null,null,[el('h2',null,co==='lights'?'Santa’s Lights: approved jobs not booked yet':'Dunzo Gutters: approved jobs not booked yet'),el('div','sub',(ACC==='all'?'Showing Dunzo. Pick Lights at the top for Santa’s Lights. ':'')+'Every job waiting to be scheduled in Jobber, put into days around what is already booked.')]));
 hd.appendChild(el('span','td-draft','Test plan · nothing booked, no customer told'));
 var mo=el('div');c.appendChild(mo);mo.appendChild(el('div','empty','Working it out from Jobber...'));
 api('/admin/dash/routes?co='+co).then(function(r){mo.textContent='';if(r.error){mo.appendChild(el('div','empty',r.error));return}
  var d=tdFromRoutes(r);if(!d.days.length){mo.appendChild(el('div','empty','Nothing is waiting to be scheduled.'));tdUnplaced(mo,d);return}
  tdRender(mo,d,{key:'r'+co,unit:'jobs',kpis:tdKpisR})}).catch(function(e){mo.textContent='';mo.appendChild(el('div','empty',e.message))})}
function ciDay(iso){return iso?new Date(iso).toLocaleDateString('en-US',{timeZone:'America/Los_Angeles',weekday:'short',month:'short',day:'numeric'}):''}
function vCheckin(p){
 var c=el('div','card ops td');p.appendChild(c);
 var hd=el('div','td-hd');c.appendChild(hd);
 hd.appendChild(el('div',null,null,[el('h2',null,'Kip: weekly check ins'),el('div','sub','Customers waiting for their job hear from us once a week: a visit more than a week away or not booked yet (the first one a week after approval), or a visit the scheduler pushed 3 or more days later (straight away). Never a date or a price. Sending hours only, never on a day off.')]));
 var tag=el('span','td-draft','...');hd.appendChild(tag);
 var bar=el('div');bar.style.margin='10px 0';c.appendChild(bar);
 var mo=el('div');c.appendChild(mo);mo.appendChild(el('div','empty','Reading...'));
 function show(r){mo.textContent='';bar.textContent='';
  if(r.error){mo.appendChild(el('div','empty',r.error));return}
  tag.textContent=(r.mode==='live'?'Live · texts customers':r.mode==='approve'?'Approve · texts wait on Approvals':r.mode==='off'?'Switched off':'Preview · shows who would get one, sends nothing')+(r.lights?' · Santa’s Lights too':' · Dunzo only');
  var b=el('button','btn sm','Read Jobber again now');b.onclick=function(){b.disabled=true;b.textContent='Reading Jobber...';api('/admin/dash/checkin-run',{}).then(show).catch(function(e){b.disabled=false;b.textContent='Read Jobber again now';alert(e.message)})};bar.appendChild(b);
  if(r.scanAt)bar.appendChild(el('span','sub','  Jobs read '+new Date(r.scanAt).toLocaleString('en-US',{timeZone:'America/Los_Angeles',weekday:'short',hour:'numeric',minute:'2-digit'})+' Pacific'));
  (r.errors||[]).forEach(function(x){mo.appendChild(el('div','sub','Could not read: '+x))});
  mo.appendChild(el('h3',null,'Latest'));
  if(!r.log.length)mo.appendChild(el('div','empty','Nothing yet. It works one customer at a time on minutes ending 6, in sending hours.'));
  else{var t=el('table','uh-t');mo.appendChild(t);var h=el('tr');['When','Customer','Why','Text','Status'].forEach(function(x){h.appendChild(el('th',null,x))});t.appendChild(h);
   r.log.forEach(function(e){var tr=el('tr');tr.appendChild(el('td',null,ciDay(e.at)+' '+new Date(e.at).toLocaleTimeString('en-US',{timeZone:'America/Los_Angeles',hour:'numeric',minute:'2-digit'})));
    tr.appendChild(el('td',null,'#'+e.jobNumber+' '+e.client+(e.account==='lights'?' (Lights)':'')));tr.appendChild(el('td','sub',e.why));var tt=el('td',null,e.text||'');tt.style.whiteSpace='pre-wrap';tr.appendChild(tt);tr.appendChild(el('td',null,e.status==='would send'?'Would send':e.status));t.appendChild(tr)})}
  mo.appendChild(el('h3',null,'Waiting customers'));
  if(!r.rows.length){mo.appendChild(el('div','empty',r.scanAt?'No approved job is waiting.':'Not read yet. Press Read Jobber again now.'));return}
  var t2=el('table','uh-t');mo.appendChild(t2);var h2=el('tr');['Job','Customer','Approved','Next visit','Check in','Last one'].forEach(function(x){h2.appendChild(el('th',null,x))});t2.appendChild(h2);
  r.rows.forEach(function(x){var tr=el('tr');tr.appendChild(el('td',null,'#'+x.job+' '+(x.title||'')));tr.appendChild(el('td',null,x.client+(x.account==='lights'?' (Lights)':'')));tr.appendChild(el('td',null,ciDay(x.approvedAt)));
   tr.appendChild(el('td',null,(x.next?ciDay(x.next):'Not booked')+(x.pushed?' · pushed '+x.pushed.days+' days'+(x.pushed.plan?' in the plan':''):'')));
   tr.appendChild(el('td',x.due?null:'sub',x.status));tr.appendChild(el('td','sub',x.last?ciDay(x.last.at)+(x.last.status==='would send'?' (would send)':''):''));t2.appendChild(tr)})}
 api('/admin/dash/checkin').then(show).catch(function(e){mo.textContent='';mo.appendChild(el('div','empty',e.message))})}
function vOtw(p,co){
 var c=el('div','card ops td');p.appendChild(c);
 var hd=el('div','td-hd');c.appendChild(hd);
 hd.appendChild(el('div',null,null,[el('h2',null,(co==='lights'?'Santa’s Lights':'Dunzo Gutters')+': on our way texts'),el('div','sub','When the crew marks a visit done in Jobber, the next customer is told the crew is on the way. Today’s, newest first.')]));
 var tag=el('span','td-draft','...');hd.appendChild(tag);
 var mo=el('div');c.appendChild(mo);mo.appendChild(el('div','empty','Reading...'));
 api('/admin/dash/otw').then(function(r){mo.textContent='';
  if(r.error){mo.appendChild(el('div','empty',r.error));return}
  tag.textContent=r.mode==='on'?'On · texts customers':r.mode==='off'?'Switched off':'Preview · writes down what it would send, sends nothing';
  var es=(r.log.entries||[]).filter(function(e){return e.account===co}).reverse();
  if(!es.length){mo.appendChild(el('div','empty','Nothing yet today. A text is due when the crew marks a visit done, or when they should leave the shop for the first visit (from 8am).'));return}
  var t=el('table','uh-t');mo.appendChild(t);
  var h=el('tr');['Time','Customer','Why now','Text','Status'].forEach(function(x){h.appendChild(el('th',null,x))});t.appendChild(h);
  es.forEach(function(e){var tr=el('tr');
   tr.appendChild(el('td',null,new Date(e.at).toLocaleTimeString('en-US',{timeZone:'America/Los_Angeles',hour:'numeric',minute:'2-digit'})));
   tr.appendChild(el('td',null,e.client));tr.appendChild(el('td','sub',e.why));tr.appendChild(el('td',null,e.text));
   tr.appendChild(el('td',null,e.status+(e.note?' ('+e.note+')':'')));t.appendChild(tr)})
 }).catch(function(e){mo.textContent='';mo.appendChild(el('div','empty',e.message))})}
var QBST={waiting:['Waiting 5 minutes','bl'],gathering:['Asking','wr'],drafted:['Draft made','ok'],team:['The team has it','bl'],handed:['Handed to the team','bd'],stopped:['Stopped','bl'],skipped:['Not for it','bl']};
var QBF=[['services','Service'],['street1','Street'],['zip','Zip'],['stories','Stories'],['homeSqft','Home sq ft'],['roofSqft','Roof sq ft'],['footprintSqft','Footprint sq ft'],['lf','Gutter feet'],['gutterSize','Gutter size'],['guardsOn','Guards on now'],['downspouts','Downspouts'],['trees','Trees'],['clogging','Clogging'],['lastClean','Last cleaned'],['panels','Solar panels'],['extras','Extras'],['condition','What is going on'],['fromPhotos','From the photos']];
var QBSRC={web:'Web form',internal:'Team lead form',call:'Phone call',text:'Text',lead:'New lead'};
function vQuoteBot(p){
 p.classList.add('wide');
 var c=el('div','card ops td');p.appendChild(c);
 var hd=el('div','td-hd');c.appendChild(hd);
 var hx=el('div',null,null,[el('h2',null,'Dunzo Gutters: Quote draft'),el('div','sub','Any new Dunzo lead that nobody has actioned within 5 minutes, whatever was said: web and lead forms, and calls or texts to the Dunzo line from someone wanting work quoted. Quote draft emails Kristina that it is on it, asks what the quote needs by text (photos only for repairs, installs, guards, damage and roofs), makes a draft quote in Jobber from the price book for Clark to check and send, and emails Kristina when the draft is ready.')]);hx.style.flex='1 1 0';hx.style.minWidth='0';hx.lastChild.style.whiteSpace='normal';hx.lastChild.style.overflow='visible';hd.appendChild(hx);
 var tag=el('span','td-draft','...');hd.appendChild(tag);
 var bar=el('div','cg-nav');bar.style.margin='10px 0';c.appendChild(bar);
 var run=el('button','btn sm','Look now (preview)');run.title='Finds new leads and works on one, in preview: sends nothing and changes nothing in Jobber or GoHighLevel';bar.appendChild(run);
 var mo=el('div');c.appendChild(mo);mo.appendChild(el('div','empty','Reading...'));
 run.onclick=function(){run.disabled=true;run.textContent='Looking...';api('/admin/dash/quotebot-run',{}).then(function(r){var st=r.ran&&r.ran.step;toast(st&&st.what?(st.lead+': '+String(st.what).slice(0,140)):(typeof st==='string'?st:'Nothing new'));render()}).catch(function(e){toast(e.message);run.disabled=false;run.textContent='Look now (preview)'})};
 api('/admin/dash/quotebot').then(function(r){mo.textContent='';
  if(r.error){mo.appendChild(el('div','empty',r.error));return}
  tag.textContent=r.mode==='live'?'Live · texts customers, makes drafts, emails Kristina':r.mode==='approve'?'Approve · texts wait on Approvals, drafts are made, Kristina is emailed':r.mode==='off'?'Switched off':'Preview · writes down what it would do, sends and emails nothing';
  var ls=r.leads||[];
  if(!ls.length){mo.appendChild(el('div','empty','No leads yet. New Dunzo leads from the last 24 hours, and calls or texts to the Dunzo line from someone wanting work quoted, show here.'));return}
  ls.forEach(function(row){var l=row.body||{};var st=QBST[l.status]||[l.status,'bl'];
   var box=el('div','card');box.style.margin='10px 0';box.style.padding='12px 14px';mo.appendChild(box);
   var top=el('div');top.style.display='flex';top.style.gap='10px';top.style.alignItems='center';top.style.flexWrap='wrap';box.appendChild(top);
   top.appendChild(el('b',null,l.name||'A lead'));top.appendChild(el('span','sub',(QBSRC[l.source]||l.source||'')+' · '+(l.leadAt?ago(l.leadAt):'')+(l.ranAs&&l.ranAs!==r.mode?' · last run in '+l.ranAs:'')));
   var pill=el('span','pill '+st[1]);pill.appendChild(el('i'));pill.appendChild(document.createTextNode(st[0]));top.appendChild(pill);
   if(typeof l.asks==='number')top.appendChild(el('span','sub','Asks: '+l.asks+' of '+((l.facts&&(l.facts.services||[]).some(function(x){return ['install','repair','guards','downspouts','fascia'].indexOf(x)>=0;}))?8:5)));
   if(l.photos&&l.photos.length||l.otherPhotos)top.appendChild(el('span','sub','Photos: '+((l.photos||[]).length)+(l.otherPhotos?' (+'+l.otherPhotos+' not viewable)':'')));
   var f=l.facts||{};var known=QBF.filter(function(k){var v=f[k[0]];return v!=null&&v!==''&&!(Array.isArray(v)&&!v.length)});
   if(known.length){var fl=el('div','sub');fl.style.marginTop='6px';fl.textContent=known.map(function(k){var v=f[k[0]];return k[1]+': '+(Array.isArray(v)?v.join(', '):typeof v==='boolean'?(v?'yes':'no'):String(v))}).join(' · ');box.appendChild(fl)}
   if(l.missing&&l.missing.length){var mi=el('div','sub');mi.style.marginTop='4px';mi.textContent='Still needed: '+l.missing.join('; ');box.appendChild(mi)}
   if(l.callNote){var cn=el('div','sub');cn.style.marginTop='4px';cn.textContent='The call: '+l.callNote;box.appendChild(cn)}
   var tx=(l.texts||[]).slice().reverse();
   if(tx.length){var t=el('table','uh-t');t.style.marginTop='8px';box.appendChild(t);var h=el('tr');['When','Kind','Text','Status'].forEach(function(x){h.appendChild(el('th',null,x))});t.appendChild(h);
    tx.forEach(function(e){var tr=el('tr');tr.appendChild(el('td',null,e.at?new Date(e.at).toLocaleString('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):''));tr.appendChild(el('td','sub',String(e.segment||'').replace('qb:','')));tr.appendChild(el('td',null,e.text));tr.appendChild(el('td',null,e.status));t.appendChild(tr)})}
   (l.emails||[]).forEach(function(m){var who=(m.to||[]).map(function(x){var n=String(x).split('@')[0];return n.charAt(0).toUpperCase()+n.slice(1)}).join(', ');var em=el('div','sub');em.style.marginTop='4px';em.textContent=(m.status==='would email'?'Would email ':'Emailed ')+who+': '+(m.lines||[m.subject]).join(' / ')+(m.status==='would email'?'':' ('+m.status+')');box.appendChild(em)});
   var q=l.quote;
   if(q){var qd=el('div');qd.style.marginTop='8px';box.appendChild(qd);
    var qt=q.preview?'Draft it would make':'Draft quote #'+q.quoteNumber;var head=el('div',null,null,[el('b',null,qt+': $'+Number(q.total||0).toLocaleString('en-US')+(q.options?' (options $'+Number(q.options).toLocaleString('en-US')+')':''))]);qd.appendChild(head);
    if(q.jobberWebUri){var a=el('a',null,' Open in Jobber');a.href=q.jobberWebUri;a.target='_blank';a.rel='noopener';head.appendChild(a)}
    var ul=el('ul','sub');ul.style.margin='4px 0 0 18px';(q.lines||[]).forEach(function(x){ul.appendChild(el('li',null,x.name+(x.qty>1?' x'+x.qty:'')+': $'+Number(x.price||0).toLocaleString('en-US')+(x.recommended?' (recommended)':' (option)')))});qd.appendChild(ul)}
   var lg=(l.log||[]).slice().reverse();
   if(lg.length){var d=el('details');d.style.marginTop='8px';d.appendChild(el('summary','sub','What it did ('+lg.length+')'));lg.forEach(function(x){d.appendChild(el('div','sub',new Date(x.at).toLocaleString('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+': '+x.what))});box.appendChild(d)}
   if(l.errors&&l.errors.length){box.appendChild(el('div','sub','Problems: '+l.errors.map(function(x){return x.what+(x.n>1?' (x'+x.n+')':'')}).join('; ')))}
  })
 }).catch(function(e){mo.textContent='';mo.appendChild(el('div','empty',e.message))})}
function llSeg(sg){sg=String(sg||'');return sg.indexOf('ll:ask:')===0?'Asking which light colour they want (Lights load, job '+sg.slice(7)+')':sg.indexOf('mat:ask:')===0?'Asking about guards or downspouts for the crew (Materials, job '+sg.slice(8)+')':''}
function llDay(d){return new Date(d+'T12:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',weekday:'short',month:'short',day:'numeric'})}
var LBOPEN={};
function lbFt(n){return Number(n||0).toLocaleString('en-US')}
function lbTag(b){if(!b||!b.tag)return null;var s=b.src==='photo'?'photo':b.src==='estimate'?'estimate':b.src==='team'?'tm':b.src==='call'?'call':b.src==='similar'?'sim':'';return el('span','lb-tag'+(s?' '+s:''),b.tag)}
function lbSimTag(m){var t=lbTag({tag:'similar jobs ('+m.n+'), check',src:'similar'});t.title='Similar finished jobs had '+(m.lo===m.hi?'all '+m.lo:m.lo+' to '+m.hi);return t}
function lbSimLine(r,co){var m=r.similar;if(!m)return null;var d=el('div','lb-sim');
 if(!m.on){d.appendChild(document.createTextNode('Suggestions from similar finished jobs are switched off (SIMILAR_JOBS).'));return d}
 var h=m.hist||{};var what=co==='dunzo'?(h.downspouts||0)+' with downspouts'+(h.gutterFt?', '+h.gutterFt+' with gutter feet':''):(h.roofFt||0)+' with roofline footage'+(h.permFt?', '+h.permFt+' with permanent footage':'');
 d.appendChild(lbTag({tag:'similar jobs',src:'similar'}));
 d.appendChild(document.createTextNode('Filled from similar finished jobs: '+(m.values||0)+' value'+(m.values===1?'':'s')+' on '+(m.jobs||0)+' job'+(m.jobs===1?'':'s')+' (history: '+(h.jobs||0)+' '+(co==='dunzo'?'Dunzo':'Lights')+' job'+(h.jobs===1?'':'s')+', '+what+(m.done?'':'; still reading back to July 2025')+'). Only unknown fields are filled; questions to customers are unchanged.'));
 return d}
function lbBits(bits,ft){var v=el('span','v');(bits||[]).forEach(function(b,i){var w=el('span');w.appendChild(el('b',ft&&i===0&&/ ft$/.test(b.t)?'ft':null,b.t));var t=lbTag(b);if(t){w.appendChild(document.createTextNode(' '));w.appendChild(t)}v.appendChild(w)});return v}
function lbModeText(m){return m==='live'?'Live':m==='approve'?'Approve':m==='off'?'Off':'Preview'}
function lbCheck(list){if(!list||!list.length)return null;var d=el('div','lb-chk');d.appendChild(el('b',null,'Still to check'));d.appendChild(document.createTextNode(list.join(' · ')));return d}
function lbSec(title,kids){var s=el('div','uh-sec');s.appendChild(el('h4',null,title));(kids||[]).forEach(function(k){if(k)s.appendChild(k)});return s}
function lbDzBody(j,box){var c=j.c;
 if(!c){box.appendChild(el('div','lb-chk',null,[el('b',null,'Not read yet'),document.createTextNode('The checklist for this job is read on the next check.')]));return}
 if(c.bring.length){var ul=el('ul','lb-br');c.bring.forEach(function(r){var li=el('li');li.appendChild(el('span','l',r.label));li.appendChild(lbBits(r.bits,r.label==='Gutter'));if(r.sub)li.appendChild(el('span','s',r.sub));ul.appendChild(li)});box.appendChild(ul)}
 else box.appendChild(el('div','lb-ad',c.kind==='clean'?'Nothing extra: a standard clean kit.':'Nothing listed yet.'));
 if(c.chips.length){var ch=el('div','lb-chips');c.chips.forEach(function(b,i){var x=el('span','lb-chip'+(i===0?' k':''),b.t);var t=lbTag(b);if(t){x.appendChild(document.createTextNode(' '));x.appendChild(t)}ch.appendChild(x)});box.appendChild(ch)}
 var k=lbCheck(c.check);if(k)box.appendChild(k)}
function lbDzMore(j){var c=j.c||{house:[],notes:[]};var x=el('div','lb-x');
 if(c.house&&c.house.length){var h=el('div','lb-house');c.house.forEach(function(t){var d=el('div');d.appendChild(el('span',null,t.label));d.appendChild(el('b',null,t.v==null?'?':t.v));if(t.tag)d.appendChild(el('div',null,null,[lbTag({tag:t.tag,src:/photo/.test(t.tag)?'photo':/estimate/.test(t.tag)?'estimate':/similar/.test(t.tag)?'similar':''})]));h.appendChild(d)});x.appendChild(lbSec('The house',[h]))}
 if(c.notes&&c.notes.length){var ul=el('ul');c.notes.forEach(function(n){ul.appendChild(el('li',null,n))});x.appendChild(lbSec('Notes for the crew',[ul]))}
 var w=[];w.push(el('p',null,(j.used&&j.used.length?'From '+j.used.join(', ')+'. ':'')+(j.photos?j.photos+' photo'+(j.photos>1?'s':'')+' looked at.':'No photos.')+(j.form?' Clark’s paper form read.':'')));if(c.sources)w.push(el('p',null,c.sources));
 x.appendChild(lbSec('Where it came from',w));
 var st=[el('p',null,'Status: '+j.status)];if(j.handsOff)st.push(el('p',null,'Left for Clark: '+j.handsOff));if(j.asked)st.push(el('p',null,'Asked: '+j.asked));else if(j.wouldAsk)st.push(el('p',null,'Would ask: '+j.wouldAsk));if(j.askBlocked)st.push(el('p',null,'Cannot ask: '+j.askBlocked));if(j.noAsk&&!j.asked)st.push(el('p',null,'No question: '+(j.noAsk==='booked before go live'?'booked before go live, the crew counts on site':j.noAsk)));if(j.problem)st.push(el('p',null,'Problem: '+j.problem));
 if(j.block){var det=el('details');det.appendChild(el('summary','sub','The block in Jobber'));det.appendChild(el('div','lb-pre',j.block));st.push(det)}
 x.appendChild(lbSec('In Jobber',st));return x}
function lbLlBody(j,box){var c=j.c;
 if(!c){box.appendChild(el('div','lb-chk',null,[el('b',null,'Not read yet'),document.createTextNode('The load for this job is read on the next check.')]));return}
 var bg=el('div','lb-big');
 if(c.kind==='permanent'){bg.appendChild(el('span',null,'Permanent'));bg.appendChild(el('b',c.feet?null:'unk',c.feet?lbFt(c.feet)+' ft':'? ft'));if(c.feet&&c.est)bg.appendChild(lbTag({tag:'estimate from photos',src:'estimate'}));if(c.feet&&c.sim)bg.appendChild(lbSimTag(c.sim));
  var tr=el('span',null,c.track?c.track+' track':c.suggested?c.suggested+' track':'Track colour ?');bg.appendChild(tr);if(!c.track&&c.suggested)bg.appendChild(lbTag({tag:'suggested from photos, check',src:'photo'}))}
 else{bg.appendChild(el('b',c.feet?null:'unk',c.feet?lbFt(c.feet)+' ft':'? ft'));var cl=el('span',null,c.colour?c.colour+' · '+c.colourWords:'colour ?');if(c.colour)cl.insertBefore(el('i','lb-sw '+c.colour),cl.firstChild);bg.appendChild(cl);if(c.feet&&c.est)bg.appendChild(lbTag({tag:'estimate from photos',src:'estimate'}));if(c.feet&&c.sim)bg.appendChild(lbSimTag(c.sim))}
 box.appendChild(bg);
 if(c.extras.length){var ch=el('div','lb-chips');c.extras.forEach(function(e){ch.appendChild(el('span','lb-chip',e))});box.appendChild(ch)}
 var k=lbCheck(c.check);if(k)box.appendChild(k)}
function lbLlMore(j){var c=j.c||{};var x=el('div','lb-x');
 var w=[];if(c.sources)w.push(el('p',null,c.sources));if(c.changed)w.push(el('p',null,'Changed: '+c.changed));w.push(el('p',null,j.photos?j.photos+' photo'+(j.photos>1?'s':'')+' looked at.':'No photos.'));if(j.sources&&!c.sources)w.push(el('p',null,j.sources));
 x.appendChild(lbSec('Where it came from',w));
 var st=[el('p',null,'Status: '+j.status)];if(j.line)st.push(el('p',null,(j.written?'Written: ':'Would write: ')+j.line));if(j.handsOff)st.push(el('p',null,'Left for Clark: '+j.handsOff));if(j.asked)st.push(el('p',null,'Asked: '+j.asked));else if(j.wouldAsk)st.push(el('p',null,'Would ask: '+j.wouldAsk));if(j.askBlocked)st.push(el('p',null,'Cannot ask: '+j.askBlocked));if(j.problem)st.push(el('p',null,'Problem: '+j.problem));
 x.appendChild(lbSec('In Jobber',st));return x}
function lbCard(j,o){var key=o.co+':'+j.jobId+':'+j.date;var cd=el('div','lb-card'+(LBOPEN[key]?' open':''));
 var tp=el('div','lb-top');tp.appendChild(el('span',null,null,[el('span','lb-tm',j.time),document.createTextNode((j.crew?' · '+j.crew:'')+(j.visitOf>1?' · visit '+j.visitNo+' of '+j.visitOf:''))]));tp.appendChild(el('span','lb-no','#'+j.job));cd.appendChild(tp);
 var nm=el('div');nm.appendChild(el('div','lb-nm',j.client));var kw=o.co==='dunzo'?(j.kind==='install'?'Install':j.kind==='parts'?'Parts':'Clean'):(j.kind==='permanent'?'Permanent':'Seasonal');nm.appendChild(el('div','lb-ad',kw+(j.street?' · '+j.street:'')));cd.appendChild(nm);
 if(o.co==='dunzo')lbDzBody(j,cd);else lbLlBody(j,cd);
 var ft=el('div','lb-ft');var left=el('span');
 if(j.card){var a=el('a',null,'Open card');a.href=j.card;a.target='_blank';a.rel='noopener noreferrer';a.title='The crew card for this job (team only)';a.onclick=function(e){e.stopPropagation()};left.appendChild(a)}
 ft.appendChild(left);var mr=el('span','more',LBOPEN[key]?'Less ▴':'Details ▾');ft.appendChild(mr);cd.appendChild(ft);
 var mx=null;function openUp(){mx=o.co==='dunzo'?lbDzMore(j):lbLlMore(j);mx.onclick=function(e){e.stopPropagation()};cd.insertBefore(mx,ft)}
 if(LBOPEN[key])openUp();
 cd.onclick=function(){LBOPEN[key]=!LBOPEN[key];cd.classList.toggle('open',!!LBOPEN[key]);mr.textContent=LBOPEN[key]?'Less ▴':'Details ▾';if(LBOPEN[key])openUp();else if(mx){mx.remove();mx=null}};
 return cd}
function lbT(k,v,warn){var t=el('span','lb-t'+(warn?' w':''));t.appendChild(el('span','k',k));if(typeof v==='string')t.appendChild(el('b',null,v));else v.forEach(function(x){if(x)t.appendChild(x)});return t}
function lbDzTotals(t,box){
 t.gutter.forEach(function(g){box.appendChild(lbT('Gutter',[el('b',null,lbFt(g.ft)+' ft'),el('span',null,g.what+' · + 20 a job ('+g.jobs+' job'+(g.jobs>1?'s':'')+')'),g.est?lbTag({tag:'has estimates',src:'estimate'}):null,g.sim?lbTag({tag:'has similar jobs',src:'similar'}):null]))});
 if(t.gutterToMeasure)box.appendChild(lbT('Gutter',t.gutterToMeasure+' to measure',true));
 t.downspouts.forEach(function(d){box.appendChild(lbT('Downspouts',[el('b',null,d.n+' × '+d.what),d.est?lbTag({tag:'check',src:'photo'}):null,d.sim?lbTag({tag:'has similar jobs',src:'similar'}):null]))});
 if(t.downspoutsToCount)box.appendChild(lbT('Downspouts',t.downspoutsToCount+' to count',true));
 if(t.filters)box.appendChild(lbT('Filters',[el('b',null,String(t.filters)),t.filtersEst?lbTag({tag:'default',src:'default'}):null,t.filtersSim?lbTag({tag:'has similar jobs',src:'similar'}):null]));
 t.guards.forEach(function(g){box.appendChild(lbT('Guards',[el('b',null,g.ft?lbFt(g.ft)+' ft':g.jobs+' job'+(g.jobs>1?'s':'')),el('span',null,g.what),g.est?lbTag({tag:'check',src:'photo'}):null,g.sim?lbTag({tag:'has similar jobs',src:'similar'}):null]))});
 if(t.cleans)box.appendChild(lbT('Cleans',String(t.cleans)));
 if(t.notRead)box.appendChild(lbT('Not read yet',String(t.notRead),true))}
function lbLlTotals(t,box){
 t.colours.forEach(function(c){var tt=lbT(c.words,[el('b',null,lbFt(c.withExtra)+' ft'),el('span',null,'('+lbFt(c.ft)+' + '+t.extraPct+'%, '+c.jobs+' job'+(c.jobs>1?'s':'')+')'),c.est?lbTag({tag:'has estimates',src:'estimate'}):null,c.sim?lbTag({tag:'has similar jobs',src:'similar'}):null]);tt.insertBefore(el('i','lb-sw '+c.code),tt.firstChild);box.appendChild(tt)});
 if(!t.colours.length&&!t.permanent.jobs)box.appendChild(lbT('Roofline','no footage yet',true));
 if(t.noFeet)box.appendChild(lbT('Roofline',t.noFeet+' without footage or colour',true));
 if(t.permanent.jobs)box.appendChild(lbT('Permanent',[el('b',null,t.permanent.ft?lbFt(t.permanent.ft)+' ft':'? ft'),el('span',null,t.permanent.jobs+' job'+(t.permanent.jobs>1?'s':'')+(t.permanent.noTrack?', '+t.permanent.noTrack+' no track colour':'')),t.permanent.est?lbTag({tag:'has estimates',src:'estimate'}):null,t.permanent.sim?lbTag({tag:'has similar jobs',src:'similar'}):null]));
 if(t.extras.length)box.appendChild(lbT('Extras',t.extras.join(', ')));
 if(t.notRead)box.appendChild(lbT('Not read yet',String(t.notRead),true))}
function lbPage(p,o){
 var wrap=el('div','uh lb');p.appendChild(wrap);wrap.appendChild(el('div','lb-empty','Reading...'));
 function load(fresh){api(o.path+(fresh?'?fresh=1':'')).then(draw).catch(function(e){wrap.textContent='';wrap.appendChild(el('div','lb-empty',e.message))})}
 function draw(r){wrap.textContent='';
  if(r.error){wrap.appendChild(el('div','lb-empty',r.error));return}
  var b=r.board,v=r.visits||{};
  var hd=el('div','uh-hd');wrap.appendChild(hd);
  var hl=el('div');hl.appendChild(el('h2','uh-title',o.title));hl.appendChild(el('p','uh-lede',o.lede));
  var meta=el('div','lb-meta');meta.appendChild(el('span','lb-mode '+(r.mode||'preview'),lbModeText(r.mode)));meta.title=o.modeWhy(r);
  meta.appendChild(el('span',null,(v.at?'Visits read '+uhAgo(v.at):'Visits not read')+(r.scannedAt?' · jobs read '+uhAgo(r.scannedAt):'')+(r.scanning?' · reading the job list now':'')));
  if(v.error)meta.appendChild(el('span','lb-warn',v.error+(v.read?' (showing the last read)':' (days from the job list, no times)')));
  hl.appendChild(meta);hd.appendChild(hl);
  var act=el('div','lb-act');hd.appendChild(act);
  var rf=el('button','btn sm','Refresh');rf.title='Reads the visits from Jobber again (one read) and shows the latest checklists';rf.onclick=function(){rf.disabled=true;rf.textContent='Reading...';load(true)};act.appendChild(rf);
  var run=el('button','btn sm','Read next jobs');run.title='Reads the job list or the next two jobs now, in preview: writes nothing to Jobber, asks and texts nobody';act.appendChild(run);
  run.onclick=function(){run.disabled=true;run.textContent='Reading...';api(o.runPath,{}).then(function(x){var y=x.ran||{};toast(y.scanned?y.scanned:(y.jobs&&y.jobs.length?y.jobs.map(function(q){return 'job '+q.job+': '+q.did}).join('; '):'Nothing due'));load(false)}).catch(function(e){toast(e.message);run.disabled=false;run.textContent='Read next jobs'})};
  var k=el('div','lb-kpis');wrap.appendChild(k);
  [[b.kpis.week,'Jobs in the next 7 days',''],[b.kpis.toCheck,'Still to check','warn'],[b.kpis.estimates,'Estimates to check','bad'],[b.unbooked.length,'Not on the schedule yet','']].forEach(function(x){k.appendChild(el('div','uh-k'+(x[0]&&x[2]?' '+x[2]:''),null,[el('div','n',String(x[0])),el('div','l',x[1])]))});
  var sl=lbSimLine(r,o.co);if(sl)wrap.appendChild(sl);
  if(!b.days.length)wrap.appendChild(el('div','lb-empty',r.scannedAt?'Nothing on the schedule from today.':'The job list has not been read yet. Press Read next jobs, or wait for the next run.'));
  b.days.forEach(function(d){var box=el('div','lb-day'+(d.rel==='Today'?' today':''));wrap.appendChild(box);
   var crews={};d.jobs.forEach(function(j){if(j.crew&&j.crew!=='No crew on it yet')j.crew.split(', ').forEach(function(c){crews[c]=1})});
   var dh=el('div','lb-dh');var dt=el('div','lb-dt',d.label);if(d.rel)dt.appendChild(el('span','lb-rel',d.rel));dh.appendChild(dt);
   dh.appendChild(el('div','lb-ds',d.jobs.length+' job'+(d.jobs.length>1?'s':'')+(Object.keys(crews).length?' · crew: '+Object.keys(crews).join(', '):'')));box.appendChild(dh);
   var tt=el('div','lb-tot');if(o.co==='dunzo')lbDzTotals(d.totals,tt);else lbLlTotals(d.totals,tt);if(tt.childNodes.length)box.appendChild(tt);
   var g=el('div','lb-jobs');box.appendChild(g);d.jobs.forEach(function(j){g.appendChild(lbCard(j,o))})});
  if(b.unbooked.length){var un=el('details','lb-un');un.appendChild(el('summary',null,'Not on the schedule yet ('+b.unbooked.length+')'));
   b.unbooked.forEach(function(u){var row=el('div','lb-ur');var kw=o.co==='dunzo'?(u.kind==='install'?'Install':u.kind==='parts'?'Parts':'Clean'):(u.kind==='permanent'?'Permanent':'Seasonal');
    row.appendChild(el('div','grow',null,[el('b',null,u.client),document.createTextNode(' · #'+u.job+' · '+kw)]));
    var pl=u.planned?(u.planned.indexOf('Planned ')===0?'Atlas plans '+llDay(u.planned.slice(8,18))+u.planned.slice(18):u.planned):'';
    row.appendChild(el('span','sub',(u.note?u.note+' · ':'')+(pl?pl+' · ':'')+(u.check==null?'not read yet':u.check?u.check+' to check':'ready')));
    if(u.card){var a=el('a',null,'Open card');a.href=u.card;a.target='_blank';a.rel='noopener noreferrer';row.appendChild(a)}
    un.appendChild(row)});wrap.appendChild(un)}
  var tx=el('details','lb-un');tx.appendChild(el('summary',null,o.textTitle(r)));var tb=el('div','lb-txt');tx.appendChild(tb);
  var pv=el('div','cs-b');pv.textContent=r.preview||o.noText;tb.appendChild(pv);
  if(r.firstText)tb.appendChild(el('div','sub','First text after going to approve or live: '+r.firstText));
  (o.log(r)||[]).slice(0,3).forEach(function(t){var d=el('div','sub');d.style.marginTop='4px';d.style.whiteSpace='normal';d.textContent=llDay(t.date)+': '+(t.status==='sent'?'sent to the number ending '+t.to:t.status==='would text'?'would have texted (preview)':t.status==='nothing'?'nothing to send':t.status+(t.error?' ('+t.error+')':''));tb.appendChild(d)});
  wrap.appendChild(tx);
  jlPanel(wrap,o.co);
  wrap.appendChild(el('div','uh-foot',(b.pastCount?b.pastCount+' past job'+(b.pastCount>1?'s are':' is')+' not shown; their records are kept for learning. ':'')+'For the team only. Nothing on this page is sent to a customer.'))}
 load(false)}
function jlPanel(wrap,co){var d0=el('details','lb-un');var sm=el('summary',null,'What the Nest has learned');d0.appendChild(sm);var bx=el('div','lb-txt');d0.appendChild(bx);var got=false;
 d0.addEventListener('toggle',function(){if(!d0.open||got)return;got=true;jlLoad(bx,sm,co)});wrap.appendChild(d0)}
function jlLoad(bx,sm,co){bx.textContent='';bx.appendChild(el('div','sub','Reading...'));
 api('/admin/dash/joblearn?co='+co).then(function(d){bx.textContent='';
  var used=d.lessons.filter(function(l){return l.status==='used'&&!l.off}).length;
  sm.textContent='What the Nest has learned ('+d.lessons.length+' lesson'+(d.lessons.length===1?'':'s')+', '+used+' in use)';
  var c=d.counts;bx.appendChild(el('div','sub',(d.on?'':'Switched off (JOB_LEARN). ')+c.compared+' finished job'+(c.compared===1?'':'s')+' compared'+(c.weak?', '+c.weak+' read too late to count':'')+(c.settling?', '+c.settling+' settling':'')+(c.notDone?', '+c.notDone+' not done yet':'')+'. A lesson needs '+d.min+' jobs before it is used. '+(d.builtAt?'Lessons built '+uhAgo(d.builtAt)+'.':'Lessons not built yet.')));
  if(!d.lessons.length)bx.appendChild(el('div','sub','Nothing learned yet: lessons appear once finished jobs are compared.'));
  d.lessons.forEach(function(l){var row=el('div','jl-row');var top=el('div','jl-top');top.appendChild(el('div','jl-t',l.text));top.appendChild(el('span','jl-chip',l.jobs+' job'+(l.jobs===1?'':'s')));row.appendChild(top);
   var how=l.type==='num'&&l.medianPct!=null?'Off by median '+(l.medianPct>0?'+':'')+l.medianPct+'%'+(l.medianOff!=null?' ('+(l.medianOff>0?'+':'')+l.medianOff+(l.unit==='ft'?' ft':'')+')':''):'Wrong on '+(l.wrong+l.missed)+' of '+l.jobs;
   var st=l.off?'Switched off':l.status==='used'?'Used in reads':l.status==='on track'?'On track':l.status==='not used'?'Shown only: nothing was found before these jobs, so it never goes into a read':'Too few jobs ('+l.jobs+' of '+d.min+')';
   row.appendChild(el('div','sub',how+' · '+st));
   var b=el('button','btn sm',l.off?'Switch on':'Switch off');b.onclick=function(){if(!confirm(l.off?'Use this lesson again in new reads?':'Stop using this lesson in new reads?'))return;b.disabled=true;api('/admin/dash/joblearn-off',{id:l.id,off:!l.off}).then(function(){jlLoad(bx,sm,co)}).catch(function(e){b.disabled=false;toast(e.message)})};row.appendChild(b);
   if(l.lines&&l.lines.length){var dd=el('details','jl-jobs');dd.appendChild(el('summary',null,'Jobs behind it ('+l.lines.length+')'));l.lines.forEach(function(x){dd.appendChild(el('div','sub',x))});row.appendChild(dd)}
   bx.appendChild(row)});
  if(d.jobs.length){var jd=el('details','jl-jobs');jd.appendChild(el('summary',null,'Jobs compared ('+d.jobs.length+')'));d.jobs.forEach(function(j){var r=el('div','jl-row');r.appendChild(el('div','jl-t','#'+j.job+' '+j.client+' · '+j.kind+' · '+j.status+(j.doneAt?' · done '+llDay(j.doneAt.slice(0,10)):'')+(j.weak?' · read after the job, not counted':'')));j.lines.forEach(function(x){r.appendChild(el('div','sub',x))});jd.appendChild(r)});bx.appendChild(jd)}
  var nx=el('button','btn sm','Compare next job');nx.title='Compares the next finished job now: reads Jobber and CompanyCam, writes nothing to them';nx.onclick=function(){nx.disabled=true;nx.textContent='Comparing...';api('/admin/dash/joblearn-run',{co:co}).then(function(x){var y=x.ran||{};toast(y.did?y.did:(y.jobs&&y.jobs.length?y.jobs.map(function(q){return 'job '+q.job+': '+q.did}).join('; '):'Nothing due'));jlLoad(bx,sm,co)}).catch(function(e){toast(e.message);nx.disabled=false;nx.textContent='Compare next job'})};bx.appendChild(nx)
 }).catch(function(e){bx.textContent='';bx.appendChild(el('div','sub',e.message))})}
function vLightsLoad(p){lbPage(p,{co:'lights',path:'/admin/dash/lightsload',runPath:'/admin/dash/lightsload-run',title:'Lights load',
 lede:'What each install on the schedule needs on the truck, day by day: roofline feet by colour, extras and permanent track. Tap a job for where it came from.',
 modeWhy:function(r){return r.mode==='live'?'Writes Jobber, texts Tyler, asks customers':r.mode==='approve'?'Writes Jobber, texts Tyler, questions wait on Approvals':r.mode==='off'?'Switched off':'Writes, asks and texts nothing'},
 textTitle:function(r){var at=dzClock(r.at);return (r.mode==='approve'||r.mode==='live'?'Text to ':'Would text ')+r.lead+' at '+at+' Pacific, for '+r.tomorrow.label},noText:'No Lights jobs tomorrow, so nothing would be sent.',log:function(r){return r.tylerLog}})}
function vMaterials(p){lbPage(p,{co:'dunzo',path:'/admin/dash/materials',runPath:'/admin/dash/materials-run',title:'Materials',
 lede:'What each Dunzo job on the schedule needs, day by day: gutter feet as measured + 20, downspouts, guards, filters and parts. Tap a job for the house, notes and sources.',
 modeWhy:function(r){return r.mode==='live'?'Writes Jobber, texts Sam, asks customers':r.mode==='approve'?'Writes Jobber, texts Sam, questions wait on Approvals':r.mode==='off'?'Switched off':'Writes, asks and texts nothing'},
 textTitle:function(r){var at=dzClock(r.at);return (r.mode==='approve'||r.mode==='live'?'Text to ':'Would text ')+r.lead+' at '+at+' Pacific'},noText:'No new or changed checklists since the last text, so nothing would be sent.',log:function(r){return r.samLog}})}
var CSDAY='today';
function vCrewSheet(p,co){
 var c=el('div','card ops td');p.appendChild(c);
 var hd=el('div','td-hd');c.appendChild(hd);
 hd.appendChild(el('div',null,null,[el('h2',null,(co==='lights'?'Santa’s Lights':'Dunzo Gutters')+': morning crew sheet'),el('div','sub','What the crew lead gets each morning: the stops in order with notes, phones and a Maps route, read from Jobber as it stands.')]));
 var tag=el('span','td-draft','...');hd.appendChild(tag);
 var bar=el('div','cg-nav');bar.style.margin='10px 0';c.appendChild(bar);
 [['today','Today'],['tomorrow','Tomorrow']].forEach(function(x){var b=el('button','btn sm'+(CSDAY===x[0]?' on':''),x[1]);if(CSDAY===x[0]){b.style.background='var(--ink,#111)';b.style.color='var(--bg,#fff)'}b.onclick=function(){CSDAY=x[0];render()};bar.appendChild(b)});
 var mo=el('div');c.appendChild(mo);mo.appendChild(el('div','empty','Reading Jobber...'));
 api('/admin/dash/crewsheet?co='+co+'&day='+CSDAY).then(function(r){mo.textContent='';
  if(r.error){mo.appendChild(el('div','empty',r.error));return}
  tag.textContent=r.mode==='on'?'On · texted to '+r.sheet.lead+' at '+r.at+' Pacific':r.mode==='off'?'Switched off':'Preview · built at '+r.at+' Pacific, sends nothing';
  if(r.sent&&CSDAY==='today')mo.appendChild(el('div','sub',r.sent.error?'This morning: did not go ('+r.sent.error+')':r.sent.sent?'This morning: sent in '+r.sent.sent+' text'+(r.sent.sent>1?'s':'')+' to the number ending '+r.sent.to:'This morning: built, not sent ('+r.sent.stops+' stops)'));
  var sh=r.sheet;
  if(!sh.stops.length){mo.appendChild(el('div','empty','Nothing on '+sh.lead+'’s calendar '+(CSDAY==='today'?'today':'tomorrow')+'.'+(sh.other?' ('+sh.other+' visit'+(sh.other>1?'s':'')+' for others.)':'')));return}
  if(sh.other)mo.appendChild(el('div','sub',sh.other+' other visit'+(sh.other>1?'s':'')+' that day '+(sh.other>1?'are':'is')+' for someone else, so not on this sheet.'));
  var ph=el('div','cs-ph');mo.appendChild(ph);
  sh.text.forEach(function(t){var b=el('div','cs-b');b.textContent=t;ph.appendChild(b)})
 }).catch(function(e){mo.textContent='';mo.appendChild(el('div','empty',e.message))})}
function dzFrom(r){var K={'new':'New: books this day','move':'Moves here','stay':'Stays where it is','locked':'Locked','roll':'Not finished today: rolled over here'};
 function cities(st){var c={};st.forEach(function(s){if(s.city&&!s.fixed)c[s.city]=(c[s.city]||0)+1});return Object.keys(c).sort(function(a,b){return c[b]-c[a]}).slice(0,3).join(', ')}
 var days=r.days.map(function(x){var st=x.stops.map(function(s){var w=K[s.kind]+(s.was?' (was '+s.was+')':'')+(s.pushedDays&&s.kind!=='roll'?'. Pushed '+s.pushedDays+' day'+(s.pushedDays>1?'s':'')+' later':'')+(s.late?'. Past 2 weeks: due '+s.by:'. Due by '+s.by)+'. '+s.why;
   return {client:s.client,street:s.street,city:s.city,zip:'',lat:s.lat,lng:s.lng,start:dzClock(s.startMin),startMin:s.startMin,min:s.min,drive:s.driveMin,why:w,jobs:[s.jobNumber],total:0,quirks:[],kind:s.kind,late:s.late}});
  (x.fixed||[]).forEach(function(f){st.push({client:f.client||'Booked visit',street:'',city:'',zip:'',lat:f.lat,lng:f.lng,start:f.start,startMin:f.startMin,min:f.min,drive:0,why:'Clark’s visit, never moved',jobs:f.jobNumber?[f.jobNumber]:[],fixed:true,total:0,quirks:[]})});
  st.sort(function(a,b){return a.startMin-b.startMin});
  var work=0;st.forEach(function(s){work+=s.min});
  return {date:x.date,crew:1,area:cities(st)||'Clark’s visits',work:work,drive:x.driveMin,stops:st}});
 return {shop:{lat:38.59792,lng:-121.26121,address:'11440 Sunrise Gold Cir #20, Rancho Cordova'},notes:r.rules,unplaced:(r.held||[]).concat(r.unplaced||[]),days:days}}
function dzTexts(mo,t){if(!t)return;var lg=t.log||[];
 var b=el('div','td-crew');b.style.margin='10px 0';mo.appendChild(b);
 b.appendChild(el('div','td-ch',null,[el('b',null,'Customer texts about their day ('+(t.mode==='off'?'switched off':t.mode==='approve'?'wait on Approvals':'live')+(t.blackout==='send'?', also on days off':'')+')')]));
 if(!lg.length){b.appendChild(el('div','sub',t.mode==='off'?'Off: customers are not texted when their job is booked or moved. Switch Dunzo booking texts on in Settings.':'Nothing yet. A text is written once the evening run is done, one customer a run in sending hours.'));return}
 lg.slice(0,20).forEach(function(x){b.appendChild(el('div','td-st',null,[el('div','grow',null,[el('b',null,'#'+x.jobNumber+' '+x.client+': '+(x.status==='queued'?(x.kind==='moved'?'told it moved':'told it is booked'):'not texted')),el('div','sub',new Date(x.at).toLocaleString('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+(x.date?' · for '+x.date:'')+' · '+x.why),x.text?el('div','sub',x.text):el('span')])]))})}
function dzChanges(mo,r){var rl=r.rolled||[],pu=r.pushed||[],lg=r.log||[];
 mo.appendChild(el('div','sub',(r.tomorrowOpen?'Worked out before 4:30pm: tomorrow was open for the app’s own visits.':'Worked out with tomorrow locked.')+(r.replanned?' The 4:30pm cut off came before all of tomorrow’s changes were made, so it was worked out again with tomorrow as it stood.':'')));
 if(!rl.length&&!pu.length&&!lg.length)return;
 var b=el('div','td-crew');b.style.margin='10px 0';mo.appendChild(b);
 if(rl.length){b.appendChild(el('div','td-ch',null,[el('b',null,'Rolled over (not finished on the day)')]));rl.forEach(function(x){b.appendChild(el('div','td-st',null,[el('div','grow',null,[el('b',null,'#'+x.jobNumber+' '+x.client),el('div','sub',x.from+' to '+x.to)])]))})}
 if(pu.length){b.appendChild(el('div','td-ch',null,[el('b',null,'Pushed later')]));pu.forEach(function(x){b.appendChild(el('div','td-st',null,[el('div','grow',null,[el('b',null,'#'+x.jobNumber+' '+x.client),el('div','sub',x.from+' to '+x.to+', '+x.days+' day'+(x.days>1?'s':'')+' later')])]))})}
 if(lg.length){b.appendChild(el('div','td-ch',null,[el('b',null,'Tonight in Jobber ('+lg.length+')')]));lg.slice().reverse().forEach(function(x){b.appendChild(el('div','td-st',null,[el('div','grow',null,[el('b',null,'#'+x.jobNumber+' '+x.client+': '+x.kind),el('div','sub',new Date(x.at).toLocaleTimeString('en-US',{timeZone:'America/Los_Angeles',hour:'numeric',minute:'2-digit'})+' · '+(x.from||'')+(x.to?' to '+x.to:'')+(x.note?' · '+x.note:''))])]))})}}
function dzClock(m){var h=Math.floor(m/60),mm=m%60;return (((h+11)%12)+1)+':'+(mm<10?'0':'')+mm+(h<12?'am':'pm')}
function dzKpis(r){return function(){var c=r.counts||{};return [[String((c['new']||0)+(c.move||0)),(c['new']||0)+' to book, '+(c.move||0)+' to move'],[String(c.roll||0)+' + '+String(c.pushed||0),'rolled over from today + pushed later'],[String(c.stay||0)+' + '+String(c.locked||0),'staying put + locked ('+(r.tomorrowOpen?'today':'today, tomorrow')+')'],[String(c.late||0),'past 2 weeks from approval'],[String((r.held||[]).length+(r.unplaced||[]).length),'left for Clark or no room']]}}
function vDzAuto(p){
 var c=el('div','card ops td');p.appendChild(c);
 var hd=el('div','td-hd');c.appendChild(hd);
 hd.appendChild(el('div',null,null,[el('h2',null,'Dunzo Gutters: the app’s schedule'),el('div','sub','Every approved job given a day and time by route, around Clark’s own visits. Worked out every evening from the start time in Settings (4:05pm Pacific). Until 4:30pm the app may still move its own visits for tomorrow; at and after 4:30pm nothing for tomorrow changes, because Jobber’s reminders go at 5pm. Today’s app visits the crew did not finish roll over to the next open slot.')]));
 var tag=el('span','td-draft','...');hd.appendChild(tag);
 var bar=el('div');bar.style.margin='10px 0';c.appendChild(bar);
 var mo=el('div');c.appendChild(mo);mo.appendChild(el('div','empty','Reading the saved plan...'));
 function show(r){mo.textContent='';bar.textContent='';
  tag.textContent=r.mode==='live'?'Live · books visits in Jobber':r.mode==='off'?'Switched off':'Trial · works it out, books nothing';
  var b=el('button','btn sm','Work it out again now');b.onclick=function(){b.disabled=true;b.textContent='Reading Jobber...';api('/admin/dash/dzsched-run',{}).then(function(x){x.mode=r.mode;x.texts=r.texts;show(x)}).catch(function(e){b.disabled=false;b.textContent='Work it out again now';alert(e.message)})};bar.appendChild(b);
  if(r.at)bar.appendChild(el('span','sub','  Worked out '+new Date(r.at).toLocaleString('en-US',{timeZone:'America/Los_Angeles',weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' Pacific'+(r.crew&&r.crew.length?' · crew: '+r.crew.join(', '):'')));
  if(r.none){mo.appendChild(el('div','empty','Not worked out yet. It runs at '+(r.schedAt||'4:05pm')+' Pacific, or press Work it out again now.'));return}
  if(r.error){mo.appendChild(el('div','empty',r.error));return}
  dzChanges(mo,r);dzTexts(mo,r.texts);
  var d=dzFrom(r);if(!d.days.length){mo.appendChild(el('div','empty','Nothing is waiting to be scheduled.'));tdUnplaced(mo,d);return}
  tdRender(mo,d,{key:'dz',unit:'jobs',kpis:dzKpis(r)})}
 api('/admin/dash/dzsched').then(show).catch(function(e){mo.textContent='';mo.appendChild(el('div','empty',e.message))})}
var TDS={},TDVIEW='map',LFQ=[],TDC=['#c8102e','#0b7a4b','#1d5fd1','#b45309'];
function lfx(cb){if(window.L&&window.L.map)return cb();LFQ.push(cb);if(LFQ.length>1)return;var k=document.createElement('link');k.rel='stylesheet';k.href='https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css';document.head.appendChild(k);var s=document.createElement('script');s.src='https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js';s.onload=function(){var q=LFQ;LFQ=[];q.forEach(function(f){f()})};s.onerror=function(){var q=LFQ;LFQ=[];q.forEach(function(f){f(new Error('map'))})};document.head.appendChild(s)}
function tdDark(){var t=document.documentElement.getAttribute('data-theme');return t==='dark'||(t!=='light'&&!!window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches)}
function tdMap(box){if(box._m)box._m.remove();var m=L.map(box,{scrollWheelZoom:false});L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap contributors'}).addTo(m);box.classList.toggle('dk',tdDark());box._m=m;return m}
function tdEsc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function tdPin(n,col){return L.divIcon({className:'mpw',html:'<div class="mp" style="background:'+col+'">'+n+'</div>',iconSize:[26,26],iconAnchor:[13,13],popupAnchor:[0,-12]})}
function tdShop(){return L.divIcon({className:'mpw',html:'<div class="mshop" title="Shop">&#8962;</div>',iconSize:[30,30],iconAnchor:[15,15],popupAnchor:[0,-14]})}
function tdTip(s,x,n,col,o,allMode){var h='<div class="tt"><div class="tt-h">'+(n?'<span class="tt-n" style="background:'+col+'">'+n+'</span>':'')+'<b>'+tdEsc(s.client)+'</b></div>';
 h+='<div class="tt-m">'+tdNice(x.date)+' · crew '+x.crew+' · '+tdEsc(s.start)+' · '+s.min+' min</div>';
 h+='<div class="tt-a">'+tdEsc([s.street,s.city].filter(Boolean).join(', '))+(s.jobs&&s.jobs.length?' · job '+tdEsc(s.jobs.join(', ')):'')+'</div><div class="tt-p">';
 if(s.tier===0)h+='<span class="tp first">Priority: HOA rule or asked first</span>';else if(s.tier===1)h+='<span class="tp hoa">HOA area'+(s.hoa?': '+tdEsc(s.hoa):'')+'</span>';
 if(s.by)h+='<span class="tp t">Done by '+tdNice(s.by).replace(/^\w+, /,'')+'</span>';if(s.total&&o.unit==='jobs')h+='<span class="tp">$'+Math.round(s.total).toLocaleString('en-US')+'</span>';
 h+='<span class="tp">'+tdEsc(s.why)+'</span></div>';
 var nq=s.quirks?s.quirks.length:0;
 if(allMode)h+='<div class="tt-f">'+(nq?nq+' crew note'+(nq>1?'s':'')+'. ':'')+'Click the pin to open this day’s route</div>';
 else h+='<div class="tt-more">'+(nq?nq+' crew note'+(nq>1?'s':'')+' · ':'')+'Click the pin to see more ›</div>';
 return h+'</div>'}
function tdHue(i,n){return 'hsl('+Math.round(n>1?i/(n-1)*230:0)+',70%,45%)'}
var MKTAB='year',MKD=null,MKDIRTY=false,MKOPEN=null,MKPF='all';
var MKCOL={dunzo:'var(--blue)',lights:'#c8102e',both:'var(--vio)'},MKNAME={dunzo:'Dunzo Gutters',lights:'Santa’s Lights',both:'Both companies'};
var MKMON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function mkShow(co){return ACC==='all'||co===ACC||co==='both'}
function mkFrac(d,y){if(!d)return null;var t=Date.parse(d+'T12:00:00Z'),a=Date.UTC(y,0,1),b=Date.UTC(y+1,0,1);return Math.max(0,Math.min(1,(t-a)/(b-a)))}
function mkMonday(){var d=new Date();var w=d.getUTCDay();d.setUTCDate(d.getUTCDate()+((8-w)%7||7));return d.toISOString().slice(0,10)}
function mkId(){return Math.random().toString(36).slice(2,10)}
function vMkplan(p){p.classList.add('wide');
 var c=el('div','card ops td mk');p.appendChild(c);
 var hd=el('div','td-hd');c.appendChild(hd);
 hd.appendChild(el('div',null,null,[el('h2',null,'Marketing plan'),el('div','sub','Promos, the content rhythm and posts to edit, for both companies. A plan only: nothing here texts, posts or emails anyone.')]));
 var sv=el('button','btn pri','Save changes');sv.disabled=true;hd.appendChild(el('div','mk-hr',null,[el('span','td-draft','Draft'),sv]));
 function dirty(){MKDIRTY=true;sv.disabled=false;sv.textContent='Save changes'}
 sv.onclick=function(){sv.disabled=true;sv.textContent='Saving...';api('/admin/dash/mkplan',{plan:MKD}).then(function(d){MKD=d;MKDIRTY=false;sv.textContent='Saved';toast('Marketing plan saved');draw()}).catch(function(e){sv.disabled=false;sv.textContent='Save changes';toast(e.message)})};
 var vt=el('div','td-vt');c.appendChild(vt);var body=el('div');c.appendChild(body);
 [['year','Year of promos'],['rhythm','Content rhythm'],['posts','Posts to edit']].forEach(function(x){var b=el('button','td-vb'+(MKTAB===x[0]?' on':''),x[1]);b.onclick=function(){MKTAB=x[0];Array.prototype.forEach.call(vt.children,function(k){k.classList.remove('on')});b.classList.add('on');draw()};vt.appendChild(b)});
 body.appendChild(el('div','empty','Loading...'));
 (MKD&&MKDIRTY?Promise.resolve(MKD):api('/admin/dash/mkplan')).then(function(d){MKD=d;['promos','posts','pillars','rhythm','months'].forEach(function(k){MKD[k]=MKD[k]||[]});MKD.promos.forEach(function(x){if(!x.id)x.id=mkId()});if(MKDIRTY)dirty();draw()}).catch(function(e){body.textContent='';body.appendChild(el('div','empty',e.message))});
 function draw(){body.textContent='';if(!MKD)return;({year:drawYear,rhythm:drawRhythm,posts:drawPosts})[MKTAB]()}
 function drawYear(){var y=MKD.year||2027;
  var lg=el('div','mk-leg');[['lights','Santa’s Lights'],['dunzo','Dunzo Gutters'],['both','Both']].forEach(function(x){if(!mkShow(x[0])&&x[0]!=='both')return;var i=el('i');i.style.background=MKCOL[x[0]];lg.appendChild(el('span',null,null,[i,document.createTextNode(x[1])]))});lg.appendChild(el('span','mk-dash',null,[el('i'),document.createTextNode('Idea, not decided yet')]));body.appendChild(lg);
  var g=el('div','mk-g');body.appendChild(g);
  var mh=el('div','mk-months');MKMON.forEach(function(m){mh.appendChild(el('div',null,m))});g.appendChild(el('div','mk-l mk-yh',String(y)));g.appendChild(mh);
  var now=mkFrac(new Date().toISOString().slice(0,10),y);
  ['lights','dunzo','both'].forEach(function(k){var list=MKD.promos.filter(function(x){return x.co===k&&mkShow(x.co)}).sort(function(a,b){return (a.start||'9').localeCompare(b.start||'9')});if(!list.length)return;
   var sh=el('div','mk-sec',MKNAME[k]);sh.style.color=MKCOL[k];g.appendChild(sh);g.appendChild(el('div','mk-secr'));
   list.forEach(function(pr){var lab=el('div','mk-l'+(MKOPEN===pr.id?' on':''),null,[el('b',null,pr.name||'New promo'),el('span','mk-st '+pr.status,pr.status==='idea'?'Idea':pr.status==='draft'?'Draft':pr.status==='ready'?'Ready':pr.status==='running'?'Running':'Done')]);
    var tr=el('div','mk-tr');for(var i=0;i<12;i++)tr.appendChild(el('i'));if(now!=null&&now>0&&now<1){var nl=el('b','mk-now');nl.style.left=(now*100)+'%';tr.appendChild(nl)}
    var a=mkFrac(pr.start,y),b=mkFrac(pr.end||pr.start,y);if(a!=null){var bar=el('div','mk-bar'+(pr.status==='idea'?' idea':''),pr.offer?pr.offer.split('.')[0]:'');bar.style.left=(a*100)+'%';bar.style.width=Math.max(1.2,(b-a)*100)+'%';bar.style.background=pr.status==='idea'?'transparent':MKCOL[k];bar.style.borderColor=MKCOL[k];if(pr.status==='idea')bar.style.color=MKCOL[k];bar.title=pr.name+' · '+pr.start+(pr.end?' to '+pr.end:'');tr.appendChild(bar)}
    lab.onclick=tr.onclick=function(){MKOPEN=MKOPEN===pr.id?null:pr.id;draw()};g.appendChild(lab);g.appendChild(tr);
    if(MKOPEN===pr.id){var f=el('div','mk-ed');g.appendChild(f);mkForm(f,pr)}})});
  var add=el('button','btn','+ Add a promo');add.style.marginTop='14px';add.onclick=function(){var pr={id:mkId(),co:ACC==='all'?'both':ACC,name:'New promo',start:y+'-01-01',end:'',offer:'',audience:'',channels:'Text',status:'idea',notes:''};MKD.promos.push(pr);MKOPEN=pr.id;dirty();draw()};body.appendChild(add);
  if(MKD.notes&&MKD.notes.length){var dn=el('details','td-notes');dn.open=true;dn.appendChild(el('summary',null,'How this plan fits together'));MKD.notes.forEach(function(x){dn.appendChild(el('p',null,x))});body.appendChild(dn)}
 }
 function mkForm(f,pr){
  function fld(lbl,key,kind,opts){var w=el('label','mk-f'+(kind==='area'?' wide':''));w.appendChild(el('span',null,lbl));var inp;
   if(kind==='sel'){inp=el('select');opts.forEach(function(o){var op=el('option',null,o[1]);op.value=o[0];if(pr[key]===o[0])op.selected=true;inp.appendChild(op)})}else if(kind==='area'){inp=el('textarea');inp.rows=3;inp.value=pr[key]||''}else{inp=el('input');inp.type=kind||'text';inp.value=pr[key]||''}
   inp.oninput=inp.onchange=function(){pr[key]=inp.value;dirty()};w.appendChild(inp);f.appendChild(w)}
  fld('Name','name');fld('Company','co','sel',[['lights','Santa’s Lights'],['dunzo','Dunzo Gutters'],['both','Both']]);fld('Starts','start','date');fld('Ends','end','date');fld('Status','status','sel',[['idea','Idea'],['draft','Draft'],['ready','Ready'],['running','Running'],['done','Done']]);fld('Channels','channels');
  fld('The offer','offer','area');fld('Who it goes to','audience','area');fld('Notes','notes','area');
  var row=el('div','mk-fb');var done=el('button','btn sm','Close');done.onclick=function(){MKOPEN=null;draw()};var del=el('button','btn sm dng','Remove this promo');del.onclick=function(){MKD.promos=MKD.promos.filter(function(x){return x.id!==pr.id});MKOPEN=null;dirty();draw()};row.appendChild(done);row.appendChild(del);f.appendChild(row);
 }
 function drawRhythm(){
  body.appendChild(el('h3',null,'What we post about'));var pg=el('div','mk-pil');body.appendChild(pg);
  (MKD.pillars||[]).forEach(function(x){pg.appendChild(el('div','mk-pc',null,[el('div','mk-ps',x.share),el('b',null,x.name),el('div','sub',x.what)]))});
  body.appendChild(el('h3',null,'Every week'));var t=el('div','mk-rt');body.appendChild(t);
  (MKD.rhythm||[]).filter(function(r){return mkShow(r.co)}).forEach(function(r){var d=el('i');d.style.background=MKCOL[r.co];t.appendChild(el('div','mk-rr',null,[el('div','mk-rc',null,[d,el('b',null,r.channel)]),el('div','mk-ro',r.often),el('div','sub',r.what)]))});
  body.appendChild(el('h3',null,'Month by month'));var s=el('div','sub','The theme the writers follow each month. Click into a box to change it, then save.');s.style.whiteSpace='normal';body.appendChild(s);
  var mt=el('div','mk-mt');body.appendChild(mt);var cos=['dunzo','lights'].filter(mkShow);
  var hr=el('div','mk-mr hd');hr.appendChild(el('div',null,'Month'));cos.forEach(function(k){var h=el('div',null,MKNAME[k]);h.style.color=MKCOL[k];hr.appendChild(h)});mt.appendChild(hr);mt.style.setProperty('--mkc',String(cos.length));
  (MKD.months||[]).forEach(function(m){var r=el('div','mk-mr');var dt=new Date(m.month+'-15T12:00:00Z');r.appendChild(el('div','mk-mm',dt.toLocaleDateString('en-US',{timeZone:'UTC',month:'long'})));cos.forEach(function(k){var ta=el('textarea');ta.rows=3;ta.value=m[k]||'';ta.oninput=function(){m[k]=ta.value;dirty()};r.appendChild(ta)});mt.appendChild(r)});
 }
 function drawPosts(){
  var bar=el('div','mk-pb');body.appendChild(bar);
  var wk=el('input');wk.type='date';wk.value=mkMonday();var note=el('input');note.placeholder='Anything to focus on this week? (optional)';note.className='mk-note';
  bar.appendChild(el('label','mk-f',null,[el('span',null,'Week starting'),wk]));bar.appendChild(el('label','mk-f grow',null,[el('span',null,'Note for the writer'),note]));
  ['dunzo','lights'].filter(mkShow).forEach(function(k){var b=el('button','btn','Write 5 posts for '+(k==='dunzo'?'Dunzo':'Lights'));b.onclick=function(){if(MKDIRTY){toast('Save your changes first');return}b.disabled=true;b.textContent='Writing...';api('/admin/dash/mkplan/write',{co:k,week:wk.value,n:5,note:note.value}).then(function(r){toast(r.added+' posts drafted'+(r.problems?', '+r.problems+' need a fix':''));return api('/admin/dash/mkplan')}).then(function(d){MKD=d;draw()}).catch(function(e){b.disabled=false;b.textContent='Try again';toast(e.message)})};bar.appendChild(b)});
  var ch=el('div','chips');ch.style.margin='12px 0';[['all','All'],['draft','Drafts'],['approved','Approved'],['posted','Posted']].forEach(function(f){var b=el('button','chip'+(MKPF===f[0]?' on':''),f[1]);b.onclick=function(){MKPF=f[0];draw()};ch.appendChild(b)});body.appendChild(ch);
  var list=(MKD.posts||[]).filter(function(x){return mkShow(x.co)&&(MKPF==='all'||x.status===MKPF)});
  if(!list.length){body.appendChild(el('div','empty','No posts here yet. Pick a week and press Write.'));return}
  var weeks=[];list.forEach(function(x){if(weeks.indexOf(x.week)<0)weeks.push(x.week)});weeks.sort();
  weeks.forEach(function(w){body.appendChild(el('h3',null,w?'Week of '+tdNice(w,true).replace(/^\w+, /,''):'No week set'));var g=el('div','mk-posts');body.appendChild(g);
   list.filter(function(x){return x.week===w}).forEach(function(x){var cd=el('div','mk-post '+x.status);g.appendChild(cd);
    var av=el('div','mk-av',x.co==='dunzo'?'DG':'SL');av.style.background=MKCOL[x.co];
    var st=el('select','mk-sts');[['draft','Draft'],['approved','Approved'],['posted','Posted']].forEach(function(o){var op=el('option',null,o[1]);op.value=o[0];if(x.status===o[0])op.selected=true;st.appendChild(op)});st.onchange=function(){x.status=st.value;cd.className='mk-post '+x.status;dirty()};
    cd.appendChild(el('div','mk-ph',null,[av,el('div','grow',null,[el('b',null,MKNAME[x.co]),el('div','sub',x.platform)]),st]));
    var ti=el('input','mk-ti');ti.value=x.title||'';ti.placeholder='Title (for us, not posted)';ti.oninput=function(){x.title=ti.value;dirty()};cd.appendChild(ti);
    var ta=el('textarea','mk-tx');ta.value=x.text||'';var fit=function(){ta.style.height='auto';ta.style.height=(ta.scrollHeight+2)+'px'};ta.oninput=function(){x.text=ta.value;cnt.textContent=ta.value.length+' characters';fit();dirty()};cd.appendChild(ta);setTimeout(fit,0);
    if(x.hashtags){var hs=el('input','mk-hs');hs.value=x.hashtags;hs.oninput=function(){x.hashtags=hs.value;dirty()};cd.appendChild(hs)}
    if(x.photo)cd.appendChild(el('div','mk-photo','Photo: '+x.photo));
    (x.problems||[]).forEach(function(pb){cd.appendChild(el('div','mk-warn',pb))});
    var cnt=el('span','sub',(x.text||'').length+' characters');var del=el('button','btn sm','Delete');del.onclick=function(){MKD.posts=MKD.posts.filter(function(z){return z.id!==x.id});dirty();draw()};
    var cp=el('button','btn sm','Copy');cp.onclick=function(){var t=ta.value+(x.hashtags?'\n\n'+x.hashtags:'');(navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).then(function(){toast('Copied')}).catch(function(){ta.select()})};
    cd.appendChild(el('div','mk-pf',null,[cnt,el('span','grow'),cp,del]))})});
 }
}
function tdNice(d,long){return new Date(d+'T12:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',weekday:long?'long':'short',month:'short',day:'numeric'})}
function tdClock(m){var h=Math.floor(m/60),mm=m%60;return ((h+11)%12+1)+':'+(mm<10?'0':'')+mm+(h<12?'am':'pm')}
function tdGmaps(stops,shop){var l=stops.map(function(s){return encodeURIComponent([s.street,s.city,'CA',s.zip].filter(Boolean).join(' '))});if(shop&&shop.address){var h=encodeURIComponent(shop.address+' CA');l.unshift(h);l.push(h)}return 'https://www.google.com/maps/dir/'+l.join('/')}
function tdList(mo,d,dates,o){
 d.days.forEach(function(x){var col=TDC[(x.crew-1)%4];var box=el('div','rp-day');box.style.borderLeft='5px solid '+tdHue(dates.indexOf(x.date),dates.length);mo.appendChild(box);
  var pri=x.stops.some(function(s){return s.tier<2});var last=x.stops[x.stops.length-1];
  var gm=el('a','td-gm','Google Maps');gm.href=tdGmaps(x.stops,d.shop);gm.target='_blank';gm.rel='noopener';
  box.appendChild(el('div','rp-h',null,[el('b',null,tdNice(x.date,true)+' · crew '+x.crew+' · '+x.area+(pri?' · HOA / asked first':'')),el('span','rp-m',null,[document.createTextNode(x.stops.length+' '+o.unit+' · '+(x.home?'shop '+(x.leave||tdClock(420))+' to about '+x.home:x.stops[0].start+' to '+tdClock(last.startMin+last.min))+' · '+Math.round(x.work/6)/10+' h work · '+x.drive+' min driving · '),gm])]));
  x.stops.forEach(function(st,i){var row=el('div','rp-stop');var t=el('div','rp-t',null,[el('div',null,st.start)]);var n=el('span','td-n sm',String(i+1));n.style.background=col;t.appendChild(n);row.appendChild(t);
   var mid=el('div','rp-mid');mid.appendChild(el('div',null,null,[el('b',null,st.client),document.createTextNode(' · '+[st.street,st.city].filter(Boolean).join(', ')+(st.jobs.length?' · job '+st.jobs.join(', '):''))]));
   var pl=el('div','td-pills');pl.appendChild(el('span','tp',st.min+' min'));if(st.tier===0)pl.appendChild(el('span','tp first','Priority: HOA rule or asked first'));else if(st.tier===1)pl.appendChild(el('span','tp hoa','HOA area'+(st.hoa?': '+st.hoa:'')));if(st.by)pl.appendChild(el('span','tp t','Done by '+tdNice(st.by).replace(/^\w+, /,'')));if(st.total&&o.unit==='jobs')pl.appendChild(el('span','tp','$'+Math.round(st.total).toLocaleString('en-US')));pl.appendChild(el('span','tp',st.why+(st.drive?' · '+st.drive+' min drive':'')));mid.appendChild(pl);
   if(st.quirks&&st.quirks.length){var q=el('div','td-q');q.appendChild(el('div','td-qh','Crew should know'));st.quirks.forEach(function(z){q.appendChild(el('div',null,'• '+z))});mid.appendChild(q)}
   row.appendChild(mid);box.appendChild(row)})});
 tdUnplaced(mo,d);
 if(d.notes&&d.notes.length){var dt2=el('details','td-notes');dt2.appendChild(el('summary',null,'How the plan was worked out'));d.notes.forEach(function(z){dt2.appendChild(el('p',null,z))});mo.appendChild(dt2)}
}
function vTakedowns(p){
 var c=el('div','card ops td');p.appendChild(c);
 var hd=el('div','td-hd');c.appendChild(hd);
 hd.appendChild(el('div',null,null,[el('h2',null,'Christmas light takedowns'),el('div','sub','Santa’s Lights · from Saturday, January 2')]));
 hd.appendChild(el('span','td-draft','Draft for Clark · nothing booked, no customer told'));
 var mo=el('div');c.appendChild(mo);mo.appendChild(el('div','empty','Loading...'));
 api('/admin/dash/tdplan').then(function(d){mo.textContent='';if(!d.days||!d.days.length){mo.appendChild(el('div','empty','No takedown plan yet.'));return}tdRender(mo,d,{key:'td',unit:'homes',kpis:tdKpisTd})}).catch(function(e){mo.textContent='';mo.appendChild(el('div','empty',e.message))})}
function tdRange(dates){return tdNice(dates[0]).replace(/^\w+, /,'')+(dates.length>1?' to '+tdNice(dates[dates.length-1]).replace(/^\w+, /,''):'')}
function tdKpisTd(d,dates){var tot=0,pri=0,work=0,priLast='';d.days.forEach(function(x){tot+=x.stops.length;work+=x.work;x.stops.forEach(function(s){if(s.tier<2){pri++;if(x.date>priLast)priLast=x.date}})});var crews=Math.max.apply(null,d.days.map(function(x){return x.crew}));
 return [[String(tot),'Homes to take down'],[tdRange(dates),dates.length+' working days'],[(crews===1?'1 crew':crews+' crews'),Math.round(work/60)+' hours of work in all'],[String(pri),'HOA or asked to go first'+(priLast?', all done by '+tdNice(priLast).replace(/^\w+, /,''):'')]]}
function tdKpisR(d,dates){var n=0,b=0,w=0;d.days.forEach(function(x){w+=x.work;x.stops.forEach(function(s){if(s.fixed)b++;else n++})});var cr=Math.max.apply(null,d.days.map(function(x){return x.crew}));
 return [[String(n),'Jobs not booked yet, placed'+(b?' (plus '+b+' already booked)':'')],[tdRange(dates),dates.length+' working day'+(dates.length>1?'s':'')],[cr+' crew'+(cr>1?'s':''),Math.round(w/60)+' hours of work in all'],[String((d.unplaced||[]).length),'Could not be placed']]}
function tdUnplaced(mo,d){var u=(d.unplaced||[]).filter(function(x){return typeof x==='object'});if(!u.length)return;var b=el('div','td-crew');b.style.marginTop='16px';mo.appendChild(b);b.appendChild(el('div','td-ch',null,[el('b',null,'Not placed')]));u.forEach(function(x){b.appendChild(el('div','td-st',null,[el('div','grow',null,[el('b',null,(x.jobNumber?'#'+x.jobNumber+' ':'')+x.client),el('div','sub',x.why)])]))})}
function tdFromRoutes(r){function cities(st){var c={};st.forEach(function(s){if(s.city)c[s.city]=(c[s.city]||0)+1});return Object.keys(c).sort(function(a,b){return c[b]-c[a]}).slice(0,3).join(', ')}
 return {shop:r.shop,notes:r.rules,unplaced:r.unplaced,days:r.days.map(function(x){return {date:x.date,crew:x.crew,area:cities(x.stops)||'Booked visits',work:x.workMin,drive:x.driveMin,out:x.out,back:x.back,home:x.home,leave:x.leave,stops:x.stops.map(function(s){return {client:s.client,street:s.street,city:s.city,zip:'',lat:s.lat,lng:s.lng,start:s.start,startMin:s.startMin==null?420:s.startMin,min:s.minutes,drive:s.driveMin,why:s.why,jobs:s.jobNumber?[s.jobNumber]:[],fixed:s.fixed,total:s.total,quirks:[]}})}})}}
function tdRender(mo,d,o){
  var dates=[];d.days.forEach(function(x){if(dates.indexOf(x.date)<0)dates.push(x.date)});
  if(!TDS[o.key]||(TDS[o.key]!=='all'&&dates.indexOf(TDS[o.key])<0))TDS[o.key]='all';
  var tot=0;d.days.forEach(function(x){tot+=x.stops.length});
  var k=el('div','grid g4');k.style.marginTop='14px';o.kpis(d,dates).forEach(function(x){k.appendChild(el('div','kpi',null,[el('div','n',x[0]),el('div','l',x[1])]))});mo.appendChild(k);
  var vt=el('div','td-vt');mo.appendChild(vt);[['map','Map view'],['list','List view']].forEach(function(x){var b=el('button','td-vb'+(TDVIEW===x[0]?' on':''),x[1]);b.onclick=function(){if(TDVIEW!==x[0]){TDVIEW=x[0];render()}};vt.appendChild(b)});
  if(TDVIEW==='list'){tdList(mo,d,dates,o);return}
  var strip=el('div','td-strip');mo.appendChild(strip);var chips=[];
  var ab=el('button','td-chip',null,[el('small',null,'Whole'),el('b',null,'All'),el('small',null,tot+' '+o.unit)]);ab.onclick=function(){show('all')};strip.appendChild(ab);chips.push({k:'all',b:ab});
  dates.forEach(function(dt,i){var ds=d.days.filter(function(x){return x.date===dt});var n=0;ds.forEach(function(x){n+=x.stops.length});var hp=ds.some(function(x){return x.stops.some(function(s){return s.tier<2})});
   var w=new Date(dt+'T12:00:00Z');var b=el('button','td-chip',null,[el('small',null,w.toLocaleDateString('en-US',{timeZone:'UTC',weekday:'short'})),el('b',null,String(w.getUTCDate())),el('small',null,n+' '+(n===1?o.unit.replace(/s$/,''):o.unit))]);
   var bar=el('i','td-cb');bar.style.background=tdHue(i,dates.length);b.appendChild(bar);if(hp){var f=el('span','td-flag');f.title='HOA or asked to go first';b.appendChild(f)}
   b.onclick=function(){show(dt)};strip.appendChild(b);chips.push({k:dt,b:b})});
  var dhBox=el('div');mo.appendChild(dhBox);var wrap=el('div','td-wrap');mo.appendChild(wrap);
  var mcol=el('div','td-mcol');wrap.appendChild(mcol);var mapBox=el('div','td-map');mcol.appendChild(mapBox);var leg=el('div','td-leg');mcol.appendChild(leg);
  var side=el('div','td-side');wrap.appendChild(side);
  tdUnplaced(mo,d);
  if(d.notes&&d.notes.length){var dt2=el('details','td-notes');dt2.appendChild(el('summary',null,'How the plan was worked out'));d.notes.forEach(function(x){dt2.appendChild(el('p',null,x))});mo.appendChild(dt2)}
  var MK={},CARD={},MAP=null;
  window.tdGo=function(x){show(x);window.scrollTo({top:strip.getBoundingClientRect().top+window.scrollY-10,behavior:'smooth'})};
  function hi(key,scroll){Object.keys(CARD).forEach(function(k2){CARD[k2].classList.toggle('hi',k2===key)});if(scroll&&CARD[key])CARD[key].scrollIntoView({block:'center',behavior:'smooth'})}
  function show(sel){TDS[o.key]=sel;chips.forEach(function(x){x.b.className='td-chip'+(x.k===sel?' on':'')});var on=chips.filter(function(x){return x.k===sel})[0];if(on)on.b.scrollIntoView({block:'nearest',inline:'center'});side.textContent='';leg.textContent='';dhBox.textContent='';wrap.classList.toggle('day',sel!=='all');MK={};CARD={};if(sel==='all')sideAll();else sideDate(sel);lfx(function(err){if(err){mapBox.textContent='The map could not load. The plan below is complete without it.';return}drawMap()})}
  function sideAll(){
   side.appendChild(el('div','td-title','The whole plan'));var s=el('div','sub','Every pin is a '+o.unit.replace(/s$/,'')+', coloured by its day. Hover a pin to see the customer, click it to open that day’s route.');s.style.whiteSpace='normal';side.appendChild(s);
   var g=el('div','td-cal');side.appendChild(g);
   dates.forEach(function(dt,i){var ds=d.days.filter(function(x){return x.date===dt});var hp=ds.some(function(x){return x.stops.some(function(s){return s.tier<2})});
    var cell=el('button','td-day');cell.style.borderTopColor=tdHue(i,dates.length);cell.appendChild(el('div','td-dd',tdNice(dt)));
    ds.forEach(function(x){var dot=el('i','td-dot');dot.style.background=TDC[(x.crew-1)%4];cell.appendChild(el('div','td-dr',null,[dot,el('span',null,x.area.split(', ')[0]),el('b',null,String(x.stops.length))]))});
    if(hp)cell.appendChild(el('span','tp first','HOA / first'));cell.onclick=function(){window.tdGo(dt)};g.appendChild(cell)});
   var lb=el('div','td-grad');lb.style.background='linear-gradient(90deg,'+dates.map(function(x,i){return tdHue(i,dates.length)}).join(',')+')';
   leg.appendChild(el('span',null,tdNice(dates[0]).replace(/^\w+, /,'')));leg.appendChild(lb);leg.appendChild(el('span',null,tdNice(dates[dates.length-1]).replace(/^\w+, /,'')));
  }
  function sideDate(dt){
   var ds=d.days.filter(function(x){return x.date===dt});var n=0,w=0;ds.forEach(function(x){n+=x.stops.length;w+=x.work});var ix=dates.indexOf(dt);
   var pv=el('button','btn sm','‹ Prev day'),nx=el('button','btn sm','Next day ›');pv.disabled=ix<=0;nx.disabled=ix>=dates.length-1;pv.onclick=function(){show(dates[ix-1])};nx.onclick=function(){show(dates[ix+1])};
   dhBox.appendChild(el('div','td-dh',null,[el('div',null,null,[el('div','td-title',tdNice(dt,true)),el('div','sub',n+' '+o.unit+' · '+ds.length+' crew'+(ds.length>1?'s':'')+' · '+Math.round(w/6)/10+' h of work')]),el('div','td-nav',null,[pv,nx])]));
   var crs=el('div','td-crews');side.appendChild(crs);ds.forEach(function(x){var col=TDC[(x.crew-1)%4];var cb=el('div','td-crew');crs.appendChild(cb);
    var last=x.stops[x.stops.length-1];var sw=el('i','td-sw');sw.style.background=col;
    var gm=el('a','btn sm','Open in Google Maps');gm.href=tdGmaps(x.stops,d.shop);gm.target='_blank';gm.rel='noopener';
    cb.appendChild(el('div','td-ch',null,[sw,el('div','grow',null,[el('b',null,'Crew '+x.crew+' · '+x.area),el('div','sub',x.stops.length+' '+o.unit+' · '+(x.home?'leaves the shop '+(x.leave||tdClock(420))+', back about '+x.home:x.stops[0].start+' to '+tdClock(last.startMin+last.min))+' · '+x.drive+' min driving')]),gm]));
    var tl=el('div','td-tl');x.stops.forEach(function(s){if(s.drive){var g2=el('i','dr');g2.style.flex=String(s.drive);tl.appendChild(g2)}var seg=el('i');seg.style.flex=String(s.min);seg.style.background=col;seg.title=s.client+' · '+s.min+' min';tl.appendChild(seg)});if(x.back){var g3=el('i','dr');g3.style.flex=String(x.back);tl.appendChild(g3)}cb.appendChild(tl);
    x.stops.forEach(function(s,i){var key=x.crew+'-'+i;
     if(s.drive)cb.appendChild(el('div','td-drv'+(i?'':' first'),s.drive+' min drive'+(i||!x.home?'':' from the shop')));
     var row=el('div','td-st');var num=el('div','td-n',String(i+1));num.style.background=col;var mid=el('div','grow');
     mid.appendChild(el('div','td-top',null,[el('b',null,s.client),el('span','td-tm',s.start+' · '+s.min+' min')]));
     mid.appendChild(el('div','sub',[s.street,s.city].filter(Boolean).join(', ')+(s.jobs.length?' · job '+s.jobs.join(', '):'')));
     var pl=el('div','td-pills');if(s.tier===0)pl.appendChild(el('span','tp first','Priority: HOA rule or asked first'));else if(s.tier===1)pl.appendChild(el('span','tp hoa','HOA area'+(s.hoa?': '+s.hoa:'')));if(s.by)pl.appendChild(el('span','tp t','Done by '+tdNice(s.by).replace(/^\w+, /,'')));if(s.total&&o.unit==='jobs')pl.appendChild(el('span','tp','$'+Math.round(s.total).toLocaleString('en-US')));pl.appendChild(el('span','tp',s.why));mid.appendChild(pl);
     if(s.quirks&&s.quirks.length){var q=el('div','td-q');q.appendChild(el('div','td-qh','Crew should know'));s.quirks.forEach(function(t){q.appendChild(el('div',null,'• '+t))});mid.appendChild(q)}
     row.appendChild(num);row.appendChild(mid);cb.appendChild(row);CARD[key]=row;
     row.onclick=function(){var mk=MK[key];if(mk&&MAP){MAP.setView(mk.getLatLng(),15);mk.openTooltip()}hi(key)}});if(x.back)cb.appendChild(el('div','td-drv first',x.back+' min drive back to the shop, about '+x.home))});
   leg.appendChild(el('span',null,'Numbers are the order each crew visits. Hover a pin to see the customer. Dashed lines are the drive from the shop and back.'));
  }
  function drawMap(){
   var m=tdMap(mapBox);MAP=m;var pts=[];var shop=d.shop&&d.shop.lat!=null?[d.shop.lat,d.shop.lng]:null;if(shop){L.marker(shop,{icon:tdShop(),zIndexOffset:1000}).addTo(m).bindPopup('<b>Shop</b><br>'+tdEsc(d.shop.address||''));if(TDS[o.key]!=='all')pts.push(shop)}
   if(TDS[o.key]==='all'){d.days.forEach(function(x){var col=tdHue(dates.indexOf(x.date),dates.length);x.stops.forEach(function(s){if(s.lat==null)return;pts.push([s.lat,s.lng]);
     L.circleMarker([s.lat,s.lng],{radius:6,color:'#fff',weight:1.5,fillColor:col,fillOpacity:.95}).addTo(m).bindTooltip(tdTip(s,x,0,col,o,true),{direction:'top',offset:[0,-6],className:'td-tip',opacity:1}).on('click',function(){window.tdGo(x.date)})})})}
   else{d.days.filter(function(x){return x.date===TDS[o.key]}).forEach(function(x){var col=TDC[(x.crew-1)%4];var ll=[];x.stops.forEach(function(s){if(s.lat!=null)ll.push([s.lat,s.lng])});
     if(shop&&ll.length){L.polyline([shop,ll[0]],{color:col,weight:3,opacity:.6,dashArray:'6 8'}).addTo(m);L.polyline([ll[ll.length-1],shop],{color:col,weight:3,opacity:.35,dashArray:'2 8'}).addTo(m)}
     if(ll.length>1){L.polyline(ll,{color:'#fff',weight:8,opacity:.7}).addTo(m);L.polyline(ll,{color:col,weight:4,opacity:.85}).addTo(m)}
     x.stops.forEach(function(s,i){if(s.lat==null)return;var key=x.crew+'-'+i;pts.push([s.lat,s.lng]);
      var mk=L.marker([s.lat,s.lng],{icon:tdPin(i+1,col),zIndexOffset:100-i}).addTo(m).bindTooltip(tdTip(s,x,i+1,col,o,false),{direction:'top',offset:[0,-14],className:'td-tip',opacity:1});mk.on('mouseover',function(){hi(key)});
      mk.on('click',function(){mk.closeTooltip();hi(key,true)});MK[key]=mk})})}
   if(pts.length)m.fitBounds(pts,{padding:[30,30],maxZoom:15});
  }
  show(TDS[o.key]);
}
var UHF='open',UHQ='',UHOPEN={},UHN=60;var UHME='';try{UHME=localStorage.getItem('uh-me')||''}catch(e){}
function uhPhone(p){var d=String(p||'').replace(/\D/g,'').slice(-10);return d.length===10?'('+d.slice(0,3)+') '+d.slice(3,6)+' '+d.slice(6):String(p||'')}
function uhUsd(n){return '$'+Math.round(Number(n)||0).toLocaleString('en-US')}
function uhFlags(b){var f=el('span','uh-flags');if(!b)return f;if(b.bumped){var t=el('span','uh-flag top','Bumped: top customer');t.title='Spent over the top customer amount with both companies, so one budget up';f.appendChild(t)}if(b.clarkDecides){var c=el('span','uh-flag clark','Clark to decide');c.title='Over the Clark decides amount in Settings';f.appendChild(c)}return f}
function uhCoName(c){return c==='dunzo'?'Dunzo Gutters':c==='lights'?'Santa’s Lights':'Company not clear'}
function uhAgo(iso){var t=Date.parse(iso||'');if(!isFinite(t))return '';var m=Math.round((Date.now()-t)/60000);if(m<1)return 'just now';if(m<60)return m+' min ago';var h=Math.round(m/60);if(h<24)return h+' hr ago';var d=Math.round(h/24);if(d===1)return 'yesterday';if(d<7)return d+' days ago';var o={month:'short',day:'numeric',timeZone:'America/Los_Angeles'};if(new Date(t).getFullYear()!==new Date().getFullYear())o.year='numeric';return new Date(t).toLocaleDateString('en-US',o)}
function uhIn(x,f){if(f==='all')return true;if(f==='resolved')return !!x.resolved;if(x.resolved)return false;if(f==='open')return true;if(f==='new')return !!x.newMsg;if(f==='unassigned')return !x.assignee;if(f==='bad')return x.grade==='D'||x.grade==='F';if(f.indexOf('a:')===0)return x.assignee===f.slice(2);return false}
function uhMatch(x,q){if(!q)return true;var qd=q.replace(/\D/g,'');var hay=[x.name,x.what,x.how,x.quote,x.assignee,uhCoName(x.company),x.latest&&x.latest.text].join(' ').toLowerCase();if(hay.indexOf(q.toLowerCase())>=0)return true;return qd.length>=3&&String(x.phone||'').replace(/\D/g,'').indexOf(qd)>=0}
function uhPick(x){var n=((x.mark&&x.mark.log)||[]).filter(function(e){return !e.auto})[0];var m=x.conv;if(n&&(!m||n.at>=m.at))return {at:n.at,kind:'note',who:n.who,text:n.text};if(m)return {at:m.at,kind:'message',who:m.who,text:m.text,dir:m.dir,via:m.via};return null}
function vUnhappy(p){
 var wrap=el('div','uh');p.appendChild(wrap);wrap.appendChild(el('div','empty','Loading...'));
 api('/admin/dash/unhappy?co='+ACC).then(function(d){wrap.textContent='';if(d.error){wrap.appendChild(el('div','empty',d.error));return}
  var AS=d.assignees||['Vic','Kristina'],L=d.customers||[];
  // Header: the title, one line on what this is, and the read status tucked to the side.
  var hd=el('div','uh-hd');wrap.appendChild(hd);
  var hdl=el('div',null,null,[el('p','uh-lede','Everyone who complained or had a problem, newest first. Give each one to a person, add updates as it moves, and resolve it to take it off the list.')]);hd.appendChild(hdl);
  if(d.watch){var wl=el('p','uh-watch');wl.textContent='Watching new messages: '+(d.watch.on?'on':'off')+(d.watch.lastFoundAt?', last complaint found '+uhAgo(d.watch.lastFoundAt)+(d.watch.lastFoundName?' ('+d.watch.lastFoundName+')':''):', no new complaint found yet');wl.title='New customer messages that sound like trouble are read as they come in. A new complaint is added here, given to Kristina when nobody has it, and she is emailed. Switch it in Settings (Unhappy customers: watch new messages).';hdl.appendChild(wl)}
  var sc=d.scan,scan=el('div','uh-scan'),dot=el('span','dot'+(sc&&!sc.finishedAt?' run':'')),st=el('span','uh-st');scan.appendChild(dot);scan.appendChild(st);hd.appendChild(scan);
  st.textContent=sc?(sc.finishedAt?'Read '+uhAgo(sc.finishedAt):'Read stopped part way')+' · '+sc.texts+' texts, '+sc.calls+' calls, '+sc.ghl+' chats':'Not read yet';
  var running=false;
  function step(){api('/admin/dash/unhappy-step',{}).then(function(r){if(r.error){st.textContent='Stopped: '+r.error;running=false;dot.className='dot';return}st.textContent='Reading '+r.where+' · '+r.found+' found';if(r.done){running=false;render()}else step()}).catch(function(e){st.textContent='Stopped: '+e.message;running=false;dot.className='dot'})}
  var go=el('button','btn sm',sc&&!sc.finishedAt?'Carry on':sc?'Read again':'Read now');scan.appendChild(go);
  go.onclick=function(){if(running)return;if(sc&&sc.finishedAt&&!confirm('Read every Quo and GoHighLevel conversation again? It takes a while. Who has each customer, the updates and resolved stay as they are.'))return;running=true;go.disabled=true;dot.className='dot run';if(sc&&!sc.finishedAt)step();else api('/admin/dash/unhappy-start',{}).then(function(){step()}).catch(function(e){st.textContent='Stopped: '+e.message;running=false;go.disabled=false})};
  if(!L.length){wrap.appendChild(el('div','uh-card',null,[el('div','uh-empty',sc?'No unhappy customers found yet.':'Press Read now to look through the conversations.')]));return}
  var kp=el('div','uh-kpis');wrap.appendChild(kp);
  var card=el('div','uh-card');wrap.appendChild(card);
  var bar=el('div','uh-bar');card.appendChild(bar);var tabs=el('div','uh-tabs');bar.appendChild(tabs);
  var tools=el('div','uh-tools');bar.appendChild(tools);
  var q=el('input','uh-q');q.type='search';q.placeholder='Search name, phone, problem';q.value=UHQ;tools.appendChild(q);
  var me=el('select','uh-me');me.title='Who you are, so your updates and resolves carry your name';[['','I am…']].concat(AS.map(function(a){return [a,'I am '+a]})).forEach(function(o){var op=el('option',null,o[1]);op.value=o[0];if(UHME===o[0])op.selected=true;me.appendChild(op)});tools.appendChild(me);
  me.onchange=function(){UHME=me.value;try{localStorage.setItem('uh-me',UHME)}catch(e){}};
  var list=el('div','uh-list');card.appendChild(list);
  wrap.appendChild(el('div','uh-foot','For the team only. Nothing on this page is ever sent to a customer.'));
  q.oninput=function(){UHQ=q.value;UHN=60;drawList()};
  function who(){return UHME||''}
  function drawKpis(){kp.textContent='';var open=L.filter(function(x){return !x.resolved});var wk=Date.now()-7*86400000;
   [['open','Open',open.length,''],['new','New messages',open.filter(function(x){return x.newMsg}).length,'bad'],['unassigned','Not assigned',open.filter(function(x){return !x.assignee}).length,'warn'],['resolved','Resolved this week',L.filter(function(x){return x.resolved&&x.mark&&x.mark.resolvedAt&&Date.parse(x.mark.resolvedAt)>=wk}).length,'good']].forEach(function(k){var b=el('button','uh-k'+(k[2]?' '+k[3]:'')+(UHF===k[0]?' on':''),null,[el('div','n',String(k[2])),el('div','l',k[1])]);b.onclick=function(){UHF=k[0];UHN=60;drawAll()};kp.appendChild(b)});
   var g=el('div','uh-k uh-gr');g.appendChild(el('div','l','Open by grade'));var gb=el('div','uh-gb'),gl=el('div','uh-gl');var tot=open.length||1;
   ['A','B','C','D','F'].forEach(function(gr){var n=open.filter(function(x){return x.grade===gr}).length;if(n){var s=el('i','uh-g'+gr);s.style.width=(n/tot*100)+'%';s.title='Grade '+gr+': '+n;gb.appendChild(s)}var lg=el('span','uh-g'+gr,gr);lg.appendChild(el('b',null,String(n)));gl.appendChild(lg)});
   g.appendChild(gb);g.appendChild(gl);g.title='A small and sorted · B fixed · C partly put right · D still unhappy · F serious and not put right';kp.appendChild(g)}
  function drawTabs(){tabs.textContent='';var F=[['open','Open'],['new','New messages']].concat(AS.map(function(a){return ['a:'+a,a]})).concat([['unassigned','Not assigned'],['bad','D and F'],['resolved','Resolved'],['all','All']]);
   F.forEach(function(f){var n=L.filter(function(x){return uhIn(x,f[0])}).length;var b=el('button','uh-tab'+(UHF===f[0]?' on':'')+(f[0]==='new'&&n?' alert':''),null,[el('span',null,f[1]),el('span','c',String(n))]);b.onclick=function(){UHF=f[0];UHN=60;drawAll()};tabs.appendChild(b)})}
  function drawAll(){drawKpis();drawTabs();drawList()}
  function drawList(){list.textContent='';var rows=L.filter(function(x){return uhIn(x,UHF)&&uhMatch(x,UHQ)});
   if(!rows.length){list.appendChild(el('div','uh-empty',UHQ?'Nobody matches that search.':UHF==='open'?'Nobody open. Everyone has been looked after.':'Nobody here.'));return}
   var h=el('div','uh-row uh-h');['','Customer','What happened','Assigned to','Latest',''].forEach(function(t){h.appendChild(el('div',null,t))});list.appendChild(h);
   rows.slice(0,UHN).forEach(function(x){list.appendChild(item(x))});
   if(rows.length>UHN){var more=el('button','btn sm uh-mb','Show '+Math.min(60,rows.length-UHN)+' more of '+(rows.length-UHN));more.onclick=function(){UHN+=60;drawList()};list.appendChild(more)}}
  function stop(e){e.stopPropagation()}
  function item(x){var it=el('div','uh-item'+(UHOPEN[x.ck]?' open':'')+(x.resolved?' done':'')+(x.newMsg?' uh-hasnew':''));var r=el('div','uh-row');it.appendChild(r);
   var gc=el('div','uh-gc');gc.appendChild(el('span','cg-g sm '+x.grade,x.grade));r.appendChild(gc);
   var w=el('div','uh-who');var nm=el('div','uh-nm',x.name||uhPhone(x.phone)||'Customer not named');if(x.newMsg)nm.appendChild(el('span','uh-new','New message'));if(x.autoNew&&!x.resolved){var nb=el('span','uh-new uh-auto','New');nb.title='Found by the watch as the message came in, in the last 48 hours';nm.appendChild(nb)}w.appendChild(nm);
   var meta=el('div','uh-meta');meta.appendChild(el('span','uh-co '+x.company,uhCoName(x.company)));if(x.phone&&x.name)meta.appendChild(el('div',null,uhPhone(x.phone)));w.appendChild(meta);r.appendChild(w);
   var wh=el('div','uh-what');wh.appendChild(el('div','uh-when',x.ago+' · '+(x.source==='ghl'?'GoHighLevel':x.source==='calls'?'Quo call':'Quo texts')+(x.issues&&x.issues.length>1?' · '+x.issues.length+' issues':'')));wh.appendChild(el('div','uh-clamp',x.what));if(x.budget){var bl=el('div','uh-bud',null,[el('span','uh-bt','Gesture budget: '+x.budget.text)]);if(!x.budget.known)bl.firstChild.title='Job value not known yet: the grade\u2019s range';var fl=uhFlags(x.budget);if(fl.childNodes.length)bl.appendChild(fl);wh.appendChild(bl)}r.appendChild(wh);
   var as=el('div','uh-as');as.appendChild(el('div','uh-ml','Assigned to'));var sel=el('select','uh-sel'+(x.assignee?' on a'+AS.indexOf(x.assignee):''));[['','Not assigned']].concat(AS.map(function(a){return [a,a]})).forEach(function(o){var op=el('option',null,o[1]);op.value=o[0];if((x.assignee||'')===o[0])op.selected=true;sel.appendChild(op)});
   sel.onclick=stop;sel.onchange=function(){var v=sel.value;sel.disabled=true;api('/admin/dash/unhappy-assign',{ck:x.ck,name:v,who:who()}).then(function(m){if(m.error)throw new Error(m.error);x.mark=m;x.assignee=m.assignee||null;drawAll()}).catch(function(e){sel.disabled=false;alert('Could not save: '+e.message)})};as.appendChild(sel);r.appendChild(as);
   var lt=el('div','uh-lt');lt.appendChild(el('div','uh-ml','Latest'));var hp=uhPick(x);
   if(hp){var src=hp.kind==='note'?'note':hp.dir==='in'?'in':'out';lt.appendChild(el('div','uh-when',null,[el('span','uh-src '+src,hp.kind==='note'?'Update · '+hp.who:hp.dir==='in'?hp.who+' wrote':hp.who+' · '+(hp.via||'')),document.createTextNode(' · '+uhAgo(hp.at))]));lt.appendChild(el('div','uh-clamp',hp.text))}
   else lt.appendChild(el('div','uh-none',x.refreshedAt?'Nothing since the complaint':'Not checked yet'));r.appendChild(lt);
   var ac=el('div','uh-act');var rb=el('button','uh-res'+(x.resolved?' done':''),x.resolved?'✓ Resolved':'Resolve');rb.title=x.resolved?'Tap to open it again':'Put right: take them off the open list';
   rb.onclick=function(e){e.stopPropagation();var v=!x.resolved;rb.disabled=true;api('/admin/dash/unhappy-mark',{ck:x.ck,field:'resolved',value:v,who:who()}).then(function(m){if(m.error)throw new Error(m.error);x.mark=m;x.resolved=!!m.resolved;if(v)x.newMsg=null;drawAll()}).catch(function(err){rb.disabled=false;alert('Could not save: '+err.message)})};ac.appendChild(rb);r.appendChild(ac);
   var mo=null;r.onclick=function(){UHOPEN[x.ck]=!UHOPEN[x.ck];it.classList.toggle('open',!!UHOPEN[x.ck]);if(UHOPEN[x.ck]){mo=more(x);it.appendChild(mo)}else if(mo){mo.remove();mo=null}};
   if(UHOPEN[x.ck]){mo=more(x);it.appendChild(mo)}
   return it}
  function sec(title,kids){var s=el('div','uh-sec');s.appendChild(el('h4',null,title));(kids||[]).forEach(function(k){if(k)s.appendChild(k)});return s}
  function more(x){var m=el('div','uh-more');var a=el('div'),b=el('div');m.appendChild(a);m.appendChild(b);
   var s1=sec('Where it stands');if(x.newMsg){var al=el('div','uh-alert');al.appendChild(el('b',null,'New message from '+(x.newMsg.who||'the customer')+', '+uhAgo(x.newMsg.at)+' ('+x.newMsg.via+')'));al.appendChild(document.createTextNode(x.newMsg.text));s1.appendChild(al)}
   s1.appendChild(el('p',null,x.how||'Not clear yet.'));if(x.quote)s1.appendChild(el('blockquote','uh-qt','“'+x.quote+'”'));
   s1.appendChild(el('div','uh-kv',(x.phone?uhPhone(x.phone)+' · ':'')+uhCoName(x.company)+' · complaint '+(x.day?new Date(x.day+'T12:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'}):'date not known')));
   if(x.resolved&&x.mark&&x.mark.resolvedAt)s1.appendChild(el('div','uh-kv','Resolved '+uhAgo(x.mark.resolvedAt)+(x.mark.resolvedBy&&x.mark.resolvedBy!=='Team'?' by '+x.mark.resolvedBy:'')));
   a.appendChild(s1);
   if(x.budget){var vb=el('div','uh-val');var v=x.value||null;var cells=[['Job',v&&v.job?uhUsd(v.job.value):'Not known',v&&v.job?(uhCoName(v.job.company)+(v.job.number?' · '+(v.job.kind==='quote'?'quote #':'job #')+v.job.number:'')+(v.job.title?' · '+v.job.title:'')):(v?'No job found in Jobber':'Not read from Jobber yet')],['Spent with us',v&&v.lifetime&&v.lifetime.total?uhUsd(v.lifetime.total):(v?'$0':'Not known'),v&&v.lifetime&&v.lifetime.total?[v.lifetime.dunzo?'Dunzo '+uhUsd(v.lifetime.dunzo):'',v.lifetime.lights?'Lights '+uhUsd(v.lifetime.lights):''].filter(Boolean).join(' · '):'Both companies'],['Gesture budget',x.budget.text,x.budget.known?'From the job value':'Job value not known: the grade\u2019s range']];
    cells.forEach(function(c){vb.appendChild(el('div','uh-vc',null,[el('span','l',c[0]),el('b',null,c[1]),el('span','s',c[2])]))});
    var vs=sec('Value and gesture budget',[vb]);var fl2=uhFlags(x.budget);if(fl2.childNodes.length){fl2.style.marginTop='10px';fl2.style.display='flex';vs.appendChild(fl2)}
    vs.appendChild(el('div','uh-kv',x.budget.why+'.'));if(v)vs.appendChild(el('div','uh-kv',(v.at?'Read from Jobber '+uhAgo(v.at):'')+(v.by==='name'?'. Found by name, not phone':'')+(v.note?'. '+v.note:'')+(v.error?'. Part could not be read: '+v.error:'')));a.appendChild(vs)}
   var ol=el('ol','uh-fix');(x.fix||[]).forEach(function(f){ol.appendChild(el('li',null,f))});if(!(x.fix||[]).length)ol.appendChild(el('li',null,'No ideas yet.'));
   var ga=el('button','btn sm','Suggest gestures again');ga.title='Asks for new ideas that fit this customer\u2019s gesture budget (one small AI call). For the team only.';ga.onclick=function(){ga.disabled=true;ga.textContent='Thinking\u2026';api('/admin/dash/unhappy-gestures',{ck:x.ck}).then(function(r){if(r.error)throw new Error(r.error);x.fix=r.fix;if(r.budget)x.budget=r.budget;x.ideasAt=r.value&&r.value.ideas?r.value.ideas.at:new Date().toISOString();if(r.value)x.value={at:r.value.at,job:r.value.job||null,lifetime:r.value.lifetime,error:r.value.error||null,by:r.value.by||null,note:r.value.note||null};drawAll()}).catch(function(e){ga.disabled=false;ga.textContent='Suggest gestures again';alert('Could not suggest: '+e.message)})};
   var gn=el('div','uh-kv',x.ideasAt?'Suggested with the budget '+uhAgo(x.ideasAt):'');a.appendChild(sec('Ideas to make it right',[ol,gn,ga]));
   if(x.issues&&x.issues.length>1){var iss=el('div');x.issues.forEach(function(i){iss.appendChild(el('div','uh-iss',null,[el('span','cg-g '+i.grade,i.grade),el('div',null,null,[el('div','uh-when',(i.when||'Date not known')+' · '+(i.source==='ghl'?'GoHighLevel':i.source==='calls'?'Quo call':'Quo texts')),el('div',null,i.what)])]))});a.appendChild(sec('Every issue ('+x.issues.length+')',[iss]))}
   // Updates: add one, and the log newest first.
   var add=el('div','uh-add');var ta=el('textarea');ta.maxLength=500;ta.placeholder='What happened? e.g. Vic called, offered a free clean';add.appendChild(ta);var cnt=el('span',null,'');var ab=el('button','btn sm pri','Add update');add.appendChild(el('div','r',null,[cnt,ab]));
   ta.oninput=function(){cnt.textContent=ta.value.length>400?(500-ta.value.length)+' left':''};
   ab.onclick=function(){var t=ta.value.trim();if(!t)return;ab.disabled=true;api('/admin/dash/unhappy-note',{ck:x.ck,text:t,who:who()}).then(function(mk){if(mk.error)throw new Error(mk.error);x.mark=mk;x.newMsg=null;ta.value='';drawAll()}).catch(function(e){ab.disabled=false;alert('Could not save: '+e.message)})};
   var log=el('ul','uh-log');var ents=((x.mark&&x.mark.log)||[]).map(function(e){return {at:e.at,cls:e.auto?'auto':'',who:e.who,text:e.text}});
   if(x.conv)ents.push({at:x.conv.at,cls:'msg',who:x.conv.dir==='in'?x.conv.who+' wrote ('+x.conv.via+')':x.conv.who+' ('+x.conv.via+')',text:x.conv.text});
   ents.sort(function(p1,p2){return p2.at<p1.at?-1:p2.at>p1.at?1:0});
   ents.forEach(function(e){var li=el('li',e.cls);li.appendChild(el('div','w',e.who+' · '+uhAgo(e.at)));li.appendChild(el('div',null,e.text));log.appendChild(li)});
   if(!ents.length)log.appendChild(el('li','auto','No updates yet.'));
   b.appendChild(sec('Updates',[add,log]));
   // Conversations: when they were last read, and read again now.
   var rs=el('div','uh-kv',x.refreshedAt?'Messages checked '+uhAgo(x.refreshedAt)+(x.refreshError?'. Part could not be read: '+x.refreshError:''):'Messages not checked yet. They are read again through the day.');rs.style.marginTop='0';
   var rf=el('button','btn sm','Check messages now');rf.onclick=function(){rf.disabled=true;rf.textContent='Checking…';api('/admin/dash/unhappy-refresh',{ck:x.ck}).then(function(r){if(r.error)throw new Error(r.error);var lt=r.latest||{};x.refreshedAt=lt.refreshedAt;x.refreshError=lt.error||null;x.conv=lt.last||null;var lastNote=((x.mark&&x.mark.log)||[]).filter(function(e){return !e.auto}).map(function(e){return e.at}).sort().pop()||'';x.newMsg=!x.resolved&&lt.newMsg&&lastNote<lt.newMsg.at?lt.newMsg:null;drawAll()}).catch(function(e){rf.disabled=false;rf.textContent='Check messages now';alert('Could not check: '+e.message)})};
   var mk=x.mark||{};var tg=el('div','uh-tgs');[['called','Clark called'],['gesture','Gesture done']].forEach(function(f){var on=!!mk[f[0]];var t=el('button','uh-tg'+(on?' on':''),(on?'✓ ':'')+f[1]);t.onclick=function(){t.disabled=true;api('/admin/dash/unhappy-mark',{ck:x.ck,field:f[0],value:!on,who:who()}).then(function(m2){if(m2.error)throw new Error(m2.error);x.mark=m2;drawAll()}).catch(function(e){t.disabled=false;alert('Could not save: '+e.message)})};tg.appendChild(t)});
   b.appendChild(sec('Done so far',[tg,el('div','uh-sp'),rs,rf]));
   return m}
  drawAll();
 }).catch(function(e){wrap.textContent='';wrap.appendChild(el('div','empty','Could not load: '+e.message))})}
function vCalls(p){
 var c=el('div','card ops');p.appendChild(c);var mo=el('div');c.appendChild(mo);mo.appendChild(el('div','empty','Loading...'));
 api('/admin/dash/calls?co='+ACC+(CGDAY?'&day='+CGDAY:'')).then(function(d){mo.textContent='';if(d.error){mo.appendChild(el('div','empty',d.error));return}
  CGDAY=d.day;var isToday=d.day===d.today;var nice=new Date(d.day+'T12:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',weekday:'long',month:'long',day:'numeric'});
  var prev=el('button','btn sm','‹'),next=el('button','btn sm','›'),tod=el('button','btn sm','Today');prev.onclick=function(){CGDAY=cgShift(d.day,-1);CGOPEN=null;render()};next.onclick=function(){CGDAY=cgShift(d.day,1);CGOPEN=null;render()};tod.onclick=function(){CGDAY=null;CGOPEN=null;render()};next.disabled=isToday;
  mo.appendChild(el('div','cg-nav',null,[prev,el('span','dt',nice+(isToday?' (today)':'')),next,isToday?null:tod]));
  var s=el('div','sub',(ACC==='dunzo'?'Dunzo calls only. ':ACC==='lights'?'Santa\u2019s Lights calls only. ':'')+'Every phone call in Quo, in and out. Sales calls are marked against the Service Discovery Playbook: what was expected, what happened, how it ended. A call is marked a few minutes after it ends.');s.style.marginTop='6px';s.style.whiteSpace='normal';mo.appendChild(s);
  var t=d.totals,k=el('div','cg-kpis');
  [[t.calls,'Calls',''],[t.talked,'Answered or made',''],[t.grade?t.grade+' · '+t.avg:'–','Average grade ('+t.graded+' sales call'+(t.graded===1?'':'s')+')',t.grade?(t.avg>=80?'good':t.avg>=70?'mid':'bad'):''],[t.won,'Moved forward',t.won?'good':''],[t.missed,'Not answered by a person',t.missed?'mid':''],[t.notReturned,'Not rung back yet',t.notReturned?'bad':'good']].forEach(function(x){k.appendChild(el('div','cg-k '+x[2],null,[el('div','n',String(x[0])),el('div','l',x[1])]))});mo.appendChild(k);
  if(!d.calls.length){mo.appendChild(el('div','empty',isToday?'No calls written down yet today. The first appear a few minutes after a call ends.':'No calls were written down for this day.'));return}
  var missed=d.calls.filter(function(x){return x.direction==='incoming'&&(x.status==='missed'||x.status==='voicemail'||x.status==='ai')});
  if(missed.length){mo.appendChild(el('h3',null,'Calls nobody picked up'));var mb=el('div');mo.appendChild(mb);missed.sort(function(a,b){return (a.returned?1:0)-(b.returned?1:0)}).forEach(function(x){var r=x.returned;var what=x.status==='ai'?'Quo’s AI answered':x.status==='voicemail'?'Left a voicemail':'Missed';var vm=x.body&&x.body.voicemail;
   var row=el('div','row cg-row',null,[el('div','cg-g '+(r?'A':'F')+' x',r?'✓':'!'),el('div','grow',null,[el('div','nm',cgPhone(x.phone)),el('div','sub',(cgCo(x)?cgCo(x)+' · ':'')+cgTime(x.at)+' · '+what+(vm?' · “'+vm+'”':''))]),el('div','ctags',null,[r?el('span','tag g',r.how+' after '+(r.minutes<60?r.minutes+' min':Math.round(r.minutes/60*10)/10+' hr')):el('span','tag r','Not rung back')])]);row.style.cursor='default';mb.appendChild(row)})}
  var graded=d.calls.filter(function(x){return x.graded}).sort(function(a,b){return a.score-b.score});
  mo.appendChild(el('h3',null,'Sales calls, lowest grade first'));var gb=el('div');mo.appendChild(gb);
  if(graded.length)graded.forEach(function(x){cgRow(x,gb)});else gb.appendChild(el('div','sub','No sales call has been marked for this day yet.'));
  var rest=d.calls.filter(function(x){return !x.graded&&missed.indexOf(x)<0});
  if(rest.length){mo.appendChild(el('h3',null,'Other calls (not marked)'));var ob=el('div');mo.appendChild(ob);rest.forEach(function(x){var b=x.body||{};var why=x.status==='noanswer'?'Rang out, no answer':x.status==='short'?'Too short to mark':b.kind==='customer'?'Existing customer':b.kind==='other'?'Not a sales call':b.note?'Could not be marked':'Not a sales call';
   var row=el('div','row cg-row',null,[cgBox(x),el('div','grow',null,[el('div','nm',cgName(x)),el('div','sub',cgMeta(x)+((b.summary||b.note)?' · '+(b.summary||b.note):''))]),el('div','ctags',null,[el('span','tag',why)])]);row.style.cursor='default';ob.appendChild(row)})}
  var w=d.week;if(w&&w.calls){mo.appendChild(el('h3',null,'The last 7 days: '+w.calls+' sales call'+(w.calls===1?'':'s')+' marked'));var g=el('div','grid g2');mo.appendChild(g);
   var a=el('div');a.appendChild(el('div','sub','Average grade by person'));w.people.forEach(function(x){var gr=x.avg>=90?'A':x.avg>=80?'B':x.avg>=70?'C':x.avg>=60?'D':'F';var row=el('div','row cg-row',null,[(function(){var q=el('div','cg-g '+gr);q.appendChild(document.createTextNode(gr));q.appendChild(el('small',null,String(x.avg)));return q})(),el('div','grow',null,[el('div','nm',x.who),el('div','sub',x.calls+' call'+(x.calls===1?'':'s'))])]);row.style.cursor='default';a.appendChild(row)});g.appendChild(a);
   var bb=el('div');var bs=el('div','sub','Playbook steps skipped most (share of calls where the step was not fully done)');bs.style.whiteSpace='normal';bb.appendChild(bs);w.steps.forEach(function(x){var fl=el('div','fl');fl.style.width=x.missed+'%';bb.appendChild(el('div','cg-bar',null,[el('div',null,x.label),el('div','tr',null,[fl]),el('div','pc',x.missed+'%')]))});g.appendChild(bb)}
 }).catch(function(e){mo.textContent='';mo.appendChild(el('div','empty','Could not load the calls: '+e.message))})}
function vDirector(p){
 var c=el('div','card ops');p.appendChild(c);c.appendChild(el('h3',null,'Sales and Marketing Director: Maverick\u2019s report'));
 c.appendChild(el('div','sub','The promo, the funnel from text to approved quote, where the leads came from, and what needs you. Built straight from your records, so every number is exact. Read only.'));
 var mo=el('div');c.appendChild(mo);mo.appendChild(el('div','empty','Loading...'));
 api('/admin/dash/sales-report').then(function(d){mo.textContent='';var w=d.week,pr=d.promo;
  var g=el('div','grid g4');g.style.marginTop='14px';[[w.promoSent,'Promo texts sent this week'],[w.replies,'Customers who replied this week'],[w.approvedThisWeek,'Quotes approved this week'],[w.stops,'Opted out this week']].forEach(function(x){g.appendChild(el('div','kpi',null,[el('div','n',String(x[0])),el('div','l',x[1])]))});mo.appendChild(g);
  mo.appendChild(el('h3',null,'The promo'));var g2=el('div','grid g4');[[pr.sent,'Sent so far'],[pr.toSend,'Still to send'],[pr.replyRate+'%','Replied ('+pr.replied+')'],[pr.stopRate+'%','Opted out ('+pr.stops+')']].forEach(function(x){g2.appendChild(el('div','kpi',null,[el('div','n',String(x[0])),el('div','l',x[1])]))});mo.appendChild(g2);
  var bk=pr.brake;var bt=bk.sent?('Opt out brake: '+bk.stops+' of the last '+bk.sent+' promo texts opted out ('+bk.rate+'%). It stops sending above '+bk.limit+'% (GoHighLevel\'s own line), once at least 2 people have opted out. One STOP also ends sending for that day.'):'Opt out brake: no promo texts to judge yet since the list was cleaned up. It stops sending if more than '+bk.limit+'% opt out (GoHighLevel\'s own line), and at least 2 people have. One STOP also ends sending for that day.';mo.appendChild(el('div',(bk.rate>bk.limit&&bk.stops>=2)?'rpmgr':'rpnote',bt));
  mo.appendChild(el('h3',null,'From text to approved quote'));var top=Math.max(1,d.funnel[0].n);
  d.funnel.forEach(function(x){var pc=Math.min(100,Math.round(x.n/top*100));var bar=el('div','bar',null,[(function(){var i=el('i');i.style.width=pc+'%';return i})()]);mo.appendChild(el('div','fun',null,[el('div',null,x.step),bar,el('b',null,String(x.n))]))});
  var QW={draft:'Draft',awaiting_response:'Sent, waiting',approved:'Approved',converted:'Won, now a job',changes_requested:'Changes asked for',archived:'Archived',unknown:'Could not read'};
  var jk=Object.keys(d.jobber);mo.appendChild(el('div','sub',jk.length?'Quotes in Jobber: '+jk.map(function(k){return (QW[k]||k)+' '+d.jobber[k]}).join(' \u00b7 '):'No quotes in Jobber yet.'));
  mo.appendChild(el('h3',null,'Where the leads came from'));var tb=el('div','srct');var hr=el('div','srow sh');['List','Sent','To send','Held back','Replied','Opted out'].forEach(function(h){hr.appendChild(el('div',null,h))});tb.appendChild(hr);
  var cols=['var(--brand)','var(--vio)','var(--blue)','var(--warn)'];d.sources.forEach(function(x,i){var r=el('div','srow');var nm=el('div','snm',null,[el('i')]);nm.firstChild.style.background=cols[i%4];nm.appendChild(document.createTextNode(x.source));r.appendChild(nm);[x.sent,x.toSend,x.held,x.replied,x.optedOut].forEach(function(v,k){var cl=el('div','snum',String(v));cl.setAttribute('data-l',['Sent','To send','Held back','Replied','Opted out'][k]);if(k===4&&x.sent&&v/x.sent>0.04)cl.className='snum bad';r.appendChild(cl)});tb.appendChild(r)});mo.appendChild(tb);
  mo.appendChild(el('h3',null,'People'));var g3=el('div','grid g4');var pp=d.people;[[pp.talking,'Talking to Gus now'],[pp.withTeam,'Waiting on the team'],[pp.followupsSentWeek,'Follow ups sent this week'],[pp.followupsWaiting,'Follow ups waiting for approval']].forEach(function(x){g3.appendChild(el('div','kpi',null,[el('div','n',String(x[0])),el('div','l',x[1])]))});mo.appendChild(g3);
 }).catch(function(e){mo.textContent='';mo.appendChild(el('div','empty',e.message))});
 var wc=el('div');wc.style.marginTop='18px';c.appendChild(wc);wc.appendChild(el('h3',null,'Maverick\u2019s weekly summary'));wc.appendChild(el('div','sub','A plain English look at the last 7 days with three things to do next week, written by AI from your numbers. It does not send anything.'));
 var b=el('button','btn pri','Write this week\'s summary');b.style.marginTop='10px';var out=el('div');out.style.marginTop='14px';
 b.onclick=function(){b.disabled=true;b.textContent='Writing...';out.textContent='';api('/admin/dash/director'+accQ()).then(function(d){b.disabled=false;b.textContent='Write it again';
  var box=el('pre',null,d.report);box.style.maxHeight='none';box.style.fontSize='14.5px';box.style.lineHeight='1.55';out.appendChild(box);
  var det=el('details');det.style.marginTop='12px';det.appendChild(el('summary',null,'The numbers behind it'));det.appendChild(el('pre',null,JSON.stringify(d.facts,null,2)));out.appendChild(det)}).catch(function(e){b.disabled=false;b.textContent='Try again';out.appendChild(el('div','empty',e.message))})};
 wc.appendChild(b);wc.appendChild(out);
 var ic=el('div','card ops');ic.style.marginTop='16px';p.appendChild(ic);ic.appendChild(el('h3',null,'Operations Director: Iceman\u2019s report'));
 ic.appendChild(el('div','sub','Everything after the visit, across both companies: where every report card is up to, what is stuck, the quotes in Jobber, and what needs a manager. Built straight from your records, so every number is exact. Read only.'));
 var io=el('div');ic.appendChild(io);io.appendChild(el('div','empty','Loading...'));
 (function(){var wk=el('div','card');wk.style.marginTop='16px';p.appendChild(wk);wk.appendChild(el('h3',null,'Walkthroughs waiting'));var ws=el('div','sub','Leads sitting in Appointment Set with nothing ahead of them: the visit is over and no quote has gone out, or it was cancelled or missed. A lead drops off this list the moment a quote is sent or a new visit is booked. Read fresh from the calendars.');ws.style.whiteSpace='normal';wk.appendChild(ws);
  ['dunzo','lights'].forEach(function(co){if(ACC!=='all'&&ACC!==co)return;var bx=el('div');bx.style.marginTop='12px';wk.appendChild(bx);bx.appendChild(el('div','nm',co==='lights'?'Santa\'s Lights':'Dunzo Gutters'));
   api('/admin/dash/walkthroughs?account='+co).then(function(d){var rows=d.waiting||[];if(!rows.length){bx.appendChild(el('div','empty','Nobody is waiting.'));return}
    rows.forEach(function(r){var why=r.why==='done, no quote yet'?'Visit done, no quote yet':r.why==='cancelled'?'Cancelled':r.why==='no show'?'Did not show':'No booking found';var ln=el('div','rpnote');ln.appendChild(el('b',null,r.name));ln.appendChild(document.createTextNode('  '+why+(r.visit?' ('+r.visit+')':'')+', '+r.days+(r.days===1?' day':' days')+' waiting'));bx.appendChild(ln)})}).catch(function(e){bx.appendChild(el('div','empty',e.message))})})})();
 [['audit','Daily lead report','Every evening: what moved, what is sitting too long, and what the app did that day. This replaces the GoHighLevel daily audit agents.'],['rehash','Old leads worth another try','On the 1st of the month: every lead parked in Rehash, with a suggested message for a person to send. It never texts anyone.']].forEach(function(k){
  var rc=el('div','card');rc.style.marginTop='16px';p.appendChild(rc);rc.appendChild(el('h3',null,k[1]));var rs=el('div','sub',k[2]);rs.style.whiteSpace='normal';rc.appendChild(rs);
  ['dunzo','lights'].forEach(function(co){if(ACC!=='all'&&ACC!==co)return;var bx=el('div');bx.style.marginTop='12px';rc.appendChild(bx);var nm=co==='lights'?'Santa\'s Lights':'Dunzo Gutters';
   var rn=el('button','btn sm',k[0]==='audit'?'Write today\'s now':'Review the next few now');rn.onclick=function(){rn.disabled=true;rn.textContent='Working, about a minute...';api('/admin/dash/agent-report-run',{type:k[0],account:co}).then(function(r){toast(nm+': '+r.result);render()}).catch(function(e){rn.disabled=false;rn.textContent='Try again';toast(e.message)})};
   var hd=el('div','nm',nm+'  ');hd.appendChild(rn);bx.appendChild(hd);
   api('/admin/dash/agent-reports?account='+co).then(function(d){var rows=d[k[0]]||[];if(!rows.length){bx.appendChild(el('div','empty','Nothing written yet. Switch it on from the Flows page, or press the button.'));return}
    (k[0]==='audit'?rows.slice(0,1):rows).forEach(function(r){var b=el('div','rpnote');b.style.whiteSpace='pre-wrap';b.appendChild(el('div','sub',r.body.date));b.appendChild(document.createTextNode(r.body.text));bx.appendChild(b)})}).catch(function(e){bx.appendChild(el('div','empty',e.message))})})});
 api('/admin/dash/ops-report').then(function(d){io.textContent='';var w=d.week;
  var g=el('div','grid g4');g.style.marginTop='14px';[[w.cardsRead,'Report cards read this week'],[w.checked,'Checked by a person'],[w.draftQuotes,'Draft quotes made'],[money(w.quotedIfAll),'Quoted, if they pick everything']].forEach(function(x){g.appendChild(el('div','kpi',null,[el('div','n',String(x[0])),el('div','l',x[1])]))});io.appendChild(g);
  io.appendChild(el('h3',null,'Where every card is up to'));var pipe=el('div','opipe');var steps=['Checked','Photos','Priced','Link approved','Draft quote','Done'];var tot=Math.max(1,d.totals.cards);
  steps.forEach(function(st,i){var n=d.totals.atStep[st]||0;var cl=el('div','ostep'+(st==='Done'?' done':n?' wait':''),null,[el('div','on',String(n)),el('div','ol',st==='Done'?'All done':'Waiting on: '+st)]);pipe.appendChild(cl)});io.appendChild(pipe);
  io.appendChild(el('h3',null,'Stuck ('+d.stuck.length+')'));if(!d.stuck.length)io.appendChild(el('div','empty','Nothing stuck. Every card is all the way through.'));
  d.stuck.forEach(function(s){var r=el('div','row',null,[el('div','av','\u23f3'),el('div','grow',null,[el('div','nm',s.job+(s.date?' \u00b7 card '+cdate(s.date):'')),el('div','sub',s.why)]),el('div',null,null,[el('span','tag o',s.step),el('div','sub',s.waitingDays===null?'':s.waitingDays===0?'today':s.waitingDays+'d')])]);r.onclick=function(){RKIND='cards';go('reports')};io.appendChild(r)});
  io.appendChild(el('h3',null,'Quotes in Jobber ('+d.quotes.length+')'));if(!d.quotes.length)io.appendChild(el('div','empty','No quotes made from report cards yet.'));
  var QW={draft:['Draft, not sent','o'],awaiting_response:['Sent, waiting','b'],approved:['Approved','g'],converted:['Won, now a job','g'],changes_requested:['Changes asked for','o'],archived:['Archived','']};
  d.quotes.forEach(function(q){var t=QW[q.status]||[q.status,''];var r=el('div','row',null,[el('div','av','#'),el('div','grow',null,[el('div','nm','#'+q.number+' \u00b7 '+q.job),el('div','sub',(q.ifAll?money(q.ifAll)+' if they pick everything':'')+(q.madeDaysAgo!==null?' \u00b7 made '+(q.madeDaysAgo===0?'today':q.madeDaysAgo+'d ago'):''))]),el('span','tag '+t[1],t[0])]);if(q.link){r.onclick=function(){window.open(q.link,'_blank')}}io.appendChild(r)});
  function list(title,items,tone,fmt){io.appendChild(el('h3',null,title+' ('+items.length+')'));if(!items.length){io.appendChild(el('div','empty','Nothing.'));return}var b=el('div',tone);var ul=el('ul');items.forEach(function(x){ul.appendChild(el('li',null,fmt(x)))});b.appendChild(ul);io.appendChild(b)}
  list('Needs a manager',d.manager,'rpmgr',function(x){return x.job+(x.date?' ('+cdate(x.date)+')':'')+': '+x.item});
  list('For the team, seen in the photos',d.team,'rpnote',function(x){return x.job+(x.date?' ('+cdate(x.date)+')':'')+': '+x.note});
  io.appendChild(el('h3',null,'Santa\u2019s Lights design previews'));var lg=el('div','grid g4');[[d.lights.drafts,'Drafts to check'],[d.lights.approved,'Approved, not sent'],[d.lights.sent,'Sent to the customer']].forEach(function(x){lg.appendChild(el('div','kpi',null,[el('div','n',String(x[0])),el('div','l',x[1])]))});io.appendChild(lg)
 }).catch(function(e){io.textContent='';io.appendChild(el('div','empty',e.message))})}
var studioKey=null,studioMeta=null,ST=null,ALLMATES=[];
var SQL7="create table if not exists agent_versions (\n  id uuid primary key default gen_random_uuid(),\n  agent text not null,\n  status text not null check (status in ('draft','published','archived')),\n  instructions text not null,\n  dials jsonb not null default '{}'::jsonb,\n  note text,\n  created_at timestamptz not null default now(),\n  published_at timestamptz\n);\ncreate index if not exists agent_versions_agent_idx on agent_versions (agent, created_at);\nalter table agent_versions enable row level security;\ngrant all on table public.agent_versions to service_role;";
var SK={fair:'#f3cfae',tan:'#e0a878',deep:'#a8714a',deer:'#b9825a',grey:'#a9b0bb',white:'#f6f2ea',ice:'#d9efff',fox:'#e58a3c'};
var P={
 rays:function(c){var s='';for(var i=0;i<12;i++){var a=i*Math.PI/6,x1=50+36*Math.cos(a),y1=56+36*Math.sin(a),x2=50+47*Math.cos(a),y2=56+47*Math.sin(a);s+='<line x1="'+x1.toFixed(1)+'" y1="'+y1.toFixed(1)+'" x2="'+x2.toFixed(1)+'" y2="'+y2.toFixed(1)+'" stroke="'+c+'" stroke-width="4" stroke-linecap="round"/>'}return s},
 antlers:function(c){var one='M33 36 L25 16 M27 22 L17 18 M29 28 L19 27 M25 16 L24 8';var s='<g stroke="'+c+'" stroke-width="4" stroke-linecap="round" fill="none"><path d="'+one+'"/><path transform="translate(100,0) scale(-1,1)" d="'+one+'"/></g>';return s},
 ears:function(c){return '<ellipse cx="22" cy="48" rx="7" ry="12" transform="rotate(-25 22 48)" fill="'+c+'"/><ellipse cx="78" cy="48" rx="7" ry="12" transform="rotate(25 78 48)" fill="'+c+'"/><ellipse cx="22" cy="48" rx="3.4" ry="7" transform="rotate(-25 22 48)" fill="#f2b5b5" opacity=".7"/><ellipse cx="78" cy="48" rx="3.4" ry="7" transform="rotate(25 78 48)" fill="#f2b5b5" opacity=".7"/>'},
 cloud:function(){return '<path d="M30 28 Q30 16 42 17 Q46 8 58 13 Q70 12 71 24 Q80 26 76 34 L28 34 Q22 30 30 28 Z" fill="#fff" stroke="#9aa6b8" stroke-width="2"/><path d="M52 34 L45 46 L52 46 L47 58 L60 41 L53 41 L58 34 Z" fill="#ffd23f" stroke="#e0a800" stroke-width="1.4"/>'},
 beam:function(){return '<path d="M74 40 L98 24 L98 60 Z" fill="#fff3a8" opacity=".75"/>'},
 face:function(c,id){return '<ellipse cx="50" cy="60" rx="27" ry="26" fill="#000" opacity=".18" filter="url(#bl'+id+')" transform="translate(2,4)"/><ellipse cx="50" cy="58" rx="27" ry="26" fill="url(#sk'+id+')"/><ellipse cx="41" cy="44" rx="13" ry="8" fill="#fff" opacity=".32" filter="url(#bl'+id+')"/>'},
 muzzle:function(){return '<ellipse cx="50" cy="69.5" rx="13" ry="10" fill="#000" opacity=".12"/><ellipse cx="50" cy="68" rx="13" ry="10" fill="#f1dcc2"/><ellipse cx="46" cy="64" rx="6" ry="3" fill="#fff" opacity=".45"/>'},
 eyes:function(){return '<ellipse cx="41" cy="56" rx="5.6" ry="6.2" fill="#fff"/><ellipse cx="59" cy="56" rx="5.6" ry="6.2" fill="#fff"/><circle cx="41.6" cy="56.6" r="4.1" fill="#2a1c14"/><circle cx="59.6" cy="56.6" r="4.1" fill="#2a1c14"/><circle cx="43" cy="54.8" r="1.7" fill="#fff"/><circle cx="61" cy="54.8" r="1.7" fill="#fff"/><circle cx="40.2" cy="58.4" r=".8" fill="#fff" opacity=".7"/><circle cx="58.2" cy="58.4" r=".8" fill="#fff" opacity=".7"/>'},
 smile:function(id){return '<path d="M42 69.5 Q50 77.5 58 69.5" stroke="#3a2418" stroke-width="2.6" fill="none" stroke-linecap="round"/><ellipse cx="33.5" cy="65" rx="5" ry="3.6" fill="#ff7d7d" opacity=".5" filter="url(#bl'+id+')"/><ellipse cx="66.5" cy="65" rx="5" ry="3.6" fill="#ff7d7d" opacity=".5" filter="url(#bl'+id+')"/>'},
 cap:function(c){return '<path d="M25 50 Q25 24 50 24 Q75 24 75 50 Z" fill="'+c+'"/><path d="M48 50 L86 50 Q86 57 70 56 L48 56 Z" fill="'+c+'" opacity=".82"/><circle cx="50" cy="24" r="3" fill="#fff" opacity=".8"/>'},
 beanie:function(c){return '<path d="M25 48 Q25 22 50 22 Q75 22 75 48 Z" fill="'+c+'"/><rect x="23" y="44" width="54" height="9" rx="4" fill="#fff" opacity=".9"/><circle cx="50" cy="19" r="6" fill="#fff"/>'},
 santa:function(){return '<path d="M25 48 Q27 22 52 20 Q66 20 72 8 Q78 24 75 48 Z" fill="#d93a32"/><rect x="23" y="44" width="54" height="9" rx="4.5" fill="#fff"/><circle cx="73" cy="8" r="5.5" fill="#fff"/>'},
 headband:function(c){return '<rect x="24" y="38" width="52" height="8" rx="4" fill="'+c+'"/><path d="M76 42 L90 36 M76 44 L92 44 M76 46 L90 52" stroke="'+c+'" stroke-width="2.6" stroke-linecap="round"/>'},
 scarf:function(a,b){return '<path d="M26 78 Q50 92 74 78 L74 88 Q50 100 26 88 Z" fill="'+a+'"/><path d="M34 82 L38 96 L48 96 L44 84 Z" fill="'+b+'"/><path d="M30 82 l6 8 M44 87 l6 8 M58 87 l6 8" stroke="'+b+'" stroke-width="2.4" stroke-linecap="round" opacity=".8"/>'},
 tinsel:function(){return '<path d="M24 78 Q50 94 76 78 L76 88 Q50 104 24 88 Z" fill="#d93a32"/><path d="M26 80 Q50 96 74 80" stroke="#2fa35a" stroke-width="3" fill="none" stroke-dasharray="4 3"/><path d="M26 86 Q50 102 74 86" stroke="#ffd23f" stroke-width="3" fill="none" stroke-dasharray="3 3"/>'},
 bow:function(c){return '<path d="M50 84 L38 78 L38 92 Z M50 84 L62 78 L62 92 Z" fill="'+c+'"/><circle cx="50" cy="85" r="4" fill="'+c+'"/>'},
 star:function(){return '<path d="M50 6 L54 17 L66 17 L56 24 L60 36 L50 29 L40 36 L44 24 L34 17 L46 17 Z" fill="#ffd23f" stroke="#e0a800" stroke-width="1.4"/>'},
 glasses:function(c){return '<g fill="rgba(255,255,255,.35)" stroke="'+c+'" stroke-width="2.6"><circle cx="41" cy="56" r="8.5"/><circle cx="59" cy="56" r="8.5"/><path d="M49.5 55 L50.5 55"/></g>'},
 shades:function(){return '<g fill="#1b1b1f"><rect x="31" y="50" width="17" height="11" rx="4"/><rect x="52" y="50" width="17" height="11" rx="4"/></g><path d="M48 54 L52 54" stroke="#1b1b1f" stroke-width="2.4"/>'},
 headset:function(){return '<path d="M26 56 Q26 26 50 26 Q74 26 74 56" stroke="#394150" stroke-width="5" fill="none" stroke-linecap="round"/><rect x="21" y="50" width="9" height="15" rx="4" fill="#394150"/><rect x="70" y="50" width="9" height="15" rx="4" fill="#394150"/><path d="M26 66 Q30 78 44 76" stroke="#394150" stroke-width="3" fill="none"/><circle cx="46" cy="76" r="3" fill="#394150"/>'},
 camera:function(){return '<rect x="58" y="76" width="34" height="22" rx="5" fill="#394150"/><rect x="66" y="72" width="12" height="6" rx="2" fill="#394150"/><circle cx="75" cy="87" r="8" fill="#9ad0ff" stroke="#fff" stroke-width="2.4"/><circle cx="75" cy="87" r="3" fill="#1b1b1f"/>'},
 paper:function(){return '<rect x="58" y="74" width="34" height="24" rx="3" fill="#fff" stroke="#cfd5de" stroke-width="2"/><path d="M63 80 H87 M63 85 H87 M63 90 H78" stroke="#8a93a3" stroke-width="2.4" stroke-linecap="round"/>'},
 book:function(){return '<path d="M56 78 L74 82 L92 78 L92 98 L74 102 L56 98 Z" fill="#3b6fd1"/><path d="M74 82 L74 102" stroke="#fff" stroke-width="2"/>'},
 chart:function(){return '<rect x="58" y="74" width="34" height="24" rx="4" fill="#fff" stroke="#cfd5de" stroke-width="2"/><rect x="63" y="88" width="6" height="7" fill="#34a36a"/><rect x="72" y="83" width="6" height="12" fill="#3b6fd1"/><rect x="81" y="78" width="6" height="17" fill="#d93a32"/>'},
 calendar:function(){return '<rect x="60" y="74" width="30" height="26" rx="4" fill="#fff" stroke="#cfd5de" stroke-width="2"/><rect x="60" y="74" width="30" height="8" rx="4" fill="#d93a32"/><text x="75" y="95" font-size="12" font-weight="800" text-anchor="middle" fill="#394150">24</text>'},
 bulb:function(){return '<circle cx="50" cy="12" r="15" fill="#fff3a8" opacity=".6"/><path d="M50 4 Q61 4 61 15 Q61 21 56 25 L56 29 L44 29 L44 25 Q39 21 39 15 Q39 4 50 4 Z" fill="#ffd23f" stroke="#e0a800" stroke-width="1.6"/><rect x="44" y="29" width="12" height="4" rx="1.5" fill="#9aa6b8"/>'},
 snow:function(){return '<g stroke="#8ec9ff" stroke-width="2.6" stroke-linecap="round"><path d="M16 14 V30 M9 18 L23 26 M9 26 L23 18"/><path d="M84 8 V20 M79 11 L89 17 M79 17 L89 11"/></g>'},
 beak:function(c){return '<path d="M43 63 L57 63 L50 76 Z" fill="'+c+'"/>'},
 brow:function(){return '<path d="M34 47 L46 51 M66 47 L54 51" stroke="#2b2b33" stroke-width="3.4" stroke-linecap="round"/>'},
 feathers:function(){return '<path d="M30 34 L24 18 L36 28 M70 34 L76 18 L64 28" stroke="#f6f2ea" stroke-width="5" stroke-linecap="round" fill="none"/>'},
 nose:function(c){return '<ellipse cx="50" cy="63.2" rx="6.6" ry="5.2" fill="#000" opacity=".2"/><ellipse cx="50" cy="62" rx="6.6" ry="5.2" fill="'+c+'"/><ellipse cx="47.8" cy="60.2" rx="2.4" ry="1.5" fill="#fff" opacity=".75"/>'},
 trunk:function(){return '<path d="M42 66 Q50 70 58 66 Q64 80 54 90 Q46 92 48 84 Q52 78 50 74 Q44 74 42 66 Z" fill="#9aa3af"/>'},
 elephant:function(){return '<ellipse cx="19" cy="56" rx="12" ry="16" fill="#b8c0cb"/><ellipse cx="81" cy="56" rx="12" ry="16" fill="#b8c0cb"/>'},
 hardhat:function(){return '<path d="M24 46 Q24 22 50 22 Q76 22 76 46 Z" fill="#ffc83a"/><rect x="20" y="44" width="60" height="7" rx="3.5" fill="#f2a900"/><rect x="45" y="20" width="10" height="10" rx="3" fill="#f2a900"/>'},
 sheriff:function(){return '<path d="M16 44 Q50 34 84 44 L78 50 Q50 44 22 50 Z" fill="#8a5a2b"/><path d="M30 44 Q31 20 50 20 Q69 20 70 44 Z" fill="#a8703a"/><path d="M50 62 L53 70 L61 70 L55 75 L57 83 L50 78 L43 83 L45 75 L39 70 L47 70 Z" fill="#ffd23f" stroke="#e0a800" stroke-width="1.2"/>'},
 heart:function(){return '<path d="M50 18 C50 8 36 6 36 16 C36 24 50 32 50 32 C50 32 64 24 64 16 C64 6 50 8 50 18 Z" fill="#ff5a7a"/>'},
 bolt:function(){return '<path d="M52 32 L44 46 L51 46 L47 58 L60 42 L52 42 L57 32 Z" fill="#ffd23f" stroke="#e0a800" stroke-width="1.4"/>'},
 comet:function(){return '<path d="M96 8 L58 30" stroke="#8ec9ff" stroke-width="9" stroke-linecap="round" opacity=".55"/><circle cx="56" cy="31" r="7" fill="#fff3a8" stroke="#ffd23f" stroke-width="2"/>'},
 sparkle:function(){return '<g fill="#ffd23f"><path d="M84 14 L86 20 L92 22 L86 24 L84 30 L82 24 L76 22 L82 20 Z"/><path d="M14 30 L15.5 34 L19.5 35.5 L15.5 37 L14 41 L12.5 37 L8.5 35.5 L12.5 34 Z"/></g>'},
 bird:function(){return '<ellipse cx="50" cy="20" rx="12" ry="9" fill="#ffd23f"/><circle cx="56" cy="17" r="2" fill="#1b1b1f"/><path d="M60 19 L68 21 L60 23 Z" fill="#f08a24"/><path d="M40 20 Q34 12 42 14 Z" fill="#f0b400"/>'},
 beret:function(c){return '<ellipse cx="50" cy="28" rx="26" ry="11" fill="'+c+'"/><circle cx="50" cy="17" r="3.4" fill="'+c+'"/>'},
 newsboy:function(c){return '<path d="M24 46 Q26 22 50 22 Q74 22 76 46 Z" fill="'+c+'"/><path d="M24 44 Q50 38 76 44 L76 50 Q50 44 24 50 Z" fill="'+c+'" opacity=".8"/>'},
 mountain:function(){return '<path d="M38 34 L50 14 L62 34 Z" fill="#7a8aa0"/><path d="M45 23 L50 14 L55 23 Z" fill="#fff"/>'}
};
var SPEC={
 Maverick:{skin:SK.white,back:['feathers'],front:['brow','beak:#f5a623','shades'],noMouth:true},Iceman:{skin:SK.ice,front:['brow','shades','headset']},Scout:{skin:SK.tan,front:['glasses:#394150','paper']},Lens:{skin:SK.deep,front:['beret:#e0392f','camera']},Penny:{skin:SK.fair,front:['glasses:#7b5cff','chart']},Doc:{skin:SK.fair,front:['headband:#2f9e6b','heart']},Twinkle:{skin:SK.fair,front:['star','sparkle']},
 Gus:{skin:SK.fair,front:['cap:#e0392f']},
 Flash:{skin:SK.tan,front:['headband:#7b5cff','camera']},
 Relay:{skin:SK.deep,front:['headset']},
 Dash:{skin:SK.fair,front:['headband:#1d9bf0']},
 Cal:{skin:SK.tan,front:['glasses:#394150','calendar']},
 Summit:{skin:SK.fair,front:['beanie:#2f9e6b','mountain']},
 Scoop:{skin:SK.fair,front:['newsboy:#8a5a2b','paper']},
 Chirp:{skin:SK.tan,front:['bird']},
 Sunny:{skin:SK.fair,back:['rays:#ffb02e'],front:[]},
 Stormy:{skin:SK.grey,front:['cloud']},
 Beacon:{skin:SK.deep,back:['beam'],front:['hardhat']},
 Shutter:{skin:SK.tan,front:['beret:#3b6fd1','camera']},
 Rivet:{skin:SK.tan,front:['hardhat']},
 Tinsel:{skin:SK.fair,front:['tinsel','star']},
 Pixel:{skin:SK.tan,front:['bulb']},
 Frosty:{skin:SK.ice,back:['snow'],front:['beanie:#6aa9ff']},
 Snap:{skin:SK.fair,front:['santa','camera']},
 Rudolph:{skin:SK.deer,deer:true,nose:'#e63946',front:[]},
 Dasher:{skin:SK.deer,deer:true,nose:'#4a3426',front:['headband:#ff7b1c']},
 Dancer:{skin:SK.deer,deer:true,nose:'#4a3426',front:['bow:#8a4fd1']},
 Prancer:{skin:SK.deer,deer:true,nose:'#4a3426',front:['sparkle']},
 Vixen:{skin:SK.deer,deer:true,nose:'#4a3426',front:['shades']},
 Comet:{skin:SK.deer,deer:true,nose:'#4a3426',back:['comet'],front:[]},
 Cupid:{skin:SK.deer,deer:true,nose:'#4a3426',front:['heart']},
 Donner:{skin:SK.deer,deer:true,nose:'#4a3426',front:['bolt']},
 Blitzen:{skin:SK.deer,deer:true,nose:'#4a3426',front:['hardhat']},
 Memo:{skin:SK.grey,elephant:true,front:['trunk']},
 Sheriff:{skin:SK.fair,front:['sheriff']},
 Tally:{skin:SK.tan,front:['glasses:#394150','chart']},
 Sage:{skin:SK.fair,front:['glasses:#8a5a2b','book']},
 Mentor:{skin:SK.tan,front:['glasses:#394150','star']},
 Quill:{skin:SK.deep,front:['glasses:#394150','paper']},
 Pin:{skin:SK.fair,front:['beret:#d93a32']},
 Holly:{skin:SK.tan,front:['beanie:#2f9e6b','book']},
 North:{skin:SK.ice,front:['star']}
};
function part(spec){var bits=spec.split(':');var f=P[bits[0]];if(!f)return '';return f(bits[1],bits[2])}
function shade(hex,f){var n=parseInt(hex.slice(1),16),r=n>>16,g=(n>>8)&255,b=n&255;function c(v){return Math.max(0,Math.min(255,Math.round(f>0?v+(255-v)*f:v*(1+f))))}return 'rgb('+c(r)+','+c(g)+','+c(b)+')'}
function avatarSVG(name){var S=SPEC[name];if(!S)return null;var h=hue(name),id=name;
 var s='<svg viewBox="0 0 100 100" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><defs>'
  +'<radialGradient id="bg'+id+'" cx="32%" cy="24%" r="95%"><stop offset="0" stop-color="hsl('+h+' 95% 93%)"/><stop offset=".55" stop-color="hsl('+((h+25)%360)+' 80% 80%)"/><stop offset="1" stop-color="hsl('+((h+50)%360)+' 62% 62%)"/></radialGradient>'
  +'<radialGradient id="sk'+id+'" cx="36%" cy="28%" r="80%"><stop offset="0" stop-color="'+shade(S.skin,.38)+'"/><stop offset=".55" stop-color="'+S.skin+'"/><stop offset="1" stop-color="'+shade(S.skin,-.3)+'"/></radialGradient>'
  +'<linearGradient id="gl'+id+'" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient>'
  +'<radialGradient id="vg'+id+'" cx="50%" cy="42%" r="70%"><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".2"/></radialGradient>'
  +'<filter id="bl'+id+'" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.4"/></filter>'
  +'<filter id="ds'+id+'" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="2.2" stdDeviation="1.5" flood-color="#000" flood-opacity=".32"/></filter>'
  +'<clipPath id="cp'+id+'"><rect width="100" height="100" rx="26"/></clipPath></defs>'
  +'<g clip-path="url(#cp'+id+')"><rect width="100" height="100" fill="url(#bg'+id+')"/><ellipse cx="50" cy="93" rx="30" ry="7" fill="#000" opacity=".22" filter="url(#bl'+id+')"/>';
 s+='<g filter="url(#ds'+id+')">';(S.back||[]).forEach(function(b){s+=part(b)});
 if(S.deer){s+=P.antlers('#c99a5e')+P.ears(S.skin)}
 if(S.elephant)s+=P.elephant();
 s+='</g>';
 s+=P.face(S.skin,id);
 if(S.deer)s+=P.muzzle();
 s+=P.eyes();
 if(S.deer)s+=P.nose(S.nose);
 if(!S.noMouth)s+=P.smile(id);
 s+='<g filter="url(#ds'+id+')">';
 if(S.deer&&S.nose==='#e63946')s+=P.scarf('#2f9e6b','#d93a32');else if(S.deer&&(S.front||[]).length===0)s+=P.scarf('#3b6fd1','#fff');
 (S.front||[]).forEach(function(b){s+=part(b)});
 s+='</g><rect width="100" height="100" fill="url(#vg'+id+')"/><path d="M0 0 H100 V34 Q50 52 0 34 Z" fill="url(#gl'+id+')"/></g>'
  +'<rect x=".8" y=".8" width="98.4" height="98.4" rx="25.4" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="1.6"/>';
 return s+'</svg>'}

function hue(s){var h=0;for(var i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))%360;return h}
function avatar(m,size){var a=el('div','avl');if(m.photo){var im=el('img');im.src=m.photo;im.alt=m.name;im.style.cssText='width:100%;height:100%;border-radius:50%;object-fit:cover;display:block';a.appendChild(im);a.style.background='none';a.style.boxShadow='none';if(size){a.style.width=size+'px';a.style.height=size+'px'}return a}var sv=avatarSVG(m.name);
 if(sv){a.innerHTML=sv;a.style.background='none';a.style.boxShadow='none'}else{a.textContent=m.emoji||'?';var h=hue(m.name);a.style.background='linear-gradient(135deg,hsl('+h+' 85% 88%),hsl('+((h+40)%360)+' 80% 80%))'}
 if(size){a.style.width=size+'px';a.style.height=size+'px';a.style.fontSize=Math.round(size*.52)+'px'}return a}
var FLOWS={};
function openFlow(name){var m=ALLMATES.filter(function(x){return x.name===name})[0];var f=FLOWS[name];if(!m||!f)return toast('No workflow for '+name+' yet');
 var old=document.querySelector('.wfm');if(old)old.remove();
 var ov=el('div','wfm');var box=el('div','wfb');ov.appendChild(box);ov.onclick=function(e){if(e.target===ov)ov.remove()};
 var x=el('button','x','\u00d7');x.onclick=function(){ov.remove()};
 var live=m.state==='live',ext=m.state==='external';
 box.appendChild(el('div','wfh',null,[avatar(m,52),el('div',null,null,[el('div','nm',m.name+'\'s workflow'),el('div','sub2',m.role)]),stag(m,'Planned'),x]));
 if(!live&&!ext)box.appendChild(el('div','banner wr','Not built yet. This is how '+m.name+' will work once built.'));
 var key=el('div','wfk');[['Starts when','var(--brand)'],['Does','var(--mute)'],['Decides','var(--warn)'],['Passes on','var(--blue)'],['Result','var(--vio)']].forEach(function(k){var sp=el('span',null,k[0]);sp.style.setProperty('--c',k[1]);key.appendChild(sp)});box.appendChild(key);
 var fl=el('div','wff');var LAB={start:'Starts when',step:'Step',check:'Decides',hand:'Passes on',end:'Result'},n=0;
 f.forEach(function(st){var nd=el('div','wfn '+st.k);if(st.k==='step')n++;
  nd.appendChild(el('div','k',st.k==='step'?'Step '+n:LAB[st.k]));nd.appendChild(el('div','t',st.t));if(st.d)nd.appendChild(el('div','d',st.d));
  if(st.br){var br=el('div','wfbr');st.br.forEach(function(b){br.appendChild(el('div',null,null,[el('b',null,'If'),el('span',null,b[0],[el('em',null,' \u2192 '+b[1])])]))});nd.appendChild(br);nd.appendChild(el('div','d','Otherwise it carries on below.'))}
  if(st.sys&&st.sys.length){var sy=el('div','sy');st.sys.forEach(function(z){sy.appendChild(el('i',null,z))});nd.appendChild(sy)}
  if(st.k==='hand'&&st.to){nd.title='Open '+st.to+'\'s workflow';nd.onclick=function(){openFlow(st.to)};nd.appendChild(el('div','d','Click to see '+st.to+'\'s workflow.'))}
  fl.appendChild(nd)});box.appendChild(fl);document.body.appendChild(ov)}
function flowBtn(m,cls){var b=el('button',cls||'btn','Workflow');b.onclick=function(e){e.stopPropagation();if(Object.keys(FLOWS).length)return openFlow(m.name);api('/admin/dash/agents').then(function(d){ALLMATES=d.mates;FLOWS=d.flows||{};openFlow(m.name)})};return b}
function stag(m,soon){if(m.label)return el('span','tag otag '+(m.tone||''),m.label);return el('span','tag otag '+(m.state==='live'?'g':m.state==='external'?'b':'o'),m.state==='live'?'Live':m.state==='external'?'Your Claude':(soon||'Soon'))}
function mateCard(m){var c=el('div','mcard'+(m.state==='live'?' live':''),null,[avatar(m),el('div','grow',null,[el('div','nm',m.name),el('div','sub2',m.role)]),stag(m)]);
 c.title=m.does;c.onclick=function(){studioKey=m.agent||('profile:'+m.name);studioMeta=m;render()};return c}
var AVIEW='org';try{AVIEW=localStorage.getItem('aview')||'org'}catch(e){}
function onode(m,big){var st=m.state==='live'?'ok':m.state==='external'?'run':'plan';
 var n=el('div','onode'+(big?' big':''),null,[avatar(m,big?58:42),el('div','grow',null,[el('div','nm',m.name,[]),el('div','sub2',m.role),stag(m)])]);
 n.title=(m.state==='live'?'Live. ':m.state==='external'?'Handled by your own Claude setup. ':'Planned. ')+m.does;n.onclick=function(){studioKey=m.agent||('profile:'+m.name);studioMeta=m;render()};return n}
function orgTeam(title,list){var col=el('div','oc-col');col.appendChild(el('div','oc-pill',title+' · '+list.length));var ul=el('div','oc-list');list.forEach(function(m){var it=el('div','oc-item');it.appendChild(onode(m));ul.appendChild(it)});col.appendChild(ul);return col}
function orgCompany(title,sub,list){var col=el('div','oc-col');col.appendChild(el('div','oc-co',null,[el('b',null,title),el('div','sub2',sub)]));
 var br=el('div','oc-branch three');['Sales','Operations','Customer care','Marketing'].forEach(function(t){var ms=list.filter(function(m){return m.team===t});if(ms.length)br.appendChild(orgTeam(t,ms))});col.appendChild(br);return col}
function orgTree(c,dir,teams,note){if(dir){var top=onode(dir,true);top.classList.add('oc-top');c.appendChild(top)}if(note)c.appendChild(el('div','sub2 oc-note',note));
 var br=el('div','oc-branch cos');
 [['dunzo','Dunzo Gutters','Gutters and exterior care'],['lights','Santa\'s Lights','Christmas and permanent lighting']].forEach(function(co){if((co[0]==='dunzo'&&ACC==='lights')||(co[0]==='lights'&&ACC==='dunzo'))return;
  var list=ALLMATES.filter(function(m){return m.unit===co[0]});var col=el('div','oc-col');col.appendChild(el('div','oc-co',null,[el('b',null,co[1]),el('div','sub2',co[2])]));
  var b2=el('div','oc-branch'+(teams.length>2?' three':teams.length===1?' one':''));teams.forEach(function(t){var ms=list.filter(function(m){return m.team===t});if(ms.length)b2.appendChild(orgTeam(t,ms))});col.appendChild(b2);br.appendChild(col)});
 if(br.children.length===1)br.classList.add('one');c.appendChild(br)}
function orgChart(p,d){var c=el('div','card oc oc3');ALLMATES=d.mates;var co=agCo();
 function by(u){return d.mates.filter(function(m){return m.unit===u})}
 var ceo=by('ceo')[0],mav=by('director')[0],ice=by('opsdirector')[0];var mine=by(co);
 var info=co==='lights'?['Santa\'s Lights','Christmas and permanent lighting']:['Dunzo Gutters','Gutters and exterior care'];
 c.appendChild(el('div','oc-co oc-company',null,[el('b',null,info[0]),el('div','sub2',info[1]+' \u00b7 switch company at the top')]));
 c.appendChild(el('div','oc-vline'));
 if(ceo){var t=onode(ceo,true);t.classList.add('oc-ceo');c.appendChild(t)}
 var split=el('div','oc-branch oc-split');
 [[mav,['Sales','Marketing'],'Getting customers to say yes'],[ice,['Operations','Customer care'],'Everything after the visit']].forEach(function(x){if(!x[0])return;var half=el('div','oc-col oc-half');half.appendChild(onode(x[0],true));half.appendChild(el('div','sub2 oc-note',x[2]));
  var br=el('div','oc-branch'+(x[1].length===1?' one':''));x[1].forEach(function(tn){var ms=mine.filter(function(m){return m.team===tn});if(ms.length)br.appendChild(orgTeam(tn,ms))});half.appendChild(br);split.appendChild(half)});
 c.appendChild(split);
 var sh=el('div','oc-shared');sh.appendChild(el('div','oc-pill','Shared by both companies'));var row=el('div','oc-row');by('shared').forEach(function(m){row.appendChild(onode(m))});sh.appendChild(row);c.appendChild(sh);
 var key=el('div','oc-key');[['g','Live','working today'],['b','Your Claude','handled by your own Claude setup'],['o','Soon','planned, not built yet']].forEach(function(k){key.appendChild(el('span','sst',null,[el('span','tag otag '+k[0],k[1]),document.createTextNode(k[2])]))});c.appendChild(key);
 p.appendChild(c)}
function vAgents(p){
 if(studioKey){return vStudio(p)}
 api('/admin/dash/agents').then(function(d){ALLMATES=d.mates;FLOWS=d.flows||{};
  p.appendChild(el('div','sub','Meet the team. Click anyone to see what they do, and to open their studio.'));
  var vw=el('div','chips');vw.style.marginTop='10px';[['org','Org chart'],['cards','Cards']].forEach(function(x){var c=el('button','chip'+(AVIEW===x[0]?' on':''),x[1]);c.onclick=function(){AVIEW=x[0];try{localStorage.setItem('aview',AVIEW)}catch(e){}render()};vw.appendChild(c)});p.appendChild(vw);
  if(AVIEW==='org'){orgChart(p,d);var sb0=el('div','card');sb0.style.marginTop='16px';p.appendChild(sb0);vSystems(sb0,null);api('/admin/dash/systems').then(function(r){sb0.textContent='';vSystems(sb0,r.checks)}).catch(function(){});return}
  var ceo0=d.mates.filter(function(m){return m.unit==='ceo'})[0];if(ceo0){var ct=el('div','card top-card',null,[avatar(ceo0,64),el('div','nm',ceo0.name+', '+ceo0.role),el('span','tag b','Owner'),el('div','sub',ceo0.does)]);ct.querySelector('.sub:last-child').style.whiteSpace='normal';ct.style.marginBottom='12px';p.appendChild(ct)}
  var dir=d.mates.filter(function(m){return m.unit==='director'})[0];
  var top=el('div','card top-card hov',null,[avatar(dir,64),el('div','nm',dir.name+', '+dir.role),el('span','tag g','Live'),el('div','sub',dir.does)]);top.querySelector('.sub:last-child').style.whiteSpace='normal';top.style.cursor='pointer';top.onclick=function(){studioKey=dir.agent;studioMeta=dir;render()};
  p.appendChild(top);var od=d.mates.filter(function(m){return m.unit==='opsdirector'})[0];if(od){var ot=el('div','card top-card hov',null,[avatar(od,64),el('div','nm',od.name+', '+od.role),el('span','tag g','Live'),el('div','sub',od.does)]);ot.querySelector('.sub:last-child').style.whiteSpace='normal';ot.style.cursor='pointer';ot.style.marginTop='12px';ot.onclick=function(){studioKey='profile:'+od.name;studioMeta=od;render()};p.appendChild(ot)}p.appendChild(el('div','stem'));
  function unit(title,sub,list,dim){var c=el('div','card'+(dim?' dim':''),null,[el('h3',null,title),el('div','sub',sub)]);
   ['Sales','Operations','Customer care','Marketing'].forEach(function(t){var ms=list.filter(function(m){return m.team===t});if(!ms.length)return;c.appendChild(el('div','team',t));var g=el('div','mgrid');ms.forEach(function(m){g.appendChild(mateCard(m))});c.appendChild(g)});return c}
  var units=el('div','units');
  units.appendChild(unit('Dunzo Gutters','Gutter and exterior cleaning, repairs and installs',d.mates.filter(function(m){return m.unit==='dunzo'}),ACC==='lights'));
  units.appendChild(unit('Santa\'s Lights','Christmas and permanent lighting',d.mates.filter(function(m){return m.unit==='lights'}),ACC==='dunzo'));
  p.appendChild(units);
  var sh=el('div','card');sh.style.marginTop='16px';sh.appendChild(el('h3',null,'Shared by both companies'));var g=el('div','mgrid');d.mates.filter(function(m){return m.unit==='shared'}).forEach(function(m){g.appendChild(mateCard(m))});sh.appendChild(g);p.appendChild(sh);var sysbox=el('div','card');sysbox.style.marginTop='16px';p.appendChild(sysbox);vSystems(sysbox,null);api('/admin/dash/systems').then(function(r){sysbox.textContent='';vSystems(sysbox,r.checks)}).catch(function(){})}).catch(function(e){p.appendChild(el('div','empty',e.message))})}

var SYSTEMS=[
 {name:'Jobber',mono:'J',color:'#4aa83a',role:'Quotes, clients and jobs',checks:['jobberDunzo','jobberLights'],does:'Where quotes, clients, properties and jobs live. The bot creates the client, property and quote here and texts the customer the link. It also reads past quotes and jobs so every customer is greeted with their history.',notes:'Connected for Dunzo and Santa\'s Lights. Approvals and the Quote Sent stage still come from your Zap.'},
 {name:'GoHighLevel',mono:'G',color:'#1d6fe5',role:'Contacts, texting and pipelines',checks:['ghlDunzo','ghlLights'],does:'The CRM and the phone line. The bot reads contacts, notes and opportunities, sends the texts, adds tags and notes, and moves photo leads between stages. Both accounts are connected.',notes:'Your existing pipelines and Zaps are left exactly as they are.'},
 {name:'Quo',mono:'Q',color:'#6b46e5',role:'Calls, texts and voicemail',checks:['quo'],status:'planned',does:'The phone system. Once connected, the agents read it but never send or change anything in it: the Mentor studies real calls and texts to learn the house voice, and each agent sees recent phone calls with the customer it is talking to.',notes:'Connect it in Settings with a Quo API key. Still to come: a call or voicemail pausing the bot on that customer.'},
 {name:'Old GHL bots',mono:'6',color:'#e08a1d',role:'The six Agent Studio bots',checks:[],status:'running',does:'01 Take Off, 02 Pics Received and the others you built in GHL. They keep running for the rest of your pipeline, and every one of them has been told to ignore any contact tagged winter promo.',notes:'We turn them off one by one only when each replacement is proven. Nothing is switched off yet.'},
 {name:'Zapier',mono:'Z',color:'#ff4a00',role:'Jobber to GHL, Quo to GHL, scoreboard',checks:[],status:'running',does:'Moves information between Jobber, GHL, Quo and the scoreboard. It creates the opportunity in Quote Sent when a quote goes out, and handles the later stages.',notes:'Kept running on purpose. The full list of Zaps is shown below the systems. We are not replacing any Zap for now.'},
 {name:'CompanyCam',mono:'CC',color:'#0a66ff',role:'Crew job photos and report cards',checks:['companycam'],status:'live',does:'Where the crew\'s job photos and the photographed report cards live. Scout reads the cards, Lens picks the photos, Penny prices them and Doc builds the customer report card. A person checks every step before the customer sees anything. Nothing is changed in CompanyCam.',notes:'Connected in Settings with a CompanyCam access token. Use Job reports in the menu.'},
 {name:'Meta Ads',mono:'M',color:'#0866ff',role:'Ad spend per ad',checks:[],status:'planned',does:'Facebook and Instagram ad spend. The plan is to match spend to sold jobs so you know which ads make money.',notes:'Not connected yet. It feeds the ad reporter and the scoreboard.'},
 {name:'Supabase',mono:'S',color:'#2fa36b',role:'The memory',checks:['database'],does:'Conversations, messages, drafts, agent versions and settings all live here.',notes:'One project for this system. The scoreboard has its own.'},
 {name:'Claude',mono:'C',color:'#d97757',role:'The brain',checks:[],status:'running',does:'Writes every reply and every draft. Your monthly API credit pays for it.',notes:'Checked with real use, not a ping, so it costs nothing to look at.'}
];
function vSystems(box,checks){box.appendChild(el('h3',null,'Connected systems'));box.appendChild(el('div','sub','The tools our agents work with, and the ones still running on their own. Green means a live check just passed.'));var g=el('div','mgrid');
 g.className='sysgrid';SYSTEMS.forEach(function(sy){var res=(sy.checks||[]).map(function(k){return checks?checks[k]:undefined});var bad=res.filter(function(r){return r&&r!=='ok'});var ok=res.length&&res.every(function(r){return r==='ok'});
  var dot=el('span','sdot '+(ok?'ok':bad.length?'bad':sy.status==='planned'?'plan':'run'));var label=ok?'Connected':bad.length?'Problem':sy.status==='planned'?'Not connected yet':sy.status==='running'?'Running':'Checking';
  var mono=el('div','mono',sy.mono);mono.style.background=sy.color;
  var det=el('div','sdet');det.style.display='none';det.appendChild(el('div',null,sy.does));det.appendChild(el('div','sub',sy.notes));if(bad.length)det.appendChild(el('div','err',bad.join(' ')));
  var c=el('div','mcard sys',null,[mono,el('div','grow',null,[el('div','nm',sy.name),el('div','sub2',sy.role),el('span','sst',null,[dot,document.createTextNode(label)])])]);
  if(sy.name==='Zapier')det.id='zapdet';
  var wrap=el('div',null,null,[c,det]);c.onclick=function(){det.style.display=det.style.display==='none'?'block':'none'};g.appendChild(wrap)});box.appendChild(g);
 var zb=el('div');zb.style.marginTop='18px';box.appendChild(zb);
 api('/admin/dash/zaps').then(function(d){if(!d.zaps||!d.zaps.length)return;zb.appendChild(el('h3',null,'Zaps that are running ('+d.zaps.filter(function(z){return z.on}).length+')'));
  zb.appendChild(el('div','sub','What Zapier is doing today, so you can see what the app relies on and what it could take over later. This is a snapshot from '+ago(d.checkedAt)+': ask Claude to check Zapier again to refresh it. Nothing here changes a Zap.'));
  var groups={};d.zaps.forEach(function(z){(groups[z.group]=groups[z.group]||[]).push(z)});
  Object.keys(groups).forEach(function(gn){var dt=document.createElement('details');dt.style.margin='10px 0';var sm=document.createElement('summary');sm.style.cssText='cursor:pointer;font-weight:650';sm.textContent=gn+' ('+groups[gn].length+')';dt.appendChild(sm);
   groups[gn].forEach(function(z){var r=el('div','row',null,[el('span','sdot '+(z.on?'ok':'plan')),el('div','grow',null,[el('div','nm',z.name),el('div','sub',z.does),z.app?el('div','sub',z.app):null])]);r.style.cursor='default';r.querySelectorAll('.sub').forEach(function(x){x.style.whiteSpace='normal'});if(z.app)r.querySelector('.sub:last-child').style.color='var(--brand)';dt.appendChild(r)});zb.appendChild(dt)})}).catch(function(){})}
function diffLines(a,b){var x=a.split('\n'),y=b.split('\n'),n=x.length,m=y.length,L=[],i,j;for(i=0;i<=n;i++)L.push(new Array(m+1).fill(0));
 for(i=n-1;i>=0;i--)for(j=m-1;j>=0;j--)L[i][j]=x[i]===y[j]?L[i+1][j+1]+1:Math.max(L[i+1][j],L[i][j+1]);
 var out=[];i=0;j=0;while(i<n&&j<m){if(x[i]===y[j]){out.push(['same',x[i]]);i++;j++}else if(L[i+1][j]>=L[i][j+1]){out.push(['del',x[i]]);i++}else{out.push(['add',y[j]]);j++}}
 while(i<n)out.push(['del',x[i++]]);while(j<m)out.push(['add',y[j++]]);return out}
function diffView(a,b){var box=el('div','diff');var d=diffLines(a,b),same=0,changed=0;
 function flush(){if(same){box.appendChild(el('div','dl same',same+' unchanged line'+(same>1?'s':'')));same=0}}
 d.forEach(function(r){if(r[0]==='same'){same++;return}flush();changed++;box.appendChild(el('div','dl '+r[0],(r[0]==='add'?'+ ':'- ')+r[1]))});flush();
 if(!changed){box.textContent='';box.appendChild(el('div','dl same','No changes.'))}return box}
function libLine(s){var g=s.ghl||{},gs=0,gu=0;['dunzo','lights'].forEach(function(k){if(g[k]){gs+=g[k].seen;gu+=g[k].used}});return 'Read '+s.msgSeen+' Quo text messages ('+s.teamSeen+' written by the team), '+s.callsRead+' phone calls, and '+gs+' GoHighLevel conversations ('+gu+' with a real back and forth), in '+s.batches+' batches.'}
function voicePanel(p){var c=el('div','card');c.style.marginTop='16px';c.appendChild(el('h3',null,'The library: what every agent learns from real calls and texts'));p.appendChild(c);var body=el('div');c.appendChild(body);var running=false;
 function list(title,items,fmt){if(!items||!items.length)return null;var d=document.createElement('details');d.style.margin='8px 0';var sm=document.createElement('summary');sm.textContent=title+' ('+items.length+')';sm.style.cssText='cursor:pointer;font-weight:650';d.appendChild(sm);var ul=el('div','sub');ul.style.cssText='white-space:pre-wrap;margin-top:6px;line-height:1.55';ul.textContent=items.map(function(x){return '\u2022 '+fmt(x)}).join('\n');d.appendChild(ul);return d}
 function draw(d){body.textContent='';
  if(!d.connected){body.appendChild(el('div','banner wr',null,[el('div','t','Quo is not connected yet',[el('small',null,'Add the Quo API key in Settings, under Connections. Then come back here.')])]));var g=el('button','btn','Open Settings');g.onclick=function(){go('settings')};body.appendChild(g);return}
  body.appendChild(el('div','sub','The Mentor reads every text and phone call in Quo and every text conversation in GoHighLevel, thousands of them, and boils them down into one playbook per company: how the team really talks, what customers ask, why they hesitate, the words they use, and post ideas. You read it, then switch it on. From then on the sales agents and the marketing writers all learn from it. Nothing changes for customers until you switch it on.'));
  var st=d.state,prog=el('div','banner '+(st&&st.finishedAt?'ok':'wr'));var pt=el('div','t',!st?'Nothing has been studied yet':st.finishedAt?'Study finished':'Study in progress');var ps=el('small',null,st?(libLine(st)+(st.finishedAt?' Finished '+ago(st.finishedAt)+'.':'')):'Press the button to start. It takes a few minutes and you can leave this page open.');pt.appendChild(ps);prog.appendChild(pt);body.appendChild(prog);
  function loop(){running=true;api('/admin/dash/library-step',{}).then(function(r){var s2=r.state;ps.textContent=libLine(s2)+' Still reading...';
    if(!r.done)return loop();ps.textContent='Reading finished. Writing the Dunzo playbook...';
    return api('/admin/dash/library-build',{company:'dunzo'}).catch(function(e){toast('Dunzo: '+e.message)}).then(function(){ps.textContent='Writing the Santa\'s Lights playbook...';return api('/admin/dash/library-build',{company:'lights'}).catch(function(e){toast('Lights: '+e.message)})}).then(function(){running=false;toast('The library is ready to read');load2()})}).catch(function(e){running=false;toast(e.message);pt.firstChild.textContent='The study stopped';ps.textContent=e.message+' Press Carry on to pick up where it left off.';var cb=el('button','btn pri','Carry on');cb.style.marginTop='8px';cb.onclick=function(){cb.remove();pt.firstChild.textContent='Study in progress';loop()};body.insertBefore(cb,prog.nextSibling)})}
  var b1=el('button','btn pri',st?'Study everything again':'Study everything');b1.onclick=function(){if(st&&!confirm('Read everything again from the start? The playbooks that are live stay live until you switch on new ones.'))return;b1.disabled=true;pt.firstChild.textContent='Study in progress';api('/admin/dash/library-start',{fresh:true}).then(loop).catch(function(e){toast(e.message);b1.disabled=false})};
  var row=el('div','set',null,[el('div','grow',null,[el('b',null,'Study'),el('span',null,'Reads up to 20,000 Quo text messages, the longer phone calls, and up to 1,500 GoHighLevel conversations for each company. It can take an hour or more, and it picks up where it left off if the page is closed.')])]);
  if(st&&!st.finishedAt){var bc=el('button','btn pri','Carry on');bc.onclick=function(){bc.disabled=true;loop()};row.appendChild(bc)}
  if(st&&st.finishedAt){var b2=el('button','btn','Top up with what is new');b2.onclick=function(){b2.disabled=true;pt.firstChild.textContent='Study in progress';api('/admin/dash/library-start',{fresh:false}).then(loop).catch(function(e){toast(e.message);b2.disabled=false})};row.appendChild(b2)}
  row.appendChild(b1);body.appendChild(row);
  d.companies.forEach(function(co){var w=el('div');w.style.cssText='border-top:1px solid var(--line);margin-top:16px;padding-top:14px';w.appendChild(el('h3',null,co.name));
   w.appendChild(el('div','banner '+(co.live?'ok':'wr'),null,[el('div','t',co.live?'Switched on: every '+co.name+' agent is learning from it':'Not switched on',[el('small',null,co.live?'Sales agents use the voice and what customers ask. Marketing writers use the questions, the customer wording and the post ideas.':'Agents are using the built in house voice and the website knowledge only.')])]));
   var pb=co.draft;if(!pb){w.appendChild(el('div','sub','No playbook yet. Run the study above.'));
    if(st&&st.finishedAt){var bb=el('button','btn','Write the playbook');bb.onclick=function(){bb.disabled=true;bb.textContent='Writing...';api('/admin/dash/library-build',{company:co.company}).then(draw).catch(function(e){toast(e.message);bb.disabled=false;bb.textContent='Write the playbook'})};w.appendChild(bb)}body.appendChild(w);return}
   w.appendChild(el('div','sub','Latest playbook, written '+ago(pb.builtAt)+' from '+pb.from.batches+' batches ('+pb.from.messages+' Quo messages, '+pb.from.calls+' calls, '+(pb.from.conversations||0)+' GoHighLevel conversations).'));
   w.appendChild(el('b',null,'How the team talks (you can edit this)'));var ta=el('textarea');ta.value=pb.voice;ta.style.cssText='width:100%;min-height:210px;margin:8px 0;border:1px solid var(--line);border-radius:12px;padding:12px;background:var(--bg);color:var(--ink);font:inherit;line-height:1.5';w.appendChild(ta);
   [list('Questions customers ask most',pb.questions,function(x){return x.q+(x.about?'  ('+x.about+')':'')}),list('Why customers hesitate, and what helps',pb.objections,function(x){return x.o+(x.works?':  '+x.works:'')}),list('Words and phrases customers use',pb.phrases,function(x){return x}),list('Post ideas from real questions',pb.ideas,function(x){return x}),list('What agents must not copy from the team',pb.avoid,function(x){return x})].forEach(function(x){if(x)w.appendChild(x)});
   var on=el('button','btn pri',co.live?'Replace the live one with this':'Switch on for all '+co.name+' agents');on.style.marginTop='10px';on.onclick=function(){if(!confirm('Switch this playbook on for every '+co.name+' agent? You can switch it off again any time.'))return;api('/admin/dash/library-publish',{company:co.company,on:true,voice:ta.value}).then(function(r){toast('Switched on');draw(r)}).catch(function(e){toast(e.message)})};w.appendChild(on);
   if(co.live){var off=el('button','btn','Switch off');off.style.margin='10px 0 0 8px';off.onclick=function(){if(!confirm('Switch the library off for '+co.name+'?'))return;api('/admin/dash/library-publish',{company:co.company,on:false}).then(function(r){toast('Switched off');draw(r)}).catch(function(e){toast(e.message)})};w.appendChild(off)}
   body.appendChild(w)})}
 function load2(){api('/admin/dash/library').then(draw).catch(function(e){body.textContent='';body.appendChild(el('div','empty',e.message))})}
 load2()}
function vStudio(p){
 var m=studioMeta;
 var back=el('button','btn sm','Back to the team');back.onclick=function(){studioKey=null;studioMeta=null;ST=null;render()};p.appendChild(back);
 if(!m.agent){var c=el('div','card');c.style.marginTop='14px';c.appendChild(el('div','prof',null,[avatar(m,88),el('div','grow',null,[el('div','nm',m.name),el('div','sub2',m.role),stag(m,'Planned')]),flowBtn(m,'btn pri')]));
  c.appendChild(el('p',null,m.does));if(m.note)c.appendChild(el('div','banner wr',m.note));c.appendChild(el('div','sub',m.state==='live'?'Built into the system. It has no studio of its own yet, so there is nothing to set up or edit here: its rules live in the code, and its workflow shows exactly what it does.':'Not built yet. When it is, it gets its own studio here, with the same chat builder, test pack and version history.'));p.appendChild(c);if(m.name==='Mentor')voicePanel(p);return}
 var shell=el('div');p.appendChild(shell);shell.appendChild(el('div','empty','Loading '+m.name+'...'));
 api('/admin/dash/agent?agent='+m.agent).then(function(d){
  var live=d.published?d.published.instructions:d.defaultInstructions,liveDials=d.published?d.published.dials:{};
  ST={m:m,d:d,live:live,liveDials:liveDials,text:d.draft?d.draft.instructions:live,dials:JSON.parse(JSON.stringify(d.draft?d.draft.dials:liveDials)),saved:!!d.draft,dirty:false,draftId:d.draft?d.draft.id:null,tab:'instructions',chat:[],ran:false,pack:null};drawStudio(shell)}).catch(function(e){shell.textContent='';shell.appendChild(el('div','empty',e.message))})}
function differs(){return ST.text.trim()!==ST.live.trim()||JSON.stringify(ST.dials)!==JSON.stringify(ST.liveDials)}
function saveDraft(done){api('/admin/dash/agent-save',{agent:ST.m.agent,instructions:ST.text,dials:ST.dials,note:''}).then(function(r){
  if(r.confirmed){ST.saved=true;ST.dirty=false;ST.draftId=r.id;toast('Draft saved and confirmed');if(done)done(true)}else{toast('NOT saved. The database did not confirm it.');if(done)done(false)}}).catch(function(e){toast('NOT saved: '+e.message);if(done)done(false)})}
function publishNow(id,label){api('/admin/dash/agent-publish',{agent:ST.m.agent,id:id}).then(function(r){if(r.confirmed){toast(label+' is now live');studioKey=ST.m.agent;render()}else toast('Publish was NOT confirmed. Nothing changed.')}).catch(function(e){toast('Not published: '+e.message)})}
function drawStudio(shell){
 shell.textContent='';var m=ST.m,d=ST.d;
 var head=el('div','card studio-head');head.style.marginTop='14px';
 var live=el('span','tag g',d.published?'Live: version '+d.published.n:'Live: built-in default');var st=el('span','tag '+(ST.dirty?'o':''),ST.dirty?'Unsaved changes':(ST.saved?'Draft saved':'No draft'));
 var pub=el('button','btn pri','Publish');var sv=el('button','btn','Save draft');
 function badges(){st.textContent=ST.dirty?'Unsaved changes':(ST.saved?'Draft saved':'No draft');st.className='tag '+(ST.dirty?'o':'');sv.disabled=!d.ready||!ST.dirty;pub.disabled=!d.ready||!(ST.saved||ST.dirty)||!differs()}
 ST.badges=badges;
 sv.onclick=function(){saveDraft(function(){drawStudio(shell)})};
 pub.onclick=function(){var go=function(){if(!ST.ran&&m.agent==='gus'&&!confirm('You have not run the test pack on this draft. Publish anyway? This goes live to real customers straight away.'))return;if(ST.ran||m.agent!=='gus'){if(!confirm('Publish this version? It goes live straight away.'))return}publishNow(ST.draftId,'The new version')};if(ST.dirty)saveDraft(function(ok){if(ok)go()});else go()};
 head.appendChild(el('div','prof',null,[avatar(m,72),el('div','grow',null,[el('div','nm',m.name+' · '+m.role),el('div','sub',m.does),el('div','facts',null,[live,st])]),el('div','acts',null,[flowBtn(m),sv,pub])]));
 shell.appendChild(head);
 if(!d.ready){var bn=el('div','card');bn.style.marginTop='14px';bn.appendChild(el('h3',null,'One setup step'));bn.appendChild(el('div','sub','Saving and publishing need one table. Paste this in the Supabase SQL editor and run it, then reload. You can still chat with the builder and test changes meanwhile.'));var pre=el('pre',null,SQL7);bn.appendChild(pre);var cp=el('button','btn sm','Copy the SQL');cp.onclick=function(){try{navigator.clipboard.writeText(SQL7);toast('Copied')}catch(e){toast('Select the text and copy it')}};bn.appendChild(cp);shell.appendChild(bn)}
 var grid=el('div','studio');grid.style.marginTop='14px';
 // ---- left: the builder chat
 var chat=el('div','card chatcard');chat.appendChild(el('h3',null,'Tell '+m.name+' what to change'));
 var log=el('div','bchat');
 function say(kind,txt){log.appendChild(el('div','bb '+kind,txt));log.scrollTop=log.scrollHeight}
 say('bot','Hi, I am the builder for '+m.name+'. Describe how you want '+(m.agent==='gus'?'him':'them')+' to change in plain words, and I will show you exactly what I would change before anything is saved.');
 ST.chat.forEach(function(c){say(c.kind,c.txt)});
 chat.appendChild(log);
 var chips=el('div','chips');(m.agent==='gus'?['Make him funnier','Be more direct about closing','Shorter replies','Go softer on price pushback','Sound more like a local tradesman']:m.kind==='newsletter'?['Make it punchier','Open with something local','Shorter please','More of my voice','Lead with a tip']:m.agent==='dash'?['Be lighter touch','Mention the rain more','Shorter','Ask about their gutters instead']:m.kind==='blog'?['Pick a different topic','More local detail','Shorter post','Stronger title']:m.kind==='gmb'?['More local','Add an offer post','Shorter posts','Different photo ideas']:m.kind==='social'?['Funnier captions','More before and after posts','Add a video idea to each','Shorter captions','More local hashtags']:['Make it shorter','Focus more on cross selling','Be blunter about what is not working','Add a section on Lights']).forEach(function(t){var c=el('button','chip',t);c.onclick=function(){inp.value=t;sendBtn.click()};chips.appendChild(c)});chat.appendChild(chips);
 var inp=el('textarea');inp.placeholder='For example: be a bit more casual, and never mention the guards price';var sendBtn=el('button','btn pri','Ask');
 sendBtn.onclick=function(){var v=inp.value.trim();if(!v)return;inp.value='';ST.chat.push({kind:'me',txt:v});say('me',v);var w=el('div','bb bot','Working on it...');log.appendChild(w);sendBtn.disabled=true;
  api('/admin/dash/agent-edit',{agent:m.agent,request:v,instructions:ST.text}).then(function(r){w.remove();sendBtn.disabled=false;var card=el('div','bb bot');card.appendChild(el('div',null,r.summary));card.appendChild(diffView(ST.text,r.instructions));
    var ap=el('button','btn sm pri','Apply and save as draft'),ds=el('button','btn sm','Discard');ap.style.margin='10px 8px 0 0';
    ap.onclick=function(){ST.text=r.instructions;ST.dirty=true;ap.disabled=true;ds.remove();if(d.ready){saveDraft(function(ok){say('bot',ok?'Done. It is saved as a draft, and the live agent is not affected. Test it on the right, then Publish.':'I could NOT save that. It is not applied.');ST.tab='instructions';drawStudio(shell)})}else{say('bot','Applied to your working copy here. Run the setup step above to be able to save it.');ST.tab='instructions';drawStudio(shell)}};
    ds.onclick=function(){card.remove();say('bot','Okay, nothing changed.')};card.appendChild(ap);card.appendChild(ds);log.appendChild(card);log.scrollTop=log.scrollHeight;ST.chat.push({kind:'bot',txt:r.summary})}).catch(function(e){w.remove();sendBtn.disabled=false;say('bot','Nothing was changed. '+e.message)})};
 inp.onkeydown=function(e){if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();sendBtn.click()}};
 chat.appendChild(el('div','compose',null,[inp,sendBtn]));grid.appendChild(chat);
 // ---- right: the tabs
 var right=el('div','card rightcard');var tabs=el('div','tabs2');
 [['instructions','Instructions'],['dials','Personality']].concat(m.agent==='gus'?[['coach','Mentor']]:[]).concat([['test','Test'],['versions','Versions'],['rules','Safety and knowledge']]).forEach(function(t){var b=el('button',ST.tab===t[0]?'on':'',t[1]);b.onclick=function(){ST.tab=t[0];drawStudio(shell)};tabs.appendChild(b)});var wt=el('button','','Workflow');wt.onclick=function(){flowBtn(m).click()};tabs.appendChild(wt);right.appendChild(tabs);
 var body=el('div','tbody');right.appendChild(body);grid.appendChild(right);shell.appendChild(grid);
 if(ST.tab==='instructions'){
  body.appendChild(el('div','sub','This is how '+m.name+' talks and sells. You can edit it by hand, or ask the builder on the left. The safety rules live in the code and cannot be edited here.'));
  var ta=el('textarea','big');ta.value=ST.text;ta.oninput=function(){ST.text=ta.value;ST.dirty=true;badges()};body.appendChild(ta);
  var row=el('div','btnrow');var rs=el('button','btn sm','Reset the draft to the built-in default');rs.onclick=function(){if(confirm('Replace the draft text with the built-in default?')){ST.text=d.defaultInstructions;ST.dirty=true;drawStudio(shell)}};
  var sd=el('button','btn sm','Show what changed from live');var dv=el('div');sd.onclick=function(){dv.textContent='';dv.appendChild(diffView(ST.live,ST.text))};row.appendChild(rs);row.appendChild(sd);body.appendChild(row);body.appendChild(dv)}
 if(ST.tab==='dials'){body.appendChild(el('div','sub','Quick dials. Each one adds a short instruction on top of the text. Changing a dial makes a draft, so nothing goes live until you publish.'));
  d.dialDefs.forEach(function(df){if(m.agent!=='gus'&&df.key!=='humor'&&df.key!=='length')return;var cur=df.key==='crossSell'?(ST.dials.crossSell===false?'off':'on'):(ST.dials[df.key]||(df.key==='humor'?'balanced':df.key==='length'?'short':'balanced'));
   var segc=el('div','seg2');df.options.forEach(function(o){var b=el('button',cur===o?'on':'',o);b.onclick=function(){if(df.key==='crossSell')ST.dials.crossSell=(o==='on');else ST.dials[df.key]=o;ST.dirty=true;drawStudio(shell)};segc.appendChild(b)});
   body.appendChild(el('div','set',null,[el('div','grow',null,[el('b',null,df.label),el('span',null,df.blurb)]),segc]))});
  if(m.kind){var rf=el('div');rf.style.marginTop='16px';rf.appendChild(el('b',null,'Reference: copy you already like'));rf.appendChild(el('div','sub','Paste your best newsletters, letters, funnel copy or posts from your other projects. '+m.name+' learns the voice, rhythm and structure from them. It never copies sentences and never takes prices or facts from them: facts only come from the knowledge base.'));
   var rt=el('textarea','big');rt.style.minHeight='220px';rt.placeholder='Paste examples here. A few strong ones are better than a lot.';rt.value=ST.dials.reference||'';rt.oninput=function(){ST.dials.reference=rt.value;ST.dirty=true;ST.badges()};rf.appendChild(rt);body.appendChild(rf)}}
 if(ST.tab==='test'){
  if(m.agent==='gus'){
   body.appendChild(el('div','sub','Try your draft before any customer sees it. Type as a customer, or run the test pack to see the live and draft versions side by side on tricky messages.'));
   var th=el('div','thread');th.style.cssText='height:240px;border-radius:12px;margin:12px 0';var facts={firstName:'Sam',address:{street1:'2752 Argolis Way',city:'Sacramento',province:'CA',postalCode:'95826'},opening:"Hi Sam, it's Dunzo Gutters. Before the rains: gutter cleaning is $259 for a single story home or $359 for two stories. Reply 1 or 2 and we'll text you a quote to approve and pay online. Reply STOP to opt out."},hist=[];th.appendChild(el('div','b out',facts.opening));
   var ta2=el('textarea');ta2.placeholder='Type as the customer and press Enter';ta2.style.cssText='flex:1;resize:none;border:1px solid var(--line);border-radius:12px;padding:10px 12px;background:var(--bg);height:44px';
   function go2(){var v=ta2.value.trim();if(!v)return;ta2.value='';th.appendChild(el('div','b in',v));hist.push({role:'user',content:v});var w=el('div','meta','Thinking...');th.appendChild(w);th.scrollTop=th.scrollHeight;
    api('/admin/sim',{facts:facts,history:hist,instructions:ST.text,dials:ST.dials}).then(function(r){w.remove();hist.push({role:'assistant',content:r.output.reply});facts=r.facts;th.appendChild(el('div','b out',r.output.reply));th.appendChild(el('div','meta r','intent: '+r.output.intent));th.scrollTop=th.scrollHeight}).catch(function(e){w.textContent=e.message})}
   ta2.onkeydown=function(e){if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();go2()}};body.appendChild(th);body.appendChild(el('div','compose',null,[ta2]));
   var run=el('button','btn pri','Run the test pack (9 tricky messages, live against draft)');run.style.marginTop='14px';var res=el('div');res.style.marginTop='12px';
   function showPack(rs){res.textContent='';var bad=0;rs.forEach(function(r){var c=el('div','pk');var flag=function(x){return x.problems.length?el('span','tag r','Blocked: '+x.problems[0].slice(0,60)):el('span','tag g','Safe')};
    var same=r.live.reply===r.draft.reply;c.appendChild(el('div','nm',r.name,[el('span','tag',same?'same reply':'changed')]));c.appendChild(el('div','sub','Should: '+(r.expect||'')));
    var two=el('div','two');var a=el('div','col',null,[el('div','sub','LIVE ('+r.live.intent+')'),el('div',null,r.live.reply),flag(r.live)]),b2=el('div','col',null,[el('div','sub','DRAFT ('+r.draft.intent+')'),el('div',null,r.draft.reply),flag(r.draft)]);two.appendChild(a);two.appendChild(b2);c.appendChild(two);if(r.draft.problems.length)bad++;res.appendChild(c)});
    res.insertBefore(el('div','banner '+(bad?'bd':'ok'),bad?bad+' draft reply'+(bad>1?'ies were':' was')+' blocked by the safety rules. Fix before publishing.':'Every draft reply passed the safety rules.'),res.firstChild)}
   if(ST.pack)showPack(ST.pack);
   run.onclick=function(){run.disabled=true;run.textContent='Running... about 30 seconds';res.textContent='';api('/admin/dash/agent-testpack',{agent:'gus',instructions:ST.text,dials:ST.dials}).then(function(r){run.disabled=false;run.textContent='Run it again';ST.ran=true;ST.pack=r.results;showPack(r.results)}).catch(function(e){run.disabled=false;run.textContent='Run the test pack';res.appendChild(el('div','empty',e.message))})};
   body.appendChild(run);body.appendChild(res)}
  else if(m.kind){body.appendChild(el('div','sub','Write this week\'s copy with your draft. It uses the real knowledge base, the season and what is running now. Prices and links are checked before you see it. Nothing is sent or posted.'));
   var wb2=el('button','btn pri',m.kind==='newsletter'?'Write this week\'s newsletter':m.kind==='blog'?'Write this week\'s blog post':m.kind==='gmb'?'Write this week\'s Google posts':'Write this week\'s five posts');wb2.style.marginTop='12px';var co=el('div');co.style.marginTop='12px';
   wb2.onclick=function(){wb2.disabled=true;wb2.textContent='Writing...';co.textContent='';api('/admin/dash/content-draft',{agent:m.agent,instructions:ST.text,dials:ST.dials}).then(function(r){wb2.disabled=false;wb2.textContent='Write another version';ST.ran=true;
    co.appendChild(el('div','banner '+(r.problems.length?'bd':'ok'),r.problems.length?'Checks failed: '+r.problems.join(' '):'Checks passed: only real prices and approved links.'));var pr=el('pre',null,r.text);pr.style.maxHeight='none';pr.style.fontSize='14px';pr.style.lineHeight='1.55';co.appendChild(pr);
    var cp2=el('button','btn sm','Copy');cp2.onclick=function(){try{navigator.clipboard.writeText(r.text);toast('Copied')}catch(e){toast('Select the text and copy it')}};co.appendChild(cp2)}).catch(function(e){wb2.disabled=false;wb2.textContent='Try again';co.appendChild(el('div','empty',e.message))})};body.appendChild(wb2);body.appendChild(co)}
  else if(m.agent==='dash'){body.appendChild(el('div','sub','See what Dash would write with your draft, for two made up customers. Nothing is sent.'));
   var db=el('button','btn pri','Write two sample follow ups');db.style.marginTop='12px';var dout=el('div');dout.style.marginTop='12px';
   db.onclick=function(){db.disabled=true;db.textContent='Writing...';dout.textContent='';api('/admin/dash/dash-sample',{instructions:ST.text,dials:ST.dials}).then(function(r){db.disabled=false;db.textContent='Write two more';ST.ran=true;
    [['Never answered the offer',r.promo],['Sitting on a quote, mentioned an overflowing back gutter',r.quote]].forEach(function(x){dout.appendChild(el('div','pk',null,[el('div','sub',x[0]),el('div',null,x[1].text),el('span','tag '+(x[1].problems.length?'r':'g'),x[1].problems.length?'Blocked: '+x[1].problems[0]:'Safe')]))})}).catch(function(e){db.disabled=false;db.textContent='Try again';dout.appendChild(el('div','empty',e.message))})};body.appendChild(db);body.appendChild(dout)}
  else{body.appendChild(el('div','sub','See how your draft changes the report. It reads your real numbers and writes a sample. Nothing is sent to anyone.'));
   var wb=el('button','btn pri','Write a sample report with this draft');wb.style.marginTop='12px';var ro=el('div');ro.style.marginTop='12px';wb.onclick=function(){wb.disabled=true;wb.textContent='Writing...';ro.textContent='';api('/admin/dash/agent-sample'+accQ(),{instructions:ST.text,dials:ST.dials}).then(function(r){wb.disabled=false;wb.textContent='Write it again';ST.ran=true;var pr=el('pre',null,r.report);pr.style.maxHeight='none';ro.appendChild(pr)}).catch(function(e){wb.disabled=false;wb.textContent='Try again';ro.appendChild(el('div','empty',e.message))})};body.appendChild(wb);body.appendChild(ro)}}
 if(ST.tab==='coach'){body.appendChild(el('div','sub','The mentor reads the last two weeks of real conversations, compares the ones that went well with the ones that did not, and suggests specific changes. Nothing changes unless you draft, test and publish it.'));
  var cb=el('button','btn pri','Review recent conversations');cb.style.marginTop='12px';var co2=el('div');co2.style.marginTop='12px';
  function showCoach(r){co2.textContent='';co2.appendChild(el('div','banner '+(r.conversations?'ok':'wr'),'Reviewed '+r.conversations+' conversation'+(r.conversations===1?'':'s')+'. '+(r.note||'')));
   co2.appendChild(el('p',null,r.summary));
   [['What is working',r.working,'g'],['What is not',r.notWorking,'o']].forEach(function(x){if(!x[1].length)return;co2.appendChild(el('div','team',x[0]));x[1].forEach(function(t){co2.appendChild(el('div','row2',null,[el('span','tag '+x[2],x[2]==='g'?'Keep':'Fix'),el('div','grow',t)]))})});
   if(r.suggestions.length)co2.appendChild(el('div','team','Suggested changes'));
   r.suggestions.forEach(function(sg){var b=el('button','btn sm pri','Draft this change');b.onclick=function(){inp.value=sg.change;sendBtn.click();toast('Sent to the builder on the left')};
    co2.appendChild(el('div','pk',null,[el('div','nm',sg.change),el('div','sub',sg.why),sg.evidence?el('div','tnote',sg.evidence):null,(function(){var w=el('div');w.style.marginTop='10px';w.appendChild(b);return w})()]))})}
  if(ST.coach)showCoach(ST.coach);
  cb.onclick=function(){cb.disabled=true;cb.textContent='Reading conversations...';co2.textContent='';api('/admin/dash/agent-coach').then(function(r){cb.disabled=false;cb.textContent='Review again';ST.coach=r;showCoach(r)}).catch(function(e){cb.disabled=false;cb.textContent='Try again';co2.appendChild(el('div','empty',e.message))})};
  var hb=el('button','btn','Head start: learn from your GHL history');hb.style.cssText='margin:12px 0 0 10px';
  hb.onclick=function(){hb.disabled=true;cb.disabled=true;co2.textContent='';var batches=[],total=0,page=0,PAGES=5;
   function step(before){page++;hb.textContent='Reading your GHL history, part '+page+' of '+PAGES+'...';
    api('/admin/dash/agent-coach-history'+(before?'?before='+before:'')).then(function(r){if(r.conversations){batches.push({summary:r.summary,working:r.working,notWorking:r.notWorking,suggestions:r.suggestions});total+=r.conversations}
     if(page<PAGES&&r.next){step(r.next)}else finish()}).catch(function(e){if(batches.length)finish();else{hb.disabled=false;cb.disabled=false;hb.textContent='Try the head start again';co2.appendChild(el('div','empty',e.message))}})}
   function finish(){hb.textContent='Putting it together...';api('/admin/dash/agent-coach-merge',{batches:batches,total:total}).then(function(r){hb.disabled=false;cb.disabled=false;hb.textContent='Run the head start again';r.note='From your GHL history: Clark, the team and the old bots.';ST.coach=r;showCoach(r)}).catch(function(e){hb.disabled=false;cb.disabled=false;hb.textContent='Try the head start again';co2.appendChild(el('div','empty',e.message))})}
   step(0)};
  body.appendChild(cb);body.appendChild(hb);body.appendChild(co2)}
 if(ST.tab==='versions'){body.appendChild(el('div','sub','Every published version is kept. Make any of them live again with one click.'));
  var cur=el('div','row2',null,[el('div','grow',null,[el('b',null,'Built-in default'),el('div','sub','The original instructions that came with '+m.name+'.')]),(function(){var b=el('button','btn sm','Use as draft');b.onclick=function(){ST.text=d.defaultInstructions;ST.dials={};ST.dirty=true;ST.tab='instructions';drawStudio(shell)};return b})()]);body.appendChild(cur);
  if(!d.versions.length)body.appendChild(el('div','empty','No versions published yet.'));
  d.versions.forEach(function(v){var vb=el('button','btn sm','View');var mb=el('button','btn sm',v.status==='published'?'Live now':'Make live');mb.disabled=v.status==='published';var out=el('div');
   vb.onclick=function(){api('/admin/dash/agent-version?id='+encodeURIComponent(v.id)).then(function(r){out.textContent='';out.appendChild(diffView(ST.live,r.instructions));out.insertBefore(el('div','sub','Compared with what is live now:'),out.firstChild)})};
   mb.onclick=function(){if(confirm('Make version '+v.n+' live again? It goes live straight away.'))publishNow(v.id,'Version '+v.n)};
   body.appendChild(el('div','row2',null,[el('div','grow',null,[el('b',null,'Version '+v.n),el('div','sub',(v.publishedAt?'Published '+ago(v.publishedAt):'Saved '+ago(v.createdAt))),out]),el('span','tag '+(v.status==='published'?'g':''),v.status==='published'?'Live':'Earlier'),vb,mb]))})}
 if(ST.tab==='rules'){body.appendChild(el('div','sub','These are locked in the code. No instruction, draft or builder request can switch them off.'));
  d.safety.forEach(function(r){body.appendChild(el('div','row2',null,[el('div','lock','🔒'),el('div','grow',r)]))});
  var kb=el('button','btn sm','Show what '+m.name+' knows');var kp=el('pre');kp.style.display='none';kb.style.marginTop='14px';kb.onclick=function(){if(kp.style.display==='none'){api('/admin/dash/agents').then(function(r){kp.textContent=r.knowledge;kp.style.display='block';kb.textContent='Hide'})}else{kp.style.display='none';kb.textContent='Show what '+m.name+' knows'}};body.appendChild(kb);body.appendChild(kp)}
 badges()}


var LANECOL={live:'var(--brand)',now:'var(--bad)',next:'var(--warn)',soon:'var(--blue)',later:'var(--mute)'};
var RAREA='all';
function vRoadmap(p){api('/admin/dash/roadmap').then(function(d){
 var total=d.items.length,built=d.items.filter(function(i){return i.lane==='live'}).length,pct=Math.round(built/total*100);
 var hero=el('div','card');hero.appendChild(el('h3',null,'The road so far'));
 var line=el('div','fun');line.style.gridTemplateColumns='1fr auto';var bar=el('div','bar');var fill=el('i');fill.style.width=pct+'%';bar.appendChild(fill);line.appendChild(bar);line.appendChild(el('b',null,built+' of '+total+' built'));hero.appendChild(line);
 var j=el('div','journey');d.lanes.forEach(function(l,ix){var n=d.items.filter(function(i){return i.lane===l.key}).length;var st=el('div','jstep',null,[(function(){var o=el('div','jdot',String(n));o.style.background=LANECOL[l.key];return o})(),el('div','jt',l.title),el('div','sub',l.blurb)]);j.appendChild(st);if(ix<d.lanes.length-1)j.appendChild(el('div','jline'))});hero.appendChild(j);p.appendChild(hero);
 var chips=el('div','chips');chips.style.marginTop='16px';['all','Sales','Marketing','Platform','Safety'].forEach(function(a){var c=el('button','chip'+(RAREA===a?' on':''),a==='all'?'Everything':a);c.onclick=function(){RAREA=a;render()};chips.appendChild(c)});p.appendChild(chips);
 var lanes=el('div','lanes');
 d.lanes.forEach(function(l){var items=d.items.filter(function(i){return i.lane===l.key&&(RAREA==='all'||i.area===RAREA)});
  var col=el('div','lane');var hd=el('div','lhead',null,[el('b',null,l.title),el('span','tag',String(items.length))]);hd.style.borderTop='4px solid '+LANECOL[l.key];col.appendChild(hd);col.appendChild(el('div','sub lb',l.blurb));
  if(!items.length)col.appendChild(el('div','empty','Nothing here for this filter.'));
  items.forEach(function(i){var det=el('div','rdet',i.detail);det.style.display='none';
   var card=el('div','rcard',null,[el('div','rtop',null,[el('span','remo',i.emoji),el('div','grow',null,[el('div','nm',i.title),i.who?el('div','sub2',i.who):null]),el('span','tag',i.area)]),det]);
   card.onclick=function(){det.style.display=det.style.display==='none'?'block':'none'};col.appendChild(card)});
  lanes.appendChild(col)});
 p.appendChild(lanes);
 var tb=el('div','card');tb.style.marginTop='16px';tb.appendChild(el('h3',null,'Toolbox: what the social and video agents will need'));tb.appendChild(el('div','sub','Free and open source tools, plus the ones you already pay for. Nothing here is installed yet. Click a name to see it.'));
 var groups=[];(d.tools||[]).forEach(function(t){if(groups.indexOf(t.group)<0)groups.push(t.group)});
 groups.forEach(function(g){tb.appendChild(el('div','team',g));var grid=el('div','sysgrid');(d.tools||[]).filter(function(t){return t.group===g}).forEach(function(t){
  var a=el('a','tname',t.name);a.href=t.url;a.target='_blank';a.rel='noopener';
  var c=el('div','mcard sys tool',null,[el('div','grow',null,[el('div','nm',null,[a,el('span','tag '+(t.cost==='Have it'?'g':t.cost==='Free'?'b':'o'),t.cost)]),el('div','sub2',t.what),t.note?el('div','tnote',t.note):null])]);grid.appendChild(c)});tb.appendChild(grid)});
 p.appendChild(tb)}).catch(function(e){p.appendChild(el('div','empty',e.message))})}
function vSettings(p){api('/admin/dash/settings').then(function(d){
 if(!d.ready)p.appendChild(el('div','banner wr','These switches cannot save yet. '+(d.error||'Run supabase/006_settings.sql in the Supabase SQL editor, then reload.')));
 var groups={};d.defs.forEach(function(x){(groups[x.group]=groups[x.group]||[]).push(x)});
 Object.keys(groups).forEach(function(gname){var c=el('div','card');c.style.marginBottom='16px';c.appendChild(el('h3',null,gname));
  groups[gname].forEach(function(x){var val=d.values[x.key],ctl;
   function save(v){api('/admin/dash/settings',{key:x.key,value:String(v)}).then(function(){toast('Saved');load()}).catch(function(e){toast(e.message)})}
   if(x.type==='toggle'){var lab=el('label','sw');var i=el('input');i.type='checkbox';i.checked=val==='true';i.onchange=function(){save(i.checked)};lab.appendChild(i);lab.appendChild(el('span'));ctl=lab}
   else if(x.type==='select'){ctl=el('select');x.options.forEach(function(o){var op=el('option',null,(x.labels&&x.labels[o])||o);op.value=o;if(o===val)op.selected=true;ctl.appendChild(op)});ctl.onchange=function(){save(ctl.value)}}
   else{ctl=el('input');ctl.type=x.type==='number'?'number':'text';ctl.value=val;ctl.onchange=function(){save(ctl.value)}}
   c.appendChild(el('div','set',null,[el('div','grow',null,[el('b',null,x.label),el('span',null,x.help)]),ctl]))});p.appendChild(c);if(gname==='AI models')aiCostCard(c)});aiKeyCard(p)})}
function aiCostCard(c){var box=el('div');box.style.cssText='border-top:1px solid var(--line);margin-top:14px;padding-top:14px';c.appendChild(box);
 api('/admin/dash/ai-costs').then(function(d){box.appendChild(el('b',null,'What the AI has cost, by job'));var nt=el('div','sub',d.since?'Since '+ago(d.since)+', worked out from what each call used at list prices. Your Claude Console bill is the real figure.':'Nothing recorded yet. This fills in as the agents work.');nt.style.whiteSpace='normal';box.appendChild(nt);
  var sm=el('div','tsum');sm.style.marginTop='10px';[['$'+d.today.toFixed(2),'today'],['$'+d.total.toFixed(2),'last 30 days']].forEach(function(x){sm.appendChild(el('div',null,null,[el('b',null,x[0]),el('span',null,x[1])]))});box.appendChild(sm);
  var mx=Math.max.apply(null,d.tasks.map(function(t){return t.cost}).concat([0.0001]));d.tasks.forEach(function(t){var bar=el('div','pbar');bar.style.cssText='height:8px;margin-top:4px';var i=el('i','a');i.style.width=(t.cost/mx*100)+'%';bar.appendChild(i);
   box.appendChild(el('div',null,null,[el('div','set',null,[el('div','grow',null,[el('b',null,t.label),el('span',null,t.calls+' call'+(t.calls===1?'':'s'))]),el('b',null,'$'+t.cost.toFixed(2))]),bar]))})}).catch(function(){})}
function aiKeyCard(p){var hd=el('div','card');hd.style.marginBottom='16px';hd.appendChild(el('h3',null,'Connections'));hd.appendChild(el('div','sub','The outside systems the agents work with. Paste a key to connect one. Every key is tested before it is saved, stored encrypted, and never shown again. A key saved here is used in place of the one set in Cloudflare.'));p.appendChild(hd);
 var box=el('div');p.appendChild(box);var CHK={'ghl-dunzo':['ghlDunzo'],'ghl-lights':['ghlLights'],'jobber':['jobberDunzo','jobberLights'],'quo':['quo'],'companycam':['companycam']};var checks=null;
 function draw(d){box.textContent='';d.connections.forEach(function(c){var card=el('div','card');card.style.marginBottom='16px';card.appendChild(el('h3',null,c.title));
   var have=c.fields.every(function(f){return f.source!=='none'}),res=(CHK[c.id]||[]).map(function(k){return checks?checks[k]:undefined}),bad=res.filter(function(r){return r&&r!=='ok'}),ok=res.length&&res.every(function(r){return r==='ok'});
   var tone=!have?(c.need?'bd':'wr'):bad.length?'bd':'ok';
   var head=!have?c.name+' is not connected':bad.length?c.name+' has a problem':(ok?c.name+' is connected and working':c.name+' is connected');
   var sub=!have?(c.need?'Needed for the agents to work.':'Optional.'):bad.length?bad.join(' '):(res.length&&!ok?'Checking...':'');
   card.appendChild(el('div','banner '+tone,null,[el('div','t',head,[el('small',null,sub)])]));
   card.appendChild(el('div','sub',c.help));
   var ins={};c.fields.forEach(function(f){var i=el('input');i.type=f.secret?'password':'text';i.placeholder=f.ph;i.autocomplete='off';i.style.minWidth='260px';ins[f.env]=i;
    var cur=f.source==='none'?'Not set.':(f.source==='dashboard'?'Saved here':'Set in Cloudflare')+(f.shown?', '+(f.secret?f.shown:'value '+f.shown):'')+'.';
    card.appendChild(el('div','set',null,[el('div','grow',null,[el('b',null,f.label),el('span',null,cur)]),i]))});
   var sv=el('button','btn pri','Save and test');sv.onclick=function(){var vals={},n=0;c.fields.forEach(function(f){var v=ins[f.env].value.trim();if(v){vals[f.env]=v;n++}});if(!n)return toast('Paste a value first');
    if(have&&c.id!=='quo'&&!confirm('Replace the '+c.title+' details? They are tested first, and nothing changes if the test fails.'))return;
    sv.disabled=true;sv.textContent='Testing with '+c.name+'...';api('/admin/dash/connection',{id:c.id,values:vals}).then(function(r){toast('Saved and working');draw(r);recheck()}).catch(function(e){toast(e.message);sv.disabled=false;sv.textContent='Save and test'})};
   var acts=el('div','set',null,[el('div','grow'),sv]);
   if(c.fields.some(function(f){return f.source==='dashboard'})){var rm=el('button','btn','Remove saved');rm.onclick=function(){if(!confirm('Remove the '+c.title+' details saved here? It goes back to whatever is set in Cloudflare.'))return;api('/admin/dash/connection',{id:c.id,remove:true}).then(function(r){toast('Removed');draw(r);recheck()}).catch(function(e){toast(e.message)})};acts.insertBefore(rm,sv)}
   card.appendChild(acts);
   if(c.id==='jobber'&&have){[['dunzo','Dunzo Gutters','jobberDunzo'],['lights','Santa\'s Lights','jobberLights']].forEach(function(a){var st=checks?checks[a[2]]:undefined;var b=el('button','btn',st==='ok'?'Reconnect':'Connect');b.onclick=function(){window.open('/admin/jobber/connect?key='+encodeURIComponent(T)+'&account='+a[0],'_blank')};
     card.appendChild(el('div','set',null,[el('div','grow',null,[el('b',null,a[1]+' Jobber account'),el('span',null,st==='ok'?'Connected and working.':st?'Not connected: press Connect and approve it in Jobber, then come back and refresh.':'Checking...')]),b]))})}
   box.appendChild(card)});
  var db=el('div','card');db.style.marginBottom='16px';db.appendChild(el('h3',null,'Database (Supabase)'));db.appendChild(el('div','banner ok',null,[el('div','t','Supabase is connected',[el('small',null,'These settings are stored in it, so its own keys stay in Cloudflare and cannot be changed from this page.')])]));box.appendChild(db)}
 var last=null;function recheck(){api('/admin/dash/systems').then(function(r){checks=r.checks;if(last)draw(last)}).catch(function(){})}
 api('/admin/dash/connections').then(function(d){last=d;draw(d);recheck()}).catch(function(e){box.appendChild(el('div','empty',e.message))});
 var _draw=draw;draw=function(d){last=d;_draw(d)}}
function vSim(p){var c=el('div','card');c.appendChild(el('h3',null,'Practice chat. Nothing is sent to anyone.'));
 var th=el('div','thread');th.style.cssText='height:50vh;border-radius:12px;margin-bottom:12px';var facts={firstName:'Sam',address:{street1:'2752 Argolis Way',city:'Sacramento',province:'CA',postalCode:'95826'},opening:"Hi Sam, it's Dunzo Gutters. Before the rains: gutter cleaning is $259 for a single story home or $359 for two stories. Reply 1 or 2 and we'll text you a quote to approve and pay online. Reply STOP to opt out."};var hist=[];
 th.appendChild(el('div','b out',facts.opening));
 var ta=el('textarea');ta.placeholder='Type as the customer and press Enter';ta.style.cssText='flex:1;resize:none;border:1px solid var(--line);border-radius:12px;padding:10px 12px;background:var(--bg);height:44px';
 var reset=el('button','btn','Start over');reset.onclick=function(){hist=[];facts.stories=undefined;facts.addressConfirmed=undefined;facts.email=undefined;facts.quoteRequested=undefined;th.textContent='';th.appendChild(el('div','b out',facts.opening))};
 function go(){var v=ta.value.trim();if(!v)return;ta.value='';th.appendChild(el('div','b in',v));hist.push({role:'user',content:v});var w=el('div','meta','Thinking...');th.appendChild(w);th.scrollTop=th.scrollHeight;
  api('/admin/sim',{facts:facts,history:hist}).then(function(d){w.remove();hist.push({role:'assistant',content:d.output.reply});facts=d.facts;th.appendChild(el('div','b out',d.output.reply));th.appendChild(el('div','meta r','intent: '+d.output.intent));th.scrollTop=th.scrollHeight}).catch(function(e){w.textContent=e.message})}
 ta.onkeydown=function(e){if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();go()}};
 c.appendChild(th);c.appendChild(el('div','compose',null,[ta,reset]));p.appendChild(c)}
$('panic').onclick=function(){var pa=(S.settings||{}).PAUSE_ALL==='true';if(!pa&&!confirm('Pause everything? The bot stops replying and no promo texts go out.'))return;
 api('/admin/dash/settings',{key:'PAUSE_ALL',value:String(!pa)}).then(function(){toast(pa?'Resumed':'Everything paused');render()}).catch(function(e){toast(e.message)})};
$('refresh').onclick=function(){render()};
var SUN='<svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" fill="none" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/></svg>';
var MOON='<svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" fill="none" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/></svg>';
function theme(t){document.documentElement.setAttribute('data-theme',t);$('theme').innerHTML=t==='dark'?SUN:MOON;$('theme').title=t==='dark'?'Switch to light':'Switch to dark'}
var saved=null;try{saved=localStorage.getItem('theme')}catch(e){}
theme(saved||((window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches)?'dark':'light'));
$('theme').onclick=function(){var t=document.documentElement.getAttribute('data-theme')==='dark'?'light':'dark';theme(t);try{localStorage.setItem('theme',t)}catch(e){}};$('lock').onclick=lock;$('mini').onclick=mini;
function start(){$('gate').classList.remove('on');$('app').style.display='grid';var hv=String(location.hash||'').slice(1);if(VIEWS.some(function(x){return x[0]===hv}))view=hv;seg();go(view)}
$('enter').onclick=function(){var v=$('tok').value.trim();if(!v)return;T=v;$('gerr').textContent='';api('/admin/dash/overview').then(function(){sessionStorage.setItem('t',T);start()}).catch(function(e){$('gerr').textContent=e.message==='Wrong token'?'That token is not right.':e.message;lock()})};
$('tok').onkeydown=function(e){if(e.key==='Enter')$('enter').onclick()};
var KVIEWS={tv:['Warehouse screen',[['prod','screen']]],slips:['Yellow slips',[['prod','slips']]],sales:['Sales scoreboard',[['sales','rep']]],marketing:['Marketing',[['mkt','channels'],['mkt','leadsources'],['mkt','newleads'],['sales','products']]],sources:['Lead sources',[['mkt','leadsources']]]};
function kiosk(){$('gate').classList.remove('on');document.body.classList.add('sbv');$('app').style.display='none';var kv=KVIEWS[KIOSK[1]];var w=el('div','kiosk'+(KIOSK[1]==='tv'?' tv':''));document.body.appendChild(w);
 if(!kv){w.appendChild(el('div','empty','This link does not open anything.'));return}document.title='Santa\'s Lights: '+kv[0];
 var tabs=kv[1].map(function(x){return (window.SBRAW&&window.SBRAW[x[0]+'/'+x[1]])||SBT[x[0]].filter(function(t){return t.k===x[1]})[0]}).filter(Boolean);if(!tabs.length){w.appendChild(el('div','empty','This screen is not available.'));return}
 if(KIOSK[1]!=='tv')w.appendChild(el('div','kiosk-h',null,[el('b',null,'Santa\'s Lights'),el('span',null,kv[0])]));
 var bar=el('div','seg sb-tabs'),body=el('div'),cur=0;if(tabs.length>1)w.appendChild(bar);w.appendChild(body);
 function draw(){bar.textContent='';tabs.forEach(function(t,i){var b=el('button',i===cur?'on':'',t.l);b.onclick=function(){cur=i;draw()};bar.appendChild(b)});var nb=el('div');w.replaceChild(nb,body);body=nb;try{tabs[cur].fn(body)}catch(e){body.appendChild(el('div','empty',e.message))}}
 draw()}
if(KIOSK){window.addEventListener('load',kiosk)}else if(T){api('/admin/dash/overview').then(start).catch(function(){lock()})}else{lock()}
</script><script src="/dashboard/sbd.js"></script></body></html>`;
