import {sets,parseYaml,evaluate,run,input} from './qqq_qr28.mjs';
import {ndx,long} from './qqq_qr04.mjs';
import {dates,at,stats,orders,sim} from './qqq_basics.mjs';
import {compileSeries,preparePriceIndicators} from '../data-proxy/src/price-indicators.js';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const cfg=parseYaml(readFileSync(new URL('qqq_qr30.yaml',import.meta.url),'utf8').replace(/^\uFEFF/,''));
const {AN,CN}=sets,cut=ndx.length-dates.length,start=at('2007-05-30');
const cache=new Map();
function make(key,scale,short=5,baseline=60){
 const parameters={...cfg.parameters,short,baseline,scale};
 const id=short+'/'+baseline;
 if(!cache.has(id)){
  const def={...cfg,parameters};
  const {compiled}=compileSeries(def);
  const rows=preparePriceIndicators(input,['^NDX'],{NDX:new Set(['close'])},'',{},def).data['^NDX'];
  cache.set(id,AN.map((an,i)=>{
   if(an===CN[i]||(i&&AN[i-1]!==CN[i-1]))return null;
   const r=rows[i+cut],ctx={market:{NDX:{...r,close:r.Close}},variables:{},parameters};
   for(const [k,e] of Object.entries(compiled.variables)){
    const v=evaluate(e,ctx);
    ctx.variables[k]=Number.isFinite(v)?v:0;
   }
   return ctx.variables;
  }));
 }
 let mix=0,previous=1;
 const signals=cache.get(id);
 return AN.map((an,i)=>{
  const variables=signals[i];
  if(variables){
   const ctx={market:{},parameters,variables};
   variables.intensity=evaluate(cfg.variables.intensity,ctx);
   mix=evaluate(cfg.mix[key],ctx);
  }
  const target=an+mix*(CN[i]-an);
  if(target===1||target===0||Math.abs(target-previous)>=parameters.band)previous=target;
  return previous;
 });
}
const q=make('V',.02),p=make('P',.025),v=make('V',.03);
if(!long)assert.deepEqual(stats(run(q).z),[15.04,-33.15]);
const offset=(w,l)=>run(w,start,l).z;
const refs=[0,1,2].map(l=>offset(q,l));
const gain=(z,b)=>100*Math.log(z.at(-1)/b.at(-1));
const delta=w=>refs.map((b,l)=>gain(offset(w,l),b));
const fmt=r=>r.map(x=>+x.toFixed(3));
for(const [key,w] of Object.entries({Q02:q,P:p,V:v})){
 const {z,count,rev}=run(w);
 if(long){console.log(key,'index',...stats(z),'early',...stats(z,0,at('1999-03-10')-1));continue;}
 console.log(key,...stats(z),count,rev,'double',...stats(sim(orders(w),2).z),'BIL',...[0,1,2].flatMap(l=>stats(offset(w,l),start)),fmt(delta(w)));
 if(key==='Q02')continue;
 // Reset a complete divergent target interval, then regenerate orders including re-entry.
 const base=run(q).z,events=[];
 for(let i=0;i<w.length;){
  if(q[i]===w[i]){i++;continue;}
  const s=i;
  while(i<w.length&&q[i]!==w[i])i++;
  const omit=w.slice();omit.splice(s,i-s,...q.slice(s,i));
  events.push({date:dates[s],impact:gain(z,run(omit).z),left:gain(run(omit).z,base),late:gain(offset(w,2),offset(omit,2))});
 }
 events.sort((a,b)=>b.impact-a.impact);
 console.log('events',events.length,events.filter(e=>e.impact>1e-7).length,'full',gain(z,base),'top/worst',...[events[0],events.at(-1)].map(e=>[e.date,...fmt([e.impact,e.left,e.late])]));
 const calm=w.map((x,i)=>/^(200[012789]|202[02])/.test(dates[i])?q[i]:x);
 console.log('outside crises',gain(run(calm).z,base),fmt(delta(calm)));
}
if(!long){
 const grid=[];
 for(const s of [3,5,7])for(const b of [40,60,80])for(const r of [.0225,.025,.0275]){
  const w=make('P',r,s,b),z=run(w).z;
  grid.push([s,b,r,...stats(z),...delta(w)]);
 }
 for(const col of [3,4,5,6,7]){
  const a=grid.map(x=>x[col]).sort((x,y)=>x-y);
  console.log(col,fmt([a[0],a[13],a[26]]),a.filter(x=>x>1e-7).length);
 }
 console.log('joint',grid.filter(x=>x.slice(5).every(v=>v>1e-7)).length);
 for(const s of [3,5,7])console.log('short',s,grid.filter(x=>x[0]===s&&x[5]>0).length);
}
if(!long){
 for(const w of [make('P',.025,3),make('P',.025,7),q]){
  const events=[];
  for(let i=start;i<p.length;){
   if(p[i]===w[i]){i++;continue;}
   const s=i;
   while(i<p.length&&p[i]!==w[i])i++;
   const omit=p.slice();omit.splice(s,i-s,...w.slice(s,i));
   events.push([dates[s],...fmt([0,1,2].map(l=>gain(offset(p,l),offset(omit,l))))]);
  }
  console.log('P minus alternative',fmt([0,1,2].map(l=>gain(offset(p,l),offset(w,l)))),events);
 }
}
if(!long){
 const exclude=new Set(['2018-11-16','2024-08-01','2025-04-02']);
 const filtered=p.slice();
 for(let i=start;i<p.length;){
  if(p[i]===q[i]){i++;continue;}
  const s=i;
  while(i<p.length&&p[i]!==q[i])i++;
  if(exclude.has(dates[s]))filtered.splice(s,i-s,...q.slice(s,i));
 }
 console.log('P excluding three',fmt(delta(filtered)));
}
