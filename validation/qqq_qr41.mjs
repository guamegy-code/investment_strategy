import {long,ndx,ds} from './qqq_qr04.mjs';
import {dates,stats,sim,at} from './qqq_basics.mjs';
assert(!long,'35 requires the common ETF sample');
import {parseYaml} from '../data-proxy/src/strategy-runtime.js';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
const hook=registerHooks({load(url,ctx,next){
 const m=next(url,ctx);
 return url.endsWith('strategy-runtime.js?qr41')?{...m,source:m.source+'\nexport {Portfolio,resolve,valuationWeightPortfolio,dependencies,requiredMarketFields,preparedRows};'}:m;
}});
const {Portfolio,resolve,valuationWeightPortfolio,dependencies,requiredMarketFields,preparedRows}=await import('../data-proxy/src/strategy-runtime.js?qr41');
hook.deregister();
import {valuationInput,buildValuationTable,applyValuationTable} from '../data-proxy/src/valuation-basis.js';
import {addIndicators,runStrategy} from '../data-proxy/src/strategy-runtime.js';
const extended=process.env.QR41_MORE==='extended';
const a=at(extended?'2009-09-01':'2012'),n=dates.length;

 const raw=JSON.parse(readFileSync('tmp/qqq-k06-1231.json')).data,data={};
 for(const t of ['QQQ','BIL','SPY','XLF','BAA10Y']){
 data[t]=addIndicators(raw[t].map(r=>({Date:r.date,Open:r.open,High:r.high,Low:r.low,Close:r.close,Volume:r.volume,RawClose:r.raw_close,Dividends:r.dividends||0})));
 }
 applyValuationTable(data,buildValuationTable(await valuationInput(data,'2026-12')));
 const d=parseYaml(readFileSync('strategies/35_qqq_relative_defense.yaml','utf8'));
 const input=Object.fromEntries(Object.entries(data).map(([t,h])=>[t,h.filter(r=>r.Date>=dates[a])]));
