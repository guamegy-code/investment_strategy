import {long} from './qqq_qr04.mjs';
import {dates,stats,sim,at} from './qqq_basics.mjs';
assert(!long,'35 requires the common ETF sample');
import {parseYaml} from '../data-proxy/src/strategy-runtime.js';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
const hook=registerHooks({load(url,ctx,next){
 const m=next(url,ctx);
 return url.endsWith('strategy-runtime.js?qr40')?{...m,source:m.source+'\nexport {Portfolio,resolve,valuationWeightPortfolio,dependencies,requiredMarketFields,preparedRows};'}:m;
}});
const {Portfolio,resolve,valuationWeightPortfolio,dependencies,requiredMarketFields,preparedRows}=await import('../data-proxy/src/strategy-runtime.js?qr40');
hook.deregister();
import {valuationInput,buildValuationTable,applyValuationTable} from '../data-proxy/src/valuation-basis.js';
import {addIndicators,runStrategy} from '../data-proxy/src/strategy-runtime.js';
const a=at('2012'),n=dates.length;

 const raw=JSON.parse(readFileSync('tmp/qqq-k06-1231.json')).data,data={};
 for(const t of ['QQQ','BIL','SPY','XLF','BAA10Y']){
 data[t]=addIndicators(raw[t].map(r=>({Date:r.date,Open:r.open,High:r.high,Low:r.low,Close:r.close,Volume:r.volume,RawClose:r.raw_close,Dividends:r.dividends||0})));
 }
 applyValuationTable(data,buildValuationTable(await valuationInput(data,'2026-12')));
 const d=parseYaml(readFileSync('strategies/35_qqq_relative_defense.yaml','utf8'));
 const input=Object.fromEntries(Object.entries(data).map(([t,h])=>[t,h.filter(r=>r.Date>=dates[a])]));
