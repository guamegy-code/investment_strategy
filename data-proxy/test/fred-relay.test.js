import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import worker,{importFred} from '../src/index.js';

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
  assert.equal(requests.length,3);
  assert.equal(requests[2][0],'https://example.org/notification-fred');
  assert.equal(requests[2][1].payload,csv);
  assert.equal(requests[0][1].headers,undefined);
});
