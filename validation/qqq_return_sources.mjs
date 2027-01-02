// Common calendar boundaries. Each market keeps all its own daily sessions.
import {stitched} from './qqq_qr46.mjs';
import {data as kr} from './kospi_relative.mjs';
import {Portfolio} from './qqq_basics.mjs';
import {parseYaml,runStrategy} from '../data-proxy/src/strategy-runtime.js';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const load=file=>parseYaml(readFileSync('strategies/'+file+'.yaml','utf8'));
const idx=new Map(readFileSync('tmp/daily,_close.csv','utf8').trim().split(/\r?\n/).slice(1).map(l=>l.split(',')).filter(r=>+r[1]>0).map(([d,p])=>[d,+p]));
const backup=JSON.parse(readFileSync('tmp/ndx.json')).chart.result[0];
for(const [i,t] of backup.timestamp.entries()){
 const date=new Date(t*1000).toISOString().slice(0,10),p=backup.indicators.quote[0].close[i];
 if(date>='2000-03-10'&&date<='2026-12-24'&&!idx.has(date)&&p>0){console.log('index fill',date,p);idx.set(date,p);}
}
const usd=stitched(),end='2026-12-24';
const sum=xs=>xs.reduce((s,v)=>s+v,0),avg=xs=>sum(xs)/xs.length;
const pct=x=>+(100*x).toFixed(2);
function run(file,data,risk,safe){
 const d=load(file),hist=runStrategy([d],d,data).filter(r=>r.date<=end);
 const simple=loadVol();
 const volOnly=new Map(runStrategy([simple],simple,data).map(r=>[r.date,r.value]));
 const fixed=structuredClone(d);
 if(risk==='QQQ')fixed.variables.ratio='=1';
 const noScale=risk==='QQQ'?new Map(runStrategy([fixed],fixed,data).map(r=>[r.date,r.value])):null;
 function loadVol(){
  const yaml=readFileSync('validation/qqq_return_sources.yaml','utf8').replace(/^\uFEFF/,'');
  return parseYaml(yaml.replaceAll('EQUITY',risk).replaceAll('SIGNAL',risk.replace('^','')).replaceAll('RESERVE',safe).replaceAll('CURRENCY',d.valuation.currency));
 }
 const map=t=>new Map(data[t].map(r=>[r.Date,r]));
 const stock=map(risk),cash=map(safe);
 const p=new Portfolio(),late=new Portfolio(),free=new Portfolio(0,0);
 let prev=1;
 const rows=hist.map(({date,value,weights,target},i)=>{
  const s=stock.get(date),c=cash.get(date);
  const o={[risk]:s.Open,[safe]:c.Open},cl={[risk]:s.Close,[safe]:c.Close};
  const before=p.value(o);
  function step(port,order){
    if(order){port.start(order,1,date);port.update(o,date);}
    return port.value(cl);
  }
  assert(Math.abs(step(p,target)/value-1)<1e-8,date);
  const after=p.value(o);
  const gap=Math.log(before/prev),day=Math.log(value/after),cost=Math.log(after/before);
  prev=value;
  return {date,value,volOnly:volOnly.get(date),noScale:noScale?.get(date),exposure:weights[risk]||0,close:s.Close,open:s.Open,safe:c.Close,ndx:idx.get(date),gap,day,cost,late:step(late,i>1?hist[i-1].target:i===1?target:null),free:step(free,target)};
 });
 console.log(file,rows[0].date,rows.at(-1).date);
 return rows;
}
const us=run('Q03_qqq_distributed_defense',usd,'QQQ','BIL');
const ko=run('K06_kospi_adaptive',kr,'^KS11','KRW_CASH');
const other=new Set(ko.map(r=>r.date)),common=us.map(r=>r.date).filter(d=>other.has(d)&&idx.has(d));
const out=['start,end,market,series,cagr,mdd,volatility,annualArithmetic'],attr=['start,end,strategy,exposure,up,down,netCost,overnight,intraday,relativeLog,freeCagr,extraDayCagr'];
const year=31557600000;
function report(market,all,start,last){
 const rows=all.filter(r=>r.date>=start&&r.date<=last);
 const first=rows[0],final=rows.at(-1),years=(Date.parse(last)-Date.parse(start))/year;
 const cagr=k=>pct((final[k]/first[k])**(1/years)-1);
 const pairs=rows.slice(1).map((r,i)=>[rows[i],r]);
 for(const k of ['close','value','safe','volOnly',...(market==='Q03'?['ndx','noScale']:[])]){
  let peak=0,dd=0;
  for(const r of rows){assert(r[k]>0,r.date+' '+k);peak=Math.max(peak,r[k]);dd=Math.min(dd,r[k]/peak-1);}
  const ret=pairs.map(([a,b])=>b[k]/a[k]-1),mean=avg(ret);
  const vol=Math.sqrt(252*sum(ret.map(x=>(x-mean)**2))/(ret.length-1));
  out.push([start,last,market,k,cagr(k),pct(dd),pct(vol),pct(252*mean)].join(','));
 }
 let up=0,down=0,cost=0,on=0,day=0;
 for(const [a,b] of pairs){
  const overnight=b.gap-Math.log(b.open/a.close),inside=b.day-Math.log(b.close/b.open);
  on+=overnight;day+=inside;cost+=b.cost;
  if(b.close>=a.close)up+=overnight+inside;else down+=overnight+inside;
 }
 const diff=Math.log(final.value/first.value/(final.close/first.close));
 assert(Math.abs(up+down+cost-diff)<1e-8);
 attr.push([start,last,market,pct(avg(pairs.map(([a])=>a.exposure))),...[up,down,cost,on,day,diff].map(x=>pct(x/years)),cagr('free'),cagr('late')].join(','));
}
for(const [s,e] of [['2000',end],['2012',end],['2012','2025-12-31'],['2020','2025-12-31'],['2009',end],['2003','2011-12-31'],['2012','2019-12-31'],['2020',end],['2000','2002-12-31']]){
 const start=common.find(d=>d>=s),last=common.findLast(d=>d<=e);
 report('Q03',us,start,last);report('K06',ko,start,last);
}
const annual=['year,market,from,to,hold,strategy,avgEquity,volOnly'];
for(let year=2001;year<=2026;year++){
 const start=common.findLast(d=>d<String(year)),last=common.findLast(d=>d<String(year+1));
 for(const [market,rows] of [['Q03',us],['K06',ko]]){
 const r=rows.slice(rows.findLastIndex(x=>x.date<String(year))).filter(x=>x.date<String(year+1));
 const ret=k=>pct(r.at(-1)[k]/r[0][k]-1);
 annual.push([year,market,r[0].date,r.at(-1).date,ret('close'),ret('value'),pct(avg(r.map(x=>x.exposure))),ret('volOnly')].join(','));
 }
}
console.log(out.join('\n'),attr.join('\n'));
for(const [name,r] of [['annual',annual],['markets',out],['attribution',attr]])writeFileSync('docs/research/qqq-returns-'+name+'.csv',r.join('\n')+'\n');


