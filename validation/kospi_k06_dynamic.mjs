import {simulate,rows,stats,dates,prices,pct,ret,a,b} from './kospi_relative.mjs';
import {activity,crisis,pre26} from './kospi_whipsaw.mjs';
import assert from 'node:assert/strict';
const w=rows.map(r=>r.market.KOSPI.k05);
export function model(k=0,n=20,edge=3,dd=.1,smooth=false,band=()=>.3){
 let last;
 return w.map((x,i)=>{
  if(i&&w[i-1]===x)return last;
  const q=rows[i].market.KOSPI;
  if(!i||crisis[i]||!x||x===1)return last=x;
  const deep=q.drawdown120<=-dd;
  const weak=deep?!(q.roc5>0&&q.roc20>0):q.roc20<edge;
  const r=prices.slice(Math.max(1,i-n+1),i+1).map((p,j)=>Math.log(p/prices[Math.max(0,i-n)+j]));
  const risk=Math.sqrt(r.reduce((s,v)=>s+v*v,0)*20/r.length)*100||1;
  const scale=weak?.25*(1+k*Math.tanh(q.roc20/risk)):1;
  const y=x*(smooth?.1+.9/(1+Math.exp(-4*(q.roc20-edge)/risk)):scale);
  if(crisis[i-1]||Math.abs(y-last)>=band(y-last,risk))last=y;
  return last;
 });
}
export function delay(t,lags){
 let prev=-1;
 const due=new Int32Array(t.length).fill(-1);
 t.forEach((x,i)=>{if(x!==t[i-1])due[i+lags[i]]=i;});
 return t.map((_,i)=>t[prev=Math.max(prev,due[i])]??0);
}
 if(import.meta.main){
const B=model();
assert.deepEqual(stats(simulate(B)),[19.76,-26.13]);
function show(name,t){
 const v=simulate(t),m=activity(t);
 console.log(name,...stats(v),...stats(v,0,pre26),pct(ret(v,a,b)),m.changes,m.buyback,m.large,...stats(simulate(t,2)),...stats(simulate(t.map((_,i)=>t[i-2]??0))));
}
const pool=[-1,-.5,0,.5,1].map(k=>model(k));
show('K05',w);pool.forEach((t,i)=>show('k'+(i/2-1),t));show('smooth',model(0,20,3,.1,true));
const D=model(1),E=model(0,20,3,.1,true);
for(const n of [10,20,60])for(const edge of [2,3,4])for(const dd of [.08,.1,.12]){
 const result=[0,1].map(k=>stats(simulate(model(k,n,edge,dd)))[0]);
 console.log('grid',n,edge,dd,...result,stats(simulate(model(0,n,edge,dd,true)))[0]);
}
const curves=pool.map(t=>simulate(t));
const start=y=>dates.findIndex(d=>d>=String(y))-1;
const chosen=[];
for(let y=2004;y<=2026;y++){
 const gains=curves.map(v=>ret(v,start(y-5),start(y)));
 chosen.push(gains.indexOf(Math.max(...gains)));
}
const walk=dates.map((d,i)=>pool[chosen[+d.slice(0,4)-2004]??2][i]);
for(const t of [w,B,D,E,walk])console.log('since04',stats(simulate(t),start(2004)));
console.log(chosen.join(','));
// Same latency by signal date. Ignore stale fills once a newer target executed.
let seed=313;
const results=Array.from({length:200},()=>{
 const lag=w.map(()=>Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32)));
 return [w,B,D,E].map(t=>stats(simulate(delay(t,lag))));
});
for(let j=0;j<4;j++){
 const q=[0,1].map(i=>results.map(r=>r[j][i]).sort((a,b)=>a-b));
 console.log('random',j,...q.map(v=>[v[10],v[100],v[190]]),results.filter(r=>r[j][0]>r[1][0]).length);
}
for(const t of [B,D,E]){
 const v=simulate(t);
 console.log('recent',stats(v,b),stats(v,b,pre26),stats(v,start(2021)),t.filter((x,i)=>x!==t[i-1]&&x!==B[i]).length);
}
}
