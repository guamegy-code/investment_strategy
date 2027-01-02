import assert from 'node:assert/strict';
import {make} from './qqq_qr18.mjs';
import {study} from './qqq_qr13.mjs';
import {feats} from './qqq_qr12.mjs';
import {ndx,run,long,fill} from './qqq_qr04.mjs';
import {dates,stats,at,end,pct,full,orders,sim} from './qqq_basics.mjs';
const q=make('Simple',3,1,3,true),s=study(20,.05,.02,q),D=s.C40,n=q.length,cut=ndx.length-n,a=at('2007-05-30');
assert.deepEqual(D,make('D'));
const active=i=>D[i]!==q[i];
function adjust(mode,k=2,limit=.015){
 let start=-Infinity,prev=1,release=-Infinity,amount=0;
 return D.map((v,i)=>{
 const {sd}=feats[i+cut],rate=Math.max(.1,Math.min(.4,sd*15));
 if(active(i)&&!active(i-1))start=i;
 if(active(i-1)&&!active(i)&&q[i]===1){release=i;amount=1-prev;}
 if(active(i)||q[i]!==1)release=-Infinity;
 if(mode==='min'&&Number.isFinite(release)&&i-start<k)v=1-amount;
 if(mode==='calm'&&sd>=limit)release=-Infinity;
 if(mode==='calm'&&i-release<k)v=1-amount;
 if(i-release<k){
 if(mode==='wait')v=1-amount;
 if(mode==='split')v=1-amount/2;
 }
 if(mode==='buy'||mode==='both')v=Math.min(v,prev+rate);
 if(mode==='both'||mode==='sell')v=Math.max(v,prev-rate);
 return prev=v;
 });
}
const cases={D,noDefense:q,fixed30:s.One,wait:adjust('wait'),split:adjust('split'),buy:adjust('buy'),sell:adjust('sell'),both:adjust('both')};
for(const k of [1,3,4])cases['wait'+k]=adjust('wait',k);
for(const k of [4,6,8])cases['min'+k]=adjust('min',k);
cases.calm=adjust('calm');
for(const limit of [.012,.018])cases['calm'+limit]=adjust('calm',2,limit);
for(const scale of [.01,.015,.02]){
 cases['vol'+scale]=D.map((v,i)=>active(i)?1-(1-v)*Math.min(1,feats[i+cut].sd/scale):v);
}
console.log('name net5 net10 full MDD BIL MDD since2012 MDD count rev big turn BIL_T3 MDD double MDD');
for(const [key,w] of Object.entries(cases)){
 assert(w.every(v=>v>=0&&v<=1));
 const {z,count,trades,rev,turn}=run(w),sub=(start,lag=0)=>stats(run(w,start,lag).z,start);
 let big=0;
 const t=orders(w);
 for(let j=1;j<trades.length;j++){
 const u=trades[j-1],v=trades[j];
 if(v.i-u.i>5||u.diff*v.diff>=0||Math.min(Math.abs(u.diff),Math.abs(v.diff))<.3)continue;
 big++;
 if(key!=='D'||long)continue;
 const skip=t.slice();skip[u.i]=null;
 const delta=100*(z[v.i]-sim(skip).z[v.i])/z[u.i-1];
 console.log('pair',dates[u.i],dates[v.i],pct(u.diff),pct(v.diff),...[u,v].map(o=>active(o.i-1)?'enter':active(o.i-2)?'exit':'base'),delta.toFixed(3));
 }
 // Count sell orders followed by cumulative net purchases within the horizon.
 const back=h=>trades.filter((u,j)=>u.diff<=-.30&&trades.slice(j+1,j+1+h).reduce((acc,v)=>v.i-u.i<=h?acc+v.diff:acc,0)>=.30).length;
 console.log(key,back(5),back(10),...stats(z),...sub(a),...sub(at('2012')),count,rev,big,turn,...sub(a,2),...stats(run(w,0,0,2).z));
}



if(!long)for(const key of ['D','calm','calm0.012','calm0.018','wait','split']){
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
