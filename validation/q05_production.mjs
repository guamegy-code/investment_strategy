import {a,input,test,calendarFor,dependencies,preparedRows,requiredMarketFields} from './qqq_qr41.mjs';
import {stitched} from './qqq_qr46.mjs';
import {dates,stats,at} from './qqq_basics.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {parseYaml,runStrategy,strategySnapshot,runStrategyIncremental} from '../data-proxy/src/strategy-runtime.js';
const path='dist/web/strategies/';
const file='Q05_qqq_credit_defense.yaml';
const def=parseYaml(readFileSync('strategies/'+file,'utf8'));
const manifest=JSON.parse(readFileSync(path+'manifest.json'));
const bundle=JSON.parse(readFileSync(path+manifest.enabled_bundle));
const webDef=bundle.find(r=>r._yaml_file===file);
assert(webDef?.strategy.enabled);
const reference=parseYaml(readFileSync('strategies/Q04_qqq_trend_defense.yaml','utf8'));
const readRules=n=>parseYaml(readFileSync('validation/qqq_qr'+n+'.yaml','utf8').replace(/^\uFEFF/,''));
const r=readRules(75),w=r.fixed.replace('WEIGHT','0.5'),x=readRules(80).limit.replace('CAP','0');
reference.target[0].weights={QQQ:w,BIL:'1 - ('+w+')'};
reference.target.splice(4,0,{when:r.caution.when,weights:{QQQ:x,BIL:'1 - ('+x+')'}});
const defs=[def];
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


function calendar(data){
 const cal=preparedRows(def,dependencies(def,new Map([[def.strategy.id,def]])),data,requiredMarketFields(def));
 for(const r of cal)for(const p of ['open','close'])r[p]=Object.fromEntries(Object.entries(r.valuationMarket).map(([k,v])=>[k,v[p]]));
 return cal;
}
for(const long of [false,true]){
 const data=long?stitched():input,offset=long?at('2000-03-10'):a;
 const cal=long?calendar(data):calendarFor(def);
 const signals=[];
 const ref=test(reference,1,false,cal,offset,(r,s)=>signals.push({target:s.target,rebalance:s.rebalance}));
 let j=0;
 const local=test(def,1,false,cal,offset,(r,s)=>{
  const prior=signals[j++];
  assert.equal(s.rebalance,prior.rebalance,r.date);
  assert.deepEqual(s.target,prior.target,r.date);
 });
 assert.deepEqual(local.z,ref.z);
 const history=runStrategy(defs,def,data);
 const web=await context.backgroundRun(webDef,data,[webDef]);
 assert.equal(history.length,cal.length);
 assert.equal(web.length,cal.length);
 for(const [i,row] of history.entries()){
  assert.equal(row.date,cal[i].date);
  assert.equal(web[i].date,row.date);
  assert.deepEqual(row.target??null,ref.t[i+offset],row.date);
  assert.deepEqual(web[i].target?{...web[i].target}:null,row.target??null,row.date);
  assert(Math.abs(row.value-ref.z[i+offset])<1e-9,row.date);
  assert(Math.abs(web[i].value-row.value)<1e-9,row.date+' web');
 }
 const perf=stats(ref.z,offset);
 assert.deepEqual(perf,long?[15.74,-16.93]:[21.14,-16.4]);
 console.log('matched',cal.length,perf);
 const slice=fn=>Object.fromEntries(Object.entries(data).map(([k,v])=>[k,v.filter(r=>fn(r.Date))]));
 const full=strategySnapshot(defs,def,data);
 for(const cut of long?['2008-11-21','2020-02-28']:['2020-03-12','2026-09-01']){
  const snap=strategySnapshot(defs,def,slice(d=>d<=cut));
  const result=runStrategyIncremental(defs,def,slice(d=>d>=cut),JSON.parse(JSON.stringify(snap)));
  assert.deepEqual(result.snapshot,full);
  let idx=cal.findIndex(r=>r.date===cut);
  assert(idx>=0);
  for(const row of result.history){
   const s=signals[++idx];
   assert.equal(row.date,cal[idx].date);
   assert.deepEqual(row.target,s.rebalance?s.target:null,row.date);
   assert.deepEqual(row.weights,history[idx].weights,row.date);
  }
  assert.equal(idx,cal.length-1);
  console.log('incremental matched',cut);
 }
}
