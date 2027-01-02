import {daily} from './qqq_qr14.mjs';
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {candidate,age} from './qqq_qr16.mjs';
import {x,indicators} from './qqq_qr15.mjs';
import {feats} from './qqq_qr12.mjs';
import {study} from './qqq_qr13.mjs';
import {ndx,run,long,fill,clip} from './qqq_qr04.mjs';
import {dates,stats,at,end,full,pct,orders,sim} from './qqq_basics.mjs';
const n=dates.length,cut=ndx.length-n,a=at('2007-05-30'),b=at('2012');
let ema=ndx[0];
const env=ndx.map((v,i)=>{
 ema+=2/56*(v-ema);
 const p=ndx.slice(Math.max(0,i-119),i+1),min=Math.min(...p),low=p.lastIndexOf(min),high=Math.max(...p.slice(0,low+1));
 const depth=1-min/high,back=depth?clip((v-min)/(high-min)):0;
 return {fall:low-p.slice(0,low+1).lastIndexOf(high),gap:v/ema-1,depth,back,days:p.length-low-1};
});
function model(mode='base',depthMin=.15,window=40,fallLimit=window,bound=-.03){
 let prev=1,level=1,prior=1,lock=0,armed=false;
 const trace=[];
 const q=x.map((base,i)=>{
 const {regime}=indicators[i],{gap,depth,back,days}=env[i],{f,sd}=feats[i];
 let u=base;
 const defense=age[i]>=24&&u>0&&u<1;
 if(defense)u*=regime;
 const h=u<level?(defense?1+6*regime:7):1;
 level=u+(level-u)*Math.pow(.5,1/h);
 if(Math.abs(level-u)<.005)level=u;
 let t=level;
 const active=depth>=depthMin&&days>0&&days<=window;
 if(mode==='B'&&active&&f>0&&t<prev)t=prev;
 if(mode==='C'&&active)t=Math.max(t,back);
 if(mode==='D'){
  if(prior<.5&&level>=.5&&sd>=.025)lock=20;
  if(gap<-.03||level===0)lock=0;
  if(lock>0){t=1;lock--;}
 }
 if(mode==='E'&&active){
  const ratio=back*env[i].fall/days;
  t=Math.max(t,back*clip(ratio));
 }
 if(mode==='F'&&active&&env[i].fall<=fallLimit&&gap>=bound)t=Math.max(t,back);
 if(mode==='H'&&active&&gap>=-.03)t=Math.max(t,back*clip(2-env[i].fall/window));
 if(mode==='I'&&active&&gap>=-.03&&f>0&&level<prev)t=prev;
 if(mode==='K'){
  if(!active||gap<-.06)armed=false;
  else if(gap>=-.03)armed=true;
  if(armed)t=Math.max(t,back);
 }
 prior=level;
 if(Math.abs(t-prev)>=.15||t===1||t===0)prev=t;
 if(i>=cut)trace.push([ndx[i],age[i],base,u,level,prev,depth,back,days,gap]);
 return prev;
 }).slice(-n);
 const w=study(20,.05,.02,q).C40;
 return {w,trace};
}
export {model,env};
if(import.meta.main){
const {w:ref,trace}=model();
assert.deepEqual(ref,candidate('E'));
if(!long){
 const rows=dates.flatMap((d,i)=>d>='2025-02-19'&&d<='2025-07-31'?[[d,...trace[i],ref[i],ref[i-1]]]:[]);
 writeFileSync('tmp/qr17-daily.csv',['date,ndx,age,raw,afterK06,level,accepted,depth,recovered,daysAfterLow,ema55Gap,signal,openTarget',...rows.map(r=>r.join(','))].join('\n'));
 for(const [d,p,days,base,u,l,q,depth,back,lag,gap,w,old] of rows)if(w!==old||['2025-04-08','2025-04-09','2025-04-30','2025-05-30'].includes(d))console.log(d,days,...[base,u,l,q,w,depth,back,gap].map(pct));
}

const list={hold:full,ref};

list.Q01=daily(x);
for(const k of 'BCDEFHI')list[k]=model(k).w;
const events=[['2000-03-27','2002-10-09'],['2007-10-31','2008-11-20'],['2018-08-29','2018-12-24'],['2020-02-19','2020-03-16'],['2021-12-27','2022-11-03'],['2025-02-19','2025-04-08']].map(([u,v])=>[at(u),at(v)]);
list.J=model('F',.15,40,120).w;list.K=model('K').w;
const bench=run(ref).z;
const starts=dates.flatMap((d,i)=>i&&dates[i-1].slice(0,7)!==d.slice(0,7)?[i]:[]);
const hold=run(full).z;
for(const [key,w] of Object.entries(list)){
 assert(w.every(v=>v>=0&&v<=1));
 const {z,count,rev,large,turn}=run(w);
 const sub=(s,l=0)=>stats(run(w,s,l).z,s);
 const worst=[60,120].map(d=>pct(Math.min(...starts.slice(d).map((j,i)=>(z[j]/z[starts[i]])**(12/d)-(hold[j]/hold[starts[i]])**(12/d)))));
 console.log('case',key,...stats(z),...sub(a),...sub(b),count,rev,large,turn,...sub(0,2),...sub(a,2),...stats(run(w,0,0,2).z),...worst);
 if(long)continue;
 console.log('episode',key,...events.map(([i,j])=>[j,j+63].map(t=>pct(z[t]/z[i]-bench[t]/bench[i])).join('/')));
 const t=orders(w,a);let seed=37;
 const trials=Array.from({length:100},()=>{
 const due=Array(n).fill(-1);
 t.forEach((o,i)=>{const j=i+Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32));if(o&&j<n)due[j]=i;});
 let last=-1;
 return stats(sim(due.map(i=>i>last?t[last=i]:null),1,0,fill).z,a);
 });
 console.log('stress',key,...[0,1].map(i=>trials.map(x=>x[i]).sort((a,b)=>a-b)[50]),...stats(z,0,end('2025')),...[2008,2018,2020,2022,2025].map(y=>pct(z[end(String(y+1))]/z[end(String(y))]-1)));
}

