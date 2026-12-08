/* PLC LAB v2 — shell comun: bara de sus, lista de lecții, progres, temă, test de control. */
(function(){
'use strict';

const MODULES=[
  {num:1,file:'Modul_01.html',title:'Intrări digitale',sub:'Contacte, senzori PNP/NPN, diagnostic'},
  {num:2,file:'Modul_02.html',title:'Ieșiri și relee',sub:'Comenzi, lămpi, automenținere, interblocări'},
  {num:3,file:'Modul_03.html',title:'Encodere și viteză',sub:'De la impulsuri la turație, A/B/Z, HSC, absolut'},
  {num:4,file:'Modul_04.html',title:'Tipuri de date',sub:'BOOL, INT, REAL, TIME și conversii'},
  {num:5,file:'Modul_05.html',title:'Conversie analog–digitală',sub:'Senzori, scalare EU ⇄ counts, erori'},
  {num:6,file:'Modul_06.html',title:'Programare Ladder',sub:'Contacte, bobine, TON, CTU, editor'},
  {num:7,file:'Modul_07.html',title:'Programe Ladder tipice',sub:'Temperatură, presiune, ventilație, pompe'},
  {num:8,file:'Modul_08.html',title:'Foraj și rezervor',sub:'Studiu de caz complet: proces → program'},
  {num:9,file:'Modul_09.html',title:'Atelier: cablare și Ladder',sub:'Configurare S7-1200, cablare I/O, forță, program'}
];

const store={
  get(k,d){try{const v=localStorage.getItem(k);return v===null?d:JSON.parse(v)}catch(_){return d}},
  set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(_){}}
};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* ---------- formule (KaTeX) ---------- */
const KMAC={'\\hl':'\\htmlClass{hl}{#1}','\\un':'\\,\\mathrm{#1}'};
function tex(s,disp){
  if(!window.katex)return `<code class="texfb">${esc(s)}</code>`;
  try{return katex.renderToString(s,{displayMode:!!disp,throwOnError:false,strict:'ignore',trust:true,macros:Object.assign({},KMAC),fleqn:true})}catch(e){return `<code class="texfb">${esc(s)}</code>`}
}
const texBlock=lines=>`<div class="eqs">${lines.filter(Boolean).map(l=>tex(l,true)).join('')}</div>`;
const tn=(x,d=2)=>Number(x).toLocaleString('ro-RO',{minimumFractionDigits:0,maximumFractionDigits:d}).replace(/−/g,'-').replace(/,/g,'{,}').replace(/\./g,'\\,');
const tu=u=>({'%':'\\,\\%','m³/h':'\\,\\mathrm{m^3/h}','°C':'\\,{}^{\\circ}\\mathrm{C}','°':'^{\\circ}'})[u]||('\\,\\mathrm{'+u+'}');

/* ---------- Temă ---------- */
function applyTheme(t){
  const root=document.documentElement;
  if(t==='light'||t==='dark')root.setAttribute('data-theme',t);else root.removeAttribute('data-theme');
}
function currentTheme(){
  const t=document.documentElement.getAttribute('data-theme');
  if(t)return t;
  return window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';
}
applyTheme(store.get('plclab_theme',null));
function toggleTheme(){
  const next=currentTheme()==='dark'?'light':'dark';
  applyTheme(next);store.set('plclab_theme',next);
  document.dispatchEvent(new CustomEvent('plclab:theme',{detail:next}));
  syncThemeIcon();
}
const ICON_SUN='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6"/></svg>';
const ICON_MOON='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>';
const ICON_MARK='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 15h4V8h5v8h4V9h5"/></svg>';
const ICON_CHEV='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg>';
function syncThemeIcon(){
  const b=document.getElementById('themeBtn');
  if(!b)return;
  const dark=currentTheme()==='dark';
  b.innerHTML=dark?ICON_SUN:ICON_MOON;
  b.setAttribute('aria-label',dark?'Comută la tema luminoasă':'Comută la tema întunecată');
  b.title=b.getAttribute('aria-label');
}

/* ---------- Progres ---------- */
function progressKey(num){return 'plclab2_m'+String(num).padStart(2,'0')}
function moduleProgress(num,total){
  const d=store.get(progressKey(num),[]);
  return Array.isArray(d)?d.filter(x=>Number.isInteger(x)&&x>=0&&x<total):[];
}

/* ---------- Bara de sus ---------- */
function topbar(curNum){
  const cur=MODULES.find(m=>m.num===curNum);
  const items=MODULES.map(m=>{
    const done=store.get(progressKey(m.num),[]);
    const n=Array.isArray(done)?done.length:0;
    return `<a href="${m.file}" class="${m.num===curNum?'cur':''}"><b>${String(m.num).padStart(2,'0')}</b><span>${esc(m.title)}<small>${esc(m.sub)}</small></span>${n?`<i>${n}✓</i>`:''}</a>`;
  }).join('');
  const i=cur?MODULES.indexOf(cur):-1,prev=i>0?MODULES[i-1]:null,next=cur&&i<MODULES.length-1?MODULES[i+1]:null;
  const pn=(m,dir)=>m?`<a class="iconbtn modstep" href="${m.file}" title="${dir<0?'Modulul anterior':'Modulul următor'}: ${esc(m.title)}" aria-label="${dir<0?'Modulul anterior':'Modulul următor'}: ${esc(m.title)}">${dir<0?'←':'→'}</a>`:`<span class="iconbtn modstep off" aria-hidden="true">${dir<0?'←':'→'}</span>`;
  return `<header class="topbar">
    <a class="backlink" href="../courses.html" title="Înapoi la lista de cursuri">← <span>Cursuri</span></a>
    <a class="brand" href="index.html"><span class="brand-mark">${ICON_MARK}</span><span>PLC LAB<small>CURS INTERACTIV</small></span></a>
    ${cur?pn(prev,-1):''}${cur?`<div class="modpick"><button type="button" id="modBtn" aria-haspopup="true" aria-expanded="false"><b>${String(cur.num).padStart(2,'0')}</b><span>${esc(cur.title)}</span>${ICON_CHEV}</button><nav class="modmenu" id="modMenu" aria-label="Module">${items}</nav></div>${pn(next,1)}`:''}
    <div class="spacer"></div>
    <div class="toppill" id="topProg"></div>
    <button type="button" class="iconbtn" id="themeBtn"></button>
  </header>`;
}
function wireTopbar(){
  const btn=document.getElementById('modBtn'),menu=document.getElementById('modMenu');
  if(btn&&menu){
    btn.addEventListener('click',e=>{e.stopPropagation();const o=menu.classList.toggle('open');btn.setAttribute('aria-expanded',String(o))});
    document.addEventListener('click',e=>{if(!e.target.closest('.modpick')){menu.classList.remove('open');btn.setAttribute('aria-expanded','false')}});
    document.addEventListener('keydown',e=>{if(e.key==='Escape'){menu.classList.remove('open');btn.setAttribute('aria-expanded','false')}});
  }
  const tb=document.getElementById('themeBtn');
  if(tb)tb.addEventListener('click',toggleTheme);
  syncThemeIcon();
}

/* ---------- Modul ---------- */
function module(cfg){
  const N=cfg.lessons.length;
  const key=progressKey(cfg.num);
  let done=moduleProgress(cfg.num,N);
  let cur=0, answered=null;
  const fromHash=/^#l(\d+)$/.exec(location.hash);
  if(fromHash){const i=+fromHash[1]-1;if(i>=0&&i<N)cur=i}

  document.body.innerHTML=topbar(cfg.num)+`
  <div class="shell">
    <aside class="rail" aria-label="Lecții">
      <div class="rail-prog"><div><strong id="pPct">0%</strong><span id="pTxt"></span></div><div class="bar"><span id="pBar"></span></div></div>
      <div class="rail-cap">Modulul ${String(cfg.num).padStart(2,'0')} · lecții</div>
      <nav class="lessons" id="lessons"></nav>
      <div class="rail-foot">${cfg.railNote||'Simulare didactică offline. Nu se conectează la echipamente reale.'}</div>
    </aside>
    <main class="main" id="main">
      <div class="hero"><div><div class="kicker" id="kicker"></div><h1 id="title"></h1><p id="lead"></p></div><span class="hero-tag" id="tag"></span></div>
      <div id="lab"></div>
      <div class="learn">
        <section class="card theory"><div class="card-b"><div class="eyebrow">Teorie și experiment</div><h3 id="thTitle"></h3><div id="thBody"></div></div></section>
        <section class="card quiz"><div class="card-b"><div class="eyebrow">Verifică-ți cunoștințele</div><h3>Întrebare de control</h3><p class="q" id="qText"></p><div id="qOpts"></div><div class="fb" id="qFb" aria-live="polite"></div></div></section>
      </div>
      <div class="footnav"><button class="btn" id="prev" type="button">← Lecția anterioară</button><button class="btn pri" id="next" type="button">Lecția următoare →</button></div>
      <p class="disclaimer">${cfg.disclaimer||'Schemele și valorile sunt didactice. Verifică manualul echipamentului înainte de orice cablare reală.'}</p>
    </main>
  </div>`;
  document.title=`PLC LAB — Modul ${String(cfg.num).padStart(2,'0')} · ${cfg.title}`;
  wireTopbar();

  const $=id=>document.getElementById(id);
  const lab=$('lab');
  const api=cfg.build({lab,esc,store,ui:UI});

  function renderRail(){
    $('lessons').innerHTML=cfg.lessons.map((l,i)=>`<button type="button" class="lesson ${i===cur?'cur':''} ${done.includes(i)?'done':''}" data-l="${i}" ${i===cur?'aria-current="step"':''}><span class="n">${done.includes(i)?'✓':String(i+1).padStart(2,'0')}</span><span>${esc(l.nav)}<small>${esc(l.sub||'')}</small></span></button>`).join('');
    const pct=Math.round(done.length/N*100);
    $('pPct').textContent=pct+'%';$('pTxt').textContent=`${done.length} / ${N} lecții`;$('pBar').style.width=pct+'%';
    let all=0,tot=0;MODULES.forEach(m=>{const d=store.get(progressKey(m.num),[]);all+=Array.isArray(d)?d.length:0});
    tot=cfg.courseTotal||61;
    $('topProg').innerHTML=`Curs: ${all} lecții parcurse <span class="meter"><span style="width:${Math.min(100,all/tot*100)}%"></span></span>`;
    const c=$('lessons').querySelector('.cur');
    if(c&&window.innerWidth<860)c.scrollIntoView({block:'nearest',inline:'center'});
  }
  function renderQuiz(){
    const l=cfg.lessons[cur];
    $('qText').textContent=l.q;
    $('qOpts').innerHTML=l.a.map((t,i)=>{
      let cls='';
      if(answered!==null&&i===answered)cls=i===l.ok?'right':'wrong';
      else if(answered===null&&done.includes(cur)&&i===l.ok)cls='right';
      return `<button type="button" class="opt ${cls}" data-a="${i}"><b>${String.fromCharCode(65+i)}</b><span>${esc(t)}</span></button>`;
    }).join('');
    const fb=$('qFb');
    if(answered===null){fb.className='fb'+(done.includes(cur)?' ok':'');fb.textContent=done.includes(cur)?('Rezolvată. '+(l.why||'')):''}
    else if(answered===l.ok){fb.className='fb ok';fb.textContent='Corect. '+(l.why||'')}
    else{fb.className='fb bad';fb.textContent='Nu încă. Revino la simulare, observă rezultatul și încearcă altă variantă.'}
  }
  function show(i,scroll){
    cur=Math.max(0,Math.min(N-1,i));answered=null;
    const l=cfg.lessons[cur];
    $('kicker').textContent=`Lecția ${cur+1} din ${N}${l.kicker?' · '+l.kicker:''}`;
    $('title').textContent=l.title;
    $('lead').textContent=l.lead||'';
    $('tag').textContent=l.tag||'';$('tag').style.display=l.tag?'':'none';
    $('thTitle').textContent=l.thTitle||'Ce se întâmplă';
    const paras=(Array.isArray(l.theory)?l.theory:[l.theory]).filter(Boolean).map(p=>`<p>${esc(p)}</p>`).join('');
    $('thBody').innerHTML=paras+(l.tex&&window.katex?`<div class="formula eq">${l.tex.map(t=>tex(t,true)).join('')}</div>`:l.formula?`<div class="formula">${esc(l.formula)}</div>`:'')+(l.steps&&l.steps.length?`<div class="eyebrow" style="margin:14px 0 8px">Experiment</div><ol class="steps">${l.steps.map(s=>`<li>${esc(s)}</li>`).join('')}</ol>`:'');
    $('prev').disabled=cur===0;
    $('next').textContent=cur===N-1?(cfg.num<MODULES.length?'Modulul următor →':'Înapoi la cuprins'):'Lecția următoare →';
    renderRail();renderQuiz();
    if(history.replaceState)history.replaceState(null,'',`#l${cur+1}`);
    if(api&&api.show)api.show(cur);
    if(scroll)window.scrollTo({top:0,behavior:'smooth'});
  }
  document.addEventListener('click',e=>{
    const ln=e.target.closest('[data-l]');if(ln){show(+ln.dataset.l,true);return}
    const a=e.target.closest('[data-a]');
    if(a&&a.closest('#qOpts')){
      answered=+a.dataset.a;
      if(answered===cfg.lessons[cur].ok&&!done.includes(cur)){done.push(cur);store.set(key,done);renderRail()}
      renderQuiz();return;
    }
    if(e.target.closest('#prev')){show(cur-1,true);return}
    if(e.target.closest('#next')){
      if(cur<N-1)show(cur+1,true);
      else location.href=cfg.num<MODULES.length?MODULES[cfg.num].file:'index.html';
    }
  });
  show(cur,false);
  return {show};
}

/* ---------- Ajutoare UI ---------- */
const UI={
  esc,
  seg(name,opts,val,extra){return `<div class="seg ${extra||''}" role="group" aria-label="${esc(name)}">${opts.map(([v,l])=>`<button type="button" class="${String(v)===String(val)?'sel':''}" data-set="${esc(name)}" data-v="${esc(v)}" aria-pressed="${String(v)===String(val)}">${l}</button>`).join('')}</div>`},
  sw(name,on,label,sub){return `<div class="tgl"><span>${label}${sub?`<small>${sub}</small>`:''}</span><button type="button" class="sw ${on?'on':''}" role="switch" aria-checked="${!!on}" aria-label="${esc(label)}" data-sw="${esc(name)}"></button></div>`},
  ctl(label,body,val){return `<div class="ctl"><div class="ctl-l"><span>${label}</span>${val!==undefined?`<b>${val}</b>`:''}</div>${body}</div>`},
  wrow(label,val,cls,sub){return `<div class="wrow"><span>${label}${sub?`<small>${sub}</small>`:''}</span><b class="${cls||''}">${val}</b></div>`},
  kpi(label,val,cls){return `<div class="kpi"><small>${label}</small><b class="${cls||''}">${val}</b></div>`},
  note(text,cls){return `<div class="note ${cls||''}">${text}</div>`},
  bool(v){return v?'<b class="on"><span class="led on"></span>TRUE</b>':'<b class="off"><span class="led"></span>FALSE</b>'}
};

window.PLCLab={tex,texBlock,tn,tu,module,MODULES,store,esc,UI,progressKey,moduleProgress,applyTheme,toggleTheme,topbar,wireTopbar,currentTheme};
})();
