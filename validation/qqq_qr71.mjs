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
const rules=parseYaml(readFileSync('validation/qqq_qr71.yaml','utf8').replace(/^\uFEFF/,''));
const lines=['start,case,cagr,mdd,trades,rev5,turnover,delay3cagr,delay3mdd'],years=['start,case,year,logDiff'];
for(const off of [a,at('2000-03-10')]){
 const cal=calendar(q,off===a?input:extended);
 let ref;
 for(const [name,x] of Object.entries({Q04:null,...rules.weights})){
  const def=structuredClone(q);
  if(x){
   const w=rules.limit.replace('PART',x);
   def.target[0].weights={QQQ:w,BIL:'1 - ('+w+')'};
  }
  const {z,t}=test(def,1,false,cal,off);
  const {count,rev,turn,z:check}=sim(t);
  assert(check.every((v,i)=>Math.abs(v-z[i])<1e-7));
  if(!x){ref=z;assert.deepEqual(stats(z,off),off===a?[20.73,-16.4]:[15.41,-16.93]);}
  const delta={};
  for(let i=off+1;i<dates.length;i++){
   const y=dates[i].slice(0,4);
   delta[y]=(delta[y]||0)+100*Math.log(z[i]/z[i-1]*ref[i-1]/ref[i]);
  }
  const contributions=Object.entries(delta).filter(([,v])=>Math.abs(v)>.001).map(([y,v])=>[y,+v.toFixed(3)]);
  for(const [y,v] of contributions)years.push([dates[off],name,y,v].join(','));
  const late=off===a?stats(test(def,3,false,cal,off).z,off):['',''];
  lines.push([dates[off],name,...stats(z,off),count,rev,turn,...late].join(','));
  console.log(lines.at(-1),JSON.stringify(contributions));
 }
}
for(const [name,values] of [['qr71',lines],['qr71-years',years]])writeFileSync('docs/research/qqq-'+name+'.csv',values.join('\n')+'\n');
