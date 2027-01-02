import {stitched} from './qqq_qr46.mjs';
import {a,input,test,dependencies,preparedRows,requiredMarketFields} from './qqq_qr41.mjs';
import {dates,stats,sim,at,closes} from './qqq_basics.mjs';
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
const rules=parseYaml(readFileSync('validation/qqq_qr66.yaml','utf8').replace(/^\uFEFF/,''));
const attr=['start,state,sessions,upDaysRelativeLog,downDaysRelativeLog,totalLog'];
const events=['start,case,peak,bottom,fall,rebound63'];
const pct=x=>+(100*x).toFixed(2);
function mixed(formula){
 const d=structuredClone(q);
 Object.assign(d.state,structuredClone(rules.shared));
 d.state.mix={initial:0,rules:[{otherwise:true,set:formula}]};
 for(const [i,r] of d.target.entries()){
  if(i<3)continue;
  const x=rules.combine.replaceAll('BASE','('+r.weights.QQQ+')');
  r.weights={QQQ:x,BIL:'1 - ('+x+')'};
 }
 return d;
}
function label(u){
 if(u.trend_mode==='BEAR')return 'bear';
 for(const k of ['deep_guard','financial_guard','credit_guard','relative_defense'])if(u[k]==='TRUE')return k;
 if(u.cash>0)return Object.keys(u).some(k=>/^mode/.test(k)&&u[k]==='DEFENSE')?'defense':'warning';
 return 'other';
}
const lines=['start,delay,case,cagr,mdd,rev5'];
for(const offset of [a,at('2000-03-10')]){
 const cal=calendar(q,offset===a?input:extended);
 for(const delay of [1,3]){
  const ref=test(q,delay,false,cal,offset),alt=test(mixed(rules.weights.QR68),delay,false,cal,offset);
  for(const [name,{z,t}] of [['Q04',ref],['QR68',alt]]){
   lines.push([dates[offset],delay,name,...stats(z,offset),sim(t).rev].join(','));
   console.log(lines.at(-1));
  }
  const years={};
  for(let i=offset+1;i<dates.length;i++){
   const y=dates[i].slice(0,4);
   years[y]=(years[y]||0)+Math.log(alt.z[i]/alt.z[i-1]*ref.z[i-1]/ref.z[i]);
  }
  console.log(Object.entries(years).filter(([,v])=>Math.abs(v)>.0001).map(([y,v])=>y+'='+pct(v)).join(' '));
 }
}
writeFileSync('docs/research/qqq-qr68-delay.csv',lines.join('\n')+'\n');
