// Run from the repository root. --refresh reads the same /prices queries as the browser.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {parseYaml,runStrategy,strategyTickers} from '../data-proxy/src/strategy-runtime.js';
import {kospiSessions} from '../data-proxy/src/kospi.js';
const file='tmp/k01-attribution.json';
if(process.argv.includes('--refresh')||!fs.existsSync(file)){
  const data={};
  for(const [tickers,start] of [['^KS11','2004-01-02'],['BIL,KRW=X','2007-05-30']]){
    const url='https://investment-strategy-data-proxy.guamegi-invest.workers.dev/prices?';
    const p=await fetch(url+new URLSearchParams({tickers,start})).then(r=>r.json());
    for(const [key,rows] of Object.entries(p.data)){
      assert.equal(p.price_freshness[key].status,'fresh');
      data[key]=rows.map(({date:Date,open:Open,close:Close})=>({Date,Open,Close}));
    }
  }
  fs.writeFileSync(file,JSON.stringify(data));
}
const data=JSON.parse(fs.readFileSync(file)), def=parseYaml(fs.readFileSync('strategies/K01_kospi_trend.yaml','utf8'));
// Preserve the v1 research comparison after the live reserve changed to KRW_CASH.
def.assets.required=['^KS11','BIL'];
def.target[0].weights={'^KS11':'state.equity',BIL:'1 - state.equity'};
// Independent currency calendar from the K01 validation fixture (yfinance local dates).
const aligned=JSON.parse(fs.readFileSync('tmp/k01-fx-local.json'));
const tickers=strategyTickers([def],def);
const rates=new Map(fs.readFileSync('tmp/kospi_rate.csv','utf8').trim().split(/\r?\n/).slice(1).map(line=>{
  const [month,r]=line.split(',');
  const date=new Date(month);
  date.setUTCMonth(date.getUTCMonth()+2);
  return [date.toISOString().slice(0,10),Number(r)/100];
}));
const flat=[],deposit=[],fixedFX=[];
let amount=80,rate,lastRate;
for(let t=Date.parse('2007-05-01');t<=Date.parse(data['^KS11'].at(-1).Date);t+=86400000){
  const day=new Date(t).toISOString().slice(0,10);
  if(rates.has(day)){rate=rates.get(day);lastRate=t;}
  assert.ok(Number.isFinite(rate)&&t-lastRate<62*86400000);
  const quote=price=>({Date:day,Open:price,Close:price});
  fixedFX.push(quote(1200));
  flat.push(quote(80));
  deposit.push(quote(amount));
  amount*=1+rate/365;
}
// Factor controls have synthetic, daily prices with the same previous-close
// convention and trading cost on the reserve leg as the baseline.
const base=data.BIL[0].Date;
const inputs={bil:data,aligned:{...data,'KRW=X':aligned},usd:{...data,'KRW=X':fixedFX},cash:{...data,'KRW=X':fixedFX,BIL:flat.filter(r=>r.Date>=base)},
  krw:{...data,'KRW=X':fixedFX,BIL:deposit.filter(r=>r.Date>=base)}};
const runs={},sessions={};
for(const [name,input] of Object.entries(inputs)){
  sessions[name]=kospiSessions(input,tickers);
  runs[name]=runStrategy([def],def,input);
  assert.deepEqual(runs[name].map(r=>[r.date,r.target]),runs.bil.map(r=>[r.date,r.target]));
}
const output=runs.bil.map((r,i)=>{
  const row=sessions.bil[i],bill=sessions.usd[i].market.BIL.close/1200;
  assert.equal(r.date,row.date);
  return {date:r.date,kospi:row.market['^KS11'].close,bil:r.value,aligned:runs.aligned[i].value,usd:runs.usd[i].value,cash:runs.cash[i].value,
    krw:runs.krw[i].value,fx:row.market.BIL.close/bill,bill,stock:r.weights['^KS11'],reserve:r.weights.BIL,
    target:row.market.KOSPI.k01,trade:r.target?1:0};
});
fs.writeFileSync('tmp/k01-fx.csv',[Object.keys(output[0]).join(','),...output.map(row=>Object.values(row).join(','))].join('\n'));
