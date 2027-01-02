import {a,extended,calendarFor,ensemble,prior,d,test,weight} from './qqq_qr41.mjs';
import {dates,stats,sim,at} from './qqq_basics.mjs';
import assert from 'node:assert/strict';
import {parseYaml} from '../data-proxy/src/strategy-runtime.js';
import {readFileSync} from 'node:fs';
const cfg=parseYaml(readFileSync(new URL('qqq_qr42.yaml',import.meta.url),'utf8').replace(/^\uFEFF/,''));
function omit(z,years){
 let days=0,log=0;
 for(let i=a+1;i<z.length;i++){
  if(years.includes(Number(dates[i].slice(0,4))))continue;
  days+=Date.parse(dates[i])-Date.parse(dates[i-1]);
  log+=Math.log(z[i]/z[i-1]);
 }
 return +(100*Math.expm1(log*31557600000/days)).toFixed(3);
}
function report(name,def,delay=true){
 const cal=calendarFor(def),{z,t}=test(def,1,false,cal);
 const {count,rev}=sim(t);
 const values=stats(z,a);
 if(!extended&&name==='A25/3')assert.deepEqual([...values,count,rev],[20.57,-16.51,48,5]);
 const stress=delay?[2,3].flatMap(l=>stats(test(def,l,false,cal).z,a)):[];
 console.log([name,...values,count,rev,...[[2020],[2022],[2020,2022,2026]].map(y=>omit(z,y)),...stats(sim(t,2).z,a),...stress].join(','));
 return {z,t};
}
if(import.meta.main&&process.env.QR42_GRID){
 for(const center of cfg.centers)for(const width of cfg.widths)
  report('A'+center+'/'+width,ensemble(center,[-width,0,width]),false);
}
function make(k,center=cfg.center,width=cfg.width,nodes=cfg.nodes,{smooth=false,strict=false}={}){
 const offsets=k==='B'?Array.from({length:nodes},(_,i)=>width*((2*i+1)/nodes-1)):[-width,0,width];
 const def=ensemble(center,offsets);
 let cash=smooth?cfg.cash.C:cfg.cash[k]||cfg.cash.A;
 if(strict)cash='max(state.cash, '+cash+')';
 const rules=cfg.limits;
 for(const r of def.target){
  const cond=r.when||'';
  if(cond.includes('deep_guard')||cond.includes("'BEAR'"))continue;
  let x='1';
  if(cond.includes('structural_bear_mode'))x='0.5';
  if(cond.includes('credit_guard'))x=k==='D'?rules.scaled_credit:'0.5';
  if(cond.includes('relative_defense'))x=k==='D'?rules.scaled_relative:(strict||k==='E')?rules.strict_relative:rules.relative;
  if(cond.includes("'RECOVERY'"))x=(strict||k==='E')?rules.strict_recovery:rules.recovery;
  r.weights=weight('min('+x+', 1 - ('+cash+'))');
 }
 return def;
}
if(import.meta.main&&!process.env.QR42_GRID){
 if(process.env.QR42_EDGE){
  report('narrow',make('B',27,1),false);
  report('midpoint3',make('B',25,3,3),false);
  report('midpoint6',make('B',25,3,6),true);
  report('midpoint6-high',make('B',26,3,6),false);
 }else if(process.env.QR42_SENS){
  for(const k of ['B','C','D','E'])for(const c of [23,24,26,27])report(k+c,make(k,c),false);
  report('B24nodes',make('B',25,3,24),false);
 }else{
  report('35',d,!extended);
  report('old',prior(),!extended);
  for(const k of ['A','C','D','E','B'])report(k,make(k),!extended);
 }
}

export {make,report};
