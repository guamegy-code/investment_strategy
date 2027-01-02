import {cases} from './qqq_qr29.mjs';
import {ndx,long,clip} from './qqq_qr04.mjs';
import {parseYaml,evaluate,sets,run} from './qqq_qr28.mjs';
import {q,D} from './qqq_qr20.mjs';
import {feats} from './qqq_qr12.mjs';
import {dates,at,orders,sim,stats} from './qqq_basics.mjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const cfg=parseYaml(readFileSync(new URL('qqq_qr36.yaml',import.meta.url),'utf8').replace(/^\uFEFF/,''));
const base=cases.vol5,cut=ndx.length-base.length,start=at('2007-05-30');
const round=x=>+x.toFixed(3);
// Match opposite fills FIFO within five sessions, using each unit at most once.
function unwind(trades,days=5){
 let open=[],sum=0;
 for(const {i,diff} of trades){
  open=open.filter(t=>i-t.i<=days);
  let left=diff;
  while(open.length&&left*open[0].left<0){
   const size=Math.min(Math.abs(left),Math.abs(open[0].left));
   const signed=Math.sign(left)*size;
   sum+=size;left-=signed;open[0].left+=signed;
   if(!open[0].left)open.shift();
  }
  if(left)open.push({i,left});
 }
 return sum;
}
assert.equal(unwind([{i:1,diff:1},{i:6,diff:-.5},{i:7,diff:-.5}]),.5);
import {caps} from './qqq_qr26.mjs';
import {compileSeries,preparePriceIndicators} from '../data-proxy/src/price-indicators.js';
import {input} from './qqq_qr28.mjs';
const {compiled}=compileSeries(cfg);
const rows=preparePriceIndicators(input,['^NDX'],{NDX:new Set(['close'])},'',{},cfg).data['^NDX'].slice(-base.length);
const h=caps(200,'scaled'),c=caps(120,'scaled');
const active=q.map((v,i)=>v!==D[i]);
const events=active.flatMap((on,i)=>on&&!active[i-1]?[i]:[]);
function make(key,overrides={},skip=new Set(),sizeFactor=null){
 const parameters={...cfg.parameters,...overrides};
 let amount=0,entry=0,risk=0,limit200=1,limit120=1,mix=0,same=true,previous=1,variables={};
 return q.map((goal,i)=>{
  const j=i+cut,{sd,f,m}=feats[j],price=ndx[j];
  const linked=!skip.has(i)&&active[i]&&key!=='A'&&key!=='direct';
  if(h[i]===1)limit200=1;
  else if(!i||h[i-1]===1)limit200=linked?h[i]:1;
  if(c[i]===1)limit120=1;
  else if(!i||c[i-1]===1)limit120=linked||sd>=parameters.high_vol?c[i]:1;
  let restored=goal;
  if(active[i]){
   if(!active[i-1]){
    entry=price;risk=Math.max(.001,sd*Math.sqrt(5));
    variables={};
    const ctx={market:{NDX:rows[i-1]},variables,parameters};
    for(const [name,expr] of Object.entries(compiled.variables))variables[name]=evaluate(expr,ctx);
    amount=cfg.size[key]?evaluate(cfg.size[key],ctx):1-D[i];
    if(sizeFactor)amount*=sizeFactor(i);
    assert(Number.isFinite(amount)&&amount>=0&&amount<=.4+1e-9);
   }
   if(key==='D')amount=Math.min(amount,(1-D[i])*evaluate(cfg.release.D,{market:{},state:{peak:variables.peak,momentum:m,loss:variables.loss}}));
   restored=1-amount;
  }else if(active[i-1]&&goal===1){
   const remaining=amount*(1-clip((price/entry-1)/risk));
   restored=1+((1-remaining)-1)*clip(1+f/Math.max(.001,sd*Math.sqrt(5)));
  }
  if(skip.has(i)||skip.has(i-1)&&!active[i]||key==='A'||key==='gate')restored=goal;
  const an=Math.min(restored,limit200),cn=Math.min(restored,limit120);
  if(key==='Q02'&&!skip.size&&!sizeFactor)assert(Math.abs(an-sets.AN[i])<1e-10&&Math.abs(cn-sets.CN[i])<1e-10);
  if(same)mix=clip(sd/parameters.vol_scale-.5);
  same=an===cn;
  const t=an+mix*(cn-an);
  if(t===0||t===1||Math.abs(t-previous)>=parameters.band)previous=t;
  return previous;
 });
}
const replica=make('Q02');
assert(replica.every((x,i)=>Math.abs(x-base[i])<1e-12));
assert.deepEqual(orders(replica).map(Boolean),orders(base).map(Boolean));
const ref=run(base),a=run(make('A'));
const delta=(z,b)=>100*Math.log(z.at(-1)/b.at(-1));
function report(key,w){
 const {z,count,rev,trades}=run(w);
 if(long){console.log(key,stats(z),stats(z,0,at('1999-03-10')-1));return;}
 const sub=(s,l=0)=>stats(run(w,s,l).z,s);
 const years=[];
 for(let y=1999;y<=2026;y++){
  const i=Math.max(0,at(String(y))-1),j=y===2026?w.length-1:at(String(y+1))-1;
  years.push([y,100*Math.log((z[j]/z[i])/(ref.z[j]/ref.z[i]))]);
 }
 years.sort((a,b)=>b[1]-a[1]);
 console.log(key,stats(z),count,rev,round(unwind(trades)),round(unwind(trades,10)),...[0,1,2].map(l=>sub(start,l)),sub(at('2012')),stats(sim(orders(w),2).z),round(delta(z,ref.z)),years[0][0],round(delta(z,ref.z)-years[0][1]));
 if(key==='A')console.log('worst A',years.at(-1),round(delta(z,ref.z)-years.at(-1)[1]));
}
export {make,events,active,ref,delta,unwind,report};
if(import.meta.main){
console.log('events',events.length);
for(const key of ['Q02','A','direct','gate','B','C','D','E'])report(key,make(key));
if(!long){
 const skipped=new Set(),effects=[];
 for(const i of events){
  const group=new Set();
  for(let j=i;active[j];j++)group.add(j);
  const index=ref.trades.findIndex(t=>t.i===i+1&&t.diff<0);
  const next=ref.trades[index+1];
  const fast=index>=0&&next&&next.diff>0&&next.i-i-1<=5;
  const effect=delta(ref.z,run(make('Q02',{},group)).z);
  effects.push([dates[i],round(effect),!!fast]);
  if(fast)for(const j of group)skipped.add(j);
 }
 effects.sort((x,y)=>y[1]-x[1]);
 console.log('fast',effects.filter(x=>x[2]).length,'positive',effects.filter(x=>x[1]>0).length,'best',effects.slice(0,3),'worst',effects.at(-1));
 // Retrospective diagnostics only. Neither selection is tradable.
 const best=new Set();
 for(const [date] of effects.slice(0,3)){
  for(let j=dates.indexOf(date);active[j];j++)best.add(j);
 }
 const without=make('Q02',{},best);
 console.log('ex top3',stats(run(without).z),round(delta(run(without).z,a.z)));
 report('omitFast',make('Q02',{},skipped));
 for(const scale of [.08,.09,.11,.12])report('E'+scale,make('E',{strength:scale}));
}

}
