import {stitched} from './qqq_qr46.mjs';
import {a,calendarFor,test,dependencies,preparedRows,requiredMarketFields} from './qqq_qr41.mjs';
import {dates,stats,sim,at,closes} from './qqq_basics.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {parseYaml} from '../data-proxy/src/strategy-runtime.js';
const load=p=>parseYaml(readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const cfg=load('validation/qqq_qr49.yaml'),base=load('strategies/Q03_qqq_distributed_defense.yaml');
const out=['start,case,cagr,mdd,trades,rev5,turnover,activeDays,episodes,upCapture,downCapture,feb28,mar04,delay3CAGR,delay3MDD'];
const details=['case,start,end,sessions,qqq,strategy'];
const pct=x=>+(100*x).toFixed(3);
for(const long of [false,true]){
 const offset=long?at('2000-03-10'):a;
 const cal=long?preparedRows(base,dependencies(base,new Map([[base.strategy.id,base]])),stitched(),requiredMarketFields(base)):calendarFor(base);
 assert.deepEqual(cal.map(r=>r.date),dates.slice(offset));
 if(long)for(const r of cal)for(const p of ['open','close'])r[p]=Object.fromEntries(Object.entries(r.valuationMarket).map(([t,v])=>[t,v[p]]));
 for(const [key,rule] of Object.entries(cfg.rules)){
  const d=structuredClone(base);
  if(key==='hold'){
   const {cash,valuation_limit,...prior}=d.state;
   d.state={...prior,reserve:cfg.reserve,cash,valuation_limit};
  }
  if(key!=='Q03')d.state.cash.rules[0].set=d.state.cash.rules[0].set.replaceAll('and state.stage == 0) * parameters.warning_cash',') * parameters.warning_cash * (count(state.stage == 0) + count(state.stage > 0) * ('+rule+'))');
  const active=[];
  const {z,t}=test(d,1,false,cal,offset,(r,s,state)=>active.push(state.stage>0&&Object.values(state).includes('WARNING')));
  const {count,rev,turn,z:check}=sim(t);
  assert(check.every((v,i)=>Math.abs(v-z[i])<1e-7));
  const perf=stats(z,offset);
  if(key==='Q03')assert.deepEqual(perf,long?[15.14,-16.93]:[20.65,-16.4]);
  let w=0,up=0,down=0,pu=0,pd=0,n=0,episodes=0,start,weights=[];
  for(let i=offset+1;i<dates.length;i++){
   w=t[i]?.QQQ??w;
   if(['2020-02-28','2020-03-04'].includes(dates[i]))weights.push(pct(w));
   if(!active[i-offset-1])continue;
   if(!active[i-offset-2]){episodes++;start=i-1;}
   n++;
   const b=closes[i].QQQ/closes[i-1].QQQ-1,p=z[i]/z[i-1]-1;
   if(b>0){up+=b;pu+=p;}else if(b<0){down+=b;pd+=p;}
   if(long&&(!active[i-offset]||i===dates.length-1))details.push([key,dates[start],dates[i],i-start,pct(closes[i].QQQ/closes[start].QQQ-1),pct(z[i]/z[start]-1)].join(','));
  }
  const late=long?['','']:stats(test(d,3,false,cal,offset).z,offset);
  out.push([dates[offset],key,...perf,count,rev,turn,n,episodes,pct(pu/up),pct(pd/down),...weights,...late].join(','));
  console.log(out.at(-1));
 }
}
for(const [name,lines] of [['qr49',out],['qr49-events',details]])writeFileSync('docs/research/qqq-'+name+'.csv',lines.join('\n')+'\n');
