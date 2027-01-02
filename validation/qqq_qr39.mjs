import {ndx,long} from './qqq_qr04.mjs';
import {dates,stats,orders,sim,at,full} from './qqq_basics.mjs';
import {compileSeries,preparePriceIndicators} from '../data-proxy/src/price-indicators.js';
import {parseYaml} from '../data-proxy/src/strategy-runtime.js';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
const hook=registerHooks({load(url,ctx,next){
 const m=next(url,ctx);
 return url.endsWith('strategy-runtime.js?qr39')?{...m,source:m.source+'\nexport {evaluate};'}:m;
}});
const {evaluate}=await import('../data-proxy/src/strategy-runtime.js?qr39');
hook.deregister();
const cfg=parseYaml(readFileSync(new URL('qqq_qr39.yaml',import.meta.url),'utf8').replace(/^\uFEFF/,''));

const band=(raw,b)=>{let last=1;return raw.map(v=>{
 assert(v>=0&&v<=1);
 if(Math.abs(v-last)>=b||v===1||v===0)last=v;
 return last;
});};
import {valuationInput,buildValuationTable,applyValuationTable} from '../data-proxy/src/valuation-basis.js';
import {addIndicators,runStrategy} from '../data-proxy/src/strategy-runtime.js';
const a=at('2012'),n=dates.length;
async function pension(){
 const raw=JSON.parse(readFileSync('tmp/qqq-k06-1231.json')).data,data={};
 for(const t of ['QQQ','BIL','SPY','XLF','BAA10Y']){
 data[t]=addIndicators(raw[t].map(r=>({Date:r.date,Open:r.open,High:r.high,Low:r.low,Close:r.close,Volume:r.volume,RawClose:r.raw_close,Dividends:r.dividends||0})));
 }
 applyValuationTable(data,buildValuationTable(await valuationInput(data,'2026-12')));
 const d=parseYaml(readFileSync('strategies/35_qqq_relative_defense.yaml','utf8'));
 const input=Object.fromEntries(Object.entries(data).map(([t,h])=>[t,h.filter(r=>r.Date>=dates[a])]));
 const h=runStrategy([d],d,input);
 assert.deepEqual(h.map(r=>r.date),dates.slice(a));
 const t=Array(a).fill(null).concat(h.map(r=>r.target||null));
 const z=sim(t).z;
 console.log('native replay max diff',Math.max(...h.map((r,i)=>Math.abs(r.value-z[i+a]))));
 return t;
}
function independent(scale=1){
 const parameters={...cfg.parameters};
 for(const k of ['fast','medium','slow','lag'])parameters[k]=Math.round(parameters[k]*scale);
 const def={...cfg,parameters},{compiled}=compileSeries(def);
 const rows=ndx.map((Close,i)=>({Date:String(100000+i),Close}));
 const data=preparePriceIndicators({'^NDX':rows},['^NDX'],{NDX:new Set(['close'])},'',{},def).data['^NDX'];
 const result=Object.fromEntries(Object.keys(cfg.weights).map(k=>[k,[]]));
 const state={core:1,mid:1,long:1,early:1};
 for(let i=0;i<ndx.length;i++){
  if(i<parameters.slow+parameters.lag){for(const w of Object.values(result))w.push(1);continue;}
  const variables={},ctx={parameters,market:{NDX:{...data[i],close:ndx[i]}},state,variables};
  for(const [k,e] of Object.entries(compiled.variables))variables[k]=evaluate(e,ctx);
  for(const [name,prefix] of [['core',''],['mid','mid_'],['long','long_']]){
   if(variables[prefix+'exit'])state[name]=0;
   if(variables[prefix+'enter'])state[name]=1;
  }
  if(state.core||variables.early)state.early=1;
  else if(ndx[i]<variables.fast)state.early=0;
  for(const [k,e] of Object.entries(cfg.weights))result[k].push(evaluate(e,ctx));
 }
 return Object.fromEntries(Object.entries(result).map(([k,w])=>[k,band(w,parameters.band).slice(-n)]));
}
const models=independent();
const {cases}=await import('./qqq_qr29.mjs');
const all={hold:full,Q02:cases.vol5,...models};
for(const [k,w] of Object.entries(all)){
 const {z,count,rev}=sim(orders(w));
 console.log('full',k,stats(z),count,rev,stats(sim(orders(w),2).z));
 if(k==='A')assert.deepEqual(stats(z),long?[14.82,-43.29]:[12.99,-43.42]);
}
const round=x=>+x.toFixed(3);
function pattern(t){
 let w=1;
 const weights=t.map(v=>w=v?v.QQQ:w);
 const episodes=[];
 for(let i=a+1;i<n;){
  if(weights[i]>=.9){i++;continue;}
  const s=i;
  while(i<n&&weights[i]<.9)i++;
  episodes.push([s,i]);
 }
 return {weights,episodes};
}
if(!long){
 const t35=await pension();
 const replay=sim(t35);
 assert.deepEqual(stats(replay.z,a),[20.69,-16.25]);
 console.log('35 delay',...[0,1,2].map(l=>stats(sim(t35,1,l).z,a)));
 const common={'35':t35,...Object.fromEntries(Object.entries(all).map(([k,w])=>[k,orders(w,a)]))};
 const p35=pattern(t35);
 const sessions=dates.slice(a+1).map((_,i)=>a+i+1);
 for(const [k,target] of Object.entries({under70:x=>x<.7?0:1,under80:x=>x<.8?0:1,allOut:x=>x<.9?0:1,partial:x=>x===0?0.6:x,flat:x=>x<.9?.5:1,zeroOnly:x=>x===0?0:1})){
  let last=-1;
  const amended=t35.map(v=>{
   if(!v)return null;
   const QQQ=target(v.QQQ);
   if(QQQ===last)return null;
   last=QQQ;
   return {QQQ,BIL:1-QQQ};
  });
  console.log('test35',k,stats(sim(amended).z,a),stats(sim(amended,1,1).z,a),stats(sim(amended,1,2).z,a));
 }
 for(const [k,t] of Object.entries(common)){
  const {weights:w,episodes:e}=pattern(t),{z,count,rev}=sim(t);
  if(k==='35')assert.deepEqual(stats(z,a),[20.69,-16.25]);
  const days=sessions.filter(i=>w[i]<.9);
  const overlap=days.filter(i=>p35.weights[i]<.9).length;
  const mean=round(sessions.reduce((s,i)=>s+w[i],0)/sessions.length);
  console.log('common',k,stats(z,a),stats(sim(t,1,2).z,a),count,rev,mean,e.length,days.length,overlap,days.filter(i=>w[i]===0).length);
  assert(sessions.every(i=>Number.isFinite(w[i])));
  if(['35','A','Q02'].includes(k)){
   console.log('bins',k,...[0,.4,.7,.9,1].map((x,j)=>sessions.filter(i=>w[i]<=x&&(j===0||w[i]>[0,.4,.7,.9][j-1])).length));
   console.log('windows',k,...[['2018-10','2019-04'],['2020-02','2020-05'],['2022-01','2023-03'],['2025-03','2025-06']].map(([d,b])=>{
    const s=at(d),end=at(b),v=w.slice(s,end);
    return [round(100*(z[end-1]/z[s-1]-1)),stats(z,s-1,end-1)[1],round(Math.min(...v)),dates[s+v.indexOf(Math.min(...v))]];
   }));
   console.log('events',k,e.map(([s,i])=>dates[s]+'~'+(dates[i]||'pending')+'@'+round(w[s])).join(' '));
  }
  if(['35','A','E','Q02'].includes(k))console.log('dates',k,e.filter(([s,i])=>i-s>=15).map(([s,i])=>dates[s]+'/'+(dates[i]||'pending')).join(' '));
 }
}
for(const scale of [.75,1.25]){
 const other=independent(scale);
 console.log('scale',scale,...Object.entries(other).map(([k,w])=>[k,...stats(sim(orders(w)).z)]));
}
