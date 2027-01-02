import assert from 'node:assert/strict';
import {raw,targets} from './qqq_qr09.mjs';
import {ndx,ds,run,long,clip,fill} from './qqq_qr04.mjs';
import {dates,stats,at,end,pct,full,orders,sim} from './qqq_basics.mjs';

const x=raw(24,240,'base',240),n=dates.length;
function features(p){
 const r=p.map((v,i)=>i?Math.log(v/p[i-1]):0);
 let last=-Infinity;
 return p.map((v,i)=>{
  const vol=Math.sqrt(r.slice(Math.max(0,i-239),i+1).reduce((s,a)=>s+a*a,0)/240);
  const drop=i<240?0:-Math.log(v/p[i-10])/(vol*Math.sqrt(10));
  if(drop>=3)last=i;
  const z=r.slice(Math.max(0,i-19),i+1),mean=z.reduce((s,a)=>s+a,0)/20;
  const sd=Math.sqrt(z.reduce((s,a)=>s+(a-mean)**2,0)/19);
  return {drop,sd,risk:Math.sqrt(z.reduce((s,a)=>s+a*a,0)),recent:i-last<=20,f:v/p[i-5]-1,m:v/p[i-20]-1};
 });
}
const feats=features(ndx);
function model(offset=0,wait=2,limit=.02,size=.30){
 const q=targets(x,offset),out={Q01:q,A:[],B:[],C:[],D:[],M1:[],M4:[],N3:[],Scale:[],N1:[],N2:[],Confirm:[],One:[],Split:[],Dip:[]};
 let block=-1,peak=0,until=-1,dip=0,partial=1,split=-1;
 let factor=1,n1=1,n2=1,confirmed=false,one=false;
 const fade={M1:-Infinity,M4:-Infinity};
 for(let i=0;i<n;i++){
  const j=ds.length-n+i,{drop,sd,recent,f,m}=feats[j],b=q[i];
  const panic=drop>=3,cap=panic?clip(1.5-drop/3):1;
  if(i>block&&panic&&b>cap){block=i+5;partial=cap;}
  if(i>block)partial=1;
  out.A.push(Math.min(b,partial));
  if(!recent)peak=0;
  peak=Math.max(peak,drop);
  const recover=peak>=3?clip(1-Math.max(0,drop)/peak):0;
  const last=out.B.at(-1)??1;
  const floor=.6*recover;
  const buy=recent&&f>0?Math.max(b,floor):b;
  out.B.push(Math.abs(buy-last)>=.1||buy===b?buy:last);
  if(i>until&&panic){until=i+4;dip=.4+.2*clip((drop-3)/2);}
  out.C.push(i<=until?dip:b);
  out.D.push(panic?Math.min(b,.7):b);
  if(b!==q[i-1]){
   split=-1;
   if(i&&b>q[i-1]&&sd<.015)split=i;
  }
  out.Split.push(i-split<2&&split>=0&&sd<.015?(q[split-1]+q[split])/2:b);
  if(sd>=.015)split=-1;
  out.Dip.push(i<=until?Math.max(b,dip):b);
  for(const k of ['M1','M4']){
   if(b!==1||q[i-1]!==1||panic||feats[j-1]?.drop>=3)fade[k]=-Infinity;
   else{
    if(f>=.02||i-fade[k]>=10)fade[k]=-Infinity;
    const high=feats.slice(Math.max(0,j-10),j+1).some(a=>a.m>=.05);
    if(!Number.isFinite(fade[k])&&high&&m<(k==='M1'?.01:limit)&&f<0)fade[k]=i;
   }
   out[k].push(Number.isFinite(fade[k])?.7:b);
  }
  if(fade.M1===i){
   const intensity=-f/feats[j].risk;
   factor=1-.3*Math.tanh(intensity);
   n1=intensity>=.25?.7:1;
  }
  if(fade.M4===i){
   n2=-f>=.25*feats[j].risk?.7:1;
   confirmed=false,one=false;
  }
  if(i===fade.M4+1)one=ndx[j]<=ndx[j-1];
  out.One.push(Number.isFinite(fade.M4)&&one?.7:b);
  if(i===fade.M4+wait)confirmed=ndx[j]<=ndx[j-wait];
  out.Scale.push(Number.isFinite(fade.M1)?factor:b);
  out.N1.push(Number.isFinite(fade.M1)?n1:b);
  out.N2.push(Number.isFinite(fade.M4)?n2:b);
  out.Confirm.push(Number.isFinite(fade.M4)&&confirmed?1-size:b);
  out.N3.push(i>fade.M1?out.M1[i]:b);
 }
 return out;
}
export {model,feats};
if(import.meta.main){
const base=model();
assert.deepEqual(base.Q01,targets(x));
const a=at('2007-05-30'),b=at('2012');
const hist={};
for(const [key,w] of Object.entries({hold:full,...base})){
 assert(w.every(u=>u>=0&&u<=1));
 const {z,count,rev,large,turn}=run(w);hist[key]=z;
 const sub=i=>stats(run(w,i).z,i);
 console.log(key,...stats(z),...sub(a),...sub(b),count,rev,large,turn,...stats(run(w,0,2).z),...stats(run(w,0,0,2).z));
}
if(!long){
 const events=[['2000-03-27','2002-10-09'],['2007-10-31','2008-11-20'],['2018-08-29','2018-12-24'],['2020-02-19','2020-03-16'],['2021-12-27','2022-11-03'],['2025-02-19','2025-04-08']].map(([u,v])=>[at(u),at(v)]);
 const keys=Object.keys(base);
 const results=Object.fromEntries(keys.map(k=>[k,[]]));
 const ratio=(z,i,j)=>z[j]/z[i]-1;
 for(let d=-10;d<=10;d++){
  const variants=model(d),ref=run(variants.Q01).z;
  for(const k of keys){
   const z=run(variants[k]).z;
   if(!d)assert.deepEqual(z,hist[k]);
   results[k].push({cagr:stats(z)[0],events:events.map(([i,j])=>[j,j+63].map(t=>pct(ratio(z,i,t)-ratio(ref,i,t))))});
  }
 }
 for(const k of keys){
  const arr=results[k],vals=arr.map(x=>x.cagr).sort((a,b)=>a-b);
  const med=x=>x.sort((a,b)=>a-b)[10];
  console.log('phaseWins',k,arr.filter((v,i)=>v.cagr>results.Q01[i].cagr).length);
  console.log('phase',k,vals[0],vals[10],vals[20],...events.map((_,i)=>[0,1].map(j=>med(arr.map(x=>x.events[i][j]))).join('/')));
  console.log('actual',k,...arr[10].events.map(x=>x.join('/')));
  let seed=37;
  const t=orders(base[k],a);
  const trials=Array.from({length:100},()=>{
   const due=Array(n).fill(-1);
   t.forEach((o,i)=>{const j=i+Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32));if(o&&j<n)due[j]=i;});
   let last=-1;
   return stats(sim(due.map(i=>i>last?t[last=i]:null),1,0,fill).z,a);
  });
  console.log('random07',k,...[0,1].map(i=>trials.map(x=>x[i]).sort((a,b)=>a-b)[50]));
 }
}


