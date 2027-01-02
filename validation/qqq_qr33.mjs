import {cases} from './qqq_qr29.mjs';
import {ndx,long} from './qqq_qr04.mjs';
import {parseYaml,evaluate,sets} from './qqq_qr28.mjs';
import {q,D} from './qqq_qr20.mjs';
import {feats} from './qqq_qr12.mjs';
import {dates,at,orders,sim,stats} from './qqq_basics.mjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const cfg=parseYaml(readFileSync(new URL('qqq_qr33.yaml',import.meta.url),'utf8').replace(/^\uFEFF/,''));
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
// Anchor at the last Q02 sell. Never slow a decrease or sell solely because confidence faded.
function make(key,horizon=5,minimum=.5){
 const parameters={...cfg.parameters,horizon,minimum};
 let sale=-Infinity,anchor=1,peak=1,low=1,previous=1,streak=0,trend=0,fade=0;
 return base.map((goal,i)=>{
  const j=i+cut,price=ndx[j];
  if(goal<base[i-1]){
   sale=i;anchor=goal;peak=Math.max(...ndx.slice(Math.max(0,j-19),j+1));low=price;
   streak=0;
   trend=+(q[i]<1);fade=+(D[i]!==q[i]);
  }
  low=Math.min(low,price);
  streak=goal>anchor?streak+1:0;
  if(i-sale>=horizon||goal<=previous)return previous=goal;
  const state={trend,fade,days:i-sale,anchor,goal,previous,peak,low,price,streak,sd:feats[j].sd,move:feats[j].f};
  const ctx={market:{},parameters,state,variables:{}};
  for(const [name,e] of Object.entries(cfg.variables))ctx.variables[name]=evaluate(e,ctx);
  state.fraction=evaluate(cfg.fraction[key],ctx);
  state.target=state.fraction===1?goal:Math.max(previous,evaluate(cfg.policy.target,ctx));
  if(evaluate(cfg.policy.change,ctx))previous=state.target;
  assert(previous>=0&&previous<=goal);
  return previous;
 });
}
const simulate=(w,s=0,l=0,c=1)=>sim(orders(w,s),c,l);
const ref=simulate(base);
if(!long)assert.deepEqual(stats(ref.z),[15.04,-33.15]);
function activity({trades,count,rev,turn}){
 const groups=[];
 for(const {i,diff} of trades){
  const last=groups.at(-1);
  if(last&&last.end===i-1&&last.diff*diff>0){last.end=i;last.diff+=diff;}
  else groups.push({i,end:i,diff});
 }
 const big=groups.filter(({i,diff},k)=>{
  const t=groups[k-1];
  return t&&i-t.end<=5&&t.diff*diff<0&&Math.min(Math.abs(diff),Math.abs(t.diff))>=.30;
 });
 return [count,rev,big.length,round(unwind(trades)),turn];
}
if(!long){
 const table={};
 ref.trades.forEach(({i,diff},k)=>{
  const t=ref.trades[k-1];
  if(!t||i-t.i>5||diff*t.diff>=0)return;
  const j=(diff>0?t.i:i)-1;
  const reason=base[j]<sets.N[j]-1e-8?'cap':D[j]!==q[j]?'fade':q[j]<1?'trend':'other';
  const label=(diff>0?'sell-buy ':'buy-sell ')+reason;
  table[label]=(table[label]||0)+1;
 });
 console.log(table);
}
for(const key of ['Q02','D','A','B','C','light','wait','confirm','trend','fade']){
 const w=key==='Q02'?base:make(key);
 const r=simulate(w);
 if(long){console.log(key,stats(r.z),stats(r.z,0,at('1999-03-10')-1));continue;}
 const sub=(s,l=0)=>stats(simulate(w,s,l).z,s);
 console.log(key,stats(r.z),activity(r),'BIL',...[0,1,2].map(l=>sub(start,l)),'2012',sub(at('2012')),'2x',stats(simulate(w,0,0,2).z));
}
if(!long)for(const key of ['wait','confirm','trend','fade']){
 for(const h of [3,5,7]){
  const w=make(key,h),r=simulate(w);
  const years=[];
  for(let y=1999;y<=2026;y++){
   const a=Math.max(0,at(String(y))-1),b=y===2026?w.length-1:at(String(y+1))-1;
   years.push([y,100*Math.log((r.z[b]/r.z[a])/(ref.z[b]/ref.z[a]))]);
  }
  years.sort((a,b)=>b[1]-a[1]);
  console.log(key,h,stats(r.z),activity(r),years[0][0],round(years[0][1]),round(years.slice(1).reduce((s,x)=>s+x[1],0)));
 }
}

if(!long)for(const w of [base,make('wait',7),make('D'),make('B')]){
 const {trades}=simulate(w);
 console.log('matched',...[5,6,10,20].map(d=>round(unwind(trades,d))));
}
