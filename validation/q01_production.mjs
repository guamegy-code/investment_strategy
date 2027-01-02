import {raw} from './qqq_qr09.mjs';
import {ndx,ds,run} from './qqq_qr04.mjs';
import {dates,opens,closes,stats} from './qqq_basics.mjs';
import assert from 'node:assert/strict';

import {daily} from './qqq_qr14.mjs';
const chosen=daily(raw(24,240,'base',240));
const quotes=t=>dates.map((Date,i)=>({Date,Open:opens[i][t],Close:closes[i][t]}));
const data={QQQ:quotes('QQQ'),BIL:quotes('BIL'),'^NDX':ds.map((Date,i)=>({Date,Open:ndx[i],Close:ndx[i]}))};
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {parseYaml,runStrategy,strategyTickers,strategySnapshot,runStrategyIncremental} from '../data-proxy/src/strategy-runtime.js';
const def=parseYaml(readFileSync('strategies/Q01_nasdaq_trend.yaml','utf8'));
const defs=[def];
assert.deepEqual(strategyTickers(defs,def),['QQQ','BIL','^NDX']);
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
const flat=t=>data[t].map(({Date})=>({Date,Open:1,Close:1}));
const flatHistory=runStrategy(defs,def,{...data,QQQ:flat('QQQ'),BIL:flat('BIL')});
assert.deepEqual(flatHistory.map(r=>r.target),history.map(r=>r.target));
const web=await context.backgroundRun(def,data,defs);
const ref=run(chosen).z;
assert.equal(history.length,dates.length);
assert.equal(web.length,dates.length);
for(const [i,row] of history.entries()){
 assert.equal(row.date,dates[i]);
 assert.equal(web[i].date,row.date);

 assert.ok(Math.abs(row.value-ref[i])<1e-9,row.date+' value');
 assert.ok(Math.abs(web[i].value-ref[i])<1e-9,row.date+' web');
 // The runtime also exposes a pending close signal on the final row.
 const pending=i===dates.length-1&&chosen[i]!==chosen[i-1];
 assert.equal(!!row.target,pending||i>0&&(i===1||chosen[i-1]!==chosen[i-2]),row.date);
 if(row.target)assert.ok(Math.abs((row.target.QQQ||0)-chosen[pending?i:i-1])<1e-10);
 assert.deepEqual(web[i].target&&{...web[i].target},row.target);
}
const slice=fn=>Object.fromEntries(Object.entries(data).map(([k,v])=>[k,v.filter(r=>fn(r.Date))]));
const full=strategySnapshot(defs,def,data);
for(const cut of ['2008-11-21','2023-09-26',dates.at(-101)]){
 const snap=strategySnapshot(defs,def,slice(d=>d<=cut));
 const result=runStrategyIncremental(defs,def,slice(d=>d>=cut),JSON.parse(JSON.stringify(snap)));
 assert.deepEqual(result.snapshot,full);
}
console.log("Q01 matched",dates.length,stats(ref),full.runtime.state.equity);
const delayed=strategySnapshot(defs,def,{...data,BIL:data.BIL.slice(0,-1)});
assert.equal(delayed.date,dates.at(-2));
assert.deepEqual(runStrategyIncremental(defs,def,slice(d=>d>=delayed.date),delayed).snapshot,full);
const bilStart='2007-05-30';
const actual=runStrategy(defs,def,{...data,BIL:data.BIL.filter(r=>r.Date>=bilStart)});
const actualRef=run(chosen,dates.indexOf(bilStart)).z.slice(dates.indexOf(bilStart));
assert.equal(actual.length,actualRef.length);
assert(actual.every((r,i)=>Math.abs(r.value-actualRef[i])<1e-9));
