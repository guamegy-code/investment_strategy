import {readFileSync,readdirSync} from 'node:fs';
import {parseYaml,runStrategy,strategySnapshot,runStrategyIncremental} from '../data-proxy/src/strategy-runtime.js';
import {kospiSessions} from './kospi_reference.mjs';
import assert from 'node:assert/strict';
const rows=readFileSync('tmp/kospi_long.csv','utf8').trim().split(/\r?\n/).slice(1).map(line=>{const [Date,o,c]=line.split(',');return {Date,Open:+o,Close:+c}});
const data={'^KS11':rows,KRW_CASH:rows.map(r=>({...r,Open:1,Close:1}))};
const old=kospiSessions(data,Object.keys(data));
const defs=readdirSync('strategies').filter(f=>/^K0[1-6]P?_/.test(f)).map(f=>parseYaml(readFileSync('strategies/'+f,'utf8')));
import vm from 'node:vm';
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

const byDate=new Map(old.map(r=>[r.date,r.market.KOSPI]));
for(const d of defs){
 const key=(d.source||d.strategy.id).slice(0,3);
 const input=d.source?prices:data;
 const asset=d.source?'226490.KS':'^KS11';
 const h=runStrategy(defs,d,input);
 const web=await context.backgroundRun(d,input,defs);
 assert.equal(h.length,web.length);
 assert.equal(h.length,d.source?577:old.length);
 let weight=1;
 for(let i=0;i<h.length;i++){
   assert.equal(web[i].date,h[i].date);
   assert.ok(Math.abs(web[i].value-h[i].value)<1e-9);
   assert.deepEqual(web[i].target&&{...web[i].target},h[i].target);
   if(i===h.length-1)break;
   const expected=byDate.get(h[i].date)[key],t=h[i+1].target;
   if(t)weight=t[asset];
   assert.ok(Math.abs(weight-expected)<1e-10,d.strategy.id+' '+h[i].date);
 }
 console.log(d.strategy.id,h.length,'matched');
}
