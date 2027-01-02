import assert from 'node:assert/strict';
import {x,indicators} from './qqq_qr15.mjs';
import {age} from './qqq_qr16.mjs';
import {env} from './qqq_qr17.mjs';
import {D,q} from './qqq_qr20.mjs';
import {feats} from './qqq_qr12.mjs';
import {study} from './qqq_qr13.mjs';
import {long} from './qqq_qr04.mjs';
import {dates,at,stats,orders,sim,closes} from './qqq_basics.mjs';
const n=dates.length,cut=x.length-n,a=at('2007-05-30'),b=at('2012');
export function build(key,{size=true,speed=true,delay=24,trace}={}){
 const [smooth,defend,recover,cap,fast]=[...'SDRCV'].map(c=>key.includes(c));
 let level=1,prev=1,streak=0;
 const w=x.map((u,i)=>{
 const r=indicators[i].regime,weak=defend&&age[i]>=delay&&u>0&&u<1;
 if(weak&&size)u*=r;
 const h=u<level?(weak&&speed?1+6*r:7):1;
 level=smooth?u+(level-u)*Math.pow(.5,1/h):u;
 if(Math.abs(level-u)<.005)level=u;
 if(i<cut)return 1;
 const e=env[i];
 streak=recover&&e.depth>=.15&&e.days>0&&e.days<=40&&e.gap>=-.03?streak+1:0;
 const floor=streak&&(streak>=3||(fast&&feats[i].sd>=.025))?e.back:0;
 const t=Math.max(level,floor<.005?0:floor);
 if(trace)trace.push({level,floor:t>level?t:0});
 if(Math.abs(t-prev)>=.15||t===0||t===1)prev=t;
 return prev;
 }).slice(cut);
 return cap?study(20,.05,.02,w).C40:w;
}
if(import.meta.main){
assert.deepEqual(build('SDRCV'),D);
assert.deepEqual(build('SDRV'),q);
console.log('key full dd count rev big turnover close T3 BIL dd BILT3 dd 2012 dd');
const results=new Map();
for(let mask=0;mask<32;mask++){
 if((mask&16)&&!(mask&4))continue;
 const key=[...'SDRCV'].filter((_,i)=>mask&(1<<i)).join('')||'-';
 const w=build(key),t=orders(w);
 assert(w.every(v=>v>=0&&v<=1));
 const {z,count,rev,trades,turn}=sim(t);
 const big=trades.filter(({i,diff},j)=>j&&i-trades[j-1].i<=5&&diff*trades[j-1].diff<0&&Math.min(Math.abs(diff),Math.abs(trades[j-1].diff))>=.3).length;
 const sub=(i,l=0)=>stats(sim(orders(w,i),1,l).z,i);
 results.set(mask,[stats(z)[0],sub(a)[0],rev]);
 console.log(key,...stats(z),count,rev,big,turn,...long?[]:[stats(sim(t,1,0,closes).z)[0],sub(0,2)[0],...sub(a),...sub(a,2),...sub(b)]);
}

assert.equal(results.size,24);
for(const [i,c] of [...'SDRCV'].entries()){
 const diffs=[];
 for(const [mask,row] of results){
 const other=results.get(mask^(1<<i));
 if(other&&(mask&(1<<i)))diffs.push(row.map((v,k)=>v-other[k]));
 }
 console.log('paired',c,diffs.length,...diffs[0].map((_,k)=>[diffs.filter(r=>r[k]>0).length,+(diffs.reduce((s,r)=>s+r[k],0)/diffs.length).toFixed(3)]));
}
if(!long)for(const key of ['SDRCV','DRCV','SRCV','SDC','SDRV','SDRC','SD','S']){
 const t=orders(build(key),a);
 let seed=37;
 const trials=Array.from({length:100},()=>{
 const due=Array(n).fill(-1);
 t.forEach((o,i)=>{const j=i+Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32));if(o&&j<n)due[j]=i;});
 let last=-1;
 return stats(sim(due.map(i=>i>last?t[last=i]:null)).z,a);
 });
 console.log('random',key,...[0,1].map(i=>trials.map(x=>x[i]).sort((a,b)=>a-b)[50]));
}
}
