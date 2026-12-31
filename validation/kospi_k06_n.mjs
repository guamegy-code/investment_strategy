import {L,q,cut,risk,defend,turnover} from './kospi_k06_base.mjs';
import {delay} from './kospi_k06_dynamic.mjs';
import {dates,prices,simulate,stats,b} from './kospi_relative.mjs';
import {activity,pre26} from './kospi_whipsaw.mjs';
import assert from 'node:assert/strict';
const M1=defend(L,'fade',1),M4=defend(L,'fade',2);
function adjust(base,rule,k){
 let start,weight;
 return base.map((x,i)=>{
  if(x===L[i])return x;
  if(base[i-1]===L[i-1]){
   start=i;weight=1;
   const z=-2*q[i].roc5/risk[i];
   if(rule==='scale')weight=1-.3*Math.tanh(k*z);
   if(rule==='weak'&&z>=k)weight=.7;
  }
  if(rule==='hybrid'&&-2*q[i].roc5/risk[i]>=k)weight=.7; if(rule==='wait'&&i-start>=k)weight=.7;
  if(rule==='confirm'&&i-start===k&&prices[i]<=prices[start])weight=.7;
  if(rule==='trail'&&prices[i]<prices[start]*(1-k*risk[start]/100))weight=.7;
  return weight;
 });
}
function rounds(t){
 const idx=dates.flatMap((_,i)=>i&&i+1<t.length&&t[i]!==t[i-1]?[i]:[]);
 return idx.filter((i,k)=>t[i-1]===1&&t[i]!==L[i]&&idx[k+1]-i<=5&&t[idx[k+1]]===1).length;
}
function show(n,t){
 const z=simulate(t),m=activity(t);
 console.log(n,...stats(z),...stats(z,cut),...stats(z,cut,pre26),...stats(z,b,pre26),m.changes,m.reverse,rounds(t),m.large,turnover(t));
}
export {M1,M4,adjust}; if(import.meta.main){ console.log('case full/dd 2010+/dd 2010-25/dd 2020-25/dd changes reverse partialRounds large turnover');
for(const [name,base] of Object.entries({M1,M4})){
 show(name,base);
 for(const [rule,grid] of Object.entries({wait:[1,2],confirm:[1,2],trail:[0,.1,.25],weak:[.25,.5,1],scale:[.5,1,2]}))for(const k of grid)show(name+rule+k,adjust(base,rule,k));
}
for(const [name,base] of Object.entries({M1,M4}))for(const k of [.4,.5,.6]){
 show(name+'weak'+k,adjust(base,'weak',k));
 show(name+'hybrid'+k,adjust(base,'hybrid',k));
}
const pool={M1,M4,N1:adjust(M1,'weak',.5),N2:adjust(M4,'weak',.5),N3:adjust(M1,'wait',1)};
const sims=Object.values(pool).map(()=>[]);
let seed=313;
for(let i=0;i<200;i++){
 const lag=dates.map(()=>Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32)));
 Object.values(pool).forEach((t,j)=>{
  const z=simulate(delay(t,lag));
  sims[j].push([...stats(z),...stats(z,cut)]);
 });
}
for(const [j,[name,t]] of Object.entries(pool).entries()){
 assert.ok(t.every((x,i)=>x===L[i]||x===.7));
 show(name,t);
 const z=simulate(t,2);
 console.log('stress',name,...stats(z),...stats(z,cut),...[0,1,2,3].map(k=>sims[j].map(r=>r[k]).sort((a,b)=>a-b)[100]),activity(t).buyback,activity(t).directBack);
}
function worst(z){
 let peak=0,dd=0,p,t;
 for(let i=1;i<z.length;i++){
  if(z[i]>z[peak])peak=i;
  if(z[i]/z[peak]-1<dd){p=peak;t=i;dd=z[i]/z[peak]-1;}
 }
 return [dates[p],dates[t]];
}
for(const [base,n] of [[M1,pool.N1],[M4,pool.N2]]){
 const a=simulate(base),z=simulate(n),effects=[];
 for(let i=1,j=0;i<n.length-1;i++){
  if(base[i]!==n[i]&&base[i-1]===n[i-1])j=i;
  if(base[i]===n[i]&&base[i-1]!==n[i-1])effects.push([dates[j],dates[i],100*(z[i+1]/z[j]*a[j]/a[i+1]-1)]);
 }
 console.log(worst(a),worst(z),effects.length,effects.filter(e=>e[2]>0).length,JSON.stringify(effects.sort((a,b)=>a[2]-b[2]).slice(0,3)));
}
}
