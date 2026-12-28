import assert from 'node:assert/strict';
import {safe,base,model,trial,matched,vol} from './kospi_continuous.mjs';
import {fixed,buffered,k04,activity,mid,fast,crisis,performance} from './kospi_whipsaw.mjs';
import {simulate,dates,stats} from './kospi_relative.mjs';
const raw=fixed(30);
assert.deepEqual(base,buffered(raw,{floor:1/3,early:i=>mid[i]>.03,earlyDays:2}));
assert.deepEqual(safe,base.map(x=>[1,2/3,.5,1/3,0].find(q=>q<=x)));
assert.deepEqual(matched,buffered(raw,{floor:1/3,early:i=>mid[i]>0,earlyDays:2}));
const cap=(x,ceiling)=>x.map((w,i)=>crisis[i]?Math.min(w,ceiling):w);
const bounded=cap(trial,.75);
const clip=x=>Math.max(0,Math.min(1,x));
const trend=mid.map((g,i)=>clip(.5+(g+fast[i])/(6*vol[i])));
function score({mix=1,band=.15,partial=false,source=bounded}={}){
 let target;
 return source.map((x,i)=>{
  const active=!partial||(x>0&&x<1);
  const y=active&&!crisis[i]?x+mix*(trend[i]-x):x;
  if(!i||crisis[i]!==crisis[i-1]||Math.abs(y-target)>=band||
    (x!==source[i-1]&&(y===0||y===1)))target=y;
  return target;
 });
}
function show(label,w){
 const v=simulate(w),m=activity(w);
 console.log(label,...stats(v),m.changes,m.mass,m.buyback,m.directBack,m.large,...[1,2].flatMap(d=>stats(simulate([...Array(d).fill(0),...w.slice(0,-d)]))));
}
if(import.meta.main){
console.log('name CAGR MDD changes mass buyback direct large D1 DD1 D2 DD2');
for(const [name,w] of Object.entries({k04,safe,base,matched,trial,bounded}))show(name,w);
for(const mix of [.25,.5,1])for(const band of [.15,.25])for(const partial of [false,true])show([mix,band,partial].join('/'),score({mix,band,partial}));
for(const ceiling of [.5,.6,.7,.8,.9])show('cap'+ceiling,cap(trial,ceiling));
}

// Intent at close i is eligible at open i+1+wait[i]. A newer order supersedes it.
function pending(w,wait){
 let live=0,due=-1,goal=0,cancel=0;
 const filled=w.map((x,i)=>{
  if(x!==w[i-1]){
   if(due>=0)cancel++;
   goal=x;due=goal===live?-1:i+wait[i];
  }
  if(i===due){live=goal;due=-1;}
  return live;
 });
 return {filled,cancel};
}
assert.deepEqual(pending([1,0,1,1],[0,1,0,0]),{filled:[1,1,1,1],cancel:1});
assert.deepEqual(pending([1,0,.5,.5],[0,2,1,0]).filled,[1,1,1,.5]);
assert.deepEqual(pending(trial,dates.map(()=>0)).filled,trial);
const hybrid=score({partial:true,mix:.25,band:.25});
const balanced=score({partial:true,mix:.25,band:.25,source:safe});
const noDepth=model({shock:0});
const plain=score({partial:true,mix:.25,band:.25,source:base});
const modes={k04,safe,trial,bounded,hybrid,balanced,plain,noDepth};
for(const w of Object.values(modes))assert.ok(w.every(x=>x>=0&&x<=1));
assert.ok(balanced.every((x,i)=>safe[i]!==0&&safe[i]!==1||x===safe[i]));
assert.ok(balanced.every((x,i)=>!crisis[i]||x===safe[i]));
export {balanced,score,trend,pending};
if(import.meta.main){
const epoch=dates.findIndex(d=>d>='1999')-1;
for(const [name,w] of Object.entries(modes)){
 console.log('since1999',name,stats(simulate(w),epoch),'double',stats(simulate(w,2)),JSON.stringify(activity(w)));
}
for(const [k,w] of Object.entries({balanced,plain}))show(k,w);
for(const mix of [.15,.2,.25,.3,.35])for(const band of [.15,.2,.25,.3])show('safeScore/'+mix+'/'+band,score({partial:true,mix,band,source:safe}));
for(const [name,w] of Object.entries(modes)){
 const v=simulate(w);
 console.log('metrics',name,JSON.stringify(performance(v)),activity(w).changes,activity(w).directBack);
}
for(const [name,w] of Object.entries({trial,bounded,hybrid})){
 const ref=name==='hybrid'?score({partial:true,mix:.25,band:.25,source:noDepth}):noDepth;
 const episodes=[];
 for(let i=0;i<w.length;i++)if(crisis[i]&&!crisis[i-1]){
  let end=i;while(crisis[end])end++;
  const test=w.slice();
  for(let j=i;j<end;j++)test[j]=ref[j];
  episodes.push([dates[i],stats(simulate(test))[0]]);
 }
 console.log('events',name,episodes.length,JSON.stringify(episodes.sort((x,y)=>x[1]-y[1])),
  'fixed2008+2026',stats(simulate(w.map((x,i)=>crisis[i]&&/^(2008|2026)/.test(dates[i])?ref[i]:x))));
}
if(process.argv.includes('--stress')){
 let seed=20261228;
 function rand(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;}
 const q=(v,p)=>v.slice().sort((a,b)=>a-b)[Math.floor(p*v.length)];
 for(const [p0,p1] of [[.7,.9],[.4,.8]]){
  const schedules=Array.from({length:150},()=>dates.map(()=>{const u=rand();return u<p0?0:u<p1?1:2;}));
  let reference;
  for(const [name,w] of Object.entries(modes)){
   const vs=schedules.map(wait=>{
    const {filled,cancel}=pending(w,wait);
    return [...stats(simulate(filled)),cancel,activity(filled).buyback];
   });
   if(name==='safe')reference=vs;
   console.log('latency',p0,name,...[0,1,2,3].map(k=>[.1,.5,.9].map(p=>q(vs.map(v=>v[k]),p)).join('/')),
     reference?vs.filter(([r,d],i)=>r>reference[i][0]&&d>reference[i][1]).length:'-');
  }
 }
}
}