const benchmark=runStrategy([d],d,input);
const map=def=>new Map([[def.strategy.id,def]]);
input.QQQ=data.QQQ;
input.BAA10Y=data.BAA10Y;
input['^NDX']=ds.map((Date,i)=>({Date,Open:ndx[i],Close:ndx[i]}));
function calendarFor(def){
 const rows=preparedRows(def,dependencies(def,map(def)),input,requiredMarketFields(def));
assert.deepEqual(rows.map(r=>r.date),dates.slice(a));
for(const r of rows){
 for(const p of ['open','close'])r[p]=Object.fromEntries(Object.entries(r.valuationMarket).map(([k,v])=>[k,v[p]]));
}
for(const r of rows)assert(!r.warmup?.length);
return rows;
}
const rows=calendarFor(d);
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
function test(def,delay=1,trace=false,calendar=rows,offset=a,observe){
 const p=new Portfolio(),engine=resolve(def,map(def)),queue=[],t=Array(n).fill(null),z=Array(offset).fill(1),days={},events=[];
 let last=1;
 for(const [i,r] of calendar.entries()){
  const due=queue[i];
  if(due){
   t[i+offset]=due.target;
   p.start(due.target,1,r.date);
   if(trace&&due.target.QQQ!==last)events.push([r.date,due.target.QQQ,due.reason]);
   last=due.target.QQQ;
  }
  p.update(r.open,r.date);
  const signal=engine.step(r.date,r.market,valuationWeightPortfolio(p,r.valuationMarket));
  observe?.(r,signal,engine.state);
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

function reduced(){
 const dd=structuredClone(d);
 delete dd.notifications;
 dd.assets.observations=['SPY','BAA10Y'];
 for(const key of Object.keys(dd.state))if(key.startsWith('financial_')||['native_qqq_target','guarded_reentry','reentry_week','reentry_target'].includes(key))delete dd.state[key];
 for(const key of Object.keys(dd.variables))if(key.startsWith('financial_'))delete dd.variables[key];
 dd.target=dd.target.slice(2).filter(r=>!r.when?.includes('financial_guard'));
 dd.target.splice(dd.target.findIndex(r=>r.when?.includes('RECOVERY')),0,{when:"state.relative_defense == 'TRUE'",weights:{QQQ:'60%',BIL:'40%'}});
 dd.rebalance[0].when="changed(state.relative_defense) or changed(state.credit_guard) or changed(state.deep_guard) or target_deviation() >= 7.5% or weight_deviation('QQQ') <= -4%";
 return dd;
}
const fmt=x=>+x.toFixed(3);
const params=parseYaml(readFileSync('validation/qqq_qr41.yaml','utf8').replace(/^\uFEFF/,''));
function weight(x){return {QQQ:x,BIL:'1 - ('+x+')'};}
function prior(mode='old',center=25,width=5){
 const def=reduced(),soft=mode==='soft'||mode==='hybrid';
 Object.assign(def.parameters,{valuation_breakdown_points:soft?center-width:center,center,width});
 if(mode!=='soft'){
  def.variables.ratio=params.ratio;
  for(const r of def.target){
   const w=r.weights.QQQ;
   if(['60%','70%','80%'].includes(w))r.weights=weight(params.volatility.replaceAll('BASE',w));
  }
 }
 if(soft){
  def.variables.severity=params.severity;
  for(const r of def.target){
   if(r.when?.includes('defense_mode')){
    const orig=r.weights.QQQ;
    const adjusted=params.soft.replaceAll('BASE','('+orig+')');
    r.weights=weight(r.when.includes('DEFENSE')?'min('+adjusted+', '+params.ceiling+')':adjusted);
   }
  }
 }
 return def;
}
const base=test(d);
assert.deepEqual(base.z.slice(a),benchmark.map(r=>r.value));
function report(name,def,delay=false){
 const calendar=calendarFor(def);
 const {t,z}=test(def,1,false,calendar);
 const {count,rev}=sim(t);
 const sub=(y,b)=>stats(z,at(y)-1,at(b)-1);
 const ex=skip=>{
  let log=0,days=0;
  for(let i=a+1;i<n;i++)if(!skip.includes(dates[i].slice(0,4))){
   log+=Math.log(z[i]/z[i-1]);days+=Date.parse(dates[i])-Date.parse(dates[i-1]);
  }
  return fmt(100*Math.expm1(log*31557600000/days));
 };
 console.log(name,...stats(z,a),count,rev,ex(['2020','2026']),sub('2020-02','2020-05')[1],...stats(z,at('2022')-1),...(delay?[2,3].flatMap(l=>stats(test(def,l,false,calendar).z,a)):[]));
 return {z,count,rev};
}
if(import.meta.main&&!process.env.QR41_MORE){
const old=report('old',prior(),true);
assert.deepEqual([...stats(old.z,a),old.count,old.rev],[20.95,-16.25,43,3]);

report('35',d);
const simple=variant(['reentry','finance','deep','market','structure']);
report('A',simple,true);
for(const mode of ['soft','hybrid','old','A'])for(const center of [25,24,26,23,27]){
 if(mode==='old'&&center===25)continue;
 const def=mode==='A'?structuredClone(simple):prior(mode,center);
 if(mode==='A')def.parameters.valuation_breakdown_points=center;
 report(mode+center,def,center===25);
}
}
if(import.meta.main&&(!process.env.QR41_MORE||process.env.QR41_MORE==='independent')){
 for(const [k,expr] of Object.entries(params.scores)){
  const def=structuredClone(params.independent);
  def.variables.risk=expr;
  report(k,def,true);
 }
}
// Clone only the independent valuation memories. All other rules and the portfolio are shared.
function ensemble(center,offsets=params.ensemble.offsets){
 const def=prior(),parts=[];
 const {warning,defense,warning_cash,defense_cash}=params.ensemble;
 Object.assign(def.parameters,{warning_cash,defense_cash});
 const templates={defense_mode:def.state.defense_mode,valuation_peak:def.state.valuation_peak};
 delete def.state.defense_mode;delete def.state.valuation_peak;
 for(const [i,offset] of offsets.entries()){
  def.parameters['threshold'+i]=center+offset;
  const renamed=JSON.stringify(templates).replaceAll('defense_mode','mode'+i).replaceAll('valuation_peak','peak'+i).replaceAll('parameters.valuation_breakdown_points','parameters.threshold'+i);
  Object.assign(def.state,JSON.parse(renamed));
  parts.push(...[warning,defense].map(s=>s.replace('MODE','mode'+i)));
 }
 def.state.cash={initial:0,rules:[{otherwise:true,set:'=('+parts.join(' + ')+') / '+offsets.length}]};
 def.target=def.target.filter(r=>!r.when?.includes('defense_mode'));
 for(const r of def.target){
  const x=r.weights.QQQ;
  if(String(x).includes('portfolio')||x==='0%'||x==='20%')continue;
  const cap='1 - min(0.5, state.cash * variables.ratio) * count(state.cash <= 0.4) - state.cash * count(state.cash > 0.4)';
  r.weights=weight('min('+x+', '+cap+')');
 }
 return def;
}
if(import.meta.main&&(!process.env.QR41_MORE||process.env.QR41_MORE==='ensemble')){
 const identity=report('single',ensemble(25,[0]));
 assert.deepEqual([...stats(identity.z,a),identity.count,identity.rev],[20.95,-16.25,43,3]);
 for(const center of [25,24,26,23,27])report('multi'+center,ensemble(center),center===25);
}

if(import.meta.main&&extended){
 report('35-extended',d);
 report('old-extended',prior());
 report('multi-extended',ensemble(25));
}
if(import.meta.main&&(!process.env.QR41_MORE||process.env.QR41_MORE==='width')){
 for(const width of [1,2,4,5])report('width'+width,ensemble(25,[-width,0,width]));
}

export {a,extended,calendarFor,ensemble,prior,d,test,weight};

export {dependencies,preparedRows,requiredMarketFields,raw,input};
export {Portfolio,resolve,valuationWeightPortfolio};
