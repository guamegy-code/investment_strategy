import {cases} from './qqq_qr29.mjs';
import {ndx,long} from './qqq_qr04.mjs';
import {parseYaml,evaluate,sets} from './qqq_qr28.mjs';
import {q,D} from './qqq_qr20.mjs';
import {feats} from './qqq_qr12.mjs';
import {dates,at,orders,sim,stats} from './qqq_basics.mjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const cfg=parseYaml(readFileSync(new URL('qqq_qr34.yaml',import.meta.url),'utf8').replace(/^\uFEFF/,''));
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
import {compileSeries,preparePriceIndicators} from '../data-proxy/src/price-indicators.js';
import {input} from './qqq_qr28.mjs';
const trace=[];
assert.deepEqual(build('SDRV',{trace}),q);
const {compiled}=compileSeries(cfg);
const rows=preparePriceIndicators(input,['^NDX'],{NDX:new Set(['close'])},'',{},cfg).data['^NDX'].slice(-base.length);
const features=rows.map(row=>{
 const ctx={market:{NDX:row},parameters:cfg.parameters,variables:{}};
 for(const [k,e] of Object.entries(compiled.variables)){
  const v=evaluate(e,ctx);
  ctx.variables[k]=Number.isFinite(v)?v:0;
 }
 return ctx.variables;
});
const route=base.map((w,i)=>i&&w>base[i-1]?(q[i]>q[i-1]?(trace[i].floor?'rebound':'trend'):'release'):'');
const ref=sim(orders(base));
if(!long){
 assert.deepEqual(stats(ref.z),[15.04,-33.15]);
 for(const name of ['trend','rebound','release']){
  const entries=ref.trades.filter(t=>t.diff>0&&route[t.i-1]===name);
  const rev=entries.filter(t=>{
   const next=ref.trades[ref.trades.indexOf(t)+1];
   return next&&next.diff<0&&next.i-t.i<=5;
  });
  console.log(name,entries.length,rev.length,rev.filter(t=>{
   const i=ref.trades[ref.trades.indexOf(t)+1].i-1;
   return base[i]>=sets.N[i]-1e-8&&D[i]===q[i]&&q[i]<1;
  }).length);
 }
}
function make(key,minimum=.5,days=5){
 let previous=1,anchor=1,since=-Infinity,name='';
 const parameters={...cfg.parameters,minimum};
 return base.map((goal,i)=>{
  if(goal<base[i-1]){name='cancel';previous=Math.min(previous,goal);}
  if(goal<=previous||(!route[i]&&name==='cancel'))return previous;
  if(route[i]){anchor=previous;since=i;name=route[i];}
  if(days===Infinity&&!route[i])return previous;
  if(name==='release'||i-since>=days)return previous=goal;
  const state={previous,anchor,goal,rebound:+(name==='rebound'),trend:+(name==='trend')};
  const ctx={state,parameters,variables:features[i],market:{}};
  state.score=evaluate(cfg.score[key],ctx);
  state.desired=evaluate(cfg.policy.desired,ctx);
  if(evaluate(cfg.policy.buy,ctx))previous=goal-state.desired<.005?goal:state.desired;
  assert(previous<=goal&&previous>=0);
  return previous;
 });
}
const run=(w,s=0,l=0)=>sim(orders(w,s),1,l);
function report(key,w){
 const {z,trades,count,rev}=run(w);
 if(long){console.log(key,stats(z),stats(z,0,at('1999-03-10')-1));return;}
 const sub=(s,l=0)=>stats(run(w,s,l).z,s);
 let missed=0,saved=0;
 for(let i=1;i<z.length;i++){
  const d=100*Math.log((z[i]/z[i-1])/(ref.z[i]/ref.z[i-1]));
  if(d<0)missed-=d;else saved+=d;
 }
 console.log(key,stats(z),count,rev,round(unwind(trades)),round(unwind(trades,10)),round(missed),round(saved),...[0,1,2].map(l=>sub(start,l)),sub(at('2012')));
}
report('Q02',base);
for(const key of Object.keys(cfg.score))report(key,make(key));
for(const key of ['A','AC'])for(const minimum of [.25,.5,.75]){
 const w=make(key,minimum,Infinity);
 report(key+minimum,w);
 if(long)continue;
 const {z}=run(w);
 const years=[];
 for(let y=1999;y<=2026;y++){
  const a=Math.max(0,at(String(y))-1),b=y===2026?w.length-1:at(String(y+1))-1;
  years.push([y,100*Math.log((z[b]/z[a])/(ref.z[b]/ref.z[a]))]);
 }
 years.sort((a,b)=>b[1]-a[1]);
 console.log('best/rest',years[0][0],round(years[0][1]),round(years.slice(1).reduce((s,v)=>s+v[1],0)),stats(sim(orders(w),2).z));
}
if(!long){
 const entries=ref.trades.filter(t=>t.diff>0&&route[t.i-1]==='rebound');
 const hold=run(base.map(()=>1)).z;
 for(const [key,w] of [['A',make('A')],['AC',make('AC')],['half',make('A',.5,Infinity)]]){
  const z=run(w).z;
  for(const up of [true,false]){
   const rows=entries.filter(({i})=>i+4<z.length&&(hold[i+4]>hold[i-1])===up);
   const mean=rows.reduce((s,{i})=>s+100*(z[i+4]/z[i-1]-ref.z[i+4]/ref.z[i-1]),0)/rows.length;
   console.log(key,up,rows.length,round(mean));
  }
 }
}
