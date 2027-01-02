import {stitched} from './qqq_qr46.mjs';
import {a,input,test,dependencies,preparedRows,requiredMarketFields} from './qqq_qr41.mjs';
import {dates,stats,sim,at,closes} from './qqq_basics.mjs';
import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {parseYaml} from '../data-proxy/src/strategy-runtime.js';
const load=k=>parseYaml(readFileSync('strategies/'+readdirSync('strategies').find(f=>f.startsWith(k+'_')),'utf8'));
const q=load('Q04'),cfg=parseYaml(readFileSync('validation/qqq_qr65.yaml','utf8').replace(/^\uFEFF/,''));
const out=['start,case,cagr,mdd,trades,rev5,turnover,2018,2020,2022,2025'];
const extended={...stitched(),'^NDX':input['^NDX']};
function calendar(d,data){
 const cal=preparedRows(d,dependencies(d,new Map([[d.strategy.id,d]])),data,requiredMarketFields(d));
 for(const r of cal)for(const p of ['open','close'])r[p]=Object.fromEntries(Object.entries(r.valuationMarket).map(([t,v])=>[t,v[p]]));
 return cal;
}
function sleeve(name,hard){
 const d=load('Q03');
 d.target[4].when=q.target[4].when;
 const keep=cfg[name];
 d.target=d.target.filter((r,i)=>keep.includes(i)||i===7);
 if(name!=='valuation')d.state.cash.rules=[];
 if(name!=='credit')d.rebalance[0].when=cfg.band;
 if(hard){
  d.target.unshift(...q.target.slice(0,hard));
  d.rebalance=q.rebalance;
 }
 return d;
}
for(const offset of [a,at('2000-03-10')]){
 const data=offset===a?input:extended;
 const cal=calendar(q,data);
 function run(d,shared=false){
  const rows=shared?cal:calendar(d,data);
  assert.deepEqual(rows.map(r=>r.date),dates.slice(offset));
  const {t,z}=test(d,1,false,rows,offset);
  const {count,rev,turn,z:check}=sim(t);
  assert(check.every((v,i)=>Math.abs(v-z[i])<1e-7));
  return {z,count,rev,turn};
 }
 function show(k,{z,count,rev,turn}){
  const returns=['2018-12-24','2020-03-16','2022-11-03','2025-04-08'].map(at).map(i=>+(100*(z[i+63]/z[i]-1)).toFixed(2));
  out.push([dates[offset],k,...stats(z,offset),count,rev,turn,...returns].join(','));
  console.log(out.at(-1));
 }
 show('QQQ',{z:closes.map(c=>c.QQQ)});
 for(const k of ['35','Q01','Q02','Q03','Q04'])show(k,run(load(k)));
 for(const hard of [0,4,5]){
  const parts=['trend','credit','valuation'].map(n=>run(sleeve(n,hard),true));
  const z=dates.map((_,i)=>parts.reduce((s,p)=>s+p.z[i]/3,0));
  if(!hard)assert.deepEqual(stats(z,offset),offset===a?[19.3,-29.04]:[11.44,-56.97]);
  show(['63','65A','65B'][[0,4,5].indexOf(hard)],{z});
 }
}
writeFileSync('docs/research/qqq-qr65.csv',out.join('\n')+'\n');
