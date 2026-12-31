import {model,delay} from './kospi_k06_dynamic.mjs';
import {dates,prices,rows,simulate,stats,b,Portfolio,opens} from './kospi_relative.mjs';
import {activity,crisis,pre26} from './kospi_whipsaw.mjs';
import assert from 'node:assert/strict';
import {E,K,L,q,cut,risk,ratio,defend,turnover} from './kospi_k06_base.mjs';
function entry(base,edge,days=10){
 let start=-Infinity,weight;
 return base.map((x,i)=>{
  if(x!==base[i-1]||crisis[i]){
   start=x===1&&!crisis[i]&&q[i].roc20<0&&ratio[i]>edge?i:-Infinity;
   weight=Math.min(1,1/ratio[i]);
  }
  if(q[i].roc5>=2||risk[i]<=risk[start-5])start=-Infinity;
  return i-start<days?weight:x;
 });
}
function partial(base,edge){
 let trim=false;
 return base.map((x,i)=>{
  if(crisis[i]||x!==base[i-1]||x<.3||x===1||q[i].roc5>=0)trim=false;
  else if(q[i].roc5<=-edge)trim=true;
  return trim?x*.5:x;
 });
}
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
const analog=d=>test(()=>true,d,e=>.5*(1-Math.tanh((e.fast*2+e.trend)/risk[e.i])));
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
function restore(t,days){
 let start;
 return t.map((x,i)=>{
 if(!i||E[i]!==E[i-1])start=i;
 return i-start>=days?E[i]:x;
 });
}
function buffer(t,days,floor){
 let until=-1;
 return t.map((x,i)=>{
  if(x===0&&t[i-1]>0&&!crisis[i])until=i+days;
  if(x||crisis[i])until=-1;
  return i<until?Math.min(floor,t[until-days-1]):x;
 });
}
const M1=defend(L,'fade',1),M2=defend(L,'mix',2,10,.3,1.2);
const pool={B:model(),D:model(1),E,K,L,M1,M2,M3:defend(L,'mix',2,10,.3,1.3),Jsplit:analog(5),Kshock:cap(8,1,'shock'),Kstop:cap(8,1,'stop')};
function show(name,t){pool[name]=t;}
for(const d of [1,2,3,5])for(const f of [.15,.3])show('buffer'+d+'/'+f,buffer(E,d,f));
for(const d of [5,10,20,40,60])show('restore'+d,restore(cap(8,.2),d));
for(const type of ['calm','recover','cheap'])for(const limit of [.5,1])show(type+limit,early(type,limit));
for(const d of [5,10,20])for(const depth of [0,.5,1,1.5,2])show('J'+d+'/'+depth,early('cheap',.5,d,depth));
for(const edge of [5,7,10])show('partial'+edge,partial(M2,edge));
for(const [kind,params] of Object.entries({vol:[1.1,1.2,1.3],fade:[1,2,3],both:[1.1,1.2,1.3],slow:[.9,1,1.1],drop:[2,3,4]}))for(const k of params)show(kind+k,defend(L,kind,k));
for(const g of [1,1.1,1.2,1.3])for(const k of [0,1,2])show('mix'+g+'/'+k,defend(L,'mix',k,10,.3,g));
for(const e of [1,1.1,1.2,1.3])show('entry'+e,entry(L,e));
function report(name,t){
 assert.ok(t.every(x=>x>=0&&x<=1));
 const z=simulate(t),m=activity(t);
 console.log(name,...stats(z),...stats(z,cut),...stats(z,b,pre26),m.changes,m.reverse,m.large,m.buyback,m.directBack,turnover(t));
}
function run(days=5,strength=1,band=.3,hard=false,hurdle=0,fade=true){
 let start=-Infinity,held=0;
 return E.map((x,i)=>{
  const q=rows[i].market.KOSPI;
  if(x!==E[i-1])start=E[i-1]===1&&x>0&&x<=.5&&(!hard||q.roc20>=3)?i:-Infinity;
  if(crisis[i]||q.drawdown120<=-.1||q.roc20<=-3)start=-Infinity;
  if(i-start>=days)return held=x;
  if(hard)return held=1;
  const momentum=Math.max(0,q.roc20-hurdle*risk[i]+Math.min(0,q.roc5)*2);
  const fraction=Math.tanh(strength*momentum/risk[i])*(fade?1-(i-start)/days:1);
  const target=x+(1-x)*fraction;
  if(!fraction||held-target>=band)held=target;
  return held;
 });
}
const H=run(5,1,.3,true);
const make=(buy,sell,power)=>model(0,20,3,.1,true,(delta,risk)=>
 Math.max(.1,Math.min(.5,(delta>0?buy:sell)*(risk/5)**power)));
show('H',H);show('F',make(.3,.4,0));
for(const d of [3,5,7])for(const k of [.5,1,2,3])show('I'+d+'/'+k,run(d,k));
const unique=new Map();
console.log('name CAGR MDD since10/DD 20-25/DD changes reverse large buyback directBack turnover');
for(const [n,t] of Object.entries(pool)){
 const key=JSON.stringify(t);
 if(unique.has(key))continue;
 unique.set(key,n);report(n,t);
}
console.log('counts',Object.keys(pool).length,unique.size);
console.log('stress fields: double full, double since10, delay full, delay since10, median gap, rounds'); const finalists={L,M1,M2,M3:pool.M3,M4:pool.fade2,M5:pool['mix1.1/2'],M6:pool['both1.2'],M7:pool['mix1/1']};
let seed=313;
const scores=Object.keys(finalists).map(()=>[]);
for(let i=0;i<200;i++){
 const lag=E.map(()=>Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32)));
 Object.values(finalists).forEach((t,j)=>{
  const z=simulate(delay(t,lag));
  scores[j].push([...stats(z),...stats(z,cut)]);
 });
}
for(const [j,[n,t]] of Object.entries(finalists).entries()){
 const c=simulate(t,2);
 const idx=dates.flatMap((_,i)=>i&&i+1<t.length&&t[i]!==t[i-1]?[i]:[]);
 const gaps=idx.slice(1).map((i,k)=>i-idx[k]).sort((a,b)=>a-b);
 const rounds=idx.filter((i,k)=>t[i-1]===1&&t[i]===.7&&idx[k+1]-i<=5&&t[idx[k+1]]===1);
 console.log('stress',n,...stats(c),...stats(c,cut),...[0,1,2,3].map(k=>scores[j].map(r=>r[k]).sort((a,b)=>a-b)[100]),(gaps[Math.floor(gaps.length/2)]+gaps[Math.floor((gaps.length-1)/2)])/2,rounds.length);
 if(n==='M1'){
  const original=simulate(t),skip=t.slice();
  for(const i of rounds){
   let end=i;
   while(t[end]===.7)skip[end++]=1;
   const z=simulate(skip);
   console.log('round',dates[i+1],dates[end+1],(100*(original[end+1]/original[i]*z[i]/z[end+1]-1)).toFixed(3),stats(original,i,end+1)[1],stats(z,i,end+1)[1]);
  }
  report('skip',skip);
 }
}
