import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {model,env} from './qqq_qr17.mjs';
import {feats} from './qqq_qr12.mjs';
import {study} from './qqq_qr13.mjs';
import {ndx,run,long,fill,clip} from './qqq_qr04.mjs';
import {dates,stats,at,end,full,pct,orders,sim} from './qqq_basics.mjs';
const n=dates.length,cut=ndx.length-n,a=at('2007-05-30'),b=at('2012');
const {w:base,trace}=model(),{w:J,trace:jt}=model('F',.15,40,120);
const active=e=>e.depth>=.15&&e.days>0&&e.days<=40;
const signal=e=>active(e)&&e.gap>=-.03;
function classify(i){
 const k=i+cut-1,e=env[k],prior=env[k-1];
 if(J[i-1]!==jt[i-1][5]||J[i-2]!==jt[i-2][5])return 'C40';
 if(active(e)&&active(prior)&&signal(e)!==signal(prior))return 'EMA';
 if(signal(e)||signal(prior))return 'floor';
 return 'base';
}
function audit(w){
 const {z,trades,rev}=run(w),t=orders(w),rows=[];
 for(let j=1;j<trades.length;j++){
 const u=trades[j-1],v=trades[j];
 if(v.i-u.i>5||v.diff*u.diff>=0)continue;
 const skip=t.slice();skip[u.i]=null;
 const alt=sim(skip).z;
 const first=classify(u.i),second=classify(v.i);
 const type=['C40','EMA','floor','base'].find(k=>[first,second].includes(k));
 const delta=100*(z[v.i]-alt[v.i])/z[u.i-1];
 rows.push({type,from:dates[u.i],to:dates[v.i],first,second,before:pct(u.diff),after:pct(v.diff),delta});
 }
 assert.equal(rows.length,rev);
 return rows;
}
if(import.meta.main&&!long){
 const events=audit(J);
 writeFileSync('tmp/qr18-events.csv',[Object.keys(events[0]).join(','),...events.map(row=>Object.values(row).join(','))].join('\n'));
 for(const k of ['all','C40','EMA','floor','base','small','large']){
 const r=events.filter(e=>k==='all'||k===e.type||(k==='large'||k==='small')&&(k==='large')===(Math.min(Math.abs(e.before),Math.abs(e.after))>=30));
 const v=r.map(e=>e.delta).sort((a,b)=>a-b);
 console.log('event',k,r.length,v.filter(x=>x>0).length,v.reduce((a,b)=>a+b,0)/v.length,(v[Math.floor((v.length-1)/2)]+v[Math.floor(v.length/2)])/2);
 }
}
export function make(mode,h=3,width=1,days=2,raw=false){
 let prev=1,floor=0,streak=0,grace=0;
 const q=trace.map((row,i)=>{
 const k=i+cut,e=env[k],{gap,back,fall}=e,{sd,f}=feats[k],level=row[4],on=signal(e);
 const before=floor;
 streak=on?streak+1:0;
 let u=on?back:0;
 if(mode==='F'&&active(e))u=back*clip(.5+(gap+.03)/(2*width*Math.max(.001,sd)));
 if(mode==='G'&&on&&row[1]>=24&&ndx[k]<ndx[k-20])u=0;
 if(mode==='E'&&on)u*=clip(fall/(fall+e.days)*2);
 if(mode==='Simple')u=on&&(streak>=days||sd>=.025)?back:0;
 if(mode.startsWith('D')){
 const calm=sd<.015&&f>-.06;
 if(!on&&before>0&&signal(env[k-1]))grace=3;
 if(!active(e)||!calm||on||mode.includes('nograce'))grace=0;
 u=on&&(streak>=(mode.startsWith('D:')?days:3)||(!mode.includes('nogap')&&gap>.03)||(!mode.includes('novol')&&sd>=.025))?back:grace>0?Math.min(before,1/3):0;
 if(grace)grace--;
 }
 if(mode==='C'&&on&&back<before&&f>-.06)u=Math.max(back,before-.05);
 if(mode==='B'&&u<before)u=Math.max(u,before*Math.pow(.5,1/h));
 if(mode==='Wait'&&streak<days)u=0;
 if(mode==='Both'&&streak<days)u=0;
 if(mode==='Both'&&u<before)u=Math.max(u,before*Math.pow(.5,1/h));
 floor=u<.005&&mode!=='J'?0:u;
 const target=Math.max(level,floor);
 if(Math.abs(target-prev)>=.15||target===0||target===1)prev=target;
 return prev;
 });
 return raw?q:study(20,.05,.02,q).C40;
}
if(import.meta.main){
assert.deepEqual(make('J'),J);
const list={hold:full,base,J};
for(const key of ['B','C','D','E','F','G','Wait','Both'])list[key]=make(key);
for(const key of ['Dnograce','Dnogap','Dnovol','Dnogapnovol','Dnogracenogap'])list[key]=make(key);
assert.deepEqual(make('Simple',3,1,3),list.D);
list.Simple5=make('Simple',3,1,5);
const bench=run(J).z;
const hold=run(full).z;
const starts=dates.flatMap((d,i)=>i&&dates[i-1].slice(0,7)!==d.slice(0,7)?[i]:[]);
for(const [key,w] of Object.entries(list)){
 assert(w.every(x=>x>=0&&x<=1));
 const {z,count,rev,large,turn}=run(w);
 const sub=(s,l=0)=>stats(run(w,s,l).z,s);
 const worst=[60,120].map(d=>pct(Math.min(...starts.slice(d).map((j,i)=>(z[j]/z[starts[i]])**(12/d)-(hold[j]/hold[starts[i]])**(12/d)))));
 console.log('case',key,...stats(z),...sub(a),...sub(b),count,rev,large,turn,...sub(0,2),...sub(a,2),...stats(run(w,0,0,2).z),...worst);
 if(long)continue;
 const t=orders(w,a);let seed=37;
 const trials=Array.from({length:100},()=>{
 const due=Array(n).fill(-1);
 t.forEach((o,i)=>{const j=i+Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32));if(o&&j<n)due[j]=i;});
 let last=-1;
 return stats(sim(due.map(i=>i>last?t[last=i]:null),1,0,fill).z,a);
 });
 console.log('stress',key,...[0,1].map(i=>trials.map(x=>x[i]).sort((a,b)=>a-b)[50]),...stats(z,0,end('2025')),...[2008,2018,2020,2022,2025].map(y=>pct(z[end(String(y+1))]/z[end(String(y))]-1)));
}

for(const days of [1,2,3,4,5,7]){
 const w=make('D:',3,1,days),{z,count,rev}=run(w);
 console.log('delay',days,...stats(z),...stats(run(w,a).z,a),count,rev);
}
for(const key of ['J','D','Simple5']){
 const w=list[key],{z,trades}=run(w);
 const events=trades.filter(({i,diff},j)=>j&&i-trades[j-1].i<=5&&diff*trades[j-1].diff<0&&Math.min(Math.abs(diff),Math.abs(trades[j-1].diff))>=.30);
 const years=[];
 for(let y=long?1986:1999;y<=2026;y++){
 const i=Math.max(0,end(String(y))),j=end(String(y+1));
 const diff=pct(z[j]/z[i]-bench[j]/bench[i]);
 if(diff)years.push(y+'='+diff);
 }
 console.log('delta',key,events.length,years.join(' '));
}
}
