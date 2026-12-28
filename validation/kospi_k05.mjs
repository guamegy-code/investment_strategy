import {candidate,narrow,reset,fixed50} from './kospi_k05_combined.mjs';
import {Portfolio,opens,closes,dates,stats,simulate,b} from './kospi_relative.mjs';
import {activity,performance,crisis,pre26} from './kospi_whipsaw.mjs';
import {pending} from './kospi_signal_delay.mjs';
import assert from 'node:assert/strict';
function check(w,tol=0){
 const p=new Portfolio(),weights=[],v=[];
 let prev,turn=0;
 w.forEach((x,i)=>{
  if(i&&weights[i-1]!==weights[i-2])turn+=Math.abs(weights[i-1]-p.weights(opens[i])['^KS11']);
  p.update(opens[i],dates[i]);
  const value=p.value(closes[i]);
  v.push(value);
  if(x!==w[i-1]&&x!==prev&&(!i||x===0||x===1||crisis[i]||crisis[i-1]||Math.abs(x-p.weights(closes[i])['^KS11'])>=tol)){
    prev=x;p.start({'^KS11':x,KRW_CASH:1-x},1,dates[i]);
  }
  weights.push(prev);
 });
 return {weights,v,turn};
}
function show(name,w,tol=0){
 const {weights,v,turn}=check(w,tol),m=activity(weights),p=performance(v);
 console.log(name,p.cagr,p.mdd,m.changes,+turn.toFixed(2),m.buyback,m.large,p.total10s,p.excess3p10,p.cagr20,p.mdd20,p.ytd,...stats(simulate(weights,2)));
}
console.log('name CAGR DD changes actualTurn buyback large total10 p10 c20 dd20 ytd double');
for(const tol of [0,.05,.1,.15,.2,.25,.3])show('actual'+tol,narrow,tol);
for(const band of [.15,.2,.25,.3,.35])for(const mix of [.15,.2,.25,.3,.35])show([band,mix].join('/'),candidate({depth:.2,band,mix}));
const chosen=candidate({depth:.2,band:.30});
assert.deepEqual(check(narrow,.30).weights,chosen);
assert.deepEqual(check(chosen).v,simulate(chosen));
show('chosen',chosen);
const pool=[.2,.25,.3,.35].map(band=>({band,w:candidate({depth:.2,band})}));
for(const p of pool)p.v=simulate(p.w);
const idx=y=>dates.findIndex(d=>d>=String(y))-1;
let pick,year;
const adaptive=dates.map((d,i)=>{
 const y=+d.slice(0,4);
 if(y<2004)return narrow[i];
 if(y!==year){
  const ratio=p=>p.v[i-1]/p.v[idx(y-5)];
  pick=pool.reduce((p,q)=>ratio(q)>ratio(p)?q:p);
  year=y;
 }
 return pick.w[i];
});
for(const [name,w] of Object.entries({narrow,chosen,adaptive})){
 const v=simulate(w);
 console.log(name,stats(v,idx(2004)),stats(v,idx(2004),pre26),stats(v,idx(2004),idx(2010)),stats(v,idx(2010),b),stats(v,b,pre26),activity(w),
  'reset',stats(simulate(reset(w,fixed50,/^(1997|2008|2026)/))));
}
for(let i=1;i<dates.length;i++)if(chosen[i]!==narrow[i]&&chosen[i-1]===narrow[i-1])console.log('skip',dates[i],chosen[i],narrow[i]);


import {data,rows} from './kospi_relative.mjs';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {parseYaml,runStrategy,strategyTickers,strategySnapshot,runStrategyIncremental} from '../data-proxy/src/strategy-runtime.js';
const def=parseYaml(readFileSync('strategies/K05_kospi_adaptive.yaml','utf8'));
const defs=[def];
assert.deepEqual(strategyTickers(defs,def),['^KS11','KRW_CASH']);
const source=readFileSync('dist/web/app.js','utf8').replaceAll('\r','');
class Worker {
  constructor(code) {
    this.self={postMessage:data=>this.onmessage({data})};
    vm.runInNewContext(code,{self:this.self});
  }
  postMessage(data){this.self.onmessage({data});}
  terminate(){}
}
const context=vm.createContext({
  Worker, window:{Worker}, setTimeout,clearTimeout,
  URL:{createObjectURL:blob=>blob.code,revokeObjectURL(){}},Blob:class{constructor([code]){this.code=code;}},
  document:{createElement:()=>({}),head:{appendChild(){},append(){}},
    getElementById:()=>({textContent:'{}',nextElementSibling:{},classList:{toggle(){},contains:()=>false},addEventListener(){}})},
  localStorage:{getItem:()=>null},MutationObserver:class{observe(){}}
});

vm.runInContext(source.slice(0,source.indexOf('function indicatorTickerData(')).replace('\napplyImmediateUiState(savedUiState);',''),context);
vm.runInContext(source.slice(source.indexOf('const SIMPLE_ROTATION_ASSET_CLASSES={'),source.indexOf('function mountDateRangePicker(')),context);

const history=runStrategy(defs,def,data);
const web=await context.backgroundRun(def,data,defs);
const ref=simulate(chosen);
assert.equal(history.length,dates.length);
assert.equal(web.length,dates.length);
for(const [i,row] of history.entries()){
 assert.equal(row.date,dates[i]);
 assert.equal(web[i].date,row.date);
 assert.ok(Math.abs(rows[i].market.KOSPI.k05-chosen[i])<1e-10,row.date+' signal');
 assert.ok(Math.abs(row.value-ref[i])<1e-9,row.date+' value');
 assert.ok(Math.abs(web[i].value-ref[i])<1e-9,row.date+' web');
 assert.equal(!!row.target,i>0&&(i===1||chosen[i-1]!==chosen[i-2]),row.date);
 if(row.target)assert.ok(Math.abs((row.target['^KS11']||0)-chosen[i-1])<1e-10);
 assert.deepEqual(web[i].target&&{...web[i].target},row.target);
}
const slice=fn=>Object.fromEntries(Object.entries(data).map(([k,v])=>[k,v.filter(r=>fn(r.Date))]));
const full=strategySnapshot(defs,def,data);
for(const cut of ['2008-11-21','2023-09-26',dates.at(-101)]){
 const snap=strategySnapshot(defs,def,slice(d=>d<=cut));
 const result=runStrategyIncremental(defs,def,slice(d=>d>=cut),JSON.parse(JSON.stringify(snap)));
 assert.deepEqual(result.snapshot,full);
}
console.log('K05 matched',dates.length,dates[0],dates.at(-1),full.runtime.state.equity);
