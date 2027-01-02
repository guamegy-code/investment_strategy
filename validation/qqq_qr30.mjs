import {sets,C,evaluate,parseYaml,run,large,input} from './qqq_qr28.mjs';
import {dates,at,end,stats,pct,orders,sim,closes} from './qqq_basics.mjs';
import {ndx,long} from './qqq_qr04.mjs';
import {compileSeries,preparePriceIndicators} from '../data-proxy/src/price-indicators.js';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const cfg=parseYaml(readFileSync(new URL('qqq_qr30.yaml',import.meta.url),'utf8').replace(/^\uFEFF/,''));
const {compiled}=compileSeries(cfg),p=cfg.parameters;
const data=preparePriceIndicators(input,['^NDX'],{NDX:new Set(['close'])},'',{},cfg).data['^NDX'];
const {AN,CN,N}=sets,n=dates.length,a=at('2007-05-30'),b=at('2012'),cut=ndx.length-n;
const contexts=AN.map((an,i)=>{
 const row=data[cut+i],ctx={market:{NDX:{...row,close:row.Close}},parameters:p,state:{an,cn:CN[i],base:N[i],cap:C[i]},variables:{}};
 for(const [key,e] of Object.entries(compiled.variables)){
 const v=evaluate(e,ctx);
 if(i+cut>=65)assert(Number.isFinite(v),key);
 ctx.variables[key]=Number.isFinite(v)?v:0;
 }
 return ctx;
});
function make(key,scale){
 let mix=0,previous=1;
 return contexts.map((ctx,i)=>{
 ctx.parameters={...p,scale};
 ctx.variables.intensity=evaluate(compiled.variables.intensity,ctx);
 if(!i||(key==='S'?C[i-1]===1:AN[i-1]===CN[i-1]))mix=evaluate(cfg.mix[key],ctx);
 Object.assign(ctx.state,{mix,previous});
 ctx.variables.target=evaluate(key==='S'?cfg.policy.single:cfg.policy.blend,ctx);
 if(evaluate(cfg.policy.change,ctx))previous=ctx.variables.target;
 return previous;
 });
}
const cases={AN,CN};
for(const scale of p.scales)cases['V'+scale]=make('V',scale);
for(const key of ['E','P','S'])cases[key]=make(key,p.scale);
for(const scale of p.scales)cases['P'+scale]=make('P',scale);
const base=run(AN).z;
const windows=[[2000,2002],[2007,2009],[2020,2020],[2022,2022]];
function exclude(z,win){
 let d=Math.log(z.at(-1)/base.at(-1));
 for(const [y,e] of win){
 const i=end(String(y)),j=end(String(e+1));
 d-=Math.log((z[j]/z[i])/(base[j]/base[i]));
 }
 return pct(d);
}
for(const [key,w] of Object.entries(cases)){
 const {z,count,rev}=run(w),sub=(i,l=0)=>stats(run(w,i,l).z,i);
 if(long){console.log('index',key,...stats(z),...stats(z,0,end('1999-03-10')));continue;}
 if(key==='V0.02')assert.deepEqual(stats(z),[15.04,-33.15]);
 console.log('case',key,...stats(z),count,rev,large(w).length,stats(sim(orders(w),1,0,closes).z)[0],...sub(a),...sub(a,1),...sub(a,2),...sub(b));
 console.log('omit',key,exclude(z,[]),...windows.map(w=>exclude(z,[w])),exclude(z,windows));
}
if(!long){
 const raw=JSON.parse(readFileSync('tmp/qqq-k06-1231.json')).data;
 const maps=['BAA10Y','XLF','SPY'].map(t=>new Map(raw[t].map((r,i,v)=>[r.date,i>=20?[r.close,r.close-v[i-20].close,r.close/v[i-20].close]:null])));
 const diag=contexts.map((x,i)=>{
 const [baa,xlf,spy]=maps.map(m=>m.get(dates[i]));
 const crash=evaluate(cfg.diagnostics.crash,x);
 if(!baa||!xlf||!spy)return {crash};
 Object.assign(x.state,{spread:baa[0],widen:baa[1],relative:xlf[2]/spy[2]-1});
 return {crash,credit:evaluate(cfg.diagnostics.credit,x),financial:evaluate(cfg.diagnostics.financial,x)};
 });
 for(const label of ['crash','credit','financial']){
 const start=label==='crash'?0:a;
 const onsets=diag.flatMap((v,i)=>i>=start+p.washout&&v[label]&&!diag.slice(i-p.washout,i).some(d=>d[label])?[i]:[]);
 for(const h of [5,p.horizon,15]){
 const result=[];
 for(const key of ['burst','high','correction','joint']){
 const prior=i=>contexts.slice(i-h,i).some(x=>x.variables[key]===1);
 const hit=onsets.filter(prior).length;
 let flagged=0,eligible=0,correct=0;
 for(let i=start+p.washout;i<n;i++){
 if(diag[i][label]===undefined||diag.slice(i-p.washout,i).some(d=>d[label]))continue;
 eligible++;if(prior(i)){flagged++;if(diag[i][label])correct++;}
 }
 assert.equal(hit,correct);
 const alarms=[];
 for(let i=start+p.washout;i<n-h;i++){
 if(!contexts[i].variables[key]||diag[i][label]===undefined||diag.slice(i-p.washout+1,i+1).some(d=>d[label])||i-(alarms.at(-1)??-Infinity)<=h)continue;
 alarms.push(i);
 }
 const trueAlarms=alarms.filter(i=>onsets.some(j=>j>i&&j<=i+h)).length;
 result.push(key+'='+hit+'/'+pct(flagged/eligible)+' '+trueAlarms+'of'+alarms.length);
 }
 console.log('lead',label,h,onsets.length,result.join(' '));
 }
 }
 const actual=run(AN).z;
 for(const key of ['AN','V0.02','V0.025','V0.0275','V0.03','P','E','S']){
 const w=cases[key],t=orders(w,a),z=run(w).z;
 let seed=37;
 const trials=Array.from({length:100},()=>{
 const due=Array(n).fill(-1);
 t.forEach((o,i)=>{const j=i+Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32));if(o&&j<n)due[j]=i;});
 let last=-1;
 return stats(sim(due.map(i=>i>last?t[last=i]:null)).z,a);
 });
 const effects=[];
 for(let i=0;i<n;){
 if(w[i]===AN[i]){i++;continue;}
 const s=i,skip=w.slice();
 while(i<n&&w[i]!==AN[i]){skip[i]=AN[i];i++;}
 effects.push([dates[s],pct(Math.log(run(skip).z.at(-1)/actual.at(-1)))]);
 }
 effects.sort((a,b)=>a[1]-b[1]);
 console.log('stress',key,...[0,1].map(k=>trials.map(x=>x[k]).sort((x,y)=>x-y)[50]),...stats(sim(orders(w),2).z),effects.length,effects[0],...windows.map(([y,e])=>stats(z,end(String(y)),end(String(e+1)))[1]));
 }
}
