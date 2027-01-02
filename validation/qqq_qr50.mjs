import {stitched} from './qqq_qr46.mjs';
import {a,calendarFor,test,dependencies,preparedRows,requiredMarketFields} from './qqq_qr41.mjs';
import {dates,stats,sim,at,closes} from './qqq_basics.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {parseYaml} from '../data-proxy/src/strategy-runtime.js';
const load=p=>parseYaml(readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const cfg=load('validation/qqq_qr50.yaml'),base=load('strategies/Q03_qqq_distributed_defense.yaml');
const out=['start,case,cagr,mdd,trades,rev5,turnover,delay3CAGR,delay3MDD'],events=['start,case,bottom,qqq63,strategy63'];
const pct=x=>+(100*x).toFixed(2);
function make(k){
 const d=structuredClone(base);
 if(k==='54')return cfg.independent;
 if(k==='50'){
  d.variables.ratio=cfg.ratio;
  Object.assign(d.state,cfg.direction);
 }
 if(k==='52')Object.assign(d.state,cfg.speed);
 if(k==='51H')d.state.release=cfg.sticky;
 if(['51','52','53','51H'].includes(k)){
  for(const [i,r] of d.target.entries()){
   if(i<4)continue;
   const part=k==='51H'?'state.release':k==='53'?"("+cfg.price+") * count(state.trend_mode == 'BULL')":k==='52'?cfg.bounce:cfg.price;
   const x=cfg.restore.replaceAll('BASE','('+r.weights.QQQ+')').replace('PART',part);
   r.weights={QQQ:x,BIL:'1 - ('+x+')'};
  }
 }
 return d;
}
for(const long of [false,true]){
 const offset=long?at('2000-03-10'):a,data=long?stitched():null;
 for(const k of ['Q03','50','51','52','53','54','51H']){
  const d=make(k);
  const cal=long?preparedRows(d,dependencies(d,new Map([[d.strategy.id,d]])),data,requiredMarketFields(d)):calendarFor(d);
  assert.deepEqual(cal.map(r=>r.date),dates.slice(offset));
  if(long)for(const r of cal)for(const p of ['open','close'])r[p]=Object.fromEntries(Object.entries(r.valuationMarket).map(([t,v])=>[t,v[p]]));
  const {z,t}=test(d,1,false,cal,offset);
  const {count,rev,turn,z:check}=sim(t);
  assert(check.every((v,i)=>Math.abs(v-z[i])<1e-7));
  const perf=stats(z,offset);
  if(k==='Q03')assert.deepEqual(perf,long?[15.14,-16.93]:[20.65,-16.4]);
  const late=long?['','']:stats(test(d,3,false,cal,offset).z,offset);
  out.push([dates[offset],k,...perf,count,rev,turn,...late].join(','));
  const rets=[];
  for(const b of ['2018-12-24','2020-03-16','2022-11-03','2025-04-08']){
   const j=at(b),ret=pct(z[j+63]/z[j]-1);
   events.push([dates[offset],k,b,pct(closes[j+63].QQQ/closes[j].QQQ-1),ret].join(','));
   rets.push(ret);
  }
  console.log(out.at(-1),rets);
 }
}
for(const [name,lines] of [['qr50',out],['qr50-events',events]])writeFileSync('docs/research/qqq-'+name+'.csv',lines.join('\n')+'\n');
