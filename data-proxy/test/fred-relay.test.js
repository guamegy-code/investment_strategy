import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import worker,{importFred,expectedCompletedSession,refreshCreditSeries,loadLaggedBaaSpread,loadPriceRange} from '../src/index.js';

test('KRX sessions include Christmas Eve but exclude Christmas and year end',()=>{
  const expected = day=>expectedCompletedSession('379810.KS',Date.parse(day+'T19:00:00+09:00'));
  assert.equal(expected('2026-12-24'),'2026-12-24');
  assert.equal(expected('2026-12-26'),'2026-12-24');
  assert.equal(expected('2027-01-03'),'2026-12-30');
  assert.equal(expected('2027-01-04'),'2027-01-04');
});
test('cron refreshes credit on KRX closures without subscriptions, respecting retries', async()=>{
  const calls=[], time=Date.parse('2026-12-25T08:00:00+09:00');
  let meta={expected_session:'2026-12-24',latest_session:'2026-12-22'};
  const env={MARKET_DATA:{get:()=>JSON.stringify(meta)},VALUATION_DATA:{getByName:name=>({
    refresh:async ticker=>{calls.push(name);return {freshness:{latest_session:'2026-12-24'}}}
  })}};
  await refreshCreditSeries(env,time);
  meta.next_refresh_at='2026-12-25T09:00:00+09:00';
  await refreshCreditSeries(env,time);
  meta.latest_session='2026-12-24';
  await refreshCreditSeries(env,time+7200000);
  assert.deepEqual(calls,['prices:QQQ','prices:BAA10Y']);
});
test('missing publication does not roll the previous spread into a fresh session',async t=>{
  const qqqRows=['2026-12-22','2026-12-23','2026-12-24'].map(date=>({date}));
  t.mock.method(globalThis,'fetch',async()=>new Response('observation_date,BAA10Y\n2026-12-21,1.56\n2026-12-22,1.58'));
  const rows=await loadLaggedBaaSpread(0,1,{qqqRows});
  assert.deepEqual(rows.map(r=>r.date),['2026-12-22','2026-12-23']);
});
test('public fallback preserves the last good row and reports FRED HTTP failures',async t=>{
  const row={Date:'2026-12-22',Open:1.56,High:1.56,Low:1.56,Close:1.56,Volume:0};
  const env={MARKET_DATA:{get:async key=>key.startsWith('market-refresh:')?'{"full_history_start":1}':key.startsWith('notification-tail:')?JSON.stringify([row]):null}};
  t.mock.method(globalThis,'fetch',async url=>String(url).includes('fredgraph')?
    new Response('upstream',{status:520}):Response.json({chart:{result:[{
      timestamp:[1797984000],indicators:{quote:[{open:[1],high:[1],low:[1],close:[1],volume:[1]}]}
    }]}}));
  const result=await loadPriceRange(env,null,'BAA10Y',1,Date.parse('2026-12-26')/1000);
  assert.deepEqual(result.issue,{kind:'fred_http',status:520});
  assert.equal(result.rows.at(-1).close,1.56);
});

const now=Date.parse('2026-12-14T00:00Z');
const dates=['2004-01-02','2026-12-10','2026-12-11'];
const rows=[];
for(let day=Date.parse('2003-12-31');day<now;day+=86400000){
  const d=new Date(day);
  if([0,6].includes(d.getUTCDay()))continue;
  const key=d.toISOString().slice(0,10);
  rows.push(key+','+(key==='2026-12-10'?'1.56':key==='2026-12-11'?'4.00':'1.57'));
}
const csv=['observation_date,BAA10Y',...rows].join('\n');
function fixture(){
  const records=new Map([['notification-tail:QQQ',JSON.stringify(dates.map(Date=>({Date})))],
    ['market-refresh:BAA10Y',JSON.stringify({expected_session:dates[2],next_refresh_at:'2026-12-15',last_error:'520'})]]);
  return {records,MARKET_DATA:{get:key=>records.get(key),put:(key,value)=>records.set(key,value)}};
}
test('relay bypasses 520 backoff and enforces QQQ session lag',async()=>{
  const env=fixture();
  assert.equal((await importFred(env,csv,now)).observation,'2026-12-10');
  assert.deepEqual(JSON.parse(env.records.get('notification-tail:BAA10Y')).map(r=>r.Close),[1.57,1.57,1.56]);
  assert.equal(JSON.parse(env.records.get('market-refresh:BAA10Y')).retry_count,0);
});
test('unauthorized, malformed, incomplete or stale inputs cannot update storage',async()=>{
  const env=fixture(),before=new Map(env.records);
  const req=new Request('https://example.org/notification-fred',{method:'POST',body:csv});
  assert.equal((await worker.fetch(req,{...env,NOTIFICATION_API_KEY:'test'})).status,401);
  for(const bad of [csv.replace('BAA10Y','DGS10'),csv.slice(0,csv.lastIndexOf('2026-12-10')),csv.replace('1.56','abc'),csv.replace(/2026-12-0[1-8].*\n/g,'')])
    await assert.rejects(importFred(env,bad,now));
  assert.deepEqual(env.records,before);
});
test('Apps Script retries failed imports and skips after success',()=>{
  const settings=new Map([['EVALUATION_API_URL','https://example.org/notification-evaluations'],['EVALUATION_API_KEY','test']]);
  const logs=[],requests=[];
  const context={Utilities:{formatDate:()=> '2026-12-14'}, PropertiesService:{getScriptProperties:()=>({getProperty:k=>settings.get(k),setProperty:(k,v)=>settings.set(k,v)})},
    UrlFetchApp:{fetch:(url,opts)=>{
      requests.push([url,opts]);
      return {getResponseCode:()=>requests.length===1?520:200,getContentText:()=>opts.method?JSON.stringify({status:'fresh',session:dates[2],observation:dates[1]}):csv};
    }}};
  vm.runInNewContext(readFileSync(new URL('../../docs/google-apps-script/Code.gs',import.meta.url),'utf8'),context);
  context.logRun_=(_a,_b,status)=>logs.push(status);
  for(let i=0;i<3;i++) context.syncFredBaa10y();
  assert.deepEqual(logs,['FRED_PENDING','FRED_SYNCED']);
  assert.equal(requests.length,4);
  assert.match(requests[1][0],/^https:\/\/alfred\.stlouisfed\.org/);
  assert.equal(requests[3][0],'https://example.org/notification-fred');
  assert.equal(requests[3][1].payload,csv);
  assert.equal(requests[0][1].headers,undefined);
  assert.equal(requests[1][1].headers,undefined);
});

test('FRED 403 can recover via a matching ALFRED vintage without changing observations',()=>{
  const context={Utilities:{formatDate:()=> '2026-12-14'},UrlFetchApp:{fetch:url=>({
    getResponseCode:()=>url.includes('alfred.')?200:403,
    getContentText:()=>csv.replace('BAA10Y','BAA10Y_20261214')
  })}};
  vm.runInNewContext(readFileSync(new URL('../../docs/google-apps-script/Code.gs',import.meta.url),'utf8'),context);
  assert.equal(context.fetchBaaCsv_(new Date(now)),csv);
  context.Utilities.formatDate=()=> '2026-12-15';
  assert.throws(()=>context.fetchBaaCsv_(new Date(now)),/Invalid ALFRED/);
});
