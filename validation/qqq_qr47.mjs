import {stitched} from './qqq_qr46.mjs';
import {finance} from './qqq_qr45.mjs';
import {make} from './qqq_qr42.mjs';
import {a,calendarFor,test,dependencies,preparedRows,requiredMarketFields} from './qqq_qr41.mjs';
import {dates,stats,sim,at} from './qqq_basics.mjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {parseYaml} from '../data-proxy/src/strategy-runtime.js';
const cfg=parseYaml(readFileSync('validation/qqq_qr47.yaml','utf8').replace(/^\uFEFF/,''));
const long=process.env.QR47==='long',offset=long?at('2000-03-10'):a,data=long?stitched():null;
for(const [key,points] of Object.entries(cfg)){
 for(const c of [25,23,24,26,27]){
  const def=finance(make('B',c,3,points.length,{smooth:true}));
  points.forEach((x,i)=>def.parameters['threshold'+i]=c+x);
  const cal=long?preparedRows(def,dependencies(def,new Map([[def.strategy.id,def]])),data,requiredMarketFields(def)):calendarFor(def);
  if(long){
   assert.deepEqual(cal.map(r=>r.date),dates.slice(offset));
   for(const r of cal)for(const p of ['open','close'])r[p]=Object.fromEntries(Object.entries(r.valuationMarket).map(([t,v])=>[t,v[p]]));
  }
  const run=l=>test(def,l,false,cal,offset);
  const {z,t}=run(1),{count,rev,z:check}=sim(t);
  assert(check.every((v,i)=>Math.abs(v-z[i])<1e-7));
  const base=stats(z,offset);
  if(c===25&&['vol','BCX'].includes(key))assert.deepEqual(base,(long?{vol:[15.29,-16.93],BCX:[15.14,-16.93]}:{vol:[20.95,-16.25],BCX:[20.65,-16.4]})[key]);
  const late=c===25?[2,3].flatMap(l=>stats(run(l).z,offset)):['','','',''];
  console.log([long?'long':'common',key,c,...base,count,rev,...late].join(','));
 }
}
