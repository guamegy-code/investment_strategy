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
const K=variant(),L=variant(250,.5);
const v=simulate(L),q=rows.map(r=>r.market.KOSPI);
assert.deepEqual(stats(v,cut),[17.23,-15.73]);
const ratio=risk.map((r,i)=>r/risk[i-5]);
const dips=[];
for(let i=cut+1,p=cut,t=cut;i<=v.length;i++){
 if(i===v.length||v[i]>=v[p]){
  if(v[t]/v[p]<.92)dips.push([p,t,i]);
  p=t=i;
 }else if(v[i]<v[t])t=i;
}
for(const [p,t,r] of dips){
 console.log(dates[p],dates[t],dates[r],stats(v,p,t)[1]);
 for(let i=p;i<=t;i++)if(L[i]!==L[i-1]||v[i]/v[i-1]<.967)console.log(dates[i],(v[i]/v[p]).toFixed(3),L[i].toFixed(2),ratio[i].toFixed(2),q[i].roc5.toFixed(1),q[i].roc20.toFixed(1));
}
function defend(base,kind,threshold,days=10,size=.3,growth=1){
 let since=-Infinity,peak=-Infinity;
 return base.map((x,i)=>{
  if(x!==1||crisis[i]||base[i-1]!==1||crisis[i-1]){since=peak=-Infinity;return x;}
  const {roc20:m,roc5:f}=q[i];
  if(m>=5)peak=i;
  if(i-since<days&&f<2)return 1-size;
  since=-Infinity;
  const trigger=kind==='vol'?ratio[i]>=threshold&&f<0:
   kind==='mix'?i-peak<=10&&m<threshold&&f<0&&ratio[i]>=growth:kind==='fade'?i-peak<=10&&m<threshold&&f<0:
   kind==='both'?ratio[i]>=threshold&&m>0&&f<0:
   kind==='slow'?m<0&&f<0&&ratio[i]<threshold:
   f<=-threshold&&m>0;
  if(trigger){since=i;return 1-size;}
  return x;
 });
}
function show(name,t){
 const z=simulate(t),m=activity(t);
 console.log(name,...stats(z),...stats(z,cut),...stats(z,cut,b),...stats(z,b,pre26),...stats(z,b),m.changes,m.reverse,m.large,turnover(t));
}
console.log('name full/dd since10/dd 10s/dd 20-25/dd since20/dd count reverse large turnover');
show('L',L);
for(const [kind,params] of Object.entries({vol:[1.1,1.2,1.3],fade:[1,2,3],both:[1.1,1.2,1.3],slow:[.9,1,1.1],drop:[2,3,4]}))for(const k of params)show(kind+k,defend(L,kind,k));
for(const g of [1,1.1,1.2,1.3])for(const k of [0,1,2])show('mix'+g+'/'+k,defend(L,'mix',k,10,.3,g));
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
for(const e of [1,1.1,1.2,1.3])show('entry'+e,entry(L,e));
const pool=[L,defend(L,'fade',1),defend(L,'mix',2,10,.3,1.2),defend(L,'mix',2,10,.3,1.3),defend(K,'mix',2,10,.3,1.3)];
for(const d of [3,5,15])show('days'+d,defend(L,'mix',2,d,.3,1.3));
const results=pool.map(()=>[]);
let seed=313;
for(let i=0;i<200;i++){
 const lag=dates.map(()=>Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32)));
 pool.forEach((t,j)=>results[j].push(stats(simulate(delay(t,lag)),cut)));
}
for(const [j,t] of pool.entries()){
 assert.ok(t.every((x,i)=>x>=0&&x<=1&&(!crisis[i]||x===E[i])));
 show(j,t);
 console.log('recent',activity(t,5,cut+1).changes,stats(simulate(t,2),cut),...[0,1].map(k=>results[j].map(r=>r[k]).sort((a,b)=>a-b)[100]),stats(simulate(t),cut,pre26));
}
console.log('M3',dates.filter((_,i)=>pool[3][i]!==L[i]&&pool[3][i-1]===L[i-1]));
function partial(base,edge){
 let trim=false;
 return base.map((x,i)=>{
  if(crisis[i]||x!==base[i-1]||x<.3||x===1||q[i].roc5>=0)trim=false;
  else if(q[i].roc5<=-edge)trim=true;
  return trim?x*.5:x;
 });
}
for(const edge of [5,7,10]){
 const t=partial(pool[2],edge);
 show('partial'+edge,t);
 console.log(dates.filter((_,i)=>t[i]!==pool[2][i]&&t[i-1]===pool[2][i-1]).join(','));
}
console.log("model start count mean median nextDay within5 reverse5 round100to70to100");
for(const [j,w] of pool.slice(0,3).entries()){
 const trades=w.flatMap((x,i)=>i&&i+1<w.length&&x!==w[i-1]?[{i:i+1,date:dates[i+1],from:w[i-1],x,d:x-w[i-1]}]:[]);
 const m=activity(w);console.log(j,m);
 for(const y of ['1997','2010','2020','2026']){
 const t=trades.filter(r=>r.date>=y),g=t.slice(1).map((r,i)=>r.i-t[i].i).sort((a,b)=>a-b);
 const fast=t.filter((r,i)=>t[i+1]?.i-r.i<=5&&t[i+1].d*r.d<0);
 console.log(j,y,t.length,(t.at(-1).i-t[0].i)/g.length,(g[Math.floor(g.length/2)]+g[Math.floor((g.length-1)/2)])/2,g.filter(x=>x===1).length,g.filter(x=>x<=5).length,fast.length,t.filter((r,i)=>r.from===1&&r.x===.7&&t[i+1]?.x===1&&t[i+1].i-r.i<=5).length);
 }
 if(j===1){
 const counts={};for(const r of trades)counts[r.date.slice(0,4)]=(counts[r.date.slice(0,4)]||0)+1;
 console.log(JSON.stringify(counts));
 console.log(trades.filter(r=>r.date>='2026').map(r=>r.date+' '+Math.round(r.x*100)).join(','));
 console.log(trades.filter((r,i)=>r.from===1&&r.x===.7&&trades[i+1]?.x===1&&trades[i+1].i-r.i<=5).map(r=>r.date).join(','));
 }
}
