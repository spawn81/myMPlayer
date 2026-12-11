const hex = h => [1,3,5].map(i => parseInt(h.slice(i,i+2),16));
const lum = ([r,g,b]) => { const f = c => { c/=255; return c<=0.03928? c/12.92 : ((c+0.055)/1.055)**2.4 }; return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b) };
const ratio = (a,b) => { const [x,y]=[lum(hex(a)),lum(hex(b))].sort((p,q)=>q-p); return (x+0.05)/(y+0.05) };
const common = { text:'#f2efea', sec:'#a9aeb5', border:'#6c737b' };
const sets = {
 A: { floor:'#0c0d0f', card:'#16191d', raised:'#20242a', dock:'#262b31', sel:'#2f353c', accent:'#3cd0cf', accentHi:'#66e0de', accentPress:'#2ab4b4', onAccent:'#06201f', focus:'#ffffff', danger:'#ff8a80', warning:'#f2d064', success:'#86e29a', accentText:'#3cd0cf' },
 B: { floor:'#0e0f11', card:'#0e0f11', raised:'#17191c', dock:'#14161a', sel:'#22252a', accent:'#b8a2ff', accentHi:'#cdbcff', accentPress:'#a089f2', onAccent:'#180f35', focus:'#ffd978', danger:'#ff8a80', warning:'#f2d064', success:'#7fdca4', accentText:'#b8a2ff' },
};
for (const [k,s] of Object.entries(sets)) {
  console.log('== Direzione', k);
  const rows = [];
  const add=(n,f,b,min)=>{const r=ratio(f,b);rows.push([n,f,b,r.toFixed(2),min,r>=min?'OK':'FAIL'])};
  const t={...common,border:k==='A'?'#7a8189':'#6c737b'};
  for (const l of ['floor','card','raised','dock','sel']) { add(`testo su ${l}`,t.text,s[l],4.5); add(`testo sec su ${l}`,t.sec,s[l],4.5); add(`accento (testo/icona) su ${l}`,s.accent,s[l],l==='floor'||l==='card'?4.5:4.5); }
  add('on-accent su accento',s.onAccent,s.accent,4.5);
  add('on-accent su accento hover',s.onAccent,s.accentHi,4.5);
  add('on-accent su accento pressed',s.onAccent,s.accentPress,4.5);
  for (const l of ['floor','card','raised','dock']) add(`bordo UI su ${l}`,t.border,s[l],3);
  for (const l of ['floor','card','raised','dock']) add(`focus su ${l}`,s.focus,s[l],3);
  
  for (const st of ['danger','warning','success']) for (const l of ['floor','card','raised']) add(`${st} su ${l}`,s[st],s[l],4.5);
  add('accento vs superficie mini (ago)',s.accent,s.dock,3);
  rows.forEach(r=>console.log(r.join(' | ')));
}