// Retrospective windows only. The future trough is never a trading input.
const events=['market,peak,bottom,recovery,drawdown,strategyToBottom,reboundEnd,stockRebound,strategyRebound,avgReboundExposure,stockCycle,strategyCycle'];
for(const [market,rows] of [['Q03',us],['K06',ko]]){
 let h=0,b=0;
 for(let i=1;i<rows.length;i++){
  if(rows[i].close<rows[b].close)b=i;
  if(rows[i].close<rows[h].close&&i<rows.length-1)continue;
  const ret=(s,t,k)=>pct(rows[t][k]/rows[s][k]-1);
  if(rows[b].close<=.8*rows[h].close){
   const f=Math.min(rows.length-1,b+63);
   const recovered=rows[i].close>=rows[h].close;
   events.push([market,rows[h].date,rows[b].date,recovered?rows[i].date:'open',ret(h,b,'close'),ret(h,b,'value'),rows[f].date,ret(b,f,'close'),ret(b,f,'value'),pct(avg(rows.slice(b,f).map(r=>r.exposure))),ret(h,i,'close'),ret(h,i,'value')].join(','));
  }
  h=b=i;
 }
}
writeFileSync('docs/research/qqq-returns-cycles.csv',events.join('\n')+'\n');
console.log(events.join('\n'));

import {test,dependencies,preparedRows,requiredMarketFields} from './qqq_qr41.mjs';
import {at} from './qqq_basics.mjs';
const def=load('Q03_qqq_distributed_defense');
const cal=preparedRows(def,dependencies(def,new Map([[def.strategy.id,def]])),usd,requiredMarketFields(def));
for(const r of cal)for(const k of ['open','close'])r[k]=Object.fromEntries(Object.entries(r.valuationMarket).map(([t,p])=>[t,p[k]]));
const signals=[];
const replay=test(def,1,false,cal,at(us[0].date),(r,s,u)=>{
 const modes=Object.entries(u).filter(([k])=>/^mode\d+$/.test(k)).map(([,v])=>v[0]).join('');
 const flags=['deep_guard','financial_guard','structural_bear_mode','credit_guard','relative_defense'].filter(k=>u[k]==='TRUE');
 signals.push([r.date,u.trend_mode,modes,flags.join('|'),pct(u.valuation_limit),pct(s.target.QQQ),+s.rebalance].join(','));
});
assert(us.every((r,i)=>Math.abs(replay.z[at(us[0].date)+i]-r.value)<1e-8));
const trace=['trough,date,trend,modes,guards,valuationLimit,target,order'];
for(const e of events.filter(line=>line.startsWith('Q03,'))){
 const bottom=e.split(',')[2],j=us.findIndex(r=>r.date===bottom);
 let prior='';
 for(const line of signals.slice(j,j+63)){
  const [date,trend,modes,guards,cap,target,order]=line.split(',');
  trace.push(bottom+','+line);
  const key=trend+modes+guards;
  if(key!==prior||+order)console.log(line);
  prior=key;
 }
}
writeFileSync('docs/research/qqq-returns-rebound.csv',trace.join('\n')+'\n');
