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
const cfg80=parseYaml(readFileSync('validation/qqq_qr80.yaml','utf8').replace(/^\uFEFF/,''));
const start=at('2000-03-10'),cal=calendar(q,extended);
const lines=['baa,change,case,cagr,mdd,trades,rev5'],events=['case,start,end,return,mdd'];
const cases=[['Q04',null,null],['QR74',.5,null],['QR80',.5,0]];
for(const [baa,change] of [[2,.3],[1.8,.3],[2.2,.3],[2,.2],[2,.4]]){
 for(const [name,b,c] of cases){
  const d=structuredClone(q);
  const entry=d.state.credit_guard.rules[0];
  entry.when=entry.when.replace('BAA10Y.close >= 2','BAA10Y.close >= '+baa).replace('variables.credit_change20 >= 0.30','variables.credit_change20 >= '+change);
  if(b!==null){
   const w=rules.fixed.replace('WEIGHT',String(b));d.target[0].weights={QQQ:w,BIL:'1 - ('+w+')'};
  }
  if(c!==null)d.target.splice(4,0,{when:rules.caution.when,weights:{QQQ:'0%',BIL:'100%'}});
  const {z,t}=test(d,1,false,cal,start);
  const {count,rev,z:check}=sim(t);
  assert(check.every((v,i)=>Math.abs(v-z[i])<1e-7));
  lines.push([baa,change,name,...stats(z,start),count,rev].join(','));
  console.log(lines.at(-1));
  if(baa===2&&change===.3)for(const [from,to] of [[2000,2003],[2006,2007],[2007,2010],[2018,2020],[2020,2021],[2022,2024],[2025,2027]]){
   const i=Math.max(start,at(String(from))-1),j=to===2027?dates.length-1:at(String(to))-1;
   events.push([name,dates[i],dates[j],(100*(z[j]/z[i]-1)).toFixed(2),stats(z,i,j)[1]].join(','));
  }
 }
}
const signals=['date,relativeWeak,financialLead,creditTrigger,qqq20Forward'];
for(let i=20;i+21<cal.length;i++){
 const m=cal[i].market,b=m.BAA10Y;
 const rel=(m,t)=>100*((100+m[t].roc20)/(100+m.SPY.roc20)-1);
 const weak=cal.slice(i-19,i+1).some(r=>rel(r.market,'QQQ')<=-5);
 const lead=cal.slice(i-10,i-4).some(r=>rel(r.market,'XLF')<=-8);
 const credit=b.close>=2&&b.close-b.close/(1+b.roc20/100)>=.30;
 signals.push([cal[i].date,+weak,+lead,+credit,(100*(cal[i+21].open.QQQ/cal[i+1].open.QQQ-1)).toFixed(4)].join(','));
}
for(const [key,v] of [['85',lines],['86',signals],['88',events]])writeFileSync('docs/research/qqq-qr'+key+'.csv',v.join('\n')+'\n');
