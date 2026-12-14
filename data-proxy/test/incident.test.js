import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {incidentReport, updateNotice, noticeHtml} from '../src/incident.js';

class Storage extends Map { put(key,value){this.set(key,value);} }
const app={};
vm.runInNewContext(readFileSync(new URL('../../docs/google-apps-script/Code.gs',import.meta.url),'utf8'),app);
const blocked=incidentReport({
  price_freshness:{BAA10Y:{latest_session:'2026-12-10',expected_session:'2026-12-11',
    last_error:'FRED returned 520 private-detail',retry_count:8,next_refresh_at:'2026-12-14T12:27:33Z'}},
  evaluations:['30P','31P'].map(strategy_id=>({strategy_id,strategy_name:strategy_id+' <A&B>',market_data_at:'2026-12-10',
    evaluation_status:'BLOCKED',blocking_tickers:['BAA10Y']}))
});
const healthy={ids:blocked.ids,blocked:false,strategies:'30P, 31P · 2026-12-11'};
test('48 checks and background retries share one warning, silent edits and one recovery',async()=>{
  const storage=new Storage(),calls=[];
  const deliver=async(text,id)=>{calls.push({text,id});return id||calls.length};
  for(let i=0;i<48;i++){
    const report={...blocked,background:!!(i%2)};
    if(i>=24)report.details+=' · changed';
    await updateNotice(storage,report,deliver,i*600000+1);
  }
  assert.equal(calls.length,2);
  assert.equal(calls[1].id,1);
  assert.match(calls[0].text,/BAA10Y.*520/);
  assert.match(calls[0].text,/21:27/);
  assert.doesNotMatch(calls[0].text,/private-detail/);
  assert.equal(noticeHtml(calls[0].text),app.telegramHtml_(calls[0].text));
  await updateNotice(storage,{...healthy,background:true,ids:['30P']},deliver);
  assert.equal(calls.length,2);
  await updateNotice(storage,healthy,deliver);
  await updateNotice(storage,healthy,deliver);
  assert.equal(calls.filter(c=>!c.id).length,2);
  assert.match(calls[2].text,/투자 전략 복구/);
  assert.equal(storage.size,0);
});
test('failed sends retry and a deleted original is replaced once',async()=>{
  const storage=new Storage(),fail=async()=>{throw Error('offline')};
  await assert.rejects(updateNotice(storage,blocked,fail));
  assert.equal(storage.size,0);
  await updateNotice(storage,blocked,async()=>1);
  await updateNotice(storage,{...blocked,details:'change'},async(text,id)=>{
    if(id)throw Object.assign(Error('gone'),{missing:true});
    return 2;
  });
  await assert.rejects(updateNotice(storage,healthy,fail));
  assert.equal(storage.get('incident').messageId,2);
});
test('Apps Script fallback is quiet across repeated failures',()=>{
  const settings=new Map(),calls=[];
  app.PropertiesService={getScriptProperties:()=>({getProperty:k=>settings.get(k),setProperty:(k,v)=>settings.set(k,v),deleteProperty:k=>settings.delete(k)})};
  app.sendTelegram_=text=>calls.push(text);
  for(let i=0;i<48;i++)app.notifyFailure_('offline');
  app.notifyFailure_(null);app.notifyFailure_(null);
  assert.equal(calls.length,2);
});
