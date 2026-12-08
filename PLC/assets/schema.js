/* PLC LAB v2 — primitive pentru scheme electrice (SVG). Culorile vin din variabilele temei. */
(function(){
'use strict';
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LAMP={g:'#22c55e',y:'#f5b301',r:'#ef4444',w:'#e9eef5',b:'#3b82f6'};
const K={
  esc,
  svg(w,h,inner,label){return `<svg class="sch" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label||'Schemă electrică')}"><defs><pattern id="plcgrid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="var(--grid)" stroke-width="1"/></pattern></defs><rect width="${w}" height="${h}" fill="url(#plcgrid)"/>${inner}</svg>`},
  w(pts,cls){return `<path class="wire ${cls||''}" d="${pts.map((p,i)=>(i?'L':'M')+p[0]+' '+p[1]).join('')}"/>`},
  t(x,y,s,cls,anchor){return `<text class="${cls||'t-m'}" x="${x}" y="${y}"${anchor?` text-anchor="${anchor}"`:''}>${esc(s)}</text>`},
  term(x,y,cls){return `<circle class="term ${cls||''}" cx="${x}" cy="${y}" r="5"/>`},
  node(x,y,cls){return `<circle class="node ${cls||''}" cx="${x}" cy="${y}" r="3.6"/>`},
  box(x,y,w,h,cls,rx){return `<rect class="box ${cls||''}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx===undefined?10:rx}"/>`},
  frame(x,y,w,h,label){return `<rect class="frame" x="${x}" y="${y}" width="${w}" height="${h}" rx="12"/>`+(label?`<text class="t-s" x="${x+12}" y="${y+18}" style="font-weight:700;letter-spacing:.06em">${esc(label)}</text>`:'')},
  /* contact orizontal între x și x+w; closed = poziția fizică */
  contact(x,y,w,closed,o){
    o=o||{};const a=x+14,b=x+w-14,on=o.on?'on':'';
    let s=K.w([[x,y],[a,y]],o.lcls||'')+K.w([[b,y],[x+w,y]],o.rcls||'');
    s+=`<circle class="node" cx="${a}" cy="${y}" r="3.4"/><circle class="node" cx="${b}" cy="${y}" r="3.4"/>`;
    s+=closed?`<path class="sym ${on}" d="M${a} ${y}L${b} ${y-1}"/>`:`<path class="sym" d="M${a} ${y}L${b-3} ${y-20}"/>`;
    if(o.nc)s+=`<path class="sym thin" d="M${b} ${y}V${y-16}"/>`;
    if(o.push)s+=`<path class="sym thin" d="M${(a+b)/2} ${closed?y-2:y-10}V${y-30}M${(a+b)/2-8} ${y-30}H${(a+b)/2+8}" stroke-dasharray="${closed?'':''}"/>`;
    return s;
  },
  lamp(cx,cy,r,lit,c){
    const col=LAMP[c||'g'];
    return `<g>${lit?`<circle cx="${cx}" cy="${cy}" r="${r+7}" fill="${col}" opacity=".22"/>`:''}<circle class="lampg" cx="${cx}" cy="${cy}" r="${r}" ${lit?`style="fill:${col};stroke:${col}"`:''}/><path d="M${cx-r*.62} ${cy-r*.62}L${cx+r*.62} ${cy+r*.62}M${cx+r*.62} ${cy-r*.62}L${cx-r*.62} ${cy+r*.62}" stroke="${lit?'rgba(0,0,0,.45)':'var(--dev-line)'}" stroke-width="2.2" stroke-linecap="round"/></g>`;
  },
  coil(cx,cy,w,h,on,name){
    return `<rect class="box ${on?'on':''}" x="${cx-w/2}" y="${cy-h/2}" width="${w}" height="${h}" rx="3"/><path class="sym thin ${on?'on':''}" d="M${cx-w/2} ${cy+h/2}L${cx+w/2} ${cy-h/2}" opacity=".0"/>`+(name?`<text class="t-b" x="${cx}" y="${cy+5}" text-anchor="middle">${esc(name)}</text>`:'');
  },
  /* diodă verticală, catod sus */
  diode(x,y1,y2,cls){
    const m=(y1+y2)/2;
    return K.w([[x,y1],[x,m-9]],cls)+K.w([[x,m+9],[x,y2]],cls)+`<path class="sym thin" d="M${x-9} ${m+8}H${x+9}L${x} ${m-7}Z" style="fill:var(--panel)"/><path class="sym thin" d="M${x-9} ${m-8}H${x+9}"/>`;
  },
  xmark(x,y,s){s=s||9;return `<path class="bad-x" d="M${x-s} ${y-s}L${x+s} ${y+s}M${x+s} ${y-s}L${x-s} ${y+s}"/>`},
  pill(x,y,s,cls){const w=Math.max(40,s.length*7.2+18);return `<g><rect x="${x}" y="${y-14}" width="${w}" height="22" rx="11" class="tag" style="${cls==='bad'?'stroke:var(--bad);fill:var(--bad-soft)':cls==='on'?'stroke:var(--on);fill:var(--on-soft)':cls==='warn'?'stroke:var(--warn);fill:var(--warn-soft)':''}"/><text x="${x+w/2}" y="${y+1}" text-anchor="middle" class="t-s" style="font-weight:700;${cls==='bad'?'fill:var(--bad)':cls==='on'?'fill:var(--on)':cls==='warn'?'fill:var(--warn)':''}">${esc(s)}</text></g>`},
  probe(x,y,key,sel,label){return `<g class="hit" data-hit="probe:${esc(key)}" role="button" tabindex="0" aria-label="Măsoară în punctul ${esc(label||key)}"><circle cx="${x}" cy="${y}" r="11" fill="${sel?'var(--warn)':'var(--panel)'}" stroke="${sel?'var(--warn)':'var(--dev-line)'}" stroke-width="2"/><circle cx="${x}" cy="${y}" r="3.5" fill="${sel?'#fff':'var(--dev-line)'}"/>${label?`<text class="t-s" x="${x}" y="${y-16}" text-anchor="middle" style="font-weight:700">${esc(label)}</text>`:''}</g>`},
  hit(key,label,inner){return `<g class="hit" data-hit="${esc(key)}" role="button" tabindex="0" aria-label="${esc(label)}">${inner}</g>`},
  /* sursă 24 V DC */
  supply(x,y,on,label){
    return K.box(x,y,108,96,'mod')+`<text class="t-s" x="${x+54}" y="${y+22}" text-anchor="middle" style="font-weight:700;letter-spacing:.06em">${esc(label||'SURSĂ')}</text><text class="t-h" x="${x+54}" y="${y+50}" text-anchor="middle">24 V DC</text><circle cx="${x+30}" cy="${y+74}" r="5" class="ledc ${on?'on':''}"/><text class="t-s" x="${x+42}" y="${y+78}">${on?'pornită':'oprită'}</text>`;
  },
  /* voltmetru virtual */
  meter(x,y,w,val,label){return `<g><rect x="${x}" y="${y}" width="${w}" height="54" rx="9" fill="var(--panel)" stroke="var(--line2)"/><text class="t-s" x="${x+12}" y="${y+19}" style="font-weight:700;letter-spacing:.05em">${esc(label||'VOLTMETRU')}</text><text class="t-mono" x="${x+12}" y="${y+42}" style="font-size:18px">${esc(val)}</text></g>`},
  /* motor */
  motor(cx,cy,r,on){return `<circle cx="${cx}" cy="${cy}" r="${r}" class="box ${on?'on':''}"/><text class="t-b" x="${cx}" y="${cy+1}" text-anchor="middle">M</text><text class="t-s" x="${cx}" y="${cy+15}" text-anchor="middle">3~</text>${on?`<path d="M${cx-r-8} ${cy-r+4}A${r+8} ${r+8} 0 0 1 ${cx+r-2} ${cy-r-6}" fill="none" stroke="var(--on)" stroke-width="2" marker-end="url(#arrowon)"/>`:''}`},
  defsArrow(){return `<defs><marker id="arrowon" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--on)"/></marker><marker id="arrowm" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--muted)"/></marker></defs>`}
};
window.SCH=K;
})();
