import {ndx,long} from './qqq_qr04.mjs';
import {dates,stats,orders,sim,at,full} from './qqq_basics.mjs';
import {compileSeries,preparePriceIndicators} from '../data-proxy/src/price-indicators.js';
import {parseYaml} from '../data-proxy/src/strategy-runtime.js';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
const hook=registerHooks({load(url,ctx,next){
 const m=next(url,ctx);
 return url.endsWith('strategy-runtime.js?qr38')?{...m,source:m.source+'\nexport {evaluate};'}:m;
}});
const {evaluate}=await import('../data-proxy/src/strategy-runtime.js?qr38');
hook.deregister();
const cfg=parseYaml(readFileSync(new URL('qqq_qr38.yaml',import.meta.url),'utf8').replace(/^\uFEFF/,''));

const band=(raw,b)=>{let last=1;return raw.map(v=>{
 assert(v>=0&&v<=1);
 if(Math.abs(v-last)>=b||v===1||v===0)last=v;
 return last;
});};
function independent(scale=1){
 const parameters={...cfg.parameters};
 for(const k of ['fast','mid','slow','long','dip'])parameters[k]=Math.round(parameters[k]*scale);
 const def={...cfg,parameters},{compiled}=compileSeries(def);
 const rows=ndx.map((Close,i)=>({Date:String(i+100000),Close}));
 const data=preparePriceIndicators({'^NDX':rows},['^NDX'],{NDX:new Set(['close'])},'',{},def).data['^NDX'];
 const result=Object.fromEntries(Object.keys(cfg.weights).map(k=>[k,[]]));
 const r=ndx.map((p,i)=>i?Math.min(0,Math.log(p/ndx[i-1]))**2:0);
 let breakout=1,buffer=1,recovery=1,regime=1,peak=0,trough=Infinity;
 const legs=[1,1,1];
 const avg=(i,n)=>ndx.slice(i-n+1,i+1).reduce((a,b)=>a+b,0)/n;
 for(let i=0;i<ndx.length;i++){
  if(i<parameters.long+parameters.fast){for(const w of Object.values(result))w.push(1);continue;}
  const p=ndx[i];
  if(p>Math.max(...ndx.slice(i-parameters.mid,i)))breakout=1;
  if(p<Math.min(...ndx.slice(i-parameters.fast,i)))breakout=0;
  const fast=avg(i,parameters.fast),slow=avg(i,parameters.long);
  const cross=+(fast>slow);
  if(fast/slow>1+parameters.buffer)buffer=1;
  if(fast/slow<1-parameters.buffer)buffer=0;
  if(recovery){
   peak=Math.max(peak,p);
   if(p/peak<1-parameters.drawdown){recovery=0;trough=p;}
  }else{
   trough=Math.min(trough,p);
   if(p/trough>1+parameters.recovery){recovery=1;peak=p;}
  }
  for(const [k,n] of [parameters.mid,parameters.slow,parameters.long].entries()){
   const ratio=fast/avg(i,n);
   if(ratio>1+parameters.buffer)legs[k]=1;
   if(ratio<1-parameters.buffer)legs[k]=0;
  }
  const vote=legs.reduce((a,b)=>a+b,0)/3;
  if(fast<slow&&slow<avg(i-parameters.fast,parameters.long))regime=0;
  if(fast>slow)regime=1;
  const downside=Math.sqrt(504*r.slice(i+1-parameters.fast,i+1).reduce((s,v)=>s+v,0)/parameters.fast);
  const ctx={parameters,market:{NDX:{...data[i],close:p}},state:{breakout,downside,cross,buffer,recovery,vote,regime},variables:{}};
  for(const [k,e] of Object.entries(compiled.variables))ctx.variables[k]=evaluate(e,ctx);
  for(const [k,e] of Object.entries(cfg.weights))result[k].push(evaluate(e,ctx));
 }
 return Object.fromEntries(Object.entries(result).map(([k,w])=>[k,band(w,parameters.band).slice(-dates.length)]));
}
const models=independent();
const variants=[.75,1.25].map(s=>independent(s));
const {cases}=await import('./qqq_qr29.mjs');
const {daily}=await import('./qqq_qr14.mjs');
const {raw}=await import('./qqq_qr09.mjs');
const q=cases.vol5;
const run=(w,s=0,l=0,c=1)=>sim(orders(w,s),c,l);
const ref=run(q);
if(!long)assert.deepEqual(stats(ref.z),[15.04,-33.15]);
const mix=(w,f,b=.05)=>band(q.map((v,i)=>v+f*(w[i]-v)),b);
const split=at('1999-03-10'),start=at('2007-05-30');
function report(key,w){
 const {z,count,rev}=run(w);
 if(long){console.log(key,stats(z),stats(z,0,split-1));return;}
 const sub=(s,l=0)=>stats(run(w,s,l).z,s);
 console.log(key,stats(z),count,rev,...[0,1,2].map(l=>sub(start,l)),sub(at('2012')),stats(run(w,0,0,2).z));
}
for(const [k,w] of Object.entries({hold:full,Q01:daily(raw(24,240,'base',240)),Q02:q,...models}))report(k,w);
for(const [k,w] of Object.entries(models))for(const f of [.25,.5])report('E'+k+f,mix(w,f));

for(const [i,m] of variants.entries()){
 const rows=Object.entries(m).map(([k,w])=>[k,...stats(run(w).z)]);
 console.log('scale',i,...rows.filter(r=>['K','L','O'].includes(r[0])), 'max',Math.max(...rows.map(r=>r[1])));
}
if(!long){
 // Compare the 25% K blend to a static reduction in Q02 exposure.
 const blend=mix(models.K,.25);
 const average=w=>w.reduce((a,b)=>a+b,0)/w.length;
 console.log('mean',average(q),average(blend));
 for(const f of [average(blend)/average(q),.95,.90,.85])report('fixed'+f,q.map(x=>x*f));
 for(const [key,w] of Object.entries({Q02:q,O:models.O,K:models.K,EK:blend})){
  console.log('segments',key,...['1999','2007','2012','2020'].map((d,i)=>{
   const s=at(d),e=i===3?w.length-1:at(['2007','2012','2020'][i])-1;
   return stats(run(w,s).z,s,e);
  }));
 }
}
