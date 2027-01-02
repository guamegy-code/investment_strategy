import {stitched} from './qqq_qr46.mjs';
import {a,calendarFor,test,dependencies,preparedRows,requiredMarketFields} from './qqq_qr41.mjs';
import {dates,stats,sim,at,closes} from './qqq_basics.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {parseYaml} from '../data-proxy/src/strategy-runtime.js';
const load=p=>parseYaml(readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const cfg=load('validation/qqq_qr60.yaml'),base=load('strategies/Q03_qqq_distributed_defense.yaml');
const fresh=process.env.QR60==='fresh';
const rolling=['years,start,end,case,cagr,mdd'];
const out=['start,case,cagr,mdd,trades,rev5,turnover,delay3CAGR,delay3MDD'],events=['start,case,bottom,qqq63,strategy63,strategyFall'];
const pct=x=>+(100*x).toFixed(2);
function make(k){
 const d=structuredClone(base);
 const weights=x=>({QQQ:x,BIL:'1 - ('+x+')'});
 if(k!=='Q03')d.target[4].when=cfg.credit;
 if(k==='B')d.target.splice(6,1);
 if(k==='61')for(const rule of d.state.trend_mode.rules)if(rule.set==='RECOVERY')rule.confirm=cfg.exit_confirm;
 if(k==='62'||k==='64')for(const [i,r] of d.target.entries()){
  if(k==='62'&&i<4)continue;
  r.weights=weights(cfg[k==='62'?'speed':'floor'].replaceAll('BASE','('+r.weights.QQQ+')'));
 }
 if(cfg.sleeves.includes(k)){
  if(k!=='valuation')d.state.cash.rules=[];
  const keep=k==='trend'?[0,6]:k==='credit'?[1,2,3,4,5]:[];
  d.target=d.target.filter((r,i)=>keep.includes(i)||i===7);
  if(k!=='credit')d.rebalance[0].when="target_deviation() >= 7.5% or weight_deviation('QQQ') <= -4%";
 }
 return d;
}
const data=stitched(),start=at('2000-03-10');
const full=preparedRows(base,dependencies(base,new Map([[base.strategy.id,base]])),data,requiredMarketFields(base));
assert.deepEqual(full.map(r=>r.date),dates.slice(start));
for(const r of full)for(const p of ['open','close'])r[p]=Object.fromEntries(Object.entries(r.valuationMarket).map(([t,v])=>[t,v[p]]));
for(const offset of fresh?['2003','2007','2010','2015','2020','2022'].map(at):[start,a]){
 const cal=!fresh&&offset===a?calendarFor(base):full.slice(offset-start);
 const parts=[];
 for(const k of fresh?['Q03','A','B']:['Q03','A','B','61','62','64',...cfg.sleeves,'63']){
  const d=make(k);
  const mix=k==='63';
  const path=mix?{z:dates.map((_,i)=>parts.reduce((s,p)=>s+p.z[i]/parts.length,0))}:test(d,1,false,cal,offset);
  const {z,t}=path;
  const metrics=mix?{}:sim(t);
  if(!mix)assert(metrics.z.every((v,i)=>Math.abs(v-z[i])<1e-7));
  if(cfg.sleeves.includes(k)){parts.push(path);continue;}
  const {count,rev,turn}=metrics;
  const perf=stats(z,offset);
  if(!fresh&&k==='Q03')assert.deepEqual(perf,offset===a?[20.65,-16.4]:[15.14,-16.93]);
  if(offset===start){
   const starts=dates.flatMap((d,i)=>i>=start&&d.slice(0,7)!==dates[i-1].slice(0,7)?[i]:[]);
   for(const n of [3,5,10])for(let j=0;j+n*12<starts.length;j++){
    const s=starts[j],e=starts[j+n*12];
    rolling.push([n,dates[s],dates[e],k,...stats(z,s,e)].join(','));
   }
  }
  const late=['',''];
  out.push([dates[offset],k,...perf,count,rev,turn,...late].join(','));
  const rets=[];
  for(const [peak,b] of [['2000-03-27','2002-10-09'],['2007-10-31','2009-03-09'],['2018-08-29','2018-12-24'],['2020-02-19','2020-03-16'],['2021-12-27','2022-11-03'],['2025-02-19','2025-04-08']]){
   if(at(peak)<offset)continue;
   const j=at(b),ret=pct(z[j+63]/z[j]-1);
   events.push([dates[offset],k,b,pct(closes[j+63].QQQ/closes[j].QQQ-1),ret,pct(z[j]/z[at(peak)]-1)].join(','));
   rets.push(ret);
  }
  console.log(out.at(-1),rets);
 }
}
for(const [name,lines] of [['qr60',out],['qr60-events',events],['qr60-windows',rolling]])if(lines.length>1)writeFileSync('docs/research/qqq-'+name+(fresh?'-fresh':'')+'.csv',lines.join('\n')+'\n');
