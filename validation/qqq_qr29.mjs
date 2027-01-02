import {sets,evaluate,parseYaml,run,large,input} from './qqq_qr28.mjs';
import {dates,at,end,stats,pct,orders,sim,closes} from './qqq_basics.mjs';
import {ndx,long} from './qqq_qr04.mjs';
import {compileSeries,preparePriceIndicators} from '../data-proxy/src/price-indicators.js';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const {AN,CN,M}=sets,n=dates.length,a=at('2007-05-30'),b=at('2012'),cut=ndx.length-n;
const windows=[[2000,2002],[2007,2009],[2020,2020],[2022,2022]];
const windowsDD=z=>windows.map(([y,e])=>stats(z,end(String(y)),end(String(e+1)))[1]);
const episodes=[];
for(let i=0;i<n;){
 if(AN[i]===CN[i]){i++;continue;}
 const s=i;
 while(i<n&&AN[i]!==CN[i])i++;
 episodes.push([s,i]);
}
if(import.meta.main&&!long){
 const z=[0,2].map(l=>run(CN,0,l).z);
 const rows=episodes.map(([s,e])=>{
 const skip=CN.slice();for(let j=s;j<e;j++)skip[j]=AN[j];
 const [day,late]=z.map((v,k)=>100*Math.log(v.at(-1)/run(skip,0,k*2).z.at(-1)));
 return {signal:dates[s],fill:dates[s+1],delayed:dates[s+3],release:dates[e],AN:pct(AN[s]),CN:pct(CN[s]),day,late,change:late-day};
 });
 writeFileSync('tmp/qr29-events.csv',[Object.keys(rows[0]).join(','),...rows.map(x=>Object.values(x).join(','))].join('\n'));
 console.log('episodes',rows.length,rows.filter(r=>r.day>0).length,rows.filter(r=>r.late>0).length);
 for(const k of ['day','change'])console.log(k,rows.sort((x,y)=>k==='day'?y.day-x.day:x.change-y.change).slice(0,6).map(r=>[r.signal,r.AN,r.CN,r.day.toFixed(2),r.late.toFixed(2)]));
}
const cfg=parseYaml(readFileSync(new URL('qqq_qr29.yaml',import.meta.url),'utf8').replace(/^\uFEFF/,''));
const {compiled}=compileSeries(cfg);
const data=preparePriceIndicators(input,['^NDX'],{NDX:new Set(['close'])},'',{},cfg).data['^NDX'];
function contexts(params){return AN.map((an,i)=>{
 const x={market:{NDX:{...data[i+cut],close:ndx[i+cut]}},variables:{},parameters:params,state:{an,cn:CN[i]}};
 for(const [name,expr] of Object.entries(compiled.variables)){
 const v=evaluate(expr,x);if(i+cut>=240)assert(Number.isFinite(v),name);x.variables[name]=Number.isFinite(v)?v:0;
 }
 if(i+cut>=240)assert(Object.values(x.variables).every(Number.isFinite)&&x.variables.depth>=0);
 return x;
});
}
const ctx=contexts(cfg.parameters);
function make(key,band=0,source=ctx){
 let mix=0,previous=1;
 return source.map((x,i)=>{
 x.parameters={...x.parameters,band};
 if(!i||AN[i-1]===CN[i-1]||key==='daily')mix=evaluate(cfg.mix[key],x);
 x.state.mix=mix;x.state.previous=previous;
 x.variables.target=evaluate(cfg.policy.target,x);
 if(evaluate(cfg.policy.rebalance,x))previous=x.variables.target;
 return previous;
 });
}
for(const key of ['AN','CN','M'])assert(make(key).every((v,i)=>Math.abs(v-sets[key][i])<1e-10));
export const cases={};
for(const key of Object.keys(cfg.mix)){
 cases[key]=make(key);
 cases[key+'5']=make(key,cfg.parameters.band);
}
if(import.meta.main){
function report(key,w){
 const {z,count,rev,trades,turn}=run(w);
 const sub=(i,l=0)=>stats(run(w,i,l).z,i);
 if(long)return console.log('index',key,...stats(z),...stats(z,0,at('1999-03-10')-1));
 console.log('case',key,...stats(z),count,rev,large(w).length,trades.filter(t=>Math.abs(t.diff)<.05).length,turn,stats(sim(orders(w),1,0,closes).z)[0],...sub(a),...sub(a,2),...sub(b),...windowsDD(z));
}
for(const [key,w] of Object.entries(cases))report(key,w);
if(!long){
 const raw=JSON.parse(readFileSync('tmp/qqq-k06-1231.json')).data;
 const maps=['BAA10Y','XLF','SPY'].map(t=>new Map(raw[t].map((r,i,v)=>[r.date,i>=20?[r.close,r.close-v[i-20].close,r.close/v[i-20].close]:null])));
 const signals=[];
 for(let i=a;i<n;i++){
 const [baa,xlf,spy]=maps.map(m=>m.get(dates[i]));
 if(!baa||!xlf||!spy)continue;
 const x=ctx[i];Object.assign(x.state,{spread:baa[0],widen:baa[1],relative:xlf[2]/spy[2]-1});
 signals.push([x.variables.stress,...Object.values(cfg.diagnostics).map(e=>evaluate(e,x))]);
 }
 for(const k of [1,2])console.log('diagnostic',k,signals.length,signals.filter(x=>x[0]).length,signals.filter(x=>x[k]).length,signals.filter(x=>x[0]&&x[k]).length);
}
for(const scale of cfg.robustness.scales){
 const w=make('vol',cfg.parameters.band,contexts({...cfg.parameters,vol_scale:scale}));
 console.log('scale',scale,...stats(run(w).z),...stats(run(w,a,2).z,a));
}
if(!long){
 for(const band of cfg.robustness.bands)report('band'+band,make('vol',band));
 for(const key of ['AN','CN','M','vol5','risk5','lighter5']){
 const w=cases[key],t=orders(w,a);let seed=37;
 const trials=Array.from({length:100},()=>{
 const due=Array(n).fill(-1);
 t.forEach((o,i)=>{const j=i+Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32));if(o&&j<n)due[j]=i;});
 let last=-1;
 return stats(sim(due.map(i=>i>last?t[last=i]:null)).z,a);
 });
 const z=run(w).z,base=run(AN).z;
 const years=[];
 for(let y=1999;y<=2026;y++){
 const i=Math.max(0,end(String(y))),j=end(String(y+1));
 years.push([y,Math.log(z[j]/z[i])-Math.log(base[j]/base[i])]);
 }
 years.sort((x,y)=>y[1]-x[1]);
 console.log('stress',key,...[0,1].map(k=>trials.map(x=>x[k]).sort((x,y)=>x-y)[50]),...stats(sim(orders(w),2).z),years[0][0],pct(years[0][1]),pct(years.slice(1).reduce((s,r)=>s+r[1],0)));
 }
 for(const [s,e] of episodes){
 if(!['2025-04-02','2020-03-03','2018-11-16','2024-08-01'].includes(dates[s]))continue;
 const base=run(AN).z.at(-1);
 const result=[];
 for(const [start,stop] of [[s,e],[s+2,e],[s,e+2],[s+2,e+2]]){
 const w=AN.slice();
 for(let j=start;j<stop;j++)w[j]=CN[Math.min(j,e-1)];
 result.push(pct(Math.log(run(w).z.at(-1)/base)));
 }
 console.log('isolate',dates[s],dates[e],new Set(CN.slice(s,e)).size,new Set(AN.slice(s,e)).size,...result);
 }
}

}
