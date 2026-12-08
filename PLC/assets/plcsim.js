/* PLC LAB v2 — simulator PLC didactic
   Editor LAD/FBD cu monitorizare online (verde continuu = TRUE, albastru întrerupt = FALSE),
   ciclu de scan PII → OB1 → PIQ, CPU cu LED-uri, panou de intrări, tabel de urmărire, diagramă de timp. */
(function(){
'use strict';
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* ---------- Constructori de program ---------- */
const L={
  S:(...k)=>({t:'S',k}), P:(...k)=>({t:'P',k}),
  NO:tag=>({t:'NO',tag}), NC:tag=>({t:'NC',tag}),
  PE:tag=>({t:'PE',tag}), NE:tag=>({t:'NE',tag}),
  CMP:(op,a,b,type)=>({t:'CMP',op,a,b,type:type||'Int'}),
  TON:(inst,pt)=>({t:'TON',inst,pt}), TOF:(inst,pt)=>({t:'TOF',inst,pt}), TP:(inst,pt)=>({t:'TP',inst,pt}),
  CTU:(inst,pv,r)=>({t:'CTU',inst,pv,r}),
  COIL:tag=>({t:'COIL',tag}), NCOIL:tag=>({t:'NCOIL',tag}), SET:tag=>({t:'SET',tag}), RST:tag=>({t:'RST',tag})
};
const BOX={TON:1,TOF:1,TP:1,CTU:1};
const LEAF={NO:1,NC:1,PE:1,NE:1,CMP:1};

function fmtTime(ms){
  ms=Math.max(0,Math.round(ms));
  if(ms===0)return 'T#0MS';
  const s=Math.floor(ms/1000),r=ms%1000;
  return 'T#'+(s?s+'S':'')+(r?r+'MS':'');
}

/* ---------- Iconițe ---------- */
const I={
  run:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 5v14l12-7z"/></svg>',
  stop:'<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="1.5"/></svg>',
  step:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5v14l9-7zM16 5h2.5v14H16z"/></svg>',
  mon:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="6.5" cy="14" r="3.5"/><circle cx="17.5" cy="14" r="3.5"/><path d="M10 14h4M3 13l2-6h3M21 13l-2-6h-3"/></svg>',
  reset:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4"/></svg>',
  slow:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/></svg>',
  blk:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 9h8M8 13h5"/></svg>',
  chev:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M9 6l6 6-6 6"/></svg>'
};

/* ---------- Geometrie LAD ---------- */
const CW=104,RH=80,LX=16,Y0=4;
const cy=r=>Y0+r*RH+50;

function create(root,cfg){
  const sim={
    cfg,tags:{},order:[],inst:{},run:cfg.autorun!==false,monitor:true,scan:0,view:'LAD',tab:cfg.tab||'watch',
    slow:false,phase:-1,msg:cfg.msg||'',hist:[],nets:[],last:performance.now(),acc:0,cycleMs:0,timer:null,destroyed:false,
    hooks:cfg.hooks||{}
  };
  const period=()=>sim.slow?900:(cfg.period||50);

  /* --- Tag-uri --- */
  function defTags(list){
    sim.tags={};sim.order=[];
    list.forEach(t=>{
      const area=/^%I/.test(t.addr)?'I':/^%Q/.test(t.addr)?'Q':'M';
      const type=t.type||'Bool';
      const init=t.init!==undefined?t.init:(type==='Bool'?false:0);
      const tag=Object.assign({area,type,io:'none',value:init,field:init},t);
      if(t.io==='stop'&&t.init===undefined){tag.value=true;tag.field=true}
      sim.tags[t.name]=tag;sim.order.push(t.name);
    });
  }
  function walk(n,fn){if(!n)return;fn(n);if(n.k)n.k.forEach(c=>walk(c,fn))}
  function netLogic(net){
    if(net.grid){
      const rows=net.grid.rows.map(r=>r.filter(Boolean)).filter(r=>r.length);
      if(!rows.length)return null;
      const br=rows.map(r=>r.length===1?r[0]:L.S(...r));
      return br.length===1?br[0]:L.P(...br);
    }
    return net.logic;
  }
  function defInst(){
    const keep=sim.inst;sim.inst={};
    sim.nets.forEach(net=>walk(netLogic(net),n=>{
      if(BOX[n.t]){
        const o=keep[n.inst]&&keep[n.inst].type===n.t?keep[n.inst]:{type:n.t,IN:false,Q:false,ET:0,CV:0,prev:false,run:false};
        o.PT=n.pt;o.PV=n.pv;o.R=n.r;sim.inst[n.inst]=o;
      }
    }));
  }
  function val(name){
    if(typeof name==='number')return name;
    if(name===undefined||name===null)return 0;
    const dot=name.indexOf('.');
    if(dot>0){
      const o=sim.inst[name.slice(0,dot)];
      if(o){const p=name.slice(dot+1);return o[p]}
    }
    const t=sim.tags[name];
    return t?t.value:0;
  }
  function setVal(name,v){const t=sim.tags[name];if(t)t.value=t.type==='Bool'?!!v:Number(v)}

  /* --- Evaluare --- */
  let DT=50;
  function ev(n,pin){
    let out=false;
    switch(n.t){
      case 'NO':n.$c=!!val(n.tag);out=pin&&n.$c;break;
      case 'NC':n.$c=!val(n.tag);out=pin&&n.$c;break;
      case 'PE':{const c=!!val(n.tag);n.$c=c&&!n.$p;n.$p=c;out=pin&&n.$c;break}
      case 'NE':{const c=!!val(n.tag);n.$c=!c&&!!n.$p;n.$p=c;out=pin&&n.$c;break}
      case 'CMP':{const a=Number(val(n.a)),b=Number(val(n.b));n.$c={'==':a===b,'<>':a!==b,'>':a>b,'<':a<b,'>=':a>=b,'<=':a<=b}[n.op];out=pin&&n.$c;break}
      case 'S':{let p=pin;n.k.forEach(c=>{p=ev(c,p)});out=p;break}
      case 'P':{n.k.forEach(c=>{if(ev(c,pin))out=true});break}
      case 'TON':{const o=sim.inst[n.inst];if(pin){if(!o.IN)o.ET=0;else o.ET=Math.min(o.PT,o.ET+DT);o.Q=o.ET>=o.PT}else{o.ET=0;o.Q=false}o.IN=pin;out=o.Q;break}
      case 'TOF':{const o=sim.inst[n.inst];if(pin){o.ET=0;o.Q=true}else if(o.Q){o.ET=Math.min(o.PT,o.ET+DT);if(o.ET>=o.PT)o.Q=false}o.IN=pin;out=o.Q;break}
      case 'TP':{const o=sim.inst[n.inst];if(pin&&!o.IN&&!o.run){o.run=true;o.ET=0}if(o.run){o.ET=Math.min(o.PT,o.ET+DT);if(o.ET>=o.PT)o.run=false}else if(!pin)o.ET=0;o.Q=o.run;o.IN=pin;out=o.Q;break}
      case 'CTU':{const o=sim.inst[n.inst];const R=!!val(n.r);if(R)o.CV=0;else if(pin&&!o.prev)o.CV=Math.min(32767,o.CV+1);o.prev=pin;o.Rv=R;o.Q=o.CV>=o.PV;o.IN=pin;out=o.Q;break}
    }
    n.$in=pin;n.$out=out;return out;
  }
  function execNet(net){
    const lg=netLogic(net);
    const p=lg?ev(lg,true):false;
    net.$out=p;
    const outs=net.grid?[net.grid.out]:(net.out||[]);
    outs.forEach(o=>{
      if(!o||!o.tag)return;
      o.$in=p;
      if(o.t==='COIL')setVal(o.tag,p);
      else if(o.t==='NCOIL')setVal(o.tag,!p);
      else if(o.t==='SET'){if(p)setVal(o.tag,true)}
      else if(o.t==='RST'){if(p)setVal(o.tag,false)}
    });
  }
  function phasePII(){sim.order.forEach(k=>{const t=sim.tags[k];if(t.area==='I')t.value=t.field})}
  function phaseOB1(dt){DT=dt;sim.nets.forEach(execNet)}
  function phasePIQ(){sim.order.forEach(k=>{const t=sim.tags[k];if(t.area==='Q')t.field=t.value})}
  function scanOnce(dt){
    const t0=performance.now();
    if(sim.hooks.beforeScan)sim.hooks.beforeScan(sim,dt);
    phasePII();phaseOB1(dt);phasePIQ();
    if(sim.hooks.afterScan)sim.hooks.afterScan(sim,dt);
    sim.scan++;sim.cycleMs=Math.max(0.1,performance.now()-t0);
    sample();
  }
  function sample(){
    const keys=traceKeys();
    sim.hist.push(keys.map(k=>val(k)));
    if(sim.hist.length>200)sim.hist.shift();
  }
  function traceKeys(){
    if(cfg.trace)return cfg.trace;
    return sim.order.filter(k=>sim.tags[k].type==='Bool').slice(0,6);
  }

  /* --- Bucla --- */
  function loop(){
    if(sim.destroyed)return;
    const now=performance.now();
    const el=Math.min(1000,now-sim.last);sim.last=now;
    if(sim.run&&!sim.slow){
      sim.acc+=el;let n=0;
      while(sim.acc>=period()&&n<20){scanOnce(period());sim.acc-=period();n++}
      if(n)paint();
    }else if(sim.hooks.idle){sim.hooks.idle(sim,el);paint()}
    sim.timer=setTimeout(loop,30);
  }
  let slowT=[];
  function slowCycle(){
    slowT.forEach(clearTimeout);slowT=[];
    if(!sim.run||!sim.slow||sim.destroyed)return;
    const dt=900;
    sim.phase=0;if(sim.hooks.beforeScan)sim.hooks.beforeScan(sim,dt);phasePII();paint();
    slowT.push(setTimeout(()=>{sim.phase=1;phaseOB1(dt);paint()},300));
    slowT.push(setTimeout(()=>{sim.phase=2;phasePIQ();if(sim.hooks.afterScan)sim.hooks.afterScan(sim,dt);sim.scan++;sample();paint()},600));
    slowT.push(setTimeout(slowCycle,900));
  }

  /* --- DOM --- */
  const side=cfg.side!==false;
  root.innerHTML=`<div class="sim">
    <div class="sim-bar">
      <div class="sim-path">${I.blk}<span>${esc(cfg.device||'PLC_1')}</span>${I.chev}<span>Blocuri program</span>${I.chev}<b>${esc(cfg.block||'Main [OB1]')}</b></div>
      <button type="button" class="sim-tool" data-k="run"></button>
      <button type="button" class="sim-tool" data-k="step" title="Execută un singur ciclu de program">${I.step}<span>Un ciclu</span></button>
      <button type="button" class="sim-tool" data-k="slow" title="Arată pe rând cele trei faze ale ciclului">${I.slow}<span>Ciclu lent</span></button>
      <button type="button" class="sim-tool" data-k="mon" title="Monitorizare online">${I.mon}<span>Monitorizare</span></button>
      <button type="button" class="sim-tool" data-k="reset" title="Repornește programul de la zero">${I.reset}</button>
      <span class="sim-sep"></span>
      <span class="sim-mode" data-r="mode"><i></i><span>RUN</span></span>
      <span class="sim-scan" data-r="phases"><span>1 · Citire intrări</span><em>→</em><span>2 · Execuție OB1</span><em>→</em><span>3 · Scriere ieșiri</span></span>
      <span class="sim-stat" data-r="stat"></span>
    </div>
    <div class="sim-body ${side?'':'noside'}">
      <div class="sim-ed">
        <div class="sim-edbar">${cfg.fbd!==false?`<div class="seg" role="group" aria-label="Limbaj"><button type="button" data-k="lad" class="sel">LAD</button><button type="button" data-k="fbd">FBD</button></div>`:''}<span class="hint" data-r="hint"></span></div>
        <div class="sim-nets" data-r="nets"></div>
      </div>
      ${side?`<div class="sim-side">
        ${cfg.cpu!==false?`<div class="sim-sec"><div class="sim-cap">Dispozitiv <b>${esc(cfg.cpuName||'CPU · DC/DC/DC')}</b></div><div class="cpu" data-r="cpu"></div></div>`:''}
        <div class="sim-sec" data-r="insec" ${cfg.inputs===false?'hidden':''}><div class="sim-cap">Simulator de intrări <b>panou fizic</b></div><div class="ins" data-r="ins"></div><div data-r="ana"></div></div>
        ${cfg.extraSide?`<div class="sim-sec" data-r="extra"></div>`:''}
      </div>`:''}
    </div>
    ${cfg.foot!==false?`<div class="sim-foot"><div class="sim-tabs" role="tablist"><button type="button" data-k="t-watch">Tabel de urmărire</button><button type="button" data-k="t-trace">Diagramă de timp</button></div><div class="sim-pane" data-r="pane"></div></div>`:''}
    <div class="sim-msg" data-r="msg"></div>
  </div>`;
  const q=k=>root.querySelector(`[data-r="${k}"]`);

  /* --- Desen LAD --- */
  function meas(n){
    if(LEAF[n.t])return n.$m={w:1,h:1};
    if(n.t==='CTU')return n.$m={w:2,h:3};
    if(BOX[n.t])return n.$m={w:2,h:2};
    const ms=n.k.map(meas);
    if(n.t==='S')return n.$m={w:ms.reduce((a,m)=>a+m.w,0),h:Math.max(...ms.map(m=>m.h))};
    return n.$m={w:Math.max(...ms.map(m=>m.w)),h:ms.reduce((a,m)=>a+m.h,0)};
  }
  const wc=on=>sim.monitor?(on?'w on':'w'):'w';
  const ec=on=>sim.monitor&&on?'on':'';
  function wire(x1,y1,x2,y2,on){return `<path class="${wc(on)}" d="M${x1} ${y1}L${x2} ${y2}"/>`}
  function opLabel(x,y,name){
    const t=sim.tags[name];
    if(t)return `<text class="ad" x="${x}" y="${y-36}" text-anchor="middle">${esc(t.addr)}</text><text class="op" x="${x}" y="${y-21}" text-anchor="middle">"${esc(t.name)}"</text>`;
    const dot=String(name).indexOf('.');
    if(dot>0)return `<text class="ad" x="${x}" y="${y-36}" text-anchor="middle">${esc(name.slice(0,dot))}</text><text class="op" x="${x}" y="${y-21}" text-anchor="middle">"${esc(name.slice(0,dot))}".${esc(name.slice(dot+1))}</text>`;
    return `<text class="op" x="${x}" y="${y-21}" text-anchor="middle">${esc(name)}</text>`;
  }
  function contact(n,x0,y){
    const cx=x0+CW/2,on=n.$c;
    const tag=n.tag||'';const t=sim.tags[tag];
    const click=t&&t.area==='I'&&t.type==='Bool'&&t.io!=='process';
    let s=wire(x0,y,cx-10,y,n.$in);
    s+=`<g class="${click?'ck':''}" ${click?`data-tg="${esc(tag)}" role="button" tabindex="0" aria-label="Comută ${esc(tag)}"`:''}><rect class="elbg ${ec(on)}" x="${cx-13}" y="${y-16}" width="26" height="32" rx="3"/>`;
    s+=`<path class="el ${ec(on)}" d="M${cx-9} ${y-14}V${y+14}M${cx+9} ${y-14}V${y+14}"/>`;
    if(n.t==='NC')s+=`<path class="el ${ec(on)}" d="M${cx-8} ${y+11}L${cx+8} ${y-11}"/>`;
    if(n.t==='PE'||n.t==='NE')s+=`<text x="${cx}" y="${y+4.5}" text-anchor="middle" style="font:800 12px var(--mono)" class="${sim.monitor&&on?'pv on':''}">${n.t==='PE'?'P':'N'}</text>`;
    s+=`</g>`+wire(cx+10,y,x0+CW,y,n.$out)+opLabel(cx,y,tag);
    return s;
  }
  function cmpLeaf(n,x0,y){
    const cx=x0+CW/2,on=n.$c;
    let s=wire(x0,y,cx-18,y,n.$in);
    s+=`<rect class="elbg ${ec(on)}" x="${cx-18}" y="${y-17}" width="36" height="34" rx="3"/><rect class="bx ${ec(on)}" x="${cx-18}" y="${y-17}" width="36" height="34" rx="3"/>`;
    s+=`<text class="bt" x="${cx}" y="${y+1}" text-anchor="middle" style="font-size:13px">${esc(n.op)}</text><text class="bs" x="${cx}" y="${y+12}" text-anchor="middle">${esc(n.type)}</text>`;
    s+=wire(cx+18,y,x0+CW,y,n.$out)+opLabel(cx,y,n.a);
    const b=typeof n.b==='number'?String(n.b):(sim.tags[n.b]?'"'+n.b+'"':n.b);
    s+=`<text class="op" x="${cx}" y="${y+31}" text-anchor="middle">${esc(b)}</text>`;
    if(sim.monitor)s+=`<text class="pv" x="${cx+20}" y="${y-5}">${esc(fmtNum(val(n.a)))}</text>`;
    return s;
  }
  function fmtNum(v){return typeof v==='number'?(Number.isInteger(v)?String(v):v.toFixed(1)):String(v)}
  function box(n,x0,r){
    const y=cy(r),y2=cy(r+1),o=sim.inst[n.inst]||{};
    const b0=x0+30,b1=x0+2*CW-30,mid=(b0+b1)/2,top=y-24;
    const isC=n.t==='CTU',bot=isC?cy(r+2)+16:y2+16;
    let s=wire(x0,y,b0,y,n.$in);
    s+=`<rect class="bx ${ec(o.Q)}" x="${b0}" y="${top}" width="${b1-b0}" height="${bot-top}" rx="3"/>`;
    s+=`<text class="ad" x="${mid}" y="${top-19}" text-anchor="middle">%DB${esc(String(n.inst).replace(/\D/g,'')||'1')}</text><text class="op" x="${mid}" y="${top-6}" text-anchor="middle">"${esc(n.inst)}"</text>`;
    s+=`<text class="bt" x="${mid}" y="${top+16}" text-anchor="middle">${n.t}</text><text class="bs" x="${mid}" y="${top+28}" text-anchor="middle">${isC?'Int':'Time'}</text>`;
    s+=`<text class="pin" x="${b0+5}" y="${y+4}">${isC?'CU':'IN'}</text><text class="pin" x="${b1-5}" y="${y+4}" text-anchor="end">Q</text>`;
    s+=wire(b1,y,x0+2*CW,y,n.$out);
    if(!isC){
      s+=`<text class="pin" x="${b0+5}" y="${y2+4}">PT</text><text class="pin" x="${b1-5}" y="${y2+4}" text-anchor="end">ET</text>`;
      s+=`<path class="w" d="M${b0-8} ${y2}H${b0}"/><text class="pv" x="${b0-11}" y="${y2+4}" text-anchor="end">${fmtTime(n.pt)}</text>`;
      s+=`<path class="w" d="M${b1} ${y2}H${b1+8}"/>`;
      if(sim.monitor)s+=`<text class="pv ${o.Q?'on':''}" x="${b1+11}" y="${y2+4}">${fmtTime(o.ET||0)}</text>`;
    }else{
      const y3=cy(r+2);
      s+=`<text class="pin" x="${b0+5}" y="${y2+4}">R</text><text class="pin" x="${b0+5}" y="${y3+4}">PV</text><text class="pin" x="${b1-5}" y="${y2+4}" text-anchor="end">CV</text>`;
      s+=`<path class="${wc(o.Rv)}" d="M${b0-8} ${y2}H${b0}"/><text class="op" x="${b0-11}" y="${y2+4}" text-anchor="end">${sim.tags[n.r]?'"'+esc(n.r)+'"':esc(n.r||'')}</text>`;
      s+=`<path class="w" d="M${b0-8} ${y3}H${b0}"/><text class="pv" x="${b0-11}" y="${y3+4}" text-anchor="end">${esc(n.pv)}</text>`;
      s+=`<path class="w" d="M${b1} ${y2}H${b1+8}"/>`;
      if(sim.monitor)s+=`<text class="pv ${o.Q?'on':''}" x="${b1+11}" y="${y2+4}">${o.CV||0}</text>`;
    }
    return s;
  }
  function draw(n,c,r,w){
    const x0=LX+c*CW,xe=LX+(c+w)*CW,y=cy(r),m=n.$m;
    if(LEAF[n.t]){
      return (n.t==='CMP'?cmpLeaf(n,x0,y):contact(n,x0,y))+(w>1?wire(x0+CW,y,xe,y,n.$out):'');
    }
    if(BOX[n.t])return box(n,x0,r)+(w>2?wire(x0+2*CW,y,xe,y,n.$out):'');
    let s='';
    if(n.t==='S'){
      let cc=c;
      n.k.forEach((k,i)=>{const kw=i===n.k.length-1?(c+w-cc):k.$m.w;s+=draw(k,cc,r,kw);cc+=k.$m.w});
      return s;
    }
    let rr=r;const ys=[];
    n.k.forEach(k=>{ys.push(cy(rr));s+=draw(k,c,rr,w);rr+=k.$m.h});
    const yl=ys[ys.length-1];
    s=wire(x0,y,x0,yl,n.$in)+s;
    // bara din dreapta: fiecare segment este activ dacă vreo ramură de sub el este activă
    for(let i=ys.length-1;i>0;i--){
      const any=n.k.slice(i).some(k=>k.$out);
      s+=wire(xe,ys[i-1],xe,ys[i],any);
    }
    return s;
  }
  function coil(o,x0,y){
    const cx=x0+CW/2,on=!!val(o.tag);
    let s=wire(x0,y,cx-12,y,o.$in);
    s+=`<rect class="elbg ${ec(on)}" x="${cx-14}" y="${y-16}" width="28" height="32" rx="12"/>`;
    s+=`<path class="el ${ec(on)}" d="M${cx-6} ${y-14}Q${cx-15} ${y} ${cx-6} ${y+14}M${cx+6} ${y-14}Q${cx+15} ${y} ${cx+6} ${y+14}"/>`;
    const L2={SET:'S',RST:'R',NCOIL:'/'}[o.t];
    if(L2)s+=`<text x="${cx}" y="${y+4.5}" text-anchor="middle" style="font:800 12px var(--mono)" class="${sim.monitor&&on?'pv on':''}">${L2}</text>`;
    s+=opLabel(cx,y,o.tag);
    return s;
  }
  let maxCol=4;
  function netSvg(net,ni){
    if(net.grid)return gridSvg(net,ni);
    const lg=net.logic;const m=meas(lg);
    const outs=net.out||[];
    const rows=Math.max(m.h,outs.length||1);
    const cc=outs.length?Math.max(maxCol,m.w):m.w;
    const extra=outs.length?CW:56;
    const W=LX+cc*CW+extra+8,H=Y0+rows*RH+(lg.t==='CTU'||hasCTU(lg)?14:8);
    let s=`<line class="rail" x1="${LX}" y1="4" x2="${LX}" y2="${H-4}"/>`;
    s+=draw(lg,0,0,cc);
    const xc=LX+cc*CW;
    if(outs.length>1)s+=wire(xc,cy(0),xc,cy(outs.length-1),net.$out);
    outs.forEach((o,i)=>{s+=coil(o,xc,cy(i))});
    return `<svg class="lad ${sim.monitor?'mon':''}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Rețeaua ${ni+1} în LAD">${s}</svg>`;
  }
  function hasCTU(n){let f=false;walk(n,x=>{if(x.t==='CTU')f=true});return f}

  /* --- Rețea editabilă (grilă) --- */
  function gridSvg(net,ni){
    const g=net.grid,cols=g.cols||4,R=g.rows.length;
    const W=LX+(cols+1)*CW+16,H=Y0+R*RH+8;
    let s=`<line class="rail" x1="${LX}" y1="4" x2="${LX}" y2="${H-4}"/>`;
    const xc=LX+cols*CW;let last=-1,first=-1;
    g.rows.forEach((row,ri)=>{
      const y=cy(ri);const used=row.some(Boolean);
      if(used){if(first<0)first=ri;last=ri}
      let p=true;
      for(let ci=0;ci<cols;ci++){
        const x0=LX+ci*CW,el=row[ci];
        if(el){s+=`<g class="ck" data-slot="${ni},${ri},${ci}" role="button" tabindex="0" aria-label="Modifică elementul">`+contact(el,x0,y)+`</g>`;p=el.$out}
        else{
          if(used)s+=wire(x0,y,x0+CW,y,p&&used);
          s+=`<g class="ck" data-slot="${ni},${ri},${ci}" role="button" tabindex="0" aria-label="Adaugă un contact"><rect class="slot" x="${x0+CW/2-15}" y="${y-15}" width="30" height="30" rx="5"/><text x="${x0+CW/2}" y="${y+6}" text-anchor="middle">+</text></g>`;
        }
      }
    });
    if(last>first)for(let i=first;i<last;i++){const any=g.rows.slice(i+1).some((r,k)=>r.some(Boolean)&&rowOut(r));s+=wire(xc,cy(i),xc,cy(i+1),any)}
    if(first>=0){
      // ramurile intermediare goale nu se leagă
    }
    const o=g.out;
    s+=`<g class="ck" data-coil="${ni}" role="button" tabindex="0" aria-label="Modifică bobina">`+coil(o,xc,cy(Math.max(0,first)))+`</g>`;
    return `<svg class="lad ${sim.monitor?'mon':''}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Rețea editabilă">${s}</svg>`;
  }
  function rowOut(r){const els=r.filter(Boolean);return els.length?!!els[els.length-1].$out:false}

  /* --- Desen FBD --- */
  function toF(n){
    if(LEAF[n.t])return {t:'IN',n};
    if(n.t==='P'){const k=[];n.k.forEach(c=>{const f=toF(c);if(f.t==='OR')k.push(...f.k);else k.push(f)});return {t:'OR',k}}
    if(n.t==='S'){
      let acc=null;
      n.k.forEach(c=>{
        if(BOX[c.t]){acc={t:'BOX',n:c,k:[acc||{t:'ONE'}]};return}
        const f=toF(c);
        if(!acc){acc=f;return}
        const k=[];[acc,f].forEach(x=>{if(x.t==='AND')k.push(...x.k);else k.push(x)});
        acc={t:'AND',k};
      });
      return acc;
    }
    if(BOX[n.t])return {t:'BOX',n,k:[{t:'ONE'}]};
    return {t:'ONE'};
  }
  function fval(f){
    if(f.t==='IN')return !!f.n.$c;
    if(f.t==='ONE')return true;
    if(f.t==='AND')return f.k.every(fval);
    if(f.t==='OR')return f.k.some(fval);
    if(f.t==='BOX')return !!(sim.inst[f.n.inst]||{}).Q;
  }
  const FH=44,GW=118,LW=170;
  function flay(f,row){ // returnează {col, y, rows}
    if(f.t==='IN'||f.t==='ONE'){f.col=0;f.y=Y0+row*FH+28;f.rows=1;return f}
    let r=row;f.k.forEach(k=>{flay(k,r);r+=k.rows});
    f.rows=Math.max(r-row,f.t==='BOX'?2:2);
    f.col=1+Math.max(...f.k.map(k=>k.col));
    const ys=f.k.map(k=>k.y);
    f.y=f.t==='BOX'?ys[0]:(ys[0]+ys[ys.length-1])/2;
    if(f.k.length===1&&f.t!=='BOX')f.y=ys[0];
    return f;
  }
  function fdraw(f,maxc){
    const on=fval(f);
    if(f.t==='IN'){
      const n=f.n,x1=LW;let lab='';
      if(n.t==='CMP')lab=`"${n.a}" ${n.op} ${typeof n.b==='number'?n.b:'"'+n.b+'"'}`;
      else{const t=sim.tags[n.tag];lab=t?`"${t.name}"`:n.tag}
      const ad=n.t==='CMP'?'':(sim.tags[n.tag]?sim.tags[n.tag].addr:'');
      return `<text class="op" x="${x1-10}" y="${f.y-4}" text-anchor="end">${esc(lab)}${n.t==='PE'?' (P)':n.t==='NE'?' (N)':''}</text><text class="ad" x="${x1-10}" y="${f.y+10}" text-anchor="end">${esc(ad)}</text>`;
    }
    if(f.t==='ONE')return '';
    const gx=LW+(f.col-1)*GW+30,gw=GW-58;
    const ys=f.k.map(k=>k.y);
    const top=Math.min(...ys)-16,bot=Math.max(...ys)+(f.t==='BOX'?FH+8:16);
    let s='';
    f.k.forEach(k=>{
      s+=fdraw(k,maxc);
      if(k.t==='ONE')return;
      const kon=fval(k);
      const kx=k.t==='IN'?LW:LW+(k.col-1)*GW+30+(GW-58);
      const neg=k.t==='IN'&&k.n.t==='NC';
      s+=`<path class="${wc(kon)}" d="M${kx} ${k.y}H${gx-(neg?8:0)}"/>`;
      if(neg)s+=`<circle class="neg ${ec(kon)}" cx="${gx-4}" cy="${k.y}" r="4"/>`;
    });
    const lab=f.t==='AND'?'&':f.t==='OR'?'>=1':f.n.t;
    s+=`<rect class="gate ${ec(on)}" x="${gx}" y="${top}" width="${gw}" height="${bot-top}" rx="3"/>`;
    s+=`<text class="bt" x="${gx+gw/2}" y="${top+17}" text-anchor="middle">${esc(lab)}</text>`;
    if(f.t==='BOX'){
      const n=f.n,o=sim.inst[n.inst]||{};
      s+=`<text class="op" x="${gx+gw/2}" y="${top-6}" text-anchor="middle">"${esc(n.inst)}"</text>`;
      s+=`<text class="pin" x="${gx+4}" y="${f.y+4}">${n.t==='CTU'?'CU':'IN'}</text><text class="pin" x="${gx+gw-4}" y="${f.y+4}" text-anchor="end">Q</text>`;
      const y2=f.y+FH-8;
      if(n.t==='CTU'){s+=`<text class="pin" x="${gx+4}" y="${y2+4}">PV</text><text class="pv" x="${gx-6}" y="${y2+4}" text-anchor="end">${n.pv}</text>`;if(sim.monitor)s+=`<text class="pv" x="${gx+gw+6}" y="${y2+4}">CV=${o.CV||0}</text>`}
      else{s+=`<text class="pin" x="${gx+4}" y="${y2+4}">PT</text><text class="pv" x="${gx-6}" y="${y2+4}" text-anchor="end">${fmtTime(n.pt)}</text>`;if(sim.monitor)s+=`<text class="pv" x="${gx+gw+6}" y="${y2+4}">${fmtTime(o.ET||0)}</text>`}
    }
    return s;
  }
  function netFbd(net,ni){
    const lg=netLogic(net);if(!lg)return '<div class="net-c">Rețea goală</div>';
    const f=flay(toF(lg),0);
    const outs=net.grid?[net.grid.out]:(net.out||[]);
    const maxc=f.col;
    const ox=LW+(maxc-(f.t==='IN'||f.t==='ONE'?0:1))*GW+(f.t==='IN'?0:30+GW-58);
    const cx=Math.max(ox+40,LW+maxc*GW+10);
    const H=Y0+Math.max(f.rows,outs.length)*FH+(f.t==='BOX'?FH:20);
    const W=cx+GW+150;
    let s=fdraw(f,maxc);
    const on=fval(f);
    outs.forEach((o,i)=>{
      const y=f.y+i*FH;
      s+=`<path class="${wc(on)}" d="M${ox} ${f.y}H${cx-20}V${y}H${cx}"/>`;
      const v=!!val(o.tag);
      s+=`<rect class="gate ${ec(v)}" x="${cx}" y="${y-16}" width="${GW-50}" height="32" rx="3"/><text class="bt" x="${cx+(GW-50)/2}" y="${y+5}" text-anchor="middle">${{COIL:'=',NCOIL:'/=',SET:'S',RST:'R'}[o.t]}</text>`;
      const t=sim.tags[o.tag];
      s+=`<text class="op" x="${cx+GW-42}" y="${y-2}">"${esc(o.tag)}"</text><text class="ad" x="${cx+GW-42}" y="${y+12}">${t?esc(t.addr):''}</text>`;
    });
    return `<svg class="lad ${sim.monitor?'mon':''}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Rețeaua ${ni+1} în FBD">${s}</svg>`;
  }

  function computeMaxCol(){
    maxCol=4;
    sim.nets.forEach(n=>{if(!n.grid&&n.logic){const m=meas(n.logic);if((n.out||[]).length)maxCol=Math.max(maxCol,m.w)}});
  }

  /* --- CPU --- */
  function cpuSvg(){
    const bit=t=>{const m=/%[IQ](\d+)\.(\d)/.exec(t.addr);return m?(+m[1])*8+(+m[2]):-1};
    const ins=sim.order.map(k=>sim.tags[k]).filter(t=>t.area==='I'&&t.type==='Bool');
    const outs=sim.order.map(k=>sim.tags[k]).filter(t=>t.area==='Q'&&t.type==='Bool');
    const nI=Math.min(14,Math.max(8,...ins.map(t=>bit(t)+1)));
    const nQ=Math.min(10,Math.max(6,...outs.map(t=>bit(t)+1)));
    const onI=new Set(ins.filter(t=>t.field).map(bit)),onQ=new Set(outs.filter(t=>t.field).map(bit));
    const W=300,H=176,run=sim.run;
    let s=`<rect class="body" x="1" y="1" width="${W-2}" height="${H-2}" rx="8"/>`;
    s+=`<rect class="strip" x="10" y="8" width="${W-20}" height="16" rx="3"/><rect class="strip" x="10" y="${H-24}" width="${W-20}" height="16" rx="3"/>`;
    for(let i=0;i<19;i++){const x=20+i*14.5;s+=`<circle class="scr" cx="${x}" cy="16" r="4"/><circle class="scr" cx="${x}" cy="${H-16}" r="4"/>`}
    s+=`<rect class="face" x="10" y="30" width="${W-20}" height="${H-60}" rx="5"/>`;
    const ledRow=(y,n,on,lab,below)=>{
      let r=`<text class="lbl" x="104" y="${below?y+22:y-9}">${lab}</text>`;
      for(let i=0;i<n;i++){const B=Math.floor(i/8),b=i%8,x=104+i*13+(B?7:0);
        r+=`<rect class="led ${on.has(i)?'g':''}" x="${x}" y="${y-5}" width="10" height="10" rx="2"/>`;
        r+=`<text class="lbl2" x="${x+5}" y="${below?y-9:y+17}" text-anchor="middle">${b}</text>`;}
      return r;
    };
    s+=ledRow(52,nI,onI,'DI a/b · %I0.x',false);
    s+=ledRow(H-56,nQ,onQ,'DQ a · %Q0.x',true);
    s+=`<text class="lbl" x="22" y="50">RUN/STOP</text><circle class="led ${run?'g':'y'}" cx="88" cy="46" r="5"/>`;
    s+=`<text class="lbl" x="22" y="67">ERROR</text><circle class="led" cx="88" cy="63" r="5"/>`;
    s+=`<text class="lbl" x="22" y="84">MAINT</text><circle class="led" cx="88" cy="80" r="5"/>`;
    s+=`<rect x="22" y="${H-62}" width="22" height="18" rx="2" fill="none" stroke="var(--cpu-frame)" stroke-width="1.5"/><rect x="27" y="${H-57}" width="12" height="8" rx="1" fill="var(--cpu-frame)"/>`;
    s+=`<text class="nm" x="50" y="${H-49}">${esc(cfg.cpuShort||'PLC_1')}</text>`;
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="CPU în ${run?'RUN':'STOP'}; ${onI.size} intrări și ${onQ.size} ieșiri active">${s}</svg>`;
  }

  /* --- Panou intrări --- */
  function buildIns(){
    const box=q('ins');if(!box)return;
    const ins=sim.order.map(k=>sim.tags[k]).filter(t=>t.area==='I'&&t.type==='Bool'&&t.io!=='none'&&t.io!=='process');
    box.innerHTML=ins.map(t=>{
      const k=t.io==='push'?`<i class="k ${t.color||'gn'}">${esc(t.key||'I')}</i>`:t.io==='stop'?`<i class="k rd">${esc(t.key||'0')}</i>`:(t.io==='sensor'?`<i class="k sn"></i>`:`<i class="k sw"></i>`);
      const hint=t.io==='push'?'ține apăsat':t.io==='stop'?'NC · ține apăsat':t.io==='sensor'?'detectare':'comutator';
      return `<button type="button" class="inb" data-in="${esc(t.name)}" data-io="${t.io}" aria-pressed="false">${k}<span><b>${esc(t.label||t.name)}</b><small>${esc(t.addr)} · ${hint}</small></span></button>`;
    }).join('');
    const sec=q('insec');
    if(sec&&cfg.inputs!==false)sec.style.display=ins.length||sim.order.some(k=>sim.tags[k].io==='analog')?'':'none';
    const ana=q('ana');
    if(ana)ana.innerHTML=sim.order.map(k=>sim.tags[k]).filter(t=>t.io==='analog').map(t=>`<div class="ana"><label><span>${esc(t.label||t.name)} <small class="mono" style="color:var(--muted)">${esc(t.addr)}</small></span><b data-av="${esc(t.name)}"></b></label><input type="range" min="${t.min||0}" max="${t.max||27648}" step="${t.step||1}" value="${t.field}" data-ana="${esc(t.name)}" aria-label="${esc(t.label||t.name)}"></div>`).join('');
  }
  function paintIns(){
    root.querySelectorAll('[data-in]').forEach(b=>{
      const t=sim.tags[b.dataset.in];if(!t)return;
      const on=!!t.field;
      b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(t.io==='stop'?!on:on));
    });
    root.querySelectorAll('[data-av]').forEach(b=>{const t=sim.tags[b.dataset.av];if(t)b.textContent=t.fmt?t.fmt(t.field):t.field});
  }
  function press(name,down){
    const t=sim.tags[name];if(!t)return;
    if(t.io==='push')t.field=down;
    else if(t.io==='stop')t.field=!down;
    else if(down)t.field=!t.field;
    else return;
    if(sim.run&&!sim.slow)scanOnce(period());
    paint();
    if(cfg.onInput)cfg.onInput(sim,name);
  }

  /* --- Tabel de urmărire & diagramă --- */
  function watchRows(){
    const rows=[];
    sim.order.forEach(k=>{const t=sim.tags[k];if(t.hide)return;rows.push({n:t.name,a:t.addr,ty:t.type,v:t.value,t})});
    Object.keys(sim.inst).forEach(k=>{
      const o=sim.inst[k];
      if(o.type==='CTU'){rows.push({n:k+'.CV',a:'DB',ty:'Int',v:o.CV});rows.push({n:k+'.Q',a:'DB',ty:'Bool',v:o.Q})}
      else{rows.push({n:k+'.ET',a:'DB',ty:'Time',v:o.ET||0});rows.push({n:k+'.Q',a:'DB',ty:'Bool',v:o.Q})}
    });
    return rows;
  }
  function fmtV(r){
    if(r.ty==='Bool')return r.v?'TRUE':'FALSE';
    if(r.ty==='Time')return fmtTime(r.v);
    if(r.t&&r.t.fmtWatch)return r.t.fmtWatch(r.v);
    return fmtNum(r.v);
  }
  let paneBuilt='';
  function paintPane(){
    const pane=q('pane');if(!pane)return;
    root.querySelectorAll('.sim-tabs button').forEach(b=>b.classList.toggle('sel',b.dataset.k==='t-'+sim.tab));
    if(sim.tab==='watch'){
      const rows=watchRows();
      const sig=rows.map(r=>r.n).join('|');
      if(paneBuilt!=='w'+sig){
        pane.innerHTML=`<table class="wt"><thead><tr><th>Nume</th><th>Adresă</th><th>Tip</th><th>Valoare monitorizată</th><th>Comentariu</th><th></th></tr></thead><tbody>${rows.map(r=>`<tr><td><b>"${esc(r.n)}"</b></td><td class="m">${esc(r.a)}</td><td>${esc(r.ty)}</td><td class="v" data-wv="${esc(r.n)}"></td><td style="color:var(--muted);white-space:normal">${esc(r.t&&r.t.comment||'')}</td><td>${r.t&&r.t.area==='I'&&r.t.type==='Bool'&&r.t.io!=='process'?`<button type="button" class="mbtn" data-tg="${esc(r.n)}">Modifică</button>`:''}</td></tr>`).join('')}</tbody></table>`;
        paneBuilt='w'+sig;
      }
      const map={};rows.forEach(r=>map[r.n]=r);
      pane.querySelectorAll('[data-wv]').forEach(td=>{const r=map[td.dataset.wv];if(!r)return;td.textContent=fmtV(r);td.className='v '+(r.ty==='Bool'?(r.v?'t':'f'):'n')});
    }else{
      paneBuilt='t';
      pane.innerHTML=traceSvg();
    }
  }
  function traceSvg(){
    const keys=traceKeys(),n=sim.hist.length,N=160;
    const lw=120,W=760,rh=30,H=keys.length*rh+28;
    const x=i=>lw+(i+(N-n))*(W-lw-10)/N;
    let s='';
    for(let g=0;g<=8;g++){const gx=lw+g*(W-lw-10)/8;s+=`<line class="tg" x1="${gx}" y1="4" x2="${gx}" y2="${H-20}"/>`}
    const secs=(N*period()/1000);
    s+=`<text class="ta" x="${lw}" y="${H-6}">−${secs.toFixed(secs<10?1:0)} s</text><text class="ta" x="${W-10}" y="${H-6}" text-anchor="end">acum</text>`;
    keys.forEach((k,ki)=>{
      const y0=8+ki*rh,yh=y0+5,yl=y0+rh-9;
      const t=sim.tags[k];
      s+=`<text class="tl" x="4" y="${y0+rh/2+1}">${esc(t?'"'+t.name+'"':k)}</text>`;
      s+=`<line class="tz" x1="${lw}" y1="${yl}" x2="${W-10}" y2="${yl}"/>`;
      if(!n)return;
      const isB=typeof sim.hist[n-1][ki]==='boolean';
      if(isB){
        let d='',fill='';
        for(let i=0;i<n;i++){const v=sim.hist[i][ki],yy=v?yh:yl,xx=x(i),xn=i<n-1?x(i+1):W-10;d+=(i?`L${xx} ${yy}`:`M${xx} ${yy}`)+`L${xn} ${yy}`;if(v)fill+=`M${xx} ${yl}V${yh}H${xn}V${yl}Z`}
        s+=`<path class="tf" d="${fill}"/><path class="tw" d="${d}"/>`;
      }else{
        const vals=sim.hist.map(h=>Number(h[ki])||0);const mx=Math.max(1,...vals,t&&t.max||0);
        let d='';for(let i=0;i<n;i++){const yy=yl-(yl-yh)*(vals[i]/mx);d+=(i?'L':'M')+x(i)+' '+yy}
        s+=`<path class="tv" d="${d}"/><text class="ta" x="${W-12}" y="${yh+8}" text-anchor="end">max ${fmtNum(mx)}</text>`;
      }
    });
    return `<div class="trace"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Diagrama de timp a semnalelor">${s}</svg></div>`;
  }

  /* --- Pictare --- */
  let lastSig='';
  function netsSig(){
    const v=[];sim.order.forEach(k=>v.push(sim.tags[k].value));Object.keys(sim.inst).forEach(k=>{const o=sim.inst[k];v.push(o.Q,o.ET,o.CV)});
    return v.join(',')+'|'+sim.monitor+sim.view;
  }
  function paintNets(force){
    const sig=netsSig();
    if(!force&&sig===lastSig)return;
    lastSig=sig;
    computeMaxCol();
    q('nets').innerHTML=sim.nets.map((net,i)=>`<div class="net ${net.grid?'edit':''}"><div class="net-h"><b>Rețeaua ${i+1}:</b><span>${esc(net.title||'')}</span></div>${net.comment?`<div class="net-c">${esc(net.comment)}</div>`:''}<div class="net-g">${sim.view==='FBD'?netFbd(net,i):netSvg(net,i)}</div></div>`).join('');
  }
  function paint(force){
    if(sim.destroyed)return;
    const rb=root.querySelector('[data-k="run"]');
    rb.className='sim-tool '+(sim.run?'stopm':'run');
    rb.innerHTML=sim.run?`${I.stop}<span>STOP CPU</span>`:`${I.run}<span>RUN CPU</span>`;
    root.querySelector('[data-k="mon"]').classList.toggle('act',sim.monitor);
    root.querySelector('[data-k="slow"]').classList.toggle('act',sim.slow);
    const md=q('mode');md.classList.toggle('run',sim.run);md.querySelector('span').textContent=sim.run?'RUN':'STOP';
    q('phases').querySelectorAll('span').forEach((s,i)=>s.classList.toggle('cur',sim.slow?sim.phase===i:false));
    q('stat').textContent=`ciclu #${sim.scan}`;
    q('hint').textContent=sim.monitor?'verde continuu = TRUE · albastru întrerupt = FALSE':'monitorizare oprită: se vede doar programul';
    root.querySelectorAll('.sim-edbar [data-k]').forEach(b=>b.classList.toggle('sel',b.dataset.k===sim.view.toLowerCase()));
    paintNets(force);
    const c=q('cpu');if(c)c.innerHTML=cpuSvg();
    paintIns();paintPane();
    const m=q('msg');
    m.innerHTML=sim.msg||(sim.run?(sim.slow?'<b>Ciclu lent:</b> urmărește cum ieșirile se schimbă abia în faza 3 (scrierea ieșirilor).':'<b>CPU în RUN.</b> Acționează intrările din panou sau dă clic pe un contact de intrare din program.'):'<b>CPU în STOP.</b> Programul nu se execută, iar ieșirile fizice trec în 0 (valoarea de substituție implicită).');
    if(sim.hooks.paint)sim.hooks.paint(sim);
  }

  /* --- Evenimente --- */
  root.addEventListener('click',e=>{
    const b=e.target.closest('[data-k]');
    if(b&&root.contains(b)){
      const k=b.dataset.k;
      if(k==='run'){sim.run=!sim.run;sim.phase=-1;if(!sim.run)sim.order.forEach(n=>{const t=sim.tags[n];if(t.area==='Q')t.field=t.type==='Bool'?false:0});if(sim.run&&sim.slow)slowCycle();sim.msg=''}
      else if(k==='step'){if(sim.run){sim.run=false}scanOnce(period());sim.msg=`<b>Un ciclu executat</b> (#${sim.scan}): intrări citite → program executat → ieșiri scrise.`}
      else if(k==='slow'){sim.slow=!sim.slow;sim.phase=-1;if(sim.slow&&sim.run)slowCycle();sim.msg=''}
      else if(k==='mon'){sim.monitor=!sim.monitor}
      else if(k==='reset'){api.reset();return}
      else if(k==='lad'||k==='fbd'){sim.view=k.toUpperCase()}
      else if(k==='t-watch'||k==='t-trace'){sim.tab=k.slice(2);paneBuilt=''}
      paint(true);return;
    }
    const tg=e.target.closest('[data-tg]');
    if(tg&&root.contains(tg)){const t=sim.tags[tg.dataset.tg];if(t){if(t.io==='push'||t.io==='stop'){press(t.name,true);setTimeout(()=>press(t.name,false),350)}else press(t.name,true)}return}
    const sl=e.target.closest('[data-slot]');
    if(sl&&root.contains(sl)){openPop(sl,'slot');return}
    const co=e.target.closest('[data-coil]');
    if(co&&root.contains(co)){openPop(co,'coil');return}
  });
  root.addEventListener('keydown',e=>{
    if(e.key!=='Enter'&&e.key!==' ')return;
    const g=e.target.closest('[data-tg],[data-slot],[data-coil]');
    if(g&&g.tagName!=='BUTTON'){e.preventDefault();g.dispatchEvent(new MouseEvent('click',{bubbles:true}))}
  });
  // butoane fizice: apăsare / eliberare
  root.addEventListener('pointerdown',e=>{
    const b=e.target.closest('[data-in]');if(!b)return;
    e.preventDefault();
    const name=b.dataset.in,io=b.dataset.io;
    if(io==='push'||io==='stop'){
      b.classList.add('pressed');press(name,true);
      const up=()=>{b.classList.remove('pressed');press(name,false);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',up)};
      window.addEventListener('pointerup',up);window.addEventListener('pointercancel',up);
    }else press(name,true);
  });
  root.addEventListener('keydown',e=>{
    const b=e.target.closest('[data-in]');if(!b||(e.key!==' '&&e.key!=='Enter')||e.repeat)return;
    e.preventDefault();
    const io=b.dataset.io;if(io==='push'||io==='stop'){b.classList.add('pressed');press(b.dataset.in,true)}else press(b.dataset.in,true);
  });
  root.addEventListener('keyup',e=>{
    const b=e.target.closest('[data-in]');if(!b||(e.key!==' '&&e.key!=='Enter'))return;
    const io=b.dataset.io;if(io==='push'||io==='stop'){b.classList.remove('pressed');press(b.dataset.in,false)}
  });
  root.addEventListener('input',e=>{
    const r=e.target.closest('[data-ana]');if(!r)return;
    const t=sim.tags[r.dataset.ana];if(t){t.field=Number(r.value);if(cfg.onInput)cfg.onInput(sim,t.name);paint()}
  });

  /* --- Editor (popover) --- */
  let pop=null;
  function closePop(){if(pop){pop.remove();pop=null;document.removeEventListener('pointerdown',outside,true)}}
  function outside(e){if(pop&&!pop.contains(e.target))closePop()}
  function boolTags(kind){
    const list=sim.order.map(k=>sim.tags[k]).filter(t=>t.type==='Bool'&&(kind==='coil'?t.area!=='I':true));
    return list.map(t=>[t.name,`"${t.name}" ${t.addr}`]).concat(kind==='coil'?[]:Object.keys(sim.inst).map(k=>[k+'.Q',`"${k}".Q`]));
  }
  function openPop(el,kind){
    closePop();
    const r=el.getBoundingClientRect();
    pop=document.createElement('div');pop.className='pop';pop.setAttribute('role','dialog');
    let net,cur,ri,ci;
    if(kind==='slot'){[net,ri,ci]=el.dataset.slot.split(',').map(Number);cur=sim.nets[net].grid.rows[ri][ci]}
    else{net=+el.dataset.coil;cur=sim.nets[net].grid.out}
    const types=kind==='slot'?[['NO','| |','NO'],['NC','|/|','NC'],['PE','|P|','front']]:[['COIL','( )','bobină'],['SET','(S)','set'],['RST','(R)','reset'],['NCOIL','(/)','negată']];
    let sel=cur?cur.t:types[0][0];
    const opts=boolTags(kind).map(([v,l])=>`<option value="${esc(v)}" ${cur&&cur.tag===v?'selected':''}>${esc(l)}</option>`).join('');
    pop.innerHTML=`<h4>${kind==='slot'?'Contact':'Bobină'}</h4><div class="pal">${types.map(([v,s,l])=>`<button type="button" data-pt="${v}" class="${v===sel?'sel':''}">${s}<span>${l}</span></button>`).join('')}</div><select aria-label="Operand">${opts}</select><div class="row">${kind==='slot'&&cur?'<button type="button" class="btn sm" data-pa="del">Șterge</button>':''}<button type="button" class="btn sm pri" data-pa="ok">Aplică</button></div>`;
    document.body.appendChild(pop);
    const pw=250,x=Math.min(window.innerWidth-pw-10,Math.max(10,r.left+r.width/2-pw/2));
    const y=r.bottom+8+pop.offsetHeight>window.innerHeight?r.top-pop.offsetHeight-8:r.bottom+8;
    pop.style.left=x+'px';pop.style.top=Math.max(8,y)+'px';
    pop.addEventListener('click',ev=>{
      const t=ev.target.closest('[data-pt]');if(t){sel=t.dataset.pt;pop.querySelectorAll('[data-pt]').forEach(b=>b.classList.toggle('sel',b===t));return}
      const a=ev.target.closest('[data-pa]');if(!a)return;
      const tag=pop.querySelector('select').value;
      const g=sim.nets[net].grid;
      if(kind==='slot'){g.rows[ri][ci]=a.dataset.pa==='del'?null:{t:sel,tag}}
      else g.out={t:sel,tag};
      closePop();defInst();
      if(cfg.onEdit)cfg.onEdit(sim);
      if(sim.run)scanOnce(period());
      paint(true);
    });
    setTimeout(()=>document.addEventListener('pointerdown',outside,true),0);
    const s=pop.querySelector('select');if(s)s.focus();
  }

  /* --- API --- */
  const api={
    sim,L,
    load(prog){
      closePop();
      defTags(prog.tags||[]);sim.nets=prog.networks||[];sim.inst={};defInst();
      if(prog.trace)cfg.trace=prog.trace;else if(prog.trace===null)cfg.trace=null;
      sim.hist=[];sim.scan=0;sim.msg='';sim.run=prog.autorun!==false;sim.phase=-1;paneBuilt='';
      sim.nets.forEach(n=>walk(netLogic(n),x=>{delete x.$p}));
      buildIns();
      scanOnce(period());paint(true);
      if(sim.run&&sim.slow)slowCycle();
    },
    reset(){
      sim.order.forEach(k=>{const t=sim.tags[k];const init=t.init!==undefined?t.init:(t.type==='Bool'?(t.io==='stop'):0);t.value=init;t.field=init});
      Object.keys(sim.inst).forEach(k=>{const o=sim.inst[k];Object.assign(o,{IN:false,Q:false,ET:0,CV:0,prev:false,run:false})});
      sim.nets.forEach(n=>walk(netLogic(n),x=>{delete x.$p}));
      sim.hist=[];sim.scan=0;sim.msg='';sim.run=true;
      if(cfg.onReset)cfg.onReset(sim);
      scanOnce(period());paint(true);
    },
    get:val,
    field(name,v){const t=sim.tags[name];if(!t)return;if(v===undefined)return t.field;t.field=t.type==='Bool'?!!v:Number(v);paintIns()},
    set(name,v){setVal(name,v)},
    press,
    scan(){scanOnce(period());paint()},
    paint,
    say(html){sim.msg=html;paint()},
    destroy(){sim.destroyed=true;clearTimeout(sim.timer);slowT.forEach(clearTimeout);closePop();root.innerHTML=''},
    el:q
  };
  document.addEventListener('plclab:theme',()=>paint(true));
  if(cfg.program)api.load(cfg.program);
  loop();
  return api;
}

window.PLCSim={create,L,fmtTime};
})();
