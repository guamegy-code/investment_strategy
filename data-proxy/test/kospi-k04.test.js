import assert from 'node:assert/strict';
import test from 'node:test';
import {kospiSessions} from '../../validation/kospi_reference.mjs';

const keys=['^KS11','KRW_CASH'];
test('K05 fixes dip length on entry and defers full liquidation for three calm closes',()=>{
  for(const n of [400,800]){
    const duration=n===400?20:30;
    const path=feed([...Array(n).fill(100),...Array(42).fill(95)]).slice(-42).map(r=>r.market.KOSPI.k05);
    assert.ok(path.slice(0,duration).every(x=>x===1));
    assert.ok(path.slice(duration,duration+3).every(x=>x>0&&x<=.5));
    assert.equal(path[duration+3],0);
  }
});
test('K05 bounds crash entry and holds its initial target during the five-session window',()=>{
  for(const price of [64,60,50]){
    const tail=feed([...Array(800).fill(100),...Array(7).fill(price)]).slice(-7).map(r=>r.market.KOSPI.k05);
    const expected=.5+.2*(1/(1+Math.exp((price/100-.6)/.025))-.5);
    assert.ok(expected>.4&&expected<.6);
    assert.ok(tail.slice(0,5).every(x=>Math.abs(x-expected)<1e-10));
    assert.deepEqual(tail.slice(5),[0,0]);
  }
});
function feed(prices,offset=0,memory={}){
  const rows=prices.map((p,i)=>({
    Date:new Date(Date.UTC(1996,11,11+offset+i)).toISOString().slice(0,10),Open:p,Close:p
  }));
  return kospiSessions({'^KS11':rows,KRW_CASH:rows.map(q=>({...q,Open:100,Close:100}))},keys,memory);
}
test('K04 applies a five-close floor once per crash and resumes mid-window',()=>{
  const prices=[...Array(800).fill(100),...Array(10).fill(60)];
  const all=feed(prices);
  const tail=all.slice(-10).map(r=>r.market.KOSPI);
  assert.deepEqual(tail.map(x=>x.k04),[.5,.5,.5,.5,.5,0,0,0,0,0]);
  assert.ok(tail.every(x=>x.k03===0));
  const memory={};
  const prefix=feed(prices.slice(0,802),0,memory);
  assert.equal(memory.k04.remaining,3);
  assert.equal(memory.k04.closes.length,505);
  const suffix=feed(prices.slice(802),802,JSON.parse(JSON.stringify(memory)));
  assert.deepEqual([...prefix,...suffix],all);
});
test('K04 keeps the 20-day leg during warm-up and mixes independent dip locks in a flat market',()=>{
  for(const n of [400,800]){
    const rows=feed([...Array(n).fill(100),...Array(42).fill(95)]);
    const dip=rows.slice(-42).map(r=>r.market.KOSPI);
    assert.equal(dip[19].k04,1);
    assert.equal(dip[20].k03,0);
    assert.equal(dip[20].k04,n===400?0:2/3);
    assert.equal(dip[30].k04,n===400?0:1/3);
    assert.equal(dip[40].k04,0);
  }
});
test('K06 preserves crash sizing and resumes partial defense with bounded history',()=>{
  const prices=Array.from({length:1100},(_,i)=>100*Math.exp(.0003*i+.06*Math.sin(i/10)));
  const all=feed(prices);
  const split=all.findIndex((r,i)=>i>250&&r.market.KOSPI.k06===.7);
  assert.ok(split>0);
  const memory={};
  const prefix=feed(prices.slice(0,split+253),0,memory);
  assert.equal(memory.k06.squares.length,250);
  const suffix=feed(prices.slice(split+253),split+253,JSON.parse(JSON.stringify(memory)));
  assert.deepEqual([...prefix,...suffix],all);
  const crash=feed([...Array(800).fill(100),...Array(5).fill(60)]).slice(-5);
  for(const {market:{KOSPI:q}} of crash)assert.equal(q.k06,q.k05);
});

import {parseYaml,runStrategy,strategySnapshot,runStrategyIncremental} from '../src/strategy-runtime.js';
import {readFileSync} from 'node:fs';
test('K06P YAML preserves the source signal, trend display and incremental product decisions',()=>{
  const defs=['K06_kospi_adaptive','K06P_kospi_kodex'].map(name=>parseYaml(readFileSync(new URL('../../strategies/'+name+'.yaml',import.meta.url),'utf8')));
  const prices=Array.from({length:880},(_,i)=>100*Math.exp(.0003*i+.06*Math.sin(i/10)));
  const index=prices.map((p,i)=>({Date:new Date(Date.UTC(1996,11,11+i)).toISOString().slice(0,10),Open:p,Close:p}));
  const etf=index.slice(660);
  const data={'^KS11':index,'226490.KS':etf,'488770.KS':etf.map(r=>({...r,Open:100,Close:100}))};
  const expected=new Map(feed(prices).map(r=>[r.date,r.market.KOSPI]));
  const history=runStrategy(defs,defs[1],data);
  const cut=etf[55].Date;
  const slice=f=>Object.fromEntries(Object.entries(data).map(([t,h])=>[t,h.filter(r=>f(r.Date))]));
  const snap=strategySnapshot(defs,defs[1],slice(d=>d<=cut));
  const result=runStrategyIncremental(defs,defs[1],slice(d=>d>=cut),JSON.parse(JSON.stringify(snap)));
  assert.deepEqual(result.snapshot,strategySnapshot(defs,defs[1],data));
  assert.equal(history.length,etf.length);
  for(const r of result.history){
    const old=expected.get(r.date),ctx=r.notificationContext;
    const mode=old.drawdown120<=-.10&&old.roc5>0&&old.roc20>0?'RECOVERY':old.roc20<=-3||old.drawdown120<=-.10?'BEAR':old.roc20>=3?'BULL':'RANGE';
    assert.equal(ctx.state_values.trend_mode,mode);
    assert.ok(Math.abs(ctx.target_weights['226490.KS']-old.k06)<1e-10);
    for(const field of ['roc1','roc5','roc20','drawdown120'])assert.equal(ctx.market['^KS11'][field],old[field]);
  }
});
