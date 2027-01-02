import {input,a,calendarFor,Portfolio,resolve,valuationWeightPortfolio} from './qqq_qr41.mjs';
import {runStrategy,parseYaml} from '../data-proxy/src/strategy-runtime.js';
import {dates,at,stats} from './qqq_basics.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const d=parseYaml(readFileSync('strategies/Q04_qqq_trend_defense.yaml','utf8'));
const rows=calendarFor(d),out=['date,history,modes,credit,initialQQQ,cagr,mdd'];
for(const year of ['2020','2022']){
 const start=at(year),date=dates[start];
 const cold=runStrategy([d],d,{...input,BIL:input.BIL.filter(r=>r.Date>=date)});
 assert.equal(cold[0].date,date);
 for(const warm of [false,true]){
  const p=new Portfolio(),runtime=resolve(d,new Map([[d.strategy.id,d]]));
  const z=Array(start).fill(1);
  let first;
  for(const r of rows){
   if(!warm&&r.date<date)continue;
   p.update(r.open,r.date);
   const s=runtime.step(r.date,r.market,valuationWeightPortfolio(p,r.valuationMarket));
   if(r.date<date)continue;
   if(r.date===date)first=[date,warm?'2012':year,Array.from({length:6},(_,i)=>runtime.state['mode'+i][0]).join(''),runtime.state.credit_guard,s.target.QQQ];
   if(r.date===date||s.rebalance)p.start(s.target,1,r.date);
   z.push(p.value(r.close));
  }
  if(!warm)assert.deepEqual(z.slice(start),cold.map(r=>r.value));
  out.push([...first,...stats(z,start)].join(','));
  console.log(out.at(-1));
 }
}
writeFileSync('docs/research/qqq-qr65-init.csv',out.join('\n')+'\n');
