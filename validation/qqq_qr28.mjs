import assert from 'node:assert/strict';
import {D,q,build} from './qqq_qr20.mjs';
import {caps} from './qqq_qr26.mjs';
import {ndx,long,clip} from './qqq_qr04.mjs';
import {feats} from './qqq_qr12.mjs';
import {dates,at,orders,sim,stats,closes,pct} from './qqq_basics.mjs';
const n=dates.length,cut=ndx.length-n,a=at('2007-05-30'),b=at('2012'),split=at('1999-03-10');
const c=caps(120,'scaled'),h=caps(200,'scaled');
const r=ndx.map((p,i)=>i?Math.log(p/ndx[i-1]):0);
const ratio=dates.map((_,i)=>{
 const k=i+cut;
 if(k<240)return 0;
 const v=r.slice(k-239,k+1),m=v.reduce((s,x)=>s+x,0)/240;
 return feats[k].sd/Math.max(.0001,Math.sqrt(v.reduce((s,x)=>s+(x-m)**2,0)/239));
});
const neg=build('base',false,true).map((v,i)=>{
 const {f,sd}=feats[i+cut];
 return v===D[i]?v:D[i]+clip(1+f/Math.max(.001,sd*Math.sqrt(5)))*(v-D[i]);
});
const run=(w,s=0,l=0)=>sim(orders(w,s),1,l);
function overlay(signal,rule){
 let level=1;
 return signal.map((v,i)=>{
 if(v===1)level=1;
 else if(!i||signal[i-1]===1)level=1-(1-v)*rule(i,D[i]!==q[i],feats[i+cut].sd);
 return level;
 });
}
const combine=(...ws)=>D.map((_,i)=>Math.min(...ws.map(w=>w[i])));
const A=overlay(h,(i,link)=>+link),C=overlay(c,(i,link,sd)=>+(link||sd>=.015));
const wc=combine(D,C);
assert.deepEqual(stats(run(wc).z),long?[14.42,-39.93]:[14.94,-33.10]);
function large(w){
 const t=run(w).trades;
 return t.flatMap((v,i)=>{
 const u=t[i-1];
 return u&&v.i-u.i<=5&&u.diff*v.diff<0&&Math.min(Math.abs(u.diff),Math.abs(v.diff))>=.30?[[u,v]]:[];
 });
}
const ref=run(D).z,z=run(wc).z;
if(import.meta.main){
if(long){
 for(let i=0;i<split;){
 if(C[i]===1){i++;continue;}
 const s=i;
 while(i<split&&C[i]<1)i++;
 const w=wc.slice();
 for(let j=s;j<i;j++)w[j]=D[j];
 const end=Math.min(split-1,i+1);
 console.log('pre',dates[s],dates[i],D[s]!==q[s],pct(feats[s+cut].sd),ratio[s].toFixed(2),pct(Math.log(z[end]/run(w).z[end])));
 }
}else{
 const existing=new Set(large(D).map(([,v])=>v.i));
 for(const [u,v] of large(wc)){
 if(existing.has(v.i))continue;
 const t=orders(wc);t[u.i]=null;
 const info=o=>[dates[o.i],pct(o.diff),pct(D[o.i-1]),pct(C[o.i-1])];
 console.log('extra',...info(u),...info(v),pct((z[v.i]-sim(t).z[v.i])/z[u.i-1]));
 }
}
}
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {compileSeries,preparePriceIndicators} from '../data-proxy/src/price-indicators.js';
const hooks=registerHooks({load(url,ctx,next){
 const m=next(url,ctx);
 return url.endsWith('strategy-runtime.js?qrStudy')?{...m,source:m.source+'\nexport {evaluate};'}:m;
}});
const {evaluate,parseYaml}=await import('../data-proxy/src/strategy-runtime.js?qrStudy');
hooks.deregister();
const cfg=parseYaml(readFileSync(new URL('qqq_qr28.yaml',import.meta.url),'utf8').replace(/^\uFEFF/,''));
const {compiled}=compileSeries(cfg);
const input={'^NDX':ndx.map((Close,i)=>({Date:String(i).padStart(6,'0'),Close}))};
const series=preparePriceIndicators(input,['^NDX'],{NDX:new Set(['close'])},'',{},cfg).data['^NDX'];
const recovery=build('base',false,true);
const contexts=D.map((base,i)=>{
 const ctx={market:{NDX:series[i+cut]},variables:{},parameters:{...cfg.parameters},state:{base,recovery:recovery[i],linked:base!==q[i]}};
 for(const [name,expr] of Object.entries(compiled.variables)){
 const v=evaluate(expr,ctx);
 ctx.variables[name]=Number.isFinite(v)?v:0;
 }
 if(i+cut>=240)assert(Math.abs(ctx.variables.ratio-ratio[i])<1e-10);
 return ctx;
});
function compare(limit){
 const scenarios=Object.fromEntries(Object.keys(cfg.weights).map(k=>[k,[]]));
 const mapping={link200:'linked',abs120:'absolute',relative120:'relative',both120:'both',shock120:'shock',graded120:'graded',stable120:'stable'};
 for(const [key,name] of Object.entries(mapping)){
 const v=overlay(key==='link200'?h:c,i=>{
 contexts[i].parameters.relative=limit;
 return evaluate(cfg.gates[name],contexts[i]);
 });
 v.forEach((x,i)=>contexts[i].state[key]=x);
 }
 for(const ctx of contexts)for(const [key,expr] of Object.entries(cfg.weights))scenarios[key].push(evaluate(expr,ctx));
 assert.deepEqual(scenarios.C,wc);
 assert.deepEqual(scenarios.A,combine(D,A));
 assert(scenarios.N.every((v,i)=>Math.abs(v-neg[i])<1e-10));
 return scenarios;
}
export const sets=compare(cfg.parameters.relative);
export {evaluate,parseYaml,run,large,input,C};
if(import.meta.main){
for(const [key,w] of Object.entries(sets)){
 assert(w.every(v=>v>=0&&v<=1));
 const {z,count,rev}=run(w);
 const sub=(s,l=0)=>stats(run(w,s,l).z,s);
 if(long)console.log('index',key,...stats(z),...stats(z,0,split-1),...sub(split));
 else console.log('case',key,...stats(z),count,rev,large(w).length,stats(sim(orders(w),1,0,closes).z)[0],...sub(a),...sub(a,2),...sub(b));
}
for(const limit of [1.25,1.5,1.75,2,2.25]){
 const w=compare(limit).J;
 console.log('limit',limit,...stats(run(w).z),...long?stats(run(w).z,0,split-1):stats(run(w,a,2).z,a),large(w).length);
}
if(!long)for(const key of ['D','A','C','AN','CN','J','JN','M']){
 const w=sets[key],t=orders(w,a);let seed=37;
 const trials=Array.from({length:100},()=>{
 const due=Array(n).fill(-1);
 t.forEach((o,i)=>{const j=i+Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32));if(o&&j<n)due[j]=i;});
 let last=-1;
 return stats(sim(due.map(i=>i>last?t[last=i]:null)).z,a);
 });
 const {z}=run(w),ys=[];
 for(let y=1999;y<=2026;y++){
 const i=Math.max(0,at(String(y))-1),j=y===2026?n-1:at(String(y+1))-1;
 const delta=Math.log(z[j]/z[i])-Math.log(ref[j]/ref[i]);
 if(Math.abs(delta)>1e-6)ys.push([y,delta]);
 }
 ys.sort((x,y)=>y[1]-x[1]);
 console.log('stress',key,...[0,1].map(k=>trials.map(x=>x[k]).sort((x,y)=>x-y)[50]),...stats(sim(orders(w),2).z),ys[0]?.[0],pct(ys.slice(1).reduce((s,v)=>s+v[1],0)),...stats(run(w,a,1).z,a));
}
// Match each repurchased weight once to the most recent unpaired sale.
if(!long)for(const key of ['D','A','C','AN','CN','J','M']){
 const {trades,turn}=run(sets[key]);
 function matched(days){
 const sales=[];let total=0;
 for(const {i,diff} of trades){
 if(diff<0){sales.push({i,left:-diff});continue;}
 let buy=diff;
 while(buy>0&&sales.length&&i-sales.at(-1).i<=days){
 const s=sales.at(-1),v=Math.min(s.left,buy);
 total+=v;buy-=v;s.left-=v;if(!s.left)sales.pop();
 }
 }
 return total.toFixed(2);
 }
 console.log('volume',key,turn,matched(5),matched(10));
}
}
