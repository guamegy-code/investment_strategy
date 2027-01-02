import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {build,D} from './qqq_qr20.mjs';
import {ndx,long} from './qqq_qr04.mjs';
import {feats} from './qqq_qr12.mjs';
import {dates,orders,sim,stats,at,end,pct,opens,closes} from './qqq_basics.mjs';
const n=dates.length,cut=ndx.length-n,a=at('2007-05-30');
const rates=readFileSync('tmp/daily.csv','utf8').trim().split(/\r?\n/).slice(1).map(l=>l.split(',')).filter(r=>parseFloat(r[1])===+r[1]);
let j=0,v=closes[0].BIL;
const index=dates.map((d,i)=>{
 if(i){
 const prev=dates[i-1];
 while(j+1<rates.length&&rates[j+1][0]<=prev)j++;
 const y=+rates[j][1]/100;
 v*=1+y/(360-91*y)*(Date.parse(d)-Date.parse(prev))/86400000;
 }
 return {QQQ:ndx[cut+i],BIL:v};
});
const baseR=build('base',false,true),volR=build('vol',false,true);
const cases={D,baseR,volR};
for(const [name,test] of Object.entries({
 shock:(k)=>feats[k].recent,
 crash:(k)=>feats[k].drop>=3,
 up:(k)=>ndx[k]>ndx[k-1],
 down:(k)=>feats[k].f<0
})){
 cases[name]=baseR.map((w,i)=>test(i+cut)?D[i]:w);
}
const mix=closes.map((r,i)=>({...r,QQQ:index[i].QQQ}));
const fills=long?{index:[closes,closes]}:{open:[opens,closes],close:[closes,closes],mix:[mix,mix],index:[index,index]};
console.log('fill case CAGR MDD since07CAGR MDD since07T3 MDD big delta2020 changed');
for(const [name,[execution,marks]] of Object.entries(fills)){
 const result=(w,s=0,lag=0)=>sim(orders(w,s),1,lag,execution,marks);
 const r=result(D).z;
 for(const [key,w] of Object.entries(cases)){
 const {z,trades}=result(w);
 const big=trades.filter(({i,diff},j)=>j&&i-trades[j-1].i<=5&&diff*trades[j-1].diff<0&&Math.min(Math.abs(diff),Math.abs(trades[j-1].diff))>=.30).length;
 const i=end('2020'),b=end('2021');
 console.log(name,key,...stats(z),...stats(result(w,a).z,a),...stats(result(w,a,2).z,a),big,pct(z[b]/z[i]-r[b]/r[i]),w.filter((x,i)=>x!==D[i]).length);
 if(long)console.log('split',key,...stats(z,0,end('1999-03-10')),...stats(result(w,at('1999-03-10')).z,at('1999-03-10')));
 }
}

if(!long){
 const changed=cases.down.flatMap((w,i)=>w!==D[i]?[i]:[]);
 assert(changed.every(i=>feats[i+cut].f>=0&&cases.down[i]===baseR[i]));
 for(const execution of [opens,closes]){
 const rate=w=>stats(sim(orders(w),1,0,execution).z)[0];
 const omit=changed.map(i=>[dates[i],rate(cases.down.with(i,D[i]))]).sort((a,b)=>a[1]-b[1]);
 console.log('omit',omit[0],omit.at(-1));
 for(const days of [3,5,10]){
 const w=baseR.map((x,i)=>ndx[i+cut]<ndx[i+cut-days]?D[i]:x);
 if(days===5)assert.deepEqual(w,cases.down);
 console.log('lookback',days,rate(w));
 }
 }
}
if(!long)for(const key of ['D','baseR','shock','down']){
 const t=orders(cases[key],a);
 let seed=37;
 const trials=Array.from({length:100},()=>{
 const due=Array(n).fill(-1);
 t.forEach((o,i)=>{const j=i+Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32));if(o&&j<n)due[j]=i;});
 let last=-1;
 return stats(sim(due.map(i=>i>last?t[last=i]:null),1,0,opens).z,a);
 });
 console.log('random',key,...[0,1].map(i=>trials.map(x=>x[i]).sort((a,b)=>a-b)[50]));
}
