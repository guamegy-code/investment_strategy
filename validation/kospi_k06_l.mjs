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
const cut=dates.findIndex(d=>d>='2010')-1;
const years=dates.map(d=>Number(d.slice(0,4)));
const gaps=dates.map((d,i)=>i?(Date.parse(d)-Date.parse(dates[i-1]))/86400000:0);
function omit(v,excluded){
 let log=0,days=0,peak=0,dd=0;
 for(let i=1;i<v.length;i++){
  if(excluded.includes(years[i]))continue;
  log+=Math.log(v[i]/v[i-1]);days+=gaps[i];
  peak=Math.max(peak,log);dd=Math.min(dd,log-peak);
 }
 return [log*365.25/days,dd].map(x=>+(100*Math.expm1(x)).toFixed(2));
}
const sq=prices.map((p,i)=>i?Math.log(p/prices[i-1])**2:0);
function variant(n=120,power=0,depth=.2,limit=10,minimum=n){
 let target;
 return E.map((x,i)=>{
  if(i&&x===E[i-1]&&crisis[i]===crisis[i-1])return target;
  if(crisis[i]||x!==1||rows[i].market.KOSPI.drawdown120> -depth)return target=x;
  const long=i<minimum?risk[i]:100*Math.sqrt(20*sq.slice(Math.max(1,i-n+1),i+1).reduce((a,b)=>a+b,0)/Math.min(i,n));
  return target=Math.min(1,limit/risk[i]*(long/risk[i])**power);
 });
}
const K=variant(),L=variant(120,.5);
assert.deepEqual(stats(simulate(K)),[19.91,-21.73]);
function report(name,t){
 const v=simulate(t);
 assert.deepEqual(omit(v,[]),stats(v));
 assert.ok(t.every((x,i)=>x>=0&&x<=E[i]&&(!crisis[i]||x===E[i])));
 console.log(name,...stats(v),...[ [1998],[2008],[1998,2008] ].flatMap(y=>omit(v,y)),...stats(v,cut),...stats(v,b,pre26),turnover(t),t.filter((x,i)=>x!==E[i]&&t[i-1]===E[i-1]).length);
}
console.log('model CAGR/DD omit98 omit08 omitBoth since10 20-25 turn events');
report('E',E);report('K2',K);
for(const d of [.2,.15,.1])for(const n of [60,120,250])for(const a of [-.5,.5,1])report([d,n,a].join('/'),variant(n,a,d));
const pool=[E,K,L,variant(250,.5),variant(250,1)];
let seed=313;
const sims=pool.map(()=>[]);
for(let i=0;i<200;i++){
 const lag=dates.map(()=>Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32)));
 pool.forEach((t,j)=>sims[j].push(stats(simulate(delay(t,lag)))));
}
for(const [j,t] of pool.entries()){
 const v=simulate(t),m=activity(t);
 console.log('stress',j,...[0,1].map(k=>sims[j].map(r=>r[k]).sort((a,b)=>a-b)[100]),stats(simulate(t,2)),stats(v,0,pre26),omit(v,[1997,1998,1999,2000,2001,2007,2008,2009]),m.changes,m.large,m.buyback);
}
for(const d of [.16,.17,.18,.19,.21,.22,.25])report(d,variant(250,.5,d));
for(const i of E.keys())if(pool[3][i]!==E[i]&&pool[3][i-1]===E[i-1])console.log(dates[i],K[i].toFixed(2),pool[3][i].toFixed(2));
for(const min of [20,60,120,250])report('warm'+min,variant(250,.5,.2,10,min));
const base=simulate(K),alt=simulate(pool[3]);
for(let i=1,j=0;i<E.length-1;i++){
 if(K[i]!==pool[3][i]&&K[i-1]===pool[3][i-1])j=i;
 if(K[i]===pool[3][i]&&K[i-1]!==pool[3][i-1])console.log('effect',dates[j],dates[i],(100*(alt[i+1]/alt[j]*base[j]/base[i+1]-1)).toFixed(3));
}
