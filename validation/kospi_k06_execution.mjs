import {model,delay} from './kospi_k06_dynamic.mjs';
import {dates,opens,Portfolio,simulate,stats,b} from './kospi_relative.mjs';
import {activity,pre26} from './kospi_whipsaw.mjs';
import assert from 'node:assert/strict';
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
const make=(buy,sell,power)=>model(0,20,3,.1,true,(delta,risk)=>
 Math.max(.1,Math.min(.5,(delta>0?buy:sell)*(risk/5)**power)));
const E=make(.3,.3,0);
assert.deepEqual(E,model(0,20,3,.1,true));
function show(name,t){
 const v=simulate(t),m=activity(t);
 console.log(name,...stats(v),m.changes,turnover(t),m.reverse,m.large,m.buyback,...stats(v,b,pre26),...stats(simulate(t,2)),...stats(simulate(t.map((_,i)=>t[i-2]??0))));
}
console.log('buy/sell/power CAGR DD count turn reverse large reentry 20-25/DD double/DD T3/DD');
for(const p of [0,.5,-.5])for(const buy of [.2,.3,.4])for(const sell of [.2,.3,.4])show([buy,sell,p].join('/'),make(buy,sell,p));
const F=make(.3,.4,0),G=make(.3,.3,.5);
assert.deepEqual(F,G);
for(const s of [.32,.34,.36,.38,.42,.44,.46,.48,.5])show(s,make(.3,s,0));
const ev=simulate(E),fv=simulate(F);
for(let i=1,j=0;i<E.length;i++){
 if(E[i]!==F[i]&&E[i-1]===F[i-1])j=i;
 if(E[i]===F[i]&&E[i-1]!==F[i-1])console.log(dates[j],dates[i],(100*(fv[i+1]/fv[j]*ev[j]/ev[i+1]-1)).toFixed(3));
}
let seed=313;
const cases=[E,F].map(()=>[[],[]]);
for(let i=0;i<200;i++){
 const lag=dates.map(()=>Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32)));
 for(const [j,t] of [E,F].entries())stats(simulate(delay(t,lag))).forEach((v,k)=>cases[j][k].push(v));
}
for(const c of cases)console.log(c.map(x=>x.sort((a,b)=>a-b)[100]));
import {crisis} from './kospi_whipsaw.mjs';
function buffer(t,days,floor){
 let until=-1;
 return t.map((x,i)=>{
  if(x===0&&t[i-1]>0&&!crisis[i])until=i+days;
  if(x||crisis[i])until=-1;
  return i<until?Math.min(floor,t[until-days-1]):x;
 });
}
function recent(t){
 const v=simulate(t);
 console.log('recent',...stats(v,dates.findIndex(d=>d>='2004')-1),...stats(v,b),...stats(v,pre26));
}
recent(E);recent(F);
for(const d of [1,2,3,5])for(const f of [.15,.3]){
 const t=buffer(E,d,f);
 show([d,f].join('/'),t);recent(t);
}
for(const s of [.36,.38])recent(make(.3,s,0));
