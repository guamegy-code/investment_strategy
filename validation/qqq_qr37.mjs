import {D} from './qqq_qr20.mjs';
import {make,events,active,ref,delta,report,unwind} from './qqq_qr36.mjs';
import {ndx,long,clip} from './qqq_qr04.mjs';
import {parseYaml,evaluate,run} from './qqq_qr28.mjs';
import {dates,at,stats,orders,sim} from './qqq_basics.mjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const cfg=parseYaml(readFileSync(new URL('qqq_qr37.yaml',import.meta.url),'utf8').replace(/^\uFEFF/,''));
const cut=ndx.length-dates.length,split=at('1999-03-10'),keys=Object.keys(cfg.score);
const sum=a=>a.reduce((s,x)=>s+x,0),mean=a=>sum(a)/a.length,round=x=>+x.toFixed(3);
const logs=ndx.map((p,i)=>i?Math.log(p/ndx[i-1]):0);
function scores(i,parameters){
 const end=i+cut+1,{trend:n,recent:k}=parameters;
 assert(end>n&&n>=2*k);
 const r=logs.slice(end-n,end),f=r.slice(-k),prior=r.slice(-2*k,-k);
 const energy=sum(r.map(x=>x*x));
 const state={
  efficiency:sum(r)/Math.max(1e-12,sum(r.map(Math.abs))),
  down_share:sum(r.map(x=>Math.min(0,x)**2))/Math.max(1e-12,energy),
  persistence:f.filter(x=>x<0).length/k,
  acceleration:(sum(prior)-sum(f))/Math.max(1e-12,Math.sqrt(energy*2*k/n))
 };
 const ctx={parameters,state,market:{},variables:{}};
 for(const key of keys)ctx.variables[key]=evaluate(cfg.score[key],ctx);
 return ctx.variables;
}
const sample=events.filter(i=>!long||i<split).map(i=>{
 const group=new Set();
 for(let j=i;active[j];j++)group.add(j);
 const z=run(make('Q02',{},group)).z;
 const impact=long?100*Math.log(ref.z[split-1]/z[split-1]):delta(ref.z,z);
 const t=ref.trades.findIndex(t=>t.i===i+1&&t.diff<0);
 const next=ref.trades[t+1];
 const fast=!!(t>=0&&next&&next.diff>0&&next.i-i-1<=5);
 return {i,impact,fast,good:impact>1e-8,...scores(i,cfg.parameters)};
});
const ranked=sample.slice().sort((a,b)=>b.impact-a.impact);
const exclude=new Set(ranked.slice(0,3).map(x=>x.i));
function auc(rows,key,label='good'){
 const pos=rows.filter(x=>x[label]),neg=rows.filter(x=>!x[label]);
 return round(mean(pos.flatMap(a=>neg.map(b=>a[key]>b[key]?1:a[key]===b[key]?.5:0))));
}
const groups=long?[sample]:[sample,sample.filter(x=>!exclude.has(x.i)),sample.filter(x=>dates[x.i]<'2012'),sample.filter(x=>dates[x.i]>='2012')];
for(const r of groups)console.log('AUC',r.length,r.filter(x=>x.good).length,...keys.map(k=>auc(r,k)));
if(!long){
 console.log('fast',sample.filter(x=>x.fast).length,...keys.map(k=>auc(sample,k,'fast')));
 for(const k of keys)console.log('means',k,...[true,false].map(b=>round(mean(sample.filter(x=>x.good===b).map(x=>x[k])))));
 console.log('top',ranked.slice(0,3).map(x=>[dates[x.i],...keys.map(k=>round(x[k]))]));
}
function candidate(key,parameters=cfg.parameters){
 return make('Q02',{},new Set(),i=>{
  const score=scores(i,parameters)[key];
  return evaluate(cfg.policy.factor,{parameters,state:{score},market:{}});
 });
}
assert.deepEqual(candidate('E',{...cfg.parameters,minimum:1}),make('Q02'));
for(const key of ['Q02',...keys]){
 const w=key==='Q02'?make(key):candidate(key);
 report(key,w);
}
// Constant exposure control matched to mean reduction at activation.
if(!long){
 const withoutTop=w=>{
  const skip=new Set();
  for(const i of exclude)for(let j=i;active[j];j++)skip.add(j);
  return run(make('Q02',{},skip,w)).z;
 };
 const benchmark=withoutTop(null);
 for(const key of keys){
  const weighted=fn=>sum(events.map(i=>(1-D[i])*fn(i)));
  const factor=i=>.5+.5*scores(i,cfg.parameters)[key];
  const average=weighted(factor)/weighted(()=>1);
  const ctrl=make('Q02',{},new Set(),()=>average);
  const z=run(ctrl).z;
  console.log('control',key,round(average),stats(z),round(delta(run(candidate(key)).z,z)),round(delta(withoutTop(factor),benchmark)));
 }
 const grid=[];
 for(const trend of [15,20,25])for(const recent of [3,5,7]){
  const parameters={...cfg.parameters,trend,recent};
  const r=sample.map(x=>({...x,...scores(x.i,parameters)}));
  for(const key of ['B','C','D','E']){
   if(['B','C'].includes(key)&&recent!==5)continue;
   const w=candidate(key,parameters),{z}=run(w);
   grid.push({key,trend,recent,gain:delta(z,ref.z),auc:auc(r,key),fast:auc(r,key,'fast')});
  }
 }
 for(const k of keys){
  const g=grid.filter(x=>x.key===k);
  console.log('range',k,g.length,...['gain','auc','fast'].map(f=>[round(Math.min(...g.map(x=>x[f]))),round(Math.max(...g.map(x=>x[f])))]));
 }
}
for(const g of groups)console.log('fast by sample',g.length,g.filter(x=>x.fast).length,auc(g,'D','fast'));
