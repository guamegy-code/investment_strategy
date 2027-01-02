import {stitched} from './qqq_qr46.mjs';
import {a,calendarFor,test,dependencies,preparedRows,requiredMarketFields} from './qqq_qr41.mjs';
import {dates,stats,sim,at,closes} from './qqq_basics.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {parseYaml} from '../data-proxy/src/strategy-runtime.js';
const load=p=>parseYaml(readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const cfg=load('validation/qqq_qr55.yaml'),base=load('strategies/Q03_qqq_distributed_defense.yaml');
const extra=process.env.QR55==='pair';
const out=['start,case,cagr,mdd,trades,rev5,turnover,delay3CAGR,delay3MDD'],events=['start,case,bottom,qqq63,strategy63,strategyFall'];
const pct=x=>+(100*x).toFixed(2);
function make(k){
 const d=structuredClone(base);
 const weights=x=>({QQQ:x,BIL:'1 - ('+x+')'});
 if(k==='valuation')d.state.cash.rules=[];
 if(k==='credit'||k==='structure')d.target[4].when=cfg[k+'_only'];
 for(const [name,field] of Object.entries({deep:'deep_guard',finance:'financial_guard',relative:'relative_defense'}))
  if(k===name)d.state[field].rules=[];
 if(k==='bear')d.target.splice(0,1);
 if(k==='pair')d.target[4].when=cfg.structure_only;
 if(k==='recovery'||k==='pair')d.target.splice(6,1);
 if(k==='56')d.state.credit_guard.rules.push(cfg.credit_exit);
 if(k==='57'){
  d.state.age=cfg.age;
  d.state.adjusted={initial:1,rules:[{otherwise:true,set:cfg.decay}]};
  for(const r of d.target)for(const t in r.weights)r.weights[t]=r.weights[t].replaceAll('state.valuation_limit','state.adjusted');
 }
 if(k==='58')d.target[0].weights=weights(cfg.bear);
 if(k==='59')d.target.splice(4,4,{weights:weights(cfg.combined)});
 return d;
}
for(const long of [false,true]){
 const offset=long?at('2000-03-10'):a,data=long?stitched():null;
 let ref;
 for(const k of extra?['Q03','structure','pair']:['Q03','credit','deep','finance','bear','relative','valuation','structure','recovery','56','57','58','59']){
  const d=make(k);
  const cal=long?preparedRows(d,dependencies(d,new Map([[d.strategy.id,d]])),data,requiredMarketFields(d)):calendarFor(d);
  assert.deepEqual(cal.map(r=>r.date),dates.slice(offset));
  if(long)for(const r of cal)for(const p of ['open','close'])r[p]=Object.fromEntries(Object.entries(r.valuationMarket).map(([t,v])=>[t,v[p]]));
  const {z,t}=test(d,1,false,cal,offset);
  const {count,rev,turn,z:check}=sim(t);
  assert(check.every((v,i)=>Math.abs(v-z[i])<1e-7));
  const perf=stats(z,offset);
  if(k==='Q03')assert.deepEqual(perf,long?[15.14,-16.93]:[20.65,-16.4]);
  if(k==='Q03')ref=z;
  if(extra&&long){const years={};for(let i=offset+1;i<z.length;i++){const y=dates[i].slice(0,4);years[y]=(years[y]||0)+Math.log(z[i]/z[i-1]*ref[i-1]/ref[i]);} console.log(k,Object.entries(years).filter(([,x])=>Math.abs(x)>.0001).map(([y,x])=>y+'='+pct(x)).join(' '));}
  const late=!extra&&(long||k.length!==2&&k!=='Q03')?['','']:stats(test(d,3,false,cal,offset).z,offset);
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
for(const [name,lines] of [['qr55',out],['qr55-events',events]])writeFileSync('docs/research/qqq-'+name+(extra?'-pair':'')+'.csv',lines.join('\n')+'\n');
