import assert from 'node:assert/strict';
import test from 'node:test';
import {kospiSessions} from '../src/kospi.js';

const keys=['^KS11','KRW_CASH'];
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