for(const [wait,limit,size] of [[1,.02,.3],[2,.02,.3],[3,.02,.3],[2,.01,.3],[2,.03,.3],[2,.02,.2],[2,.02,.4]]){
 const w=model(0,wait,limit,size).Confirm;
 const {z,count,rev}=run(w);
 console.log('sensitivity',wait,limit,size,...stats(z),...stats(run(w,a).z,a),count,rev,...stats(run(w,0,2).z));
}
if(!long){
 for(const k of ['Q01','M4','N3','Confirm','One']){
 const w=base[k],z=hist[k];
 const m=dates.flatMap((d,i)=>i&&d.slice(0,7)!==dates[i-1].slice(0,7)?[i]:[]);
 const worst=[60,120].map(n=>pct(Math.min(...m.slice(n).map((b,i)=>(z[b]/z[m[i]])**(12/n)-(hist.hold[b]/hist.hold[m[i]])**(12/n)))));
 const ex= pct((z.at(-1)*z[end('2000')]/z[end('2003')])**(31557600000/(Date.parse(dates.at(-1))-Date.parse(dates[0])-Date.parse(dates[end('2003')])+Date.parse(dates[end('2000')])))-1);
 console.log('robust',k,...worst,ex,...[0,1,2].map(l=>stats(run(w,a,l).z,a).join('/')));
 }
}
}
