import {a,test,calendarFor} from './qqq_qr41.mjs';
import {finance} from './qqq_qr45.mjs';
import {make} from './qqq_qr42.mjs';
import {dates,stats,sim,at} from './qqq_basics.mjs';
import {writeFileSync,readFileSync} from 'node:fs';
import {parseYaml} from '../data-proxy/src/strategy-runtime.js';
import assert from 'node:assert/strict';
const q03=parseYaml(readFileSync('strategies/Q03_qqq_distributed_defense.yaml','utf8'));
const vol=c=>finance(make('B',c,3,1,{smooth:true}));
const cal=calendarFor(q03);
const rnd=x=>+x.toFixed(3);
function run(name,def){
 const rows=[]; let recent=[], prior=0;
 const {z,t}=test(def,1,false,cal,a,({date,market},s,state)=>{
  const {QQQ:q,BAA10Y:b,SPY:p}=market;
  if(prior)recent.push(Math.log(q.close/prior)**2);
  prior=q.close;
  const rms=n=>Math.sqrt(recent.slice(-n).reduce((a,v)=>a+v,0)/n);
  const ratio=recent.length>=250?rnd(rms(20)/rms(250)):'';
  const risk=[q.close<q.ema20,q.close<q.ema55,q.ema20<q.ema55,q.roc5<0,q.roc20<0,q.ema20_slope5<0].filter(Boolean).length;
  const flags=['relative_defense','credit_guard','financial_guard','deep_guard','structural_bear_mode'].filter(k=>state[k]==='TRUE');
  if(date==='2019-10-01'&&name==='Q03')console.log('breakdown',state.peak0-q.valuation_score);
  if(date==='2020-03-02'&&name==='Q03')console.log('credit expansion',b.close-b.close/(1+b.roc20/100));
  const modes=Object.keys(state).filter(k=>/^mode\d+$/.test(k)).map(k=>state[k][0]).join('');
  rows.push({date,name,score:rnd(q.valuation_score),peak:rnd(state.peak0),modes,stage:state.stage,ratio,risk,trend:state.trend_mode,guards:flags.join('|'),below200:+(q.close<q.ema200),rel20:rnd(100*((100+q.roc20)/(100+p.roc20)-1)),baa:rnd(b.close),change20:rnd(b.close-b.close/(1+b.roc20/100)),goal:rnd(s.target.QQQ*100),signal:+s.rebalance});
 });
 let peak=1,peakDate='',worst=0,interval,held=0;
 for(const [j,r] of rows.entries()){
  const i=j+a;
  if(z[i]>=peak){peak=z[i];peakDate=r.date;}
  const dd=100*(z[i]/peak-1);
  if(dd<worst){worst=dd;interval=[peakDate,r.date];}
  held=t[i]?.QQQ??held;
  Object.assign(r,{executed:t[i]?rnd(held*100):'',held:rnd(held*100),dd:rnd(dd)});
 }
 console.log(name,stats(z,a),interval);
 const {count,rev}=sim(t);
 const min20=Math.min(...rows.filter(r=>r.date.startsWith('2020')).map(r=>r.dd));
 const gap=rows.filter(r=>r.date>='2020-02-19'&&r.date<='2020-03-16');
 console.log('stats',name,count,rev,min20,'first credit',gap.find(r=>r.guards.includes('credit_guard'))?.date);
 return {rows,z,t};
}
const x=run('vol25',vol(25)),y=run('vol26',vol(26)),q=run('Q03',q03);
assert.deepEqual(stats(x.z,a),[20.95,-16.25]);
assert.deepEqual(stats(y.z,a),[20.24,-28.56]);

const cfg=parseYaml(readFileSync('validation/qqq_qr48.yaml','utf8').replace(/^\uFEFF/,''));
const cases=[x,y,q];
for(const c of [25.96,25.97]){
 const trial=run('vol'+c,vol(c));
 assert.equal(trial.rows.find(r=>r.date==='2019-10-01').modes,c<25.97?'W':'N');
 cases.push(trial);
}
for(const [key,base] of [['vol25',vol(25)],['vol26',vol(26)],['Q03',q03]]){
 for(const variant of ['credit','noDip']){
  const def=structuredClone(base);
  if(variant==='credit')def.state.credit_guard.rules[0].when=cfg.credit;
  else def.state.stage.rules=[];
  const r=run(key+'_'+variant,def);
  if(key==='Q03'){
   if(variant==='credit')console.log('credit off',r.rows.find(day=>day.date>'2020-03-03'&&!day.guards.includes('credit_guard'))?.date); const years={};
   for(let i=a+1;i<dates.length;i++){
    const year=dates[i].slice(0,4);
    years[year]=(years[year]||0)+100*Math.log((r.z[i]/r.z[i-1])/(q.z[i]/q.z[i-1]));
   }
   console.log(variant,'log contributions',Object.entries(years).filter(([,v])=>Math.abs(v)>.01).map(([y,v])=>y+'='+rnd(v)).join(' '));
  }
  cases.push(r);
 }
}
const rows=cases.flatMap(s=>s.rows.filter(r=>r.date>='2019-01-01'&&r.date<='2020-04-30'));
for(const s of [x,y,q]){
 const changes=s.rows.filter((r,i)=>r.date<'2020-04-30'&&r.modes!==s.rows[i-1]?.modes);
 console.log(changes.slice(-5).map(r=>[r.name,r.date,r.score,r.peak,r.modes]));
}
for(const r of q.rows.filter(r=>r.date>='2020-02-19'&&r.date<='2020-03-05'))console.log(Object.values(r).join(','));
const csv=[Object.keys(rows[0]),...rows.map(r=>Object.values(r))].map(r=>r.join(',')).join('\n')+'\n';
writeFileSync('docs/research/qqq-qr48.csv',csv);

import {preparedRows,dependencies,requiredMarketFields} from './qqq_qr41.mjs';
import {stitched} from './qqq_qr46.mjs';
// Compare inclusive credit boundaries with a small tolerance.
const epsilon=structuredClone(q03);
epsilon.variables.financial_baa_mild=epsilon.variables.financial_baa_mild.replace('>= 0.20','>= 0.1999999999');
epsilon.state.credit_guard.rules[0].when=epsilon.state.credit_guard.rules[0].when.replace('>= 0.30','>= 0.2999999999');
assert.notDeepEqual(epsilon,q03);
const extended=preparedRows(q03,dependencies(q03,new Map([[q03.strategy.id,q03]])),stitched(),requiredMarketFields(q03));
for(const r of extended)for(const p of ['open','close'])r[p]=Object.fromEntries(Object.entries(r.valuationMarket).map(([t,v])=>[t,v[p]]));
for(const [series,offset] of [[cal,a],[extended,at('2000-03-10')]]){
 const base=series===cal?q:test(q03,1,false,series,offset);
 const check=test(epsilon,1,false,series,offset);
 const changes=dates.filter((_,i)=>base.t[i]?.QQQ!==check.t[i]?.QQQ);
 console.log('epsilon',dates[offset],changes.length,changes.slice(0,5),stats(check.z,offset));
}