const benchmark=runStrategy([d],d,input);
const map=def=>new Map([[def.strategy.id,def]]);
const rows=preparedRows(d,dependencies(d,map(d)),input,requiredMarketFields(d));
assert.deepEqual(rows.map(r=>r.date),dates.slice(a));
for(const r of rows){
 for(const p of ['open','close'])r[p]=Object.fromEntries(Object.entries(r.valuationMarket).map(([k,v])=>[k,v[p]]));
}
const flags=['defense_mode','relative_defense','financial_guard','credit_guard','deep_guard','trend_mode','structural_bear_mode','guarded_reentry'];
function variant(off=[]){
 const def=structuredClone(d);
 const freeze=k=>def.state[k].rules=[];
 for(const k of off){
  if(k==='valuation')freeze('defense_mode');
  if(k==='relative')freeze('relative_defense');
  if(k==='finance')freeze('financial_guard');
  if(k==='credit'){freeze('credit_guard');freeze('deep_guard');}
  if(k==='deep')freeze('deep_guard');
  if(k==='reentry')freeze('guarded_reentry');
  if(k==='structure')freeze('structural_bear_mode');
  if(k==='daily')def.state.reentry_week.check='daily';
  if(k==='market'){
   for(const r of def.state.trend_mode.rules)if(r.when?.includes('SPY.close'))r.when=r.when.split('and SPY.close')[0].trim();
   assert(!JSON.stringify(def.state.trend_mode).includes('SPY'));
  }
 }
 return def;
}
function test(def,delay=1,trace=false,calendar=rows){
 const p=new Portfolio(),engine=resolve(def,map(def)),queue=[],t=Array(n).fill(null),z=Array(a).fill(1),days={},events=[];
 let last=1;
 for(const [i,r] of calendar.entries()){
  const due=queue[i];
  if(due){
   t[i+a]=due.target;
   p.start(due.target,1,r.date);
   if(trace&&due.target.QQQ!==last)events.push([r.date,due.target.QQQ,due.reason]);
   last=due.target.QQQ;
  }
  p.update(r.open,r.date);
  const signal=engine.step(r.date,r.market,valuationWeightPortfolio(p,r.valuationMarket));
  if(trace){
   for(const k of flags)if(engine.state[k]==='TRUE'||['DEFENSE','WARNING','BEAR','RECOVERY'].includes(engine.state[k])){
    const name=k+':'+engine.state[k];days[name]=(days[name]||0)+1;
   }
  }
  if(i===0||signal.rebalance)queue[i+delay]={target:signal.target,reason:trace?flags.map(k=>engine.state[k]==='TRUE'?k:engine.state[k]==='FALSE'?'':engine.state[k]).filter(Boolean).join(','):''};
  z.push(p.value(r.close));
 }
 return {z,t,days,events};
}
const base=test(d,1,true);
assert.deepEqual(base.z.slice(a),benchmark.map(r=>r.value));
assert.deepEqual(stats(base.z,a),[20.69,-16.25]);
console.log(base.days,base.events.filter(e=>e[1]<1).map(e=>e.join(' ')).join('\n'));
const noCredit=['credit','finance'],noRelative=['relative','credit'];
const plain=['valuation','market','relative',...noCredit];
const variants={original:[],noVal:['valuation'],noRel:['relative'],noFinance:['finance'],noCredit:['credit'],noDeep:['deep'],noSpyTrend:['market'],noReentry:['reentry'],daily:['daily'],noStructure:['structure'],noBAA:noCredit,noRelSignal:noRelative,plain,withVal:['market','relative',...noCredit],withRel:['valuation','market',...noCredit]};
const fmt=x=>+x.toFixed(3);
if(!process.env.QR40_EXTRA)for(const [name,off] of Object.entries(variants)){
 const def=variant(off),{z,t}=test(def);
 const {count,rev}=sim(t);
 const years=[];
 for(let y=2012;y<=2026;y++){
  const s=at(String(y))-1,b=y===2026?n-1:at(String(y+1))-1;
  years.push([y,100*Math.log((base.z[b]/base.z[s])/(z[b]/z[s]))]);
 }
 years.sort((x,y)=>y[1]-x[1]);
 const diff=100*Math.log(base.z.at(-1)/z.at(-1));
 console.log('case',name,...stats(z,a),count,rev,...[2,3].flatMap(l=>stats(test(def,l).z,a)),fmt(diff),years[0][0],fmt(diff-years[0][1]));
}
// Circular shifts only diagnose timing, not implementable trading paths.
let last=1;
const path=base.t.slice(a+1).map(order=>last=order?order.QQQ:last);
function replay(w,shift=null){
 const t=Array(a+1).fill(null).concat(w.map((QQQ,i)=>i&&QQQ===w[i-1]&&(shift===null||!base.t[a+1+(i+shift)%path.length])?null:{QQQ,BIL:1-QQQ}));
 return stats(sim(t).z,a);
}
const shifts=[];
for(let k=21;k<=path.length-21;k+=21)shifts.push(replay(path.slice(k).concat(path.slice(0,k)),k));
for(const i of [0,1]){
 const sorted=shifts.map(x=>x[i]).sort((x,y)=>x-y);
 console.log('timing',i,sorted.length,sorted[Math.floor(sorted.length/2)],sorted.at(-1),sorted.filter(x=>x>=stats(base.z,a)[i]).length);
}
assert.deepEqual(replay(path,0),stats(base.z,a));
const avg=path.reduce((s,v)=>s+v,0)/path.length;
console.log('timing reference',replay(path,0),replay(path.map(()=>avg)));
for(const lag of [1,2,5]){
 const calendar=rows.map((r,i)=>({...r,market:{...r.market,BAA10Y:rows[Math.max(i-lag,0)].market.BAA10Y}}));
 assert(calendar.at(-1).market.BAA10Y);
 const {z,days}=test(d,1,true,calendar);
 console.log('credit lag',lag,stats(z,a),days['credit_guard:TRUE']);
}
for(const points of [20,23,24,25,26,27,30]){
 const def=structuredClone(d);
 def.parameters.valuation_breakdown_points=points;
 const {z}=test(def);
 console.log('valuation sensitivity',points,stats(z,a),stats(z,a,at('2022')-1),stats(z,at('2023')-1));
}

for(const off of [['reentry','finance','deep','market'],['reentry','finance','deep','market','structure']]){
 const def=variant(off);
 const {z,t}=test(def);
 console.log('simple',off.length,stats(z,a),sim(t).count,sim(t).rev,...[2,3].map(l=>stats(test(def,l).z,a)));
}
for(const points of [25,26]){
 const def=structuredClone(d);
 def.parameters.valuation_breakdown_points=points;
 const {z,events}=test(def,1,true);
 console.log('covid',points,stats(z,at('2020-02')-1,at('2020-05')-1),events.filter(([day])=>day>='2020-02'&&day<'2020-05'));
}
