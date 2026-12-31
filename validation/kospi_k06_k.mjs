import {model,delay} from './kospi_k06_dynamic.mjs';
import {dates,prices,rows,simulate,stats,b,Portfolio,opens} from './kospi_relative.mjs';
import {activity,crisis,pre26} from './kospi_whipsaw.mjs';
import assert from 'node:assert/strict';
const E=model(0,20,3,.1,true);
const risk=prices.map((_,i)=>{
 let sum=0;
 for(let j=Math.max(1,i-19);j<=i;j++)sum+=Math.log(prices[j]/prices[j-1])**2;
 return Math.max(.01,100*Math.sqrt(sum));
});
function turnover(t){
 const p=new Portfolio(.00015,.0002);
 let total=0;
 for(let i=0;i<t.length;i++){
  if(i&&t[i-1]!==t[i-2])total+=Math.abs(t[i-1]-p.weights(opens[i])['^KS11']);
  p.update(opens[i],dates[i]);
  if(t[i]!==t[i-1])p.start({'^KS11':t[i],KRW_CASH:1-t[i]},1,dates[i]);
 }
 return total.toFixed(2);
}
function show(label,t){
 const m=activity(t),v=simulate(t);
 console.log(label,...stats(v),m.changes,m.reverse,m.large,m.buyback,turnover(t),...stats(v,b,pre26),...stats(v,b),...stats(simulate(t.map((_,i)=>t[i-2]??0))),...stats(simulate(t,2)));
}
console.log('case CAGR DD count reverse large buyback turnover 20-25/DD since20/DD T3/DD double/DD');
const v=simulate(E);
function dips(z){
 let p=0,t=0,out=[];
 for(let i=1;i<=z.length;i++){
  if(i===z.length||z[i]>=z[p]){
   if(z[t]/z[p]<.9)out.push([p,t,i,100*(z[t]/z[p]-1)]);
   p=t=i;
  }else if(z[i]<z[t])t=i;
 }
 return out.sort((a,b)=>a[3]-b[3]);
}
for(const [p,t,r,d] of dips(v).slice(0,7)){
 console.log(dates[p],dates[t],dates[r],d.toFixed(2));
 for(let i=p;i<=t;i++)if(i===p||i===t||E[i]!==E[i-1]||v[i]/v[i-1]<.95)console.log(dates[i],(v[i]/v[p]).toFixed(3),E[i].toFixed(2),crisis[i],risk[i].toFixed(1),rows[i].market.KOSPI.roc5.toFixed(1));
}
function cap(limit,dd=0,kind='entry'){
 let target;
 return E.map((x,i)=>{
  const q=rows[i].market.KOSPI;
  if(!i||x!==E[i-1]||crisis[i]!==crisis[i-1]){
   const active=kind==='dip'?crisis[i]:!crisis[i]&&x===1;
   return target=active&&q.drawdown120<=-dd?x*Math.min(1,limit/risk[i]):x;
  }
  if(kind==='shock'&&x===1&&q.roc5<=-5&&risk[i]>limit)target=Math.min(target,limit/risk[i]);
  if(kind==='stop'&&crisis[i]&&q.roc5<-10)target=Math.min(target,x/2);
  return target;
 });
}
show('E',E);
for(const d of [0,.1,.2,.3])for(const l of [6,8,10,12])show([d,l].join('/'),cap(l,d));
for(const k of ['dip','shock','stop'])show(k,cap(8,k==='dip'?0:1,k));
const cut=y=>dates.findIndex(d=>d>=String(y))-1;
function detail(t){
 const z=simulate(t);
 console.log('since04',stats(z,cut(2004)), 'since10',stats(z,cut(2010)),dates.filter((d,i)=>E[i]!==t[i]&&E[i-1]===t[i-1]).join(','));
}
detail(E);
for(const d of [.18,.2,.22,.25,.28,.3,.32,.35]){
 const t=cap(8,d);show(d,t);detail(t);
}
function restore(t,days){
 let start;
 return t.map((x,i)=>{
 if(!i||E[i]!==E[i-1])start=i;
 return i-start>=days?E[i]:x;
 });
}
for(const d of [5,10,20,40,60])show('restore'+d,restore(cap(8,.2),d));
function smooth(level){
 let held;
 return E.map((x,i)=>{
  if(!i||E[i-1]!==x||crisis[i]!==crisis[i-1]){
   const depth=Math.max(0,-rows[i].market.KOSPI.drawdown120);
   held=x===1&&!crisis[i]?Math.min(1,level/Math.max(.01,risk[i]*depth)):x;
  }
  return held;
 });
}
for(const l of [1,1.25,1.5,1.75,2,2.5,3]){show('smooth'+l,smooth(l));detail(smooth(l));}
const pool=[E,cap(8,.2),cap(10,.2),cap(8,.3),smooth(2.5)];
let seed=313;
const samples=pool.map(()=>[]);
for(let i=0;i<200;i++){
 const lag=dates.map(()=>Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32)));
 pool.forEach((t,j)=>samples[j].push(stats(simulate(delay(t,lag)))));
}
for(const [j,t] of pool.entries()){
 assert.ok(t.every((x,i)=>x>=0&&x<=E[i]&&(!crisis[i]||x===E[i])));
 const z=simulate(t);
 console.log('random',j,...[0,1].map(k=>samples[j].map(r=>r[k]).sort((a,b)=>a-b)[100]),stats(z,0,pre26),stats(z,cut(1998),cut(1999)),stats(z,cut(2008),cut(2009)),dates[dips(z)[0][1]]);
}
