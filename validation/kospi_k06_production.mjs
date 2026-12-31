import {M1,adjust} from './kospi_k06_n.mjs';
import {dates,simulate,stats} from './kospi_relative.mjs';
import assert from 'node:assert/strict';
const chosen=adjust(M1,'weak',.5);
assert.deepEqual(stats(simulate(chosen)),[20.17,-20.97]);
import {data,rows} from './kospi_relative.mjs';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {parseYaml,runStrategy,strategyTickers,strategySnapshot,runStrategyIncremental} from '../data-proxy/src/strategy-runtime.js';
const def=parseYaml(readFileSync('strategies/K06_kospi_adaptive.yaml','utf8'));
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
 assert.ok(Math.abs(rows[i].market.KOSPI.k06-chosen[i])<1e-10,row.date+' signal');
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
console.log('K06 matched',dates.length,dates[0],dates.at(-1),full.runtime.state.equity);
function quotes(file,ticker){
 const [fields,symbols,,...lines]=readFileSync(file,'utf8').trim().split(/\r?\n/).map(l=>l.split(','));
 const col=k=>fields.findIndex((f,i)=>f===k&&symbols[i]===ticker);
 const op=col('Open'),cl=col('Close'),adj=col('Adj Close'),vol=col('Volume');
 assert.ok(Math.min(op,cl,vol)>0);
 return new Map(lines.filter(r=>+r[vol]>0).map(r=>{
   const scale=adj<0?1:r[adj]/r[cl];
   assert.ok(r[op]*scale>0&&r[cl]*scale>0);
   return [r[0],{open:r[op]*scale,close:r[cl]*scale}];
 }));
}

function product(file,id){
 return [...quotes(file,id)].map(([Date,q])=>({Date,Open:q.open,Close:q.close}));
}
const mapped={'226490.KS':product('tmp/kospi.csv','226490.KS'),'488770.KS':product('tmp/kospi_defensive.csv','488770.KS')};
const prices={'^KS11':data['^KS11'],...mapped};
const root='dist/web/strategies/';
const bundle=JSON.parse(readFileSync(root+JSON.parse(readFileSync(root+'manifest.json')).enabled_bundle));
const productDef=bundle.find(d=>d.strategy.id==='k06p-kospi-kodex');
assert.equal(productDef.source,def.strategy.id);
const productHistory=runStrategy(bundle,productDef,prices);
const productWeb=await context.backgroundRun(productDef,prices,bundle);
assert.ok(productHistory.length>500);
assert.equal(productHistory.length,productWeb.length);
const indexByDate=new Map(dates.map((d,i)=>[d,i]));
for(const [i,r] of productHistory.entries()){
 assert.equal(productWeb[i].date,r.date);
 assert.ok(Math.abs(productWeb[i].value-r.value)<1e-9);
 assert.deepEqual(productWeb[i].target&&{...productWeb[i].target},r.target);
 if(i&&r.target){
  const signal=chosen[indexByDate.get(productHistory[i-1].date)];
  assert.ok(Math.abs((r.target['226490.KS']||0)-signal)<1e-10,r.date);
  assert.ok(Math.abs((r.target['488770.KS']||0)-(1-signal))<1e-10,r.date);
 }
}
const split=productHistory.at(-101).date;
const segment=fn=>Object.fromEntries(Object.entries(prices).map(([k,v])=>[k,v.filter(r=>fn(r.Date))]));
const snap=strategySnapshot(bundle,productDef,segment(d=>d<=split));
const continued=runStrategyIncremental(bundle,productDef,segment(d=>d>=split),JSON.parse(JSON.stringify(snap)));
assert.deepEqual(continued.snapshot,strategySnapshot(bundle,productDef,prices));
console.log('K06P',productHistory.length,productHistory[0].date,productHistory.at(-1).date,productHistory.filter(r=>r.target).length);
