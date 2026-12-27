import test from 'node:test';
import assert from 'node:assert/strict';
import {krwCashRows,loadKrwCash,extendRates} from '../src/krw-cash.js';
import {loadPriceRange,historyOptionsForTicker,refreshNotificationTicker} from '../src/index.js';
import rates from '../src/krw-rates.json' with {type:'json'};
const seconds=day=>Date.parse(day)/1000;

test('KRW_CASH compounds every calendar day using only lagged monthly rates',()=>{
  assert.equal(Object.keys(rates).length,431);
  const rows=krwCashRows(seconds('1991-03-01'),seconds('2026-12-25'));
  assert.equal(rows[0].close,100);
  const values=new Map(rows.map(r=>[r.date,r.close]));
  const growth=values.get('2026-12-01')/values.get('2026-11-30');
  assert.ok(Math.abs(growth-1-rates['2026-09']/36500)<1e-12);
  assert.ok(Math.abs(values.get('2026-12-07')/values.get('2026-12-04')-(1+3.25/36500)**3)<1e-12);
  assert.equal(rows.at(-1).close,krwCashRows(seconds('2026-12-20'),seconds('2026-12-25')).at(-1).close);
});

test('monthly updates preserve history and reject missing months',async()=>{
  const csv='observation_date,IR3TIB01KRM156N\n2026-11-01,6\n2026-12-01,3.12\n';
  const cache=new Map(),env={MARKET_DATA:{get:k=>cache.get(k),put:(k,v)=>cache.set(k,v)}};
  assert.equal(extendRates(rates,csv)['2026-11'],3.37);
  const load=request=>loadKrwCash(env,seconds('2027-02-01'),seconds('2027-02-03'),request);
  await assert.rejects(load(async()=>new Response(csv.replace('2026-12','2027-01'))),/missing monthly rate/);
  const rows=await load(async()=>new Response(csv));
  assert.ok(Math.abs(rows[1].close/rows[0].close-1-3.12/36500)<1e-12);
  assert.deepEqual(await load(()=>assert.fail('unexpected network request')),rows);
});

test('cash prices and notification data agree on Korean dates without US data',async()=>{
  const cache=new Map(),env={MARKET_DATA:{get:async k=>cache.get(k),put:async(k,v)=>cache.set(k,v)}};
  const now=Date.parse('2026-12-24T09:00:00Z');
  const refreshed=await refreshNotificationTicker(env,'KRW_CASH',{now,...historyOptionsForTicker('KRW_CASH',false)});
  const web=await loadPriceRange(env,null,'KRW_CASH',seconds('1996-12-11'),seconds('2026-12-25'));
  assert.equal(refreshed.freshness.market,'KRX');
  assert.equal(refreshed.rows[0].Date,'1996-12-11');
  assert.equal(refreshed.rows.at(-1).Close,web.rows.at(-1).close);
});
