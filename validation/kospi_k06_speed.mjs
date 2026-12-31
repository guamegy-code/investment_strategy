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
assert.deepEqual(stats(simulate(H)),[19.89,-26.13]);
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
show('E',E);show('H',H);
for(const d of [3,5,7])for(const s of [.5,1,2,3])show(d+'/'+s,run(d,s));
for(const fade of [true,false])for(const h of [.25,.5,.75,1])show([fade,h].join('/'),run(5,2,.3,false,h,fade));
const I=run(),v=simulate(E),z=simulate(I);
for(let i=1,j=0;i<E.length;i++){
 if(E[i]!==I[i]&&E[i-1]===I[i-1])j=i;
 if(E[i]===I[i]&&E[i-1]!==I[i-1])console.log(dates[j],dates[i],(100*(z[i+1]/z[j]*v[j]/v[i+1]-1)).toFixed(2));
}
const pool=[E,H,I,run(7,2)];
let seed=313;
const results=pool.map(()=>[]);
for(let i=0;i<200;i++){
 const lag=dates.map(()=>Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32)));
 pool.forEach((t,j)=>results[j].push(stats(simulate(delay(t,lag)))));
}
for(const [j,t] of pool.entries()){
 assert.ok(t.every((x,i)=>x>=E[i]&&x<=1&&(!crisis[i]||x===E[i])));
 console.log('random',j,...[0,1].map(k=>results[j].map(r=>r[k]).sort((a,b)=>a-b)[100]),results[j].filter((r,i)=>r[0]>results[0][i][0]).length,stats(simulate(t),0,pre26));
}
