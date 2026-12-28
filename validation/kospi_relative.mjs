import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {kospiSessions} from '../data-proxy/src/kospi.js';
import {krwCashRows} from '../data-proxy/src/krw-cash.js';

// Use the production fill engine without changing the deployed exports.
const hook=registerHooks({load(url,ctx,next){
  const mod=next(url,ctx);
  if(url.endsWith('/strategy-runtime.js?research')) return {...mod,source:mod.source+'\nexport {Portfolio};'};
  return mod;
}});
const {Portfolio,runStrategy,parseYaml}=await import('../data-proxy/src/strategy-runtime.js?research');
hook.deregister();
const index='^KS11';
const stock=readFileSync('tmp/k01_index.csv','utf8').trim().split(/\r?\n/).slice(3).map(line=>{
  const [Date,c,,,o]=line.split(',');
  return {Date,Close:+c,Open:+o};
});
const cash=krwCashRows(Date.parse(stock[0].Date)/1000,Date.parse(stock.at(-1).Date)/1000+86400);
const data={[index]:stock,KRW_CASH:cash.map(r=>({Date:r.date,Open:r.open,Close:r.close}))};
const rows=kospiSessions(data,[index,'KRW_CASH']);
const dates=rows.map(r=>r.date), prices=rows.map(r=>r.market[index].close);
const quotes=key=>rows.map(({market:m})=>({[index]:m[index][key],KRW_CASH:m.KRW_CASH[key]}));
const opens=quotes('open'),closes=quotes('close');
function simulate(weights,cost=1){
  const p=new Portfolio(.00015*cost,.0002*cost);
  return rows.map(({date},i)=>{
    p.update(opens[i],date);
    const w=weights[i];
    if(w!==weights[i-1])p.start({[index]:w,KRW_CASH:1-w},1,date);
    return p.value(closes[i]);
  });
}
const starts=dates.flatMap((d,i)=>i&&d.slice(0,7)!==dates[i-1].slice(0,7)?[i]:[]);
const windows=[3,5,10].map(y=>starts.slice(0,-12*y).map((s,i)=>[s,starts[i+12*y]]));
const a=dates.findIndex(d=>d>='2010'), b=dates.findIndex(d=>d>='2020')-1;
const pct=x=>+(100*x).toFixed(2);
const ret=(v,s,e)=>v[e]/v[s]-1;
function stats(v,s=0,e=v.length-1){
  let peak=v[s],dd=0;
  for(let i=s;i<=e;i++){peak=Math.max(peak,v[i]);dd=Math.min(dd,v[i]/peak-1);}
  return [pct((v[e]/v[s])**(31557600000/(Date.parse(dates[e])-Date.parse(dates[s])))-1),pct(dd)];
}
function report(label,v){
  const rel=v.map((x,i)=>x/prices[i]);
  const win=windows.map(pairs=>pct(pairs.filter(([s,e])=>rel[e]>rel[s]).length/pairs.length));
  const behind=pct(rel.slice(a+1,b+1).filter(x=>x<rel[a]).length/(b-a));
  if(/^K0[12](-dip[\d.]+)?$/.test(label)){
    const duration=windows[2].map(([s,e])=>{
      let days=0,run=0,max=0;
      for(let i=s+1;i<=e;i++){
        if(rel[i]<rel[s]){days++;run++;max=Math.max(max,run);}
        else run=0;
      }
      return {start:dates[s],fraction:pct(days/(e-s)),max};
    });
    const sorted=key=>duration.map(x=>x[key]).sort((x,y)=>x-y);
    const median=key=>(sorted(key)[113]+sorted(key)[114])/2;
    console.log('duration',label,median('fraction'),median('max'),duration.find(x=>x.max===sorted('max').at(-1)),duration.find(x=>x.start===dates[a]));
  }
  const worst=Math.min(...windows[2].map(([s,e])=>ret(rel,s,e)));
  console.log(label,...stats(v),pct(ret(v,a,b)),behind,...win,pct(worst),...stats(v,b),...stats(v,0,a-1));
}
if(import.meta.main) console.log(dates[0],dates[a],dates[b],dates.at(-1),windows.map(p=>p.length));
if(import.meta.main) console.log('model CAGR DD 2010-19 behind win3 win5 win10 worstRel10 CAGR20 DD20 CAGRpre DDpre');
if(import.meta.main) report('index',prices);
const indicators=stock.map(({Close:p},i)=>{
  const r=Array.from({length:20},(_,j)=>stock[i-j]?.Close/stock[i-j-1]?.Close-1);
  const mean=r.reduce((x,y)=>x+y,0)/20;
  const vol=Math.sqrt(r.reduce((x,y)=>x+(y-mean)**2,0)/19);
  const dd=1-p/Math.max(...stock.slice(Math.max(0,i-119),i+1).map(t=>t.Close));
  return {vol,dd,mom:p/stock[i-20]?.Close-1};
}).slice(252);
assert.equal(indicators.length,rows.length);
if(import.meta.main) for(const name of ['K01_kospi_trend','K02_kospi_regime']){
  const def=parseYaml(readFileSync('strategies/'+name+'.yaml','utf8'));
  const id=name.slice(0,3),w=rows.map(r=>r.market.KOSPI[id.toLowerCase()]);
  const v=simulate(w);
  runStrategy([def],def,data).forEach((r,i)=>assert.ok(Math.abs(r.value-v[i])<1e-9));
  report(id,v);
  console.log("year index strategy cumulativeIndex cumulativeStrategy cashDays");
  for(let y=2010;y<2021;y++){
    const s=y===2010?a:dates.findIndex(d=>d>=String(y))-1,e=dates.findIndex(d=>d>=String(y+1))-1;
    console.log(y,pct(ret(prices,s,e)),pct(ret(v,s,e)),pct(ret(prices,a,e)),pct(ret(v,a,e)),w.slice(s,e).filter(x=>!x).length);
  }
  for(const [rule,allow] of Object.entries({
    core:()=>true,
    calm:x=>x.vol<.015,
    shallow:x=>x.dd<.1,
    recover:x=>x.mom>0,
    range:x=>x.dd<.15&&x.vol<.015,
  })){
    for(const floor of [.5,1]){
      const weights=w.map((x,i)=>allow(indicators[i])?Math.max(x,floor):x);
      report(rule+floor,simulate(weights));
    }
  }
  report(id+'-noFees',simulate(w,0));
  const gaps=emaGaps(55);
  function dip(floor,enter=.04,hold=40,limit=.015,cap=.0175){
    let end=-1,armed=true;
    return w.map((x,i)=>{
      if(gaps[i]>-enter/2)armed=true;
      if(armed&&gaps[i]<=-enter&&indicators[i].vol<limit){
        end=i+hold;
        armed=false;
      }
      if(indicators[i].vol>=cap)end=-1;
      return i<end?Math.max(x,floor):x;
    });
  }
  for(const floor of [.5,.75,1]){
    const weights=dip(floor);
    report(id+'-dip'+floor,simulate(weights));
    report(id+'-double'+floor,simulate(weights,2));
  }
  if(id==='K02'){
    for(const enter of [.035,.04,.045,.05])for(const hold of [30,40,50])
      for(const limit of [.014,.015,.016])for(const cap of [.017,.0175,.018]){
        for(const floor of [.75,1]) report(['grid',floor,enter,hold,limit,cap].join('/'),simulate(dip(floor,enter,hold,limit,cap)));
      }
  }
}
function emaGaps(n){
  let ema;
  return stock.map(({Close:p})=>{
    ema=ema==null?p:ema+(p-ema)*2/(n+1);
    return p/ema-1;
  }).slice(252);
}
export {simulate,dates,prices,rows,windows,stats,pct,ret,a,b,indicators,emaGaps};
export {Portfolio,opens,closes,data};
