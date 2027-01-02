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
function sleeve(name,hard){
 const d=load('Q03');
 d.target[4].when=q.target[4].when;
 const keep=cfg[name];
 d.target=d.target.filter((r,i)=>keep.includes(i)||i===7);
 if(name!=='valuation')d.state.cash.rules=[];
 if(name!=='credit')d.rebalance[0].when=cfg.band;
 if(hard){
  d.target.unshift(...q.target.slice(0,hard));
  d.rebalance=q.rebalance;
 }
 return d;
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
for(const offset of [a,at('2000-03-10')]){
 const cal=calendar(q,offset===a?input:extended);
 const states=[];
 function run(d,observe){
  const {t,z}=test(d,1,false,cal,offset,observe);
  const {count,rev,turn,z:check}=sim(t);
  assert(check.every((v,i)=>Math.abs(v-z[i])<1e-7));
  return {z,count,rev,turn};
 }
 function show(k,{z,count,rev,turn}){
  const returns=[];
  for(const [peak,b] of [['2018-08-29','2018-12-24'],['2020-02-19','2020-03-16'],['2021-12-27','2022-11-03'],['2025-02-19','2025-04-08']]){
   const j=at(b),r=pct(z[j+63]/z[j]-1);
   returns.push(r);events.push([dates[offset],k,peak,b,pct(z[j]/z[at(peak)]-1),r].join(','));
  }
  out.push([dates[offset],k,...stats(z,offset),count,rev,turn,...returns].join(','));
  console.log(out.at(-1));
 }
 const ref=run(q,(r,s,u)=>states.push(label(u)));
 show('Q04',ref);
 const buckets={};
 for(let i=offset+1;i<dates.length;i++){
  const b=buckets[states[i-offset-1]]??=[0,0,0];
  const ratio=closes[i].QQQ/closes[i-1].QQQ;
  b[0]++;b[ratio>=1?1:2]+=Math.log(ref.z[i]/ref.z[i-1]/ratio);
 }
 let total=0;
 for(const [name,[n,up,down]] of Object.entries(buckets)){
  total+=up+down;
  attr.push([dates[offset],name,n,pct(up),pct(down),pct(up+down)].join(','));
 }
 assert(Math.abs(total-Math.log(ref.z.at(-1)*closes[offset].QQQ/closes.at(-1).QQQ))<1e-8);
 const parts=cfg.sleeves||['trend','credit','valuation'];
 const paths=parts.map(n=>run(sleeve(n,5)));
 const z=dates.map((_,i)=>paths.reduce((s,p)=>s+p.z[i]/3,0));
 assert.deepEqual(stats(z,offset),offset===a?[19.69,-24.5]:[14.68,-24.51]);
 show('65B',{z});
 for(const w of rules.initial)show('66-'+w,{z:z.map((v,i)=>ref.z[i]*(1-w)+v*w)});
 for(const [k,formula] of Object.entries(rules.weights))show(k,run(mixed(formula)));
}
for(const [name,lines] of [['qr66',out],['qr66-events',events],['qr69',attr]])writeFileSync('docs/research/qqq-'+name+'.csv',lines.join('\n')+'\n');
