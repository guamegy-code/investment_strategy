import {stitched} from './qqq_qr46.mjs';
import {a,input,test,dependencies,preparedRows,requiredMarketFields} from './qqq_qr41.mjs';
import {dates,stats,sim,at,closes,opens} from './qqq_basics.mjs';
import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {parseYaml} from '../data-proxy/src/strategy-runtime.js';
const load=k=>parseYaml(readFileSync('strategies/'+readdirSync('strategies').find(f=>f.startsWith(k+'_')),'utf8'));
const q=load('Q04'),cfg=parseYaml(readFileSync('validation/qqq_qr65.yaml','utf8').replace(/^\uFEFF/,''));
const out=['start,case,cagr,mdd,trades,rev5,turnover,2018,2020,2022,2025'];
const extended={...stitched(),'^NDX':input['^NDX']};
function calendar(d,data){
 const cal=preparedRows(d,dependencies(d,new Map([[d.strategy.id,d]])),data,requiredMarketFields(d));
 for(const r of cal)for(const p of ['open','close'])r[p]=Object.fromEntries(Object.entries(r.valuationMarket).map(([t,v])=>[t,v[p]]));
 return cal;
}
const rules=parseYaml(readFileSync('validation/qqq_qr75.yaml','utf8').replace(/^\uFEFF/,''));
const mode=process.env.QR75||'grid',start=at('2000-03-10'),full=calendar(q,extended);
const lines=['start,delay,confirm,case,cagr,mdd,trades,rev5,episodes,eligible,logDiff,excluding2006_2018_2019'],details=['start,delay,confirm,case,year,logDiff'];
function group(off,delay,n,keys){
 const cal=full.slice(off-start);
 let ref;
 for(const key of keys){
  const d=structuredClone(q);
  for(const r of d.state.trend_mode.rules)if(r.set==='BEAR'&&r.confirm===10)r.confirm=n;
  if(key!==0){
   const x=key==='continuous'?rules.continuous:rules.fixed.replace('WEIGHT',String(key==='caution'?0.5:key));
   d.target[0].weights={QQQ:x,BIL:'1 - ('+x+')'};
   if(key==='caution')d.target.splice(4,0,rules.caution);
  }
  let prior=false,episodes=0,eligible=0;
  const {z,t}=test(d,delay,false,cal,off,(r,s,u)=>{
   const bear=u.trend_mode==='BEAR';
   if(bear&&!prior){
    episodes++;
    if([u.credit_guard,u.financial_guard,u.deep_guard].every(x=>x==='FALSE'))eligible++;
   }
   prior=bear;
  });
  const {count,rev,z:check}=sim(t);
  assert(check.every((v,i)=>Math.abs(v-z[i])<1e-7));
  if(key===0)ref=z;
  if(off===start&&n===10&&delay===1&&[0,.5].includes(key))assert.deepEqual(stats(z,off),[key?15.56:15.41,-16.93]);
  const delta={};
  for(let i=off+1;i<dates.length;i++){
   const y=dates[i].slice(0,4);
   delta[y]=(delta[y]||0)+100*Math.log(z[i]/z[i-1]*ref[i-1]/ref[i]);
  }
  let total=0,rest=0;
  for(const [y,v] of Object.entries(delta)){
   total+=v;if(!['2006','2018','2019'].includes(y))rest+=v;
   if(Math.abs(v)>.0001)details.push([dates[off],delay,n,key,y,v.toFixed(4)].join(','));
  }
  lines.push([dates[off],delay,n,key,...stats(z,off),count,rev,episodes,eligible,total.toFixed(3),rest.toFixed(3)].join(','));
  console.log(lines.at(-1));
 }
}
if(mode==='grid')for(const n of rules.days)group(start,1,n,rules.weights);
else if(mode==='variants')for(const n of rules.days)group(start,1,n,[0,'continuous','caution']);
else if(mode==='delay'){
 for(const y of ['2003','2007','2010','2015','2020','2022'])group(at(y),1,10,[0,.5]);
 for(const l of [2,3,5])group(start,l,10,[0,.5]);
}else throw Error('unknown mode');
for(const [suffix,values] of [['',lines],['-years',details]])writeFileSync('docs/research/qqq-qr75-'+mode+suffix+'.csv',values.join('\n')+'\n');
