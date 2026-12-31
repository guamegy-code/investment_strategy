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
const open=opens.map(o=>o['^KS11']);
let sale;
const entries=E.map((x,i)=>{
 if(x<E[i-1])sale=i+1;
 if(!(x>E[i-1])||!sale)return null;
 const s=sale;sale=null;
 if(crisis[i])return null;
 const q=rows[i].market.KOSPI;
 return {gap:100*Math.log(prices[i]/open[s]),trend:q.roc20,fast:q.roc5,calm:risk[i]<risk[i-5],s,i};
}).filter(Boolean);
for(const actual of [false,true])for(const up of [false,true]){
 const group=entries.filter(({s,i,gap})=>((actual?open[i+1]-open[s]:gap)>0)===up);
 console.log(actual,up,group.length,...[5,20].map(n=>{
  const r=group.filter(({i})=>i+1+n<E.length).map(({i})=>100*(open[i+n+1]/open[i+1]-1)).sort((a,b)=>a-b);
  return [r.length,r.filter(x=>x>0).length,r.reduce((a,b)=>a+b,0)/r.length,r[Math.floor(r.length/2)]];
 }));
}
function test(filter,days,size){
 const t=E.slice();
 for(const e of entries){
  const {i}=e;
  if(!filter(e))continue;
  const x=E[i]-size(e)*(E[i]-E[i-1]);
  for(let j=i;j<i+days&&E[j]===E[i]&&!crisis[j];j++)t[j]=x;
 }
 return t;
}
show('E',E);
const filters={high:e=>e.gap>0,low:e=>e.gap<=0,weak:e=>e.trend<0,slow:e=>e.fast<0,hot:e=>e.fast>0&&e.gap>0,fall:e=>e.gap<=0&&e.trend<0};
for(const [k,f] of Object.entries(filters))for(const d of [2,5])show(k+d,test(f,d,()=>1));
const analog=d=>test(()=>true,d,e=>.5*(1-Math.tanh((e.fast*2+e.trend)/risk[e.i])));
show('analog',analog(5));
// One early entry per reduction. Reset when E changes or crisis begins.
function early(type,cap,days=20,depth=0){
 let s,held;
 return E.map((x,i)=>{
  if(!i||x!==E[i-1]||crisis[i]){
   s=x<E[i-1]&&!crisis[i]?i+1:null;
   return held=x;
  }
  if(!s||i-s>=days)return held;
  const q=rows[i].market.KOSPI, gap=100*Math.log(prices[i]/open[s]);
  if(!(q.roc5>0&&prices[i]>prices[i-1]))return held;
  if(type==='calm'&&!(risk[i]<risk[i-5]))return held;
  if(type==='recover'&&gap<0||type==='cheap'&&gap>=-depth*risk[i])return held;
  s=null;
  return held=x+(1-x)*cap*Math.tanh(2*q.roc5/risk[i]);
 });
}
for(const type of ['calm','recover','cheap'])for(const cap of [.5,1])show(type+cap,early(type,cap));
for(const sign of [-1,1]){
 const t=E.slice();
 for(const {i,fast} of entries)for(let j=i;E[j]===E[i]&&!crisis[j];j++)t[j]+= (1-E[i])*(.5+.5*Math.tanh(sign*2*fast/risk[i]));
 show('boost'+sign,t);
}
for(const d of [5,10,20])for(const depth of [0,.5,1,1.5,2])show(d+'/'+depth,early('cheap',.5,d,depth));
console.log('partial',entries.filter(e=>E[e.i]<1).length);
const J=early('cheap',.5,20,1);
console.log('J',dates.filter((_,i)=>E[i]===E[i-1]&&J[i]!==J[i-1]&&J[i]!==E[i]));
assert.equal(entries.length,77);
assert.ok(J.every((x,i)=>x>=0&&x<=1&&(!crisis[i]||x===E[i])));
let seed=313;
const scores=[[],[],[]];
for(let k=0;k<200;k++){
 const lag=E.map(()=>Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32)));
 for(const [j,t] of [E,J,early('cheap',.5,5)].entries())scores[j].push(stats(simulate(delay(t,lag))));
}
for(const r of scores)console.log('random',...[0,1].map(k=>r.map(v=>v[k]).sort((a,b)=>a-b)[100]));
