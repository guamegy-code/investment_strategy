import assert from 'node:assert/strict';
import {build,x,indicators} from './qqq_qr15.mjs';
import {daily} from './qqq_qr14.mjs';
import {study} from './qqq_qr13.mjs';
import {ndx,run,long,fill,clip} from './qqq_qr04.mjs';
import {dates,stats,at,end,full,pct,orders,sim} from './qqq_basics.mjs';
const n=dates.length,a=at('2007-05-30'),b=at('2012');
const ref=build('A',7,1,.15);
if(import.meta.main&&!long){
 const {z,trades,rev}=run(ref),t=orders(ref);
 const events=[];
 for(let i=1;i<trades.length;i++){
 const u=trades[i-1],v=trades[i];
 if(v.i-u.i>5||u.diff*v.diff>=0)continue;
 const skip=t.slice();skip[u.i]=null;
 const alt=sim(skip).z;
 const delta=100*(z[v.i]-alt[v.i])/z[u.i-1];
 events.push(delta);
 console.log('flip',dates[u.i],dates[v.i],pct(u.diff),pct(v.diff),delta.toFixed(3));
 }
 assert.equal(events.length,rev);
 console.log('summary',rev,events.filter(x=>x>0).length,events.reduce((s,x)=>s+x,0)/rev,events.sort((a,b)=>a-b)[9]);
}
const age=[];
for(let i=0;i<x.length;i++)age.push(x[i]===1?0:(age[i-1]??0)+1);
function candidate(mode,down=7,up=1,sell=.15,buy=.15,delay=24){
 let level=1,prev=1;
 const q=x.map((base,i)=>{
 const {speed,regime}=indicators[i];
 let u=base,h=u<level?down:up;
 if(mode==='C'&&i>=5&&u<level&&speed>indicators[i-5].speed)h*=1+clip(speed-indicators[i-5].speed);
 if(mode==='D'&&u>level&&speed>=1)h=0;
 if(mode==='E'&&age[i]>=delay&&u>0&&u<1){
 u*=regime;h=u<level?1+(down-1)*regime:up;
 }
 level=h?u+(level-u)*Math.pow(.5,1/h):u;
 if(Math.abs(level-u)<.005)level=u;
 if(Math.abs(level-prev)>=(level<prev?sell:buy)||level===1||level===0)prev=level;
 return prev;
 }).slice(-n);
 const w=study(20,.05,.02,q).C40;
 if(!['Half','Strength','Trend'].includes(mode))return w;
 let size=1;
 return w.map((v,i)=>{
 if(q[i]!==1||v===1){size=1;return v;}
 if(w[i-1]===1||q[i-1]!==1){
 const {speed,strength}=indicators[i+ndx.length-n];
 size=mode==='Half'?.5:mode==='Strength'?clip(-speed):1-strength;
 }
 return 1-size*(1-v);
 });
}
export {candidate,age};
if(import.meta.main){
assert.deepEqual(candidate('base'),ref);
const variants={hold:full,Q01:daily(x),ref,B1:candidate('B',7,1,.2,.1),B2:candidate('B',7,1,.1,.2)};
variants.EB=candidate('E',7,1,.2,.1);
for(const mode of ['C','D','E','Half','Strength','Trend'])variants[mode]=candidate(mode);
const starts=dates.flatMap((d,i)=>i&&dates[i-1].slice(0,7)!==d.slice(0,7)?[i]:[]);
const h=run(full).z;
for(const [key,w] of Object.entries(variants)){
 assert(w.every(t=>t>=0&&t<=1));
 const {z,count,rev,large,turn}=run(w);
 const sub=(s,l=0)=>stats(run(w,s,l).z,s);
 const worst=[60,120].map(d=>pct(Math.min(...starts.slice(d).map((j,i)=>(z[j]/z[starts[i]])**(12/d)-(h[j]/h[starts[i]])**(12/d)))));
 console.log('case',key,...stats(z),...sub(a),...sub(b),count,rev,large,turn,...sub(0,2),...sub(a,2),...stats(run(w,0,0,2).z),...worst);
 if(long)continue;
 const t=orders(w,a);let seed=37;
 const trials=Array.from({length:100},()=>{
 const due=Array(n).fill(-1);
 t.forEach((o,i)=>{const j=i+Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32));if(o&&j<n)due[j]=i;});
 let last=-1;
 return stats(sim(due.map(i=>i>last?t[last=i]:null),1,0,fill).z,a);
 });
 console.log('stress',key,...[0,1].map(i=>trials.map(x=>x[i]).sort((a,b)=>a-b)[50]),...[2008,2011,2020,2022,2025].map(y=>pct(z[end(String(y+1))]/z[end(String(y))]-1)),...stats(z,0,end('2026')));
}
for(const down of [3,5,7,10,15])for(const band of [.05,.1,.15,.2,.25]){
 const w=candidate('base',down,1,band,band),{z,count}=run(w);
 console.log('grid',down,band,...stats(z),...stats(run(w,a).z,a),count);
}

for(const days of [12,18,24,30,36,48]){
 const w=candidate('E',7,1,.15,.15,days);
 console.log('start',days,...stats(run(w).z),...stats(run(w,a).z,a),...stats(run(w,b).z,b));
}
for(const key of ['hold','ref','B1','E','EB']){
 const z=run(variants[key],a).z;
 const without=(y)=>{
 const i=end(String(y)),j=end(String(y+1));
 return pct((z.at(-1)/z[a]*z[i]/z[j])**(31557600000/(Date.parse(dates.at(-1))-Date.parse(dates[a])-Date.parse(dates[j])+Date.parse(dates[i])))-1);
 };
 const t=at('2025-04-08');
 console.log('omit',key,without(2008),without(2022),'2025',pct(z[t]/z[at('2025-02-19')]-1),pct(z[t+63]/z[t]-1),pct(z[t+63]/z[at('2025-02-19')]-1));
}
}
