import assert from 'node:assert/strict';
import {test08} from './qqq_qr08.mjs';
import {ndx as p,ds,clip,run,long,fill} from './qqq_qr04.mjs';
import {dates,stats,at,end,full,pct,orders,sim} from './qqq_basics.mjs';
const r=p.map((x,i)=>i?Math.log(x/p[i-1])**2:0);
const avg=(x,i,n)=>x.slice(i-n+1,i+1).reduce((a,b)=>a+b,0)/n;
const start=ds.length-dates.length;
function raw(short=24,slow=240,mode='base',v=300){
 let age=0;
 return p.map((x,i)=>{
 if(i<Math.max(v,slow))return 1;
 const vol=Math.sqrt(avg(r,i,v));
 const k=mode==='adaptive'?Math.min(1.2,Math.max(.8,vol/Math.sqrt(avg(r,i,24)))):1;
 const n=Math.round(short*k),l=Math.round(slow*k),ma=avg(p,i,n),scale=vol*Math.sqrt(n);
 const g=(ma/avg(p,i,l)-1)/scale;
 age=g<0?age+1:0;
 const speed=clip((avg(p,i-n,n)/ma-1)/scale);
 const extra=mode==='noSpeed'?0:mode==='noGate'?speed:speed*clip(-g);
 return clip(1+Math.min(0,g)*Math.min(2,(mode==='noAge'?1:age/n)+extra));
 });
}
function targets(x,offset=0,band=.1,spread=false){
 const legs=spread?[-5,0,5]:[0],held=legs.map(()=>1);
 let prev=1;
 return ds.map((d,i)=>{
 let review=false;
 legs.forEach((lag,b)=>{
 const j=i-offset-lag;
 if(j>=0&&j+1<ds.length&&ds[j].slice(0,7)!==ds[j+1].slice(0,7)){held[b]=x[i];review=true;}
 });
 const t=held.reduce((s,u)=>s+u,0)/held.length;
 if(review&&t!==prev&&(Math.abs(t-prev)>=band||t===0||t===1))prev=t;
 return prev;
 }).slice(start);
}
export {raw,targets};
if(import.meta.main){
const base=raw(),fixed=targets(base);
assert.deepEqual(fixed.slice(0,-1),test08(p,ds).A.slice(0,-1));
const ns=[18,21,24,27,30],ls=[180,210,240,270,300];
const grid=ns.flatMap(n=>ls.map(l=>{
 const x=raw(n,l),w=targets(x),z=run(w).z;
 return {n,l,x,w,z,all:stats(z),recent:stats(z,at('2012'))};
}));
const ensemble=ds.map((d,i)=>grid.reduce((s,u)=>s+u.x[i],0)/grid.length);
for(const n of ns) console.log('grid',n,...grid.filter(u=>u.n===n).map(u=>u.all.join('/')));
for(const key of ['all','recent']){
 const quant=i=>grid.map(u=>u[key][i]).sort((a,b)=>a-b);
 console.log(key,...[0,1].map(i=>[0,12,24].map(j=>quant(i)[j]).join('/')));
}
const cases={hold:full,base:fixed,B:targets(ensemble),C:targets(raw(24,240,'adaptive')),D:targets(base,0,.1,true),noBand:targets(base,0,0),v240:targets(raw(24,240,'base',240)),v360:targets(raw(24,240,'base',360))};
for(const mode of ['noSpeed','noGate','noAge'])cases[mode]=targets(raw(24,240,mode));
const a=at('2007-05-30'),b=at('2012');
console.log('name full 07 12 T3 trades rev large double');
for(const [name,w] of Object.entries(cases)){
 assert(w.every(t=>t>=0&&t<=1));
 const {z,count,rev,large}=run(w);
 console.log(name,...stats(z),...stats(run(w,a).z,a),...stats(run(w,b).z,b),...stats(run(w,0,2).z),count,rev,large,...stats(run(w,0,0,2).z));
}
for(const [name,x] of [['base',base],['B',ensemble],['D',base]]){
 console.log('offsets07',name,...[-5,-2,0,2,5].map(j=>stats(run(targets(x,j,.1,name==='D'),a).z,a).join('/')));
}
// Choose on the last close of each training window, trade at the next open.
const begin=end('2009'),walk=full.slice();
for(let y=2009;y<=2026;y+=3){
 const i=end(String(y)),j=end(String(y+3));
 const pick=grid.reduce((best,u)=>u.z[i]>best.z[i]?u:best);
 for(let h=i;h<j;h++)walk[h]=pick.w[h];
 console.log('fold',y,pick.n,pick.l,...[pick.w,fixed,cases.B,full].map(w=>pct(run(w,i).z[j]-1)));
}
walk[walk.length-1]=walk.at(-2);
for(const [key,w] of Object.entries({walk,fixed,B:cases.B,hold:full})){
 const {z,count}=run(w,begin);console.log('since09',key,...stats(z,begin),count);
}

for(const key of ['base','B','C','D','noSpeed']){
 const w=cases[key];
 if(long){console.log('early',key,...stats(run(w).z,0,end('1999')));continue;}
 const z=run(w).z,h=run(full).z;
 const m=dates.flatMap((d,i)=>i&&dates[i-1].slice(0,7)!==d.slice(0,7)?[i]:[]);
 const worst=[60,120].map(n=>pct(Math.min(...m.slice(n).map((b,i)=>(z[b]/z[m[i]])**(12/n)-(h[b]/h[m[i]])**(12/n)))));
 let seed=37;
 const t=orders(w,a);
 const trials=Array.from({length:100},()=>{
 const due=Array(dates.length).fill(-1);
 t.forEach((o,i)=>{const j=i+Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32));if(o&&j<t.length)due[j]=i;});
 let last=-1;
 return stats(sim(due.map(i=>i>last?t[last=i]:null),1,0,fill).z,a);
 });
 console.log('stress',key,...worst,...[0,1].map(k=>trials.map(x=>x[k]).sort((x,y)=>x-y)[50]));
}
}
