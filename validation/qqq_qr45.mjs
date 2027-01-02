import {original,model} from './qqq_qr44.mjs';
import {readFileSync} from 'node:fs';
import {addIndicators,runStrategy} from '../data-proxy/src/strategy-runtime.js';
import {addCompositeValuationScore} from '../data-proxy/src/composite-valuation.js';
import assert from 'node:assert/strict';
const panel=JSON.parse(readFileSync('tmp/qr45panel.json'));
const inception='1999-03-10';
const valuation=structuredClone(panel);
addCompositeValuationScore(valuation);
const actual=Object.fromEntries(Object.entries(panel).map(([k,v])=>[k,v.filter(x=>x.Date>=inception)]));
const cold=structuredClone(actual);
addCompositeValuationScore(cold);
const map=rows=>new Map(rows.map(r=>[r.Date,r.VALUATION_SCORE]));
const scores={full:map(valuation.QQQ),cold:map(cold.QQQ),cape:new Map(actual.QQQ.map(r=>[r.Date,r.CAPE]))};
console.log('score start',cold.QQQ.find(r=>Number.isFinite(r.VALUATION_SCORE)).Date);
function prepare(basis,lag){
 const out={};
 for(const [ticker,rows] of Object.entries(actual)){
  const source=ticker==='BAA10Y'?rows.map((row,i)=>{
   const v=rows[Math.max(0,i-lag)].Close;
   return {Date:row.Date,Open:v,Close:v,High:v,Low:v,Volume:0};
  }):rows;
  out[ticker]=addIndicators(source.map(r=>({...r})));
 }
 for(const row of out.QQQ)row.VALUATION_SCORE=scores[basis].get(row.Date);
 return out;
}
const periods={dot:['2000-03-10','2005-12-30'],gfc:['2007-01-03','2011-12-30']};
const pct=x=>+(100*x).toFixed(3);
function stats(z){
 let high=z[0].value,dd=0,date='';
 for(const r of z){
  high=Math.max(high,r.value);
  if(r.value/high-1<dd){dd=r.value/high-1;date=r.date;}
 }
 return [pct((z.at(-1).value/z[0].value)**(31557600000/(Date.parse(z.at(-1).date)-Date.parse(z[0].date)))-1),pct(dd),date];
}
function run(data,period,basis,key,def){
 const [s,e]=periods[period];
 const input={...data,BIL:data.BIL.filter(r=>r.Date>=s&&r.Date<=e)};
 if(basis==='cape'){
  def.parameters.valuation_arm_score=30;
  def.parameters.valuation_breakdown_points=4;
 }
 const z=runStrategy([def],def,input);
 assert.deepEqual(z.map(r=>r.date),input.BIL.map(r=>r.Date));
 let w=1;
 for(const row of z){if(row.target)w=row.target.QQQ;row.goal=w;}
 console.log([period,basis,key,...stats(z),z.filter(r=>r.target).length,z.filter(r=>r.goal<.9).length].join(','));
 return z;
}
function compare(x,y){
 const diff=x.filter((r,i)=>Math.abs(r.goal-y[i].goal)>1e-7);
 const events=x.flatMap((r,i)=>i&&Math.abs(r.goal-y[i].goal)>1e-7&&Math.abs(x[i-1].goal-y[i-1].goal)<1e-7?[r.date+':'+(r.goal>x[i-1].goal?'buy':r.goal===x[i-1].goal?'hold':'reduce')]:[]);
 console.log('diff',diff.length,pct(Math.log(x.at(-1).value/y.at(-1).value)),events.join(' '));
}
const mode=import.meta.main?(process.env.QR45||'main'):null;
if(mode==='main')for(const basis of ['cape','full','cold']){
 const data=prepare(basis,1);
 for(const period of Object.keys(periods)){
  if(period==='dot'&&basis==='cold')continue;
  const base=run(data,period,basis,'35',original());
  if(basis==='cape')continue;
  compare(base,run(data,period,basis,'35off',original(true)));
  compare(run(data,period,basis,'BC',model('BC')),run(data,period,basis,'BCoff',model('A')));
 }
}
export function finance(def){
 const src=original();
 def.assets.observations.push('XLF');
 Object.assign(def.variables,Object.fromEntries(Object.entries(src.variables).filter(([k])=>k.startsWith('financial_'))));
 def.state={...Object.fromEntries(Object.entries(src.state).filter(([k])=>k.startsWith('financial_'))),...def.state};
 const i=def.target.findIndex(r=>r.when?.includes('structural_bear_mode'));
 assert(i>=0);
 const r=structuredClone(def.target[i]);
 r.when="state.financial_guard == 'TRUE'";
 assert(r.weights.QQQ.startsWith('min(0.5,'));
 r.weights.QQQ=r.weights.QQQ.replace('min(0.5,','min(0.35,');
 r.weights.BIL='1 - ('+r.weights.QQQ+')';
 def.target.splice(i,0,r);
 def.rebalance[0].when='changed(state.financial_guard) or '+def.rebalance[0].when;
 return def;
}
function disable(...keys){
 const def=original();
 for(const k of keys)def.state[k].rules=[];
 return def;
}
function changes(z){
 let prev=1;
 return z.flatMap(r=>{if(r.goal===prev)return [];prev=r.goal;return [r.date+'@'+r.goal.toFixed(3)]}).join(' ');
}
if(mode==='audit'){
 const data=prepare('full',1);
 for(const p of ['dot','gfc']){
  for(const [name,def] of Object.entries({'35':original(),noFinance:disable('financial_guard'),noCredit:disable('credit_guard','deep_guard'),noDeep:disable('deep_guard'),noVal:disable('defense_mode'),BC:model('BC'),BCX:finance(model('BC'))})){
   const z=run(data,p,'full',name,def);
   if(['35','BC','BCX'].includes(name))console.log(changes(z));
  }
  const series=data.QQQ.filter(r=>r.Date>=periods[p][0]&&r.Date<=periods[p][1]);
  let shares=0;
  console.log('hold',p,stats(series.map((r,i)=>{
   if(i===1)shares=1/(r.Open*1.0002*1.00015);
   return {date:r.Date,value:i?shares*r.Close:1};
  })));
 }
}
if(mode==='stress'){
 for(const lag of [0,1,2,5]){
  const data=prepare('full',lag);
  for(const p of ['dot','gfc']){
   const w=run(data,p,'lag'+lag,'35',original());
   if(p==='gfc')run(data,p,'lag'+lag,'noFinance',disable('financial_guard'));
   else run(data,p,'lag'+lag,'noDeep',disable('deep_guard'));
  }
 }
}
if(mode==='sensitivity'){
 const data=prepare('full',1);
 for(const threshold of [6,7,8,9,10]){
  const def=original();
  def.state.financial_weak_lag1.rules[0].set='=count(variables.financial_relative_roc20 <= -'+threshold+')';
  run(data,'gfc','xlf'+threshold,'35',def);
 }
 for(const threshold of [8,9,10,11,12]){
  const def=original();
  def.state.deep_guard.rules[0].when=def.state.deep_guard.rules[0].when.replace('<= -10','<= -'+threshold);
  run(data,'dot','deep'+threshold,'35',def);
 }
}
if(mode==='continuous'){
 const data=prepare('full',1);
 periods.all=[periods.dot[0],periods.gfc[1]];
 for(const [key,def] of Object.entries({'35':original(),off:original(true),BC:model('BC'),BCoff:model('A'),BCX:finance(model('BC'))})){
  const z=run(data,'all','full',key,def);
  const sub=z.filter(r=>r.date>=periods.gfc[0]);
  console.log('carry',key,stats(sub));
 }
}
if(mode==='recent'){
 const {a,test,calendarFor}=await import('./qqq_qr41.mjs');
 const {dates,stats:metrics}=await import('./qqq_basics.mjs');
 const runCurrent=def=>test(def,1,false,calendarFor(def));
 const bc=runCurrent(model('BC')),bcx=runCurrent(finance(model('BC')));
 console.log('recent',dates[a],metrics(bc.z,a),metrics(bcx.z,a),bc.t.filter((x,i)=>JSON.stringify(x)!==JSON.stringify(bcx.t[i])).length);
}