for(const k of ['F','H','I','J','K']){
 const w=list[k],z=run(w).z;
 const years=[];
 for(let y=long?1986:1999;y<=2026;y++){
 const i=Math.max(0,end(String(y))),j=end(String(y+1));
 const diff=pct(z[j]/z[i]-bench[j]/bench[i]);
 if(diff)years.push(y+'='+diff);
 }
 console.log('years',k,years.join(' '));
}
for(const depth of [.10,.15,.20])for(const days of [20,40,60,80,120]){
 const w=model('F',depth,40,days).w,{z,count,rev}=run(w);
 console.log('sweep',depth,days,...stats(z),...stats(z,0,end('2025')),...stats(run(w,a).z,a),count,rev,pct(z[end('2026')]/z[end('2025')]-1));
}


for(const k of ['ref','J','K']){
 const {trades,rev}=run(list[k]);
 const sizes=trades.flatMap(({i,diff},j)=>j&&i-trades[j-1].i<=5&&diff*trades[j-1].diff<0?[Math.min(Math.abs(diff),Math.abs(trades[j-1].diff))]:[]).sort((a,b)=>a-b);
 assert.equal(rev,sizes.length);
 console.log('size',k,pct(sizes[Math.floor(rev/2)]),sizes.filter(x=>x>=.3).length,pct(sizes.at(-1)));
}
for(const bound of [-.05,-.04,-.03,-.02,-.01,0]){
 const w=model('F',.15,40,120,bound).w,{z,count,rev}=run(w);
 console.log('gap',bound,...stats(z),...stats(run(w,a).z,a),count,rev);
}
}
