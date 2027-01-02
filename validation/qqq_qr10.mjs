import {raw,targets} from './qqq_qr09.mjs';
import {run,long} from './qqq_qr04.mjs';
import {dates,stats,at,end,full,pct,sim,orders} from './qqq_basics.mjs';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const x=raw(),fixed=targets(x),a=at('2007-05-30'),b=at('2012');
const smooth=x.map((v,i)=>i<4?v:x.slice(i-4,i+1).reduce((s,v)=>s+v,0)/5);
const cases={hold:full,base:fixed,A:targets(raw(24,240,'base',240)),B:targets(raw(20,250,'base',250)),D:targets(smooth)};
for(const m of [0,5,15,20,25,30])cases['C'+m]=targets(x,0,m/100);
const nav={};
for(const [key,w] of Object.entries(cases)){
 const {z,count,rev}=run(w);nav[key]=z;
 console.log(key,...stats(z),...stats(run(w,a).z,a),...stats(run(w,b).z,b),count,rev,...stats(run(w,0,2).z));
}
for(const [key,series] of [['base',x],['D',smooth]])console.log('shift',key,...[-5,-2,0,2,5].map(j=>stats(run(targets(series,j),a).z,a).join('/')));
const events=[['2000','2003'],['2008','2009'],['2020','2021'],['2022','2023']];
const span=(i,j)=>(Date.parse(dates[j])-Date.parse(dates[i]))/31557600000;
const keys=['hold','base','A','B','D'];
for(const omit of [...events.map(e=>[e]),events,[['2000','2004']]]){
 const blocks=omit.map(([u,v])=>[end(u),end(v)]);
 const years=span(0,dates.length-1)-blocks.reduce((s,[i,j])=>s+span(i,j),0);
 console.log('exclude',omit.flat().join('-'),...keys.map(key=>{
 const z=nav[key],growth=blocks.reduce((g,[i,j])=>g*z[i]/z[j],z.at(-1)/z[0]);
 return pct(growth**(1/years)-1);
 }));
}
const h=nav.hold;
let top=0,low=0;
for(let i=1;i<h.length;i++){
 if(h[i]<h[low])low=i;
 if(h[i]>=h[top]||i===h.length-1){
 if(h[low]/h[top]<=.8)console.log('episode',dates[top],dates[low],dates[i],...keys.slice(0,3).map(key=>{
 const z=nav[key];return [pct(z[low]/z[top]-1),pct(z[i]/z[low]-1),pct(z[i]/z[top]-1)].join('/');
 }));
 if(h[i]>=h[top])top=low=i;
 }
}
if(!long){
 const text=execFileSync(process.execPath,['validation/qqq_k06.mjs'],{encoding:'utf8',env:{...process.env,QR10_EXPORT:'1'},maxBuffer:8000000});
 const ref=JSON.parse(text.split('QR10DATA ')[1].trim());
 assert.deepEqual(ref.dates,dates.slice(b));
 const t=Array(b).fill(null).concat(ref.t);
 assert(sim(t).z.slice(b).every((v,i)=>Math.abs(v-ref.original[i])<1e-9));
 for(const [key,path] of [['35',t],...keys.map(k=>[k,orders(cases[k],b)])]){
 const {z,count,rev,large,turn}=sim(path);
 console.log('comparison',key,...stats(z,b),count,rev,large,turn,...stats(sim(path,2).z,b),...stats(sim(path,1,2).z,b),...stats(z,b,end('2020')),...stats(z,end('2020')),...stats(z,b,end('2026')));
 }
}
// A fresh 252-session high resets the event even below the old all-time high.
let peak=0,trough=0;
for(let i=1;i<h.length;i++){
 if(h[i]>=Math.max(...h.slice(Math.max(0,i-251),i))){
 if(h[trough]/h[peak]<=.8){
 const stop=Math.min(trough+63,h.length-1);
 console.log('local',dates[peak],dates[trough],trough-peak,...['hold','A'].map(key=>{
 const z=nav[key];return [pct(z[trough]/z[peak]-1),pct(z[stop]/z[trough]-1),pct(z[stop]/z[peak]-1)].join('/');
 }));
 }
 peak=trough=i;
 }else if(h[i]<h[trough])trough=i;
}
