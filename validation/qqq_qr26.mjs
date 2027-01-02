import assert from 'node:assert/strict';
import {D,q} from './qqq_qr20.mjs';
import {ndx,long,clip} from './qqq_qr04.mjs';
import {dates,at,end,orders,sim,stats,closes,pct} from './qqq_basics.mjs';
const n=dates.length,a=at('2007-05-30'),b=at('2012');
let ema=ndx[0];
const fast=ndx.map(p=>ema+=2/21*(p-ema));
export function caps(span,mode){
 const gap=ndx.map((p,i)=>i<span-1?0:p*span/ndx.slice(i-span+1,i+1).reduce((s,v)=>s+v,0)-1);
 const rank=gap.map((g,i)=>i<span+756?null:100*gap.slice(i-756,i).filter(v=>v<=g).length/756);
 let cap=1,weak=0,back=0;
 return ndx.map((p,i)=>{
 if(rank[i-62]==null)return 1;
 const peak=Math.max(...rank.slice(i-62,i+1)),loss=peak-rank[i];
 weak=peak>=65&&loss>=25&&p<fast[i]&&p<ndx[i-20]?weak+1:0;
 back=p>fast[i]?back+1:0;
 if(cap===1&&weak>=(mode.includes('quick')&&p/ndx[i-5]-1<=-.06?2:6))
 cap=mode==='fixed'?.6:1-.4*clip(loss/50);
 if(back>=(mode.includes('early')?1:2))cap=1;
 return cap;
 }).slice(-n);
}
if(import.meta.main){
const cases={D,noC:q};
for(const span of [120,200])for(const mode of ['fixed','scaled','scaledquick','scaledearly','scaledquickearly']){
 const c=caps(span,mode);
 for(const [key,w] of Object.entries({add:D,replace:q})){
 cases[key+span+mode]=w.map((v,i)=>Math.min(v,c[i]));
 }
 console.log('overlap',span,mode,c.filter(x=>x<1).length,c.filter((x,i)=>x<1&&q[i]!==D[i]).length,c.filter((x,i)=>x<D[i]).length);
}
const ref=sim(orders(D)).z;
console.log('name full dd count rev close BIL dd T3 dd 2012 dd crisisDD:2000-02 2007-09 2020 2022');
for(const [key,w] of Object.entries(cases)){
 assert(w.every(v=>v>=0&&v<=1));
 const t=orders(w),{z,count,rev}=sim(t);
 const sub=(i,l=0)=>stats(sim(orders(w,i),1,l).z,i);
 if(!long&&key==='add120fixed')assert.deepEqual(stats(z),[14.37,-33.1]);
 const windows=[[2000,2002],[2007,2009],[2020,2020],[2022,2022]];
 const dd=windows.map(([y,e])=>stats(z,end(String(y)),end(String(e+1)))[1]);
 console.log(key,...stats(z),count,rev,...long?[]:[stats(sim(t,1,0,closes).z)[0],...sub(a),...sub(a,2),...sub(b),...dd]);
 if(!long&&['add120fixed','add200scaled','add200scaledearly','replace200scaled'].includes(key)){
 let other=0,crisis=0;
 for(let y=1999;y<=2026;y++){
 const i=Math.max(0,end(String(y))),j=end(String(y+1));
 const r=Math.log(z[j]/z[i])-Math.log(ref[j]/ref[i]);
 if(windows.some(([l,h])=>y>=l&&y<=h))crisis+=r;else other+=r;
 }
 console.log('log',key,pct(crisis),pct(other));
 }
}
}
