import {cases} from './qqq_qr29.mjs';
import {ndx,long} from './qqq_qr04.mjs';
import {parseYaml,evaluate} from './qqq_qr28.mjs';
import {q} from './qqq_qr20.mjs';

import {dates,at,orders,sim,stats} from './qqq_basics.mjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const cfg=parseYaml(readFileSync(new URL('qqq_qr35.yaml',import.meta.url),'utf8').replace(/^\uFEFF/,''));
const base=cases.vol5,cut=ndx.length-base.length,start=at('2007-05-30');
const round=x=>+x.toFixed(3);
// Match opposite fills FIFO within five sessions, using each unit at most once.
function unwind(trades,days=5){
 let open=[],sum=0;
 for(const {i,diff} of trades){
  open=open.filter(t=>i-t.i<=days);
  let left=diff;
  while(open.length&&left*open[0].left<0){
   const size=Math.min(Math.abs(left),Math.abs(open[0].left));
   const signed=Math.sign(left)*size;
   sum+=size;left-=signed;open[0].left+=signed;
   if(!open[0].left)open.shift();
  }
  if(left)open.push({i,left});
 }
 return sum;
}
assert.equal(unwind([{i:1,diff:1},{i:6,diff:-.5},{i:7,diff:-.5}]),.5);
import {build} from './qqq_qr24.mjs';
import {env} from './qqq_qr17.mjs';

const trace=[];
assert.deepEqual(build('SDRV',{trace}),q);
const route=base.map((w,i)=>i&&w>base[i-1]?(q[i]>q[i-1]?(trace[i].floor?'rebound':'trend'):'release'):'');
const ref=sim(orders(base));
function reason(i){
 const e=env[i+cut];
 if(trace[i].floor)return 'lower';
 if(!e.days)return 'low';
 if(e.days>40)return 'expiry';
 if(e.depth<.15)return 'depth';
 if(e.gap<-.03)return 'ema';
 if(trace[i].level>=e.back)return 'trend';
 return 'confirmation';
}
const exits=[];
for(let k=1;k<ref.trades.length;k++){
 const t=ref.trades[k],u=ref.trades[k-1];
 if(t.diff>=0||u.diff<=0||route[u.i-1]!=='rebound'||t.i-u.i>5)continue;
 const i=t.i-1;
 exits.push(i);
 if(!long)console.log(dates[i],t.i-u.i,reason(i),round(base[i-1]),round(base[i]),round(env[cut+i].gap));
}
if(!long)assert.equal(exits.length,14);
// Only the first reduction after a rebound buy can be softened.
// Any new target cancels the old plan. A retained amount never creates a purchase.
function make(key,days=5,limit=.05){
 const parameters={...cfg.parameters,days,limit};
 let entry=-1,sale=-1,before=0,peak=0,expired=0,previous=1;
 return base.map((goal,i)=>{
  const j=i+cut,price=ndx[j];
  if(entry>=0||sale>=0)peak=Math.max(peak,price);
  if(i&&goal!==base[i-1]){
   sale=-1;
   if(goal<base[i-1]&&entry>=0&&q[i]<q[i-1]){
    sale=i;before=base[i-1];expired=+(reason(i)==='expiry');
   }
   entry=route[i]==='rebound'?i:-1;
   if(entry>=0)peak=price;
  }
  if(sale<0||i-sale>=days||env[j].days===0){
   sale=-1;return previous=goal;
  }
  const state={level:trace[i].level,prior:trace[i-1].level,goal,before,expired,age:i-sale,draw:1-price/peak,gap:env[j].gap};
  const ctx={state,parameters,variables:{},market:{}};
  for(const [k,e] of Object.entries(cfg.variables))ctx.variables[k]=evaluate(e,ctx);
  state.keep=evaluate(cfg.retain[key],ctx);
  const next=evaluate(cfg.policy.desired,ctx);
  if(!state.keep){sale=-1;return previous=goal;}
  if(previous-next>=parameters.band)previous=next;
  assert(previous>=goal&&previous<=before);
  return previous;
 });
}
const run=(w,s=0,l=0)=>sim(orders(w,s),1,l);
function report(key,w){
 const {z,trades,count,rev}=run(w);
 if(long){console.log(key,stats(z),stats(z,0,at('1999-03-10')-1));return;}
 const sub=(s,l=0)=>stats(run(w,s,l).z,s);
 const gaps=[];
 for(let i=0;i<w.length;){
  if(w[i]===base[i]){i++;continue;}
  const s=i;
  while(i<w.length&&w[i]!==base[i])i++;
  const stop=Math.min(i+1,w.length-1);
  gaps.push([dates[s],100*Math.log((z[stop]/z[s])/(ref.z[stop]/ref.z[s]))]);
 }
 gaps.sort((a,b)=>b[1]-a[1]);
 const sum=100*Math.log(z.at(-1)/ref.z.at(-1));
 console.log(key,stats(z),count,rev,round(unwind(trades)),round(unwind(trades,10)),...[0,1,2].map(l=>sub(start,l)),sub(at('2012')),gaps.length,round(sum),round(sum-(gaps[0]?.[1]||0)),gaps.at(-1)?.[0],round(gaps.at(-1)?.[1]||0));
}
report('Q02',base);
for(const key of Object.keys(cfg.retain))report(key,make(key));

if(!long){
 for(const key of ['A','B','C','D','E','bridge']){
  for(const days of [2,3,5,7,10]){
   const w=make(key,days),{z,trades}=run(w);
   console.log('duration',key,days,...stats(z),trades.length,round(unwind(trades)),round(100*Math.log(z.at(-1)/ref.z.at(-1))));
  }
 }
}
