import assert from 'node:assert/strict';
import {build} from './qqq_qr24.mjs';
import {D} from './qqq_qr20.mjs';
import {long,ndx} from './qqq_qr04.mjs';
import {dates,at,end,stats,orders,sim,closes,pct} from './qqq_basics.mjs';
const n=dates.length,a=at('2007-05-30'),b=at('2012'),ref=sim(orders(D)).z;
function trough(z){
 let peak=a,from=a,to=a;
 for(let i=a;i<n;i++){
 if(z[i]>z[peak])peak=i;
 if(z[i]/z[peak]<z[to]/z[from]){from=peak;to=i;}
 }
 return dates[from]+'/'+dates[to];
}
function random(t){
 let seed=37;
 return Array.from({length:100},()=>{
 const due=Array(n).fill(-1);
 t.forEach((o,i)=>{const j=i+Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32));if(o&&j<n)due[j]=i;});
 let last=-1;
 return stats(sim(due.map(i=>i>last?t[last=i]:null)).z,a);
 });
}
const baseline=long?null:random(orders(D,a));
console.log('set mode delay full dd count rev big close BIL dd T3 dd 2012 dd');
for(const set of ['SDRCV','SD','SDC','SDRV']){
 for(const mode of ['both','none','size','speed']){
 for(const delay of set==='SDRCV'&&mode!=='none'?(mode==="both"?[18,21,24,27,30,33,36]:[18,24,30]):[24]){
 const w=build(set,{size:['size','both'].includes(mode),speed:['speed','both'].includes(mode),delay});
 assert(w.every(v=>v>=0&&v<=1));
 if(mode==='none')assert.deepEqual(w,build(set.replace('D','')));
 if(mode==='both'&&delay===24&&set==='SDRCV')assert.deepEqual(w,D);
 const t=orders(w),u=orders(w,a),{z,count,rev,trades}=sim(t);
 const big=trades.filter(({i,diff},j)=>j&&i-trades[j-1].i<=5&&diff*trades[j-1].diff<0&&Math.min(Math.abs(diff),Math.abs(trades[j-1].diff))>=.30).length;
 const normal=sim(u).z,late=sim(u,1,2).z;
 console.log(set,mode,delay,...stats(z),count,rev,big,...long?[]:[stats(sim(t,1,0,closes).z)[0],...stats(normal,a),...stats(late,a),...stats(sim(orders(w,b)).z,b)]);
 if(long||set!=='SDRCV'||(delay!==24&&delay!==30))continue;
 const r=mode==='both'&&delay===24?baseline:random(u);
 const years=[];
 for(let y=1999;y<=2026;y++){
 const i=Math.max(0,end(String(y))),j=end(String(y+1));
 years.push([y,pct(z[j]/z[i]-ref[j]/ref[i])]);
 }
 console.log('stress',mode,delay,trough(normal),trough(late),...[0,1].map(k=>r.map(x=>x[k]).sort((a,b)=>a-b)[50]),...[0,1].map(k=>r.filter((x,i)=>x[k]>baseline[i][k]).length),years.sort((x,y)=>Math.abs(y[1])-Math.abs(x[1])).slice(0,4).map(x=>x.join('=')).join(' '));
 }
 }
}

// Price-only exploratory analogue of strategy 35's warning and confirmation.
let ema=ndx[0];
const fast=ndx.map(p=>ema+=2/21*(p-ema));
for(const span of [120,200]){
 const gap=ndx.map((p,i)=>i<span-1?0:p*span/ndx.slice(i-span+1,i+1).reduce((s,v)=>s+v,0)-1);
 const rank=gap.map((g,i)=>i<span+756?null:100*gap.slice(i-756,i).filter(v=>v<=g).length/756);
 let off=false,weak=0,back=0;
 const flag=ndx.map((p,i)=>{
 if(rank[i-62]==null)return false;
 const peak=Math.max(...rank.slice(i-62,i+1));
 weak=peak>=65&&peak-rank[i]>=25&&p<fast[i]&&p<ndx[i-20]?weak+1:0;
 back=p>fast[i]?back+1:0;
 if(weak>=6)off=true;
 if(back>=2)off=false;
 return off;
 }).slice(-n);
 for(const cap of [.6,.8]){
 const w=D.map((v,i)=>flag[i]?Math.min(cap,v):v);
 const {z,count,rev}=sim(orders(w));
 const sub=(i,lag=0)=>stats(sim(orders(w,i),1,lag).z,i);
 console.log('proxy',span,cap,...stats(z),count,rev,...sub(a),...sub(a,2),...sub(b));
 }
}
