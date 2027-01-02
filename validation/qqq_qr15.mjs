import assert from 'node:assert/strict';
import {raw} from './qqq_qr09.mjs';
import {feats} from './qqq_qr12.mjs';
import {study} from './qqq_qr13.mjs';
import {daily} from './qqq_qr14.mjs';
import {run,ndx,clip,long,fill} from './qqq_qr04.mjs';
import {dates,stats,at,end,full,pct,orders,sim} from './qqq_basics.mjs';
const x=raw(24,240,'base',240),n=dates.length,a=at('2007-05-30'),b=at('2012');
let fast=ndx[0],slow=fast;
const indicators=ndx.map((p,i)=>{
 fast+=2/21*(p-fast);slow+=2/56*(p-slow);
 const {risk,f,m,drop,sd}=feats[i];
 const strength=sd?clip(.5+(p/fast+p/slow-2)/(6*sd)):.5;
 const regime=i>=20?.1+.9/(1+Math.exp(-4*(m-.03)/Math.max(.0001,risk))):1;
 return {strength,regime,speed:i>=20?f/Math.max(.0001,risk/2):0,drop};
});
function build(mode,down=5,up=1,band=.1){
 let level=1;
 const y=x.map((base,i)=>{
 const {strength,regime,speed,drop}=indicators[i];
 let u=base,h=u<level?down:up;
 if(mode==='B'&&u<level)h=down/(1+Math.max(0,-speed));
 if(mode==='C'&&drop>=3) {u=Math.min(base,clip(1.5-drop/3));if(u<level)h=0;}
 if(mode==='D'&&u>level)h=down/(1+(down/up-1)*clip(speed));
 if(mode==='E'&&base>0&&base<1){u=.75*base+.25*strength;h=u<level?down:up;}
 if(mode==='blend'&&u<level)h=up+(down-up)*regime;
 if(mode==='F'&&base>0&&base<1){
 u=base*regime;h=u<level?up+(down-up)*regime:down-(down-up)*regime;
 }
 level=h?u+(level-u)*Math.pow(.5,1/h):u;
 if(Math.abs(level-u)<.005)level=u;
 return level;
 });
 const q=daily(y,band);
 return study(20,.05,.02,q).C40;
}
function sub(w,i,lag=0){return stats(run(w,i,lag).z,i);}
export {build,x,indicators};
if(import.meta.main){
const h=run(full).z;
const starts=dates.flatMap((d,i)=>i&&dates[i-1].slice(0,7)!==d.slice(0,7)?[i]:[]);
const list={hold:full,Q01:daily(x),C40:build('A',0,0)};
for(const sell of [1,3,5,7,10,15])for(const buy of [0,1,2,3,5]){
 const w=build('A',sell,buy),{z,count}=run(w);
 console.log('grid',sell,buy,...stats(z),...sub(w,a),...sub(w,b),count);
 if([1,5,7,10].includes(sell)&&buy===1)list['A'+sell]=w;
}
for(const mode of 'BCDEF')list[mode]=build(mode);
list.A7_15=build('A',7,1,.15);
list.blend=build('blend',7,1);
if(!long)assert.deepEqual(stats(run(list.A5).z),[13.83,-36.46]);
for(const [key,w] of Object.entries(list)){
 assert(w.length===n&&w.every(t=>t>=0&&t<=1));
 const {z,count,rev,large,turn}=run(w);
 const worst=[60,120].map(d=>pct(Math.min(...starts.slice(d).map((j,i)=>(z[j]/z[starts[i]])**(12/d)-(h[j]/h[starts[i]])**(12/d)))));
 console.log('case',key,...stats(z),...sub(w,a),...sub(w,b),count,rev,large,turn,...sub(w,0,2),...sub(w,a,2),...stats(run(w,0,0,2).z),...worst);
 if(long)continue;
 const t=orders(w,a);let seed=37;
 const trials=Array.from({length:100},()=>{
  const due=Array(n).fill(-1);
  t.forEach((o,i)=>{const j=i+Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32));if(o&&j<n)due[j]=i;});
  let last=-1;
  return stats(sim(due.map(i=>i>last?t[last=i]:null),1,0,fill).z,a);
 });
 console.log('random',key,...[0,1].map(i=>trials.map(x=>x[i]).sort((a,b)=>a-b)[50]),'annual',...[2008,2009,2019,2020,2022,2023,2025].map(y=>pct(z[end(String(y+1))]/z[end(String(y))]-1)));
}

for(const key of ['A5','A7','A7_15','A10','blend','F']){
 const z=run(list[key]).z;
 let peak=0,i0=0,i1=0;
 for(let i=1;i<n;i++){
 if(z[i]>z[peak])peak=i;
 if(z[i]/z[peak]<z[i1]/z[i0]){i0=peak;i1=i;}
 }
 const ex=pct((z.at(-1)*z[end('2000')]/z[end('2003')])**(31557600000/(Date.parse(dates.at(-1))-Date.parse(dates[0])-Date.parse(dates[end('2003')])+Date.parse(dates[end('2000')])))-1);
 console.log('peak',key,dates[i0],dates[i1],ex);
}
for(const mode of ['A','blend'])for(const band of [.05,.10,.15,.20]){
 const w=build(mode,7,1,band),{z,count,rev}=run(w);
 console.log('band',mode,band,...stats(z),...sub(w,a),count,rev);
}
}
