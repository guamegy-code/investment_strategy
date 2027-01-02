import {finance} from './qqq_qr45.mjs';
import {make} from './qqq_qr42.mjs';
import {a,calendarFor,d,test,dependencies,preparedRows,requiredMarketFields,raw} from './qqq_qr41.mjs';
import {dates,stats,sim,at} from './qqq_basics.mjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {addCompositeValuationScore} from '../data-proxy/src/composite-valuation.js';
import {parseYaml,addIndicators} from '../data-proxy/src/strategy-runtime.js';

// 35 branch, plus a 2x2 comparison with and without valuation dispersion / volatility scaling.
function build(key,center=25){
 if(['35','daily','simple'].includes(key)){
  const def=structuredClone(d);
  def.parameters.valuation_breakdown_points=center;
  if(key!=='35')def.state.reentry_week.check='daily';
  if(key==='simple')def.state.guarded_reentry.rules=[];
  return def;
 }
 const spread=['spread','BCX'].includes(key);
 const def=finance(make('B',center,3,spread?6:1,{smooth:true}));
 if(['spread','control'].includes(key))def.variables.ratio='=1';
 return def;
}
const keys=['35','daily','simple','control','vol','spread','BCX'];
const suite=import.meta.main ? process.env.QR46||'common' : '';
const round=x=>+x.toFixed(3);
function compare(info,offset){
 const one=info['35'];
 if(info.simple&&info.control){
  assert(info.simple.t.every((x,i)=>x===null?info.control.t[i]===null:Math.abs(x.QQQ-info.control.t[i].QQQ)<1e-10));
  assert(info.simple.z.every((x,i)=>Math.abs(x-info.control.z[i])<1e-9));
 }
 if(!one||!info.BCX)return;
 let w1=1,w2=1,same=0,absolute=0,inter=0,union=0,diff=0,peak=0;
 const y=info.BCX;
 for(let i=offset+1;i<dates.length;i++){
  w1=one.t[i]?.QQQ??w1;w2=y.t[i]?.QQQ??w2;
  absolute+=Math.abs(w1-w2);
  if(Math.abs(w1-w2)<1e-8)same++;
  if(w1<.9&&w2<.9)inter++;
  if(w1<.9||w2<.9)union++;
  if((w1<.9)!==(w2<.9))diff++;
  peak=Math.max(peak,Math.abs(w1-w2));
 }
 const n=dates.length-offset-1;
 console.log('paths',n,same,round(absolute*100/n),inter,union,diff,round(peak));
 const start=Number(dates[offset].slice(0,4));
 const years=[];
 for(let year=start;year<=2026;year++){
  const s=Math.max(offset,at(String(year))-1),e=year===2026?dates.length-1:at(String(year+1))-1;
  years.push([year,round(100*Math.log(y.z[e]*one.z[s]/(y.z[s]*one.z[e])))]);
 }
 console.log('log contributions',years.filter(x=>Math.abs(x[1])>.001).map(x=>x.join(':')).join(' '));
}
function report(key,def,cal,offset,delay){
 const r=test(def,1,false,cal,offset);
 const {count,rev,turn}=sim(r.t);
 const late=delay?[2,3].flatMap(l=>stats(test(def,l,false,cal,offset).z,offset)):[];
 console.log([suite,key,...stats(r.z,offset),count,rev,turn,...late].join(','));
 return r;
}
if(suite==='common'){
 const info={};
 for(const k of keys){
  const def=build(k);
  info[k]=report(k,def,calendarFor(def),a,['daily','vol','spread','BCX'].includes(k));
 }
 assert.deepEqual(stats(info['35'].z,a),[20.69,-16.25]);
 assert.deepEqual(stats(info.BCX.z,a),[20.65,-16.4]);
 compare(info,a);
}
// Run through the 2011/2012 boundary without resetting the portfolio, moving averages or valuation memories.
export function stitched(){
 const data=JSON.parse(readFileSync('tmp/qr45panel.json','utf8'));
 for(const [ticker,rows] of Object.entries(data)){
  const current=raw[ticker].filter(r=>r.date<='2026-12-30');
  const pivot=current[0],old=rows.find(r=>r.Date===pivot.date);
  assert(old&&pivot.close>0);
  const factor=pivot.close/old.Close;
  const early=rows.filter(r=>r.Date<pivot.date).map((r,i)=>{
   if(ticker==='BAA10Y'){
    const v=rows[Math.max(0,i-1)].Close;
    return {Date:r.Date,Open:v,Close:v,High:v,Low:v,Volume:0};
   }
   const result={...r};
   for(const k of ['Open','High','Low','Close'])if(result[k]!=null)result[k]*=factor;
   return result;
  });
  data[ticker]=early.concat(current.map(r=>({Date:r.date,Open:r.open,High:r.high,Low:r.low,Close:r.close,Volume:r.volume,RawClose:r.raw_close,Dividends:r.dividends||0})));
 }
 addCompositeValuationScore(data);
 for(const k of Object.keys(data))data[k]=addIndicators(data[k].filter(r=>r.Date>='1999-03-10'));
 data.BIL=data.BIL.filter(r=>r.Date>='2000-03-10');
 return data;
}
if(suite==='long'){
 const offset=at('2000-03-10'),data=stitched(),info={};
 for(const k of keys){
  const def=build(k),all=new Map([[def.strategy.id,def]]);
  const cal=preparedRows(def,dependencies(def,all),data,requiredMarketFields(def));
  assert.deepEqual(cal.map(r=>r.date),dates.slice(offset));
  for(const r of cal){
   for(const p of ['open','close'])r[p]=Object.fromEntries(Object.entries(r.valuationMarket).map(([t,v])=>[t,v[p]]));
  }
  const r=info[k]=report(k,def,cal,offset,false);
  assert(sim(r.t).z.every((v,i)=>Math.abs(v-r.z[i])<1e-7));
  console.log('carry',k,stats(r.z,offset,a-1),stats(r.z,a-1));
 }
 compare(info,offset);
}
if(suite==='risk')for(const c of [23,24,26,27])for(const key of ['35','vol','BCX']){
 const def=build(key,c);
 report(key+'_'+c,def,calendarFor(def),a,false);
}
// Independent construction starting from 35, retaining its priorities and financial guard.
if(suite==='direct'){
 const p=parseYaml(readFileSync('validation/qqq_qr41.yaml','utf8').replace(/^\uFEFF/,''));
 const variants={};
 for(const key of ['35','dailyVol','plainVol','vol','BCX']){
  const def=build(key==='plainVol'?'simple':key==='dailyVol'?'daily':key);
  if(key.endsWith('Vol')){
   def.variables.ratio=p.ratio;
   for(const r of def.target){
    const w=r.weights.QQQ;
    if(['60%','70%','80%'].includes(w)){
     const x=p.volatility.replaceAll('BASE',w);
     r.weights={QQQ:x,BIL:'1 - ('+x+')'};
    }
   }
  }
  const r=variants[key]=report(key,def,calendarFor(def),a,key==='dailyVol');
  let log=0,days=0;
  for(let i=a+1;i<dates.length;i++){
   if(['2020','2026'].includes(dates[i].slice(0,4)))continue;
   log+=Math.log(r.z[i]/r.z[i-1]);
   days+=Date.parse(dates[i])-Date.parse(dates[i-1]);
  }
  console.log('excluded',key,round(100*Math.expm1(log*31557600000/days)));
 }
 assert(variants.plainVol.z.every((x,i)=>Math.abs(x-variants.vol.z[i])<1e-9));
}
