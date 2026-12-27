import test from 'node:test';
import assert from 'node:assert/strict';
import {instrumentName} from '../src/instrument-names.js';
import {cachedTickerLabels, namedNotificationDisplay} from '../src/index.js';

test('name priority is override, catalog, API, symbol',()=>{
  const labels={'^GSPC':'Yahoo name','^NEW':'Other Index'};
  assert.equal(instrumentName('^GSPC',labels,{'^GSPC':'내 지수'}),'내 지수');
  assert.equal(instrumentName('^GSPC',labels,{'^GSPC':' '}),'S&P 500');
  assert.equal(instrumentName('^NEW',labels),'Other Index');
  assert.equal(instrumentName('^OTHER',labels),'^OTHER');
  assert.equal(instrumentName('KRW=X'),'원/달러 환율');
  assert.equal(instrumentName('QQQ',{QQQ:'Invesco QQQ Trust'}),'QQQ');
});

test('display metadata keeps the original identifier and never mutates the snapshot',()=>{
  const original={market:[{ticker:'^KQ11',field:'close'},{ticker:'XYZ',field:'roc1'}]};
  const display=namedNotificationDisplay(original,{XYZ:'Example Fund'});
  assert.deepEqual(display.market.map(m=>m.ticker),['코스닥 종합지수 (KOSDAQ)','Example Fund']);
  assert.deepEqual(display.market.map(m=>m.ticker_code),original.market.map(m=>m.ticker));
  assert.equal(original.market[0].ticker,'^KQ11');
});

test('unknown symbols use cached or fresh labels and tolerate lookup failure', async t=>{
  const original=globalThis.fetch;
  t.after(()=>{globalThis.fetch=original;});
  const calls=[];
  globalThis.fetch=async url=>{
    calls.push(String(url));
    return String(url).includes('MISSING')?new Response('',{status:503}):
      Response.json({chart:{result:[{meta:{longName:'New Fund'}}]}});
  };
  const cache=new Map([['ticker-label:^KS11','Wrong label'],['ticker-label:A','Cached']]);
  const env={MARKET_DATA:{get:async k=>cache.get(k),put:async(k,v)=>cache.set(k,v)}};
  const names=await cachedTickerLabels(env,['^KS11','A','B','MISSING']);
  assert.equal(names['^KS11'],'코스피 종합지수 (KOSPI)');
  assert.equal(names.A,'Cached');
  assert.equal(names.B,'New Fund');
  assert.equal(instrumentName('MISSING',names),'MISSING');
  assert.equal(cache.get('ticker-label:B'),'New Fund');
  assert.ok(calls.every(url=>url.includes('/B?')||url.includes('/MISSING?')));
});
