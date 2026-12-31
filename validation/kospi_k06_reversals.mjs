import {model,delay} from './kospi_k06_dynamic.mjs';
import {dates,rows,simulate,pct,stats,ret,b} from './kospi_relative.mjs';
import {activity,crisis,pre26} from './kospi_whipsaw.mjs';
import assert from 'node:assert/strict';
const E=model(0,20,3,.1,true),v=simulate(E),events=[];
const q=rows.map(r=>r.market.KOSPI);
function mode(x){
 if(x.drawdown120<=-.1&&x.roc5>0&&x.roc20>0)return 'RECOVERY';
 if(x.roc20<=-3||x.drawdown120<=-.1)return 'BEAR';
 return x.roc20>=3?'BULL':'RANGE';
}
for(let i=1;i<E.length-1;i++){
 const d=E[i]-E[i-1];
 if(Math.abs(d)<.5)continue;
 const lag=[1,2,3,4,5].find(l=>(E[i]-E[i+l])*Math.sign(d)>=.5);
 if(!lag)continue;
 const j=i+lag,end=j+1;
 const skip=simulate(E.map((x,k)=>k>=i&&k<j?E[i-1]:x));
 const diff=pct(ret(skip,i,end)-ret(v,i,end));
 const event=[dates[i],dates[j],mode(q[i]),crisis[i],pct(E[i-1]),pct(E[i]),pct(E[j]),+q[i].roc5.toFixed(1),+q[i].roc20.toFixed(1),pct(q[i].drawdown120),pct(ret(v,i,end)),pct(ret(skip,i,end)),diff,stats(v,i,end)[1],stats(skip,i,end)[1]];
 events.push(event);
 console.log(event.join('|'));
}
assert.equal(events.length,activity(E).large);
function guard(days,edge=3,floor=1){
 let until=-1;
 return E.map((x,i)=>{
  if(E[i-1]===1&&x>0&&x<=.5&&q[i].roc20>=edge&&q[i].drawdown120>-.1)until=i+days;
  if(x!==E[i-1]&&E[i-1]!==1||x===0||crisis[i]||q[i].roc20<=-3||q[i].drawdown120<=-.1)until=-1;
  return i<until?Math.max(x,floor):x;
 });
}
function show(label,t){
 const z=simulate(t),m=activity(t);
 console.log(label,...stats(z),m.changes,m.reverse,m.large,m.buyback,...stats(z,b),...stats(z,0,pre26),...stats(simulate(t.map((_,i)=>t[i-2]??0))),dates.filter((_,i)=>t[i]!==E[i]&&t[i-1]===E[i-1]).length);
}
show('E',E);
for(const edge of [0,2,3,4])for(const days of [1,3,5,10])show([edge,days].join('/'),guard(days,edge));
for(const f of [.5,.75])show(f,guard(5,3,f));
const H=guard(5);
let seed=313,wins=0;
const results=[[],[]];
for(let i=0;i<200;i++){
 const lag=dates.map(()=>Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32)));
 const pair=[E,H].map(t=>stats(simulate(delay(t,lag)))[0]);
 pair.forEach((r,j)=>results[j].push(r));
 wins+=+(pair[1]>pair[0]);
}
console.log('random',wins,results.map(r=>r.sort((a,b)=>a-b)[100]));
for(const t of [E,H])console.log('double',stats(simulate(t,2)),stats(simulate(t),b,pre26));
console.log('skip wins',events.filter(r=>r[12]>0).length);
console.log(dates.filter((_,i)=>H[i]!==E[i]&&H[i-1]===E[i-1]));
