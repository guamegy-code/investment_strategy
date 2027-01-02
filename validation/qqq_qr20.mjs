import assert from 'node:assert/strict';
import {make} from './qqq_qr18.mjs';
import {feats} from './qqq_qr12.mjs';
import {ndx,run,long,fill,clip} from './qqq_qr04.mjs';
import {dates,stats,at,end,pct,orders,sim} from './qqq_basics.mjs';
const q=make('Simple',3,1,3,true),D=make('Simple',3,1,3),n=q.length,cut=ndx.length-n,a=at('2007-05-30');
function build(rule,extra=false,recover=false,scale=1){
 let amount=0,price=0,risk=0;
 return D.map((d,i)=>{
 const j=i+cut,p=ndx[j],{sd,f}=feats[j];
 if(d!==q[i]){
 if(!i||D[i-1]===q[i-1]){
 price=p;risk=Math.max(.001,sd*Math.sqrt(5));
 const severity=clip(-f/risk/scale),vol=clip(sd/(.015*scale));
 amount=rule==='loss'?.4*severity:rule==='vol'?.4*vol:rule==='mix'?.2*(severity+vol):rule==='linear'?.2*(1+severity):1-d;

 }else if(extra&&p<=price*(1-risk))amount=.4;
 return 1-amount;
 }
 if(q[i]!==1)return q[i];
 if(recover==="fast"&&sd>=.025)return q[i];
 if(recover&&i&&D[i-1]!==q[i-1]){
 const remaining=amount*(1-(recover==="wait"?0:clip((p/price-1)/risk)));
 return 1-remaining;
 }

 return q[i];
 });
}
export {build,q,D};
if(import.meta.main){
const cases={D};
for(const rule of ['vol','loss','mix','linear','base']){
 cases[rule]=build(rule);
 cases[rule+'Plus']=build(rule,true);
 cases[rule+'R']=build(rule,false,true);
 cases[rule+'Both']=build(rule,true,true);
}
assert.deepEqual(cases.base,D);
cases.fast=build('base',false,'fast');
cases.wait=build('base',false,'wait');
for(const scale of [.8,1.2])cases['volR'+scale]=build('vol',false,true,scale);
// Match sales to later purchases once each, newest first, including split fills.
function matched(trades,h){
 const stack=[];let total=0;
 for(const {i,diff} of trades){
 if(diff<0){stack.push({i,left:-diff});continue;}
 let buy=diff;
 while(buy>0&&stack.length&&i-stack.at(-1).i<=h){
 const s=stack.at(-1),v=Math.min(s.left,buy);
 total+=v;buy-=v;s.left-=v;if(!s.left)stack.pop();
 }
 }
 return +total.toFixed(2);
}
assert.equal(matched([{i:1,diff:-.2},{i:2,diff:-.2},{i:3,diff:.3},{i:7,diff:.2}],5),.3);
console.log('name full MDD BIL MDD 2012 MDD count rev big turn matched5 matched10 BIL_T3 MDD double MDD');
for(const [key,w] of Object.entries(cases)){
 assert(w.every(v=>v>=0&&v<=1));
 const {z,count,trades,rev,turn}=run(w),sub=(start,lag=0)=>stats(run(w,start,lag).z,start);
 const big=trades.filter(({i,diff},j)=>j&&i-trades[j-1].i<=5&&diff*trades[j-1].diff<0&&Math.min(Math.abs(diff),Math.abs(trades[j-1].diff))>=.30).length;
 console.log(key,...stats(z),...sub(a),...sub(at('2012')),count,rev,big,turn,matched(trades,5),matched(trades,10),...sub(a,2),...stats(run(w,0,0,2).z));
}

if(!long)for(const key of ['D','fast','baseR','volR','wait','volR0.8','volR1.2']){
 const t=orders(cases[key],a);
 let seed=37;
 const trials=Array.from({length:100},()=>{
 const due=Array(n).fill(-1);
 t.forEach((o,i)=>{const j=i+Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32));if(o&&j<n)due[j]=i;});
 let last=-1;
 return stats(sim(due.map(i=>i>last?t[last=i]:null),1,0,fill).z,a);
 });
 console.log('random',key,...[0,1].map(i=>trials.map(x=>x[i]).sort((a,b)=>a-b)[50]));
}

if(!long)for(const key of ['baseR','volR','fast']){
 const z=run(cases[key]).z,r=run(D).z;
 const years=[];
 for(let y=1999;y<=2026;y++){
 const i=Math.max(0,end(String(y))),j=end(String(y+1));
 years.push([y,pct(z[j]/z[i]-r[j]/r[i])]);
 }
 console.log(key,years.filter(x=>x[1]>0).length,years.filter(x=>x[1]<0).length,years.sort((a,b)=>Math.abs(b[1])-Math.abs(a[1])).slice(0,5));
}
}
