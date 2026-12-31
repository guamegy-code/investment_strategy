import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {data} from './kospi_relative.mjs';
import {runStrategy,strategySnapshot,runStrategyIncremental,selectNotificationAlerts} from '../data-proxy/src/strategy-runtime.js';
import {notificationEvaluation} from '../data-proxy/src/index.js';
const text=file=>readFileSync(file,'utf8');
const root='dist/web/strategies/';
const manifest=JSON.parse(text(root+'manifest.json'));
const defs=JSON.parse(text(root+manifest.enabled_bundle));
const variant=defs;
const baseline=structuredClone(defs);
const old=baseline.find(d=>d.strategy.id==='k05-kospi-adaptive');
assert.deepEqual(old.notifications.states.trend_mode.alerts,[]);
delete old.state.trend_mode;
delete old.notifications.states.trend_mode;
function quotes(file,ticker){
 const [fields,symbols,,...lines]=readFileSync(file,'utf8').trim().split(/\r?\n/).map(l=>l.split(','));
 const col=k=>fields.findIndex((f,i)=>f===k&&symbols[i]===ticker);
 const op=col('Open'),cl=col('Close'),adj=col('Adj Close'),vol=col('Volume');
 assert.ok(Math.min(op,cl,vol)>0);
 return new Map(lines.filter(r=>+r[vol]>0).map(r=>{
   const scale=adj<0?1:r[adj]/r[cl];
   assert.ok(r[op]*scale>0&&r[cl]*scale>0);
   return [r[0],{open:r[op]*scale,close:r[cl]*scale}];
 }));
}

function product(file,id){
 return [...quotes(file,id)].map(([Date,q])=>({Date,Open:q.open,Close:q.close}));
}
const mapped={'226490.KS':product('tmp/kospi.csv','226490.KS'),'488770.KS':product('tmp/kospi_defensive.csv','488770.KS')};
for(const id of ['k05-kospi-adaptive','k05p-kospi-kodex']){
 const def=variant.find(d=>d.strategy.id===id);
 const prices=def.source?{'^KS11':data['^KS11'],...mapped}:data;
 if(def.source){
  const source=defs.find(d=>d.strategy.id===def.source);
  const signals=new Map(runStrategy(defs,source,data).map(r=>[r.date,r.state]));
  const history=runStrategy(defs,def,prices);
  assert.ok(history.length>500);
  for(const row of history)assert.deepEqual(row.state,signals.get(row.date));
  console.log('mapped',history.length,history[0].date,history.at(-1).date);
 }
 const cut=prices['^KS11'].at(-501).Date;
 const slice=fn=>Object.fromEntries(Object.entries(prices).map(([k,v])=>[k,v.filter(r=>fn(r.Date))]));
 const original=baseline.find(d=>d.strategy.id===id);
 const snap=strategySnapshot(baseline,original,slice(d=>d<=cut));
 const tail=slice(d=>d>=cut);
 const evaluate=(all,d)=>runStrategyIncremental(all,d,tail,structuredClone(snap));
 const before=evaluate(baseline,original),after=evaluate(variant,def);
 const signals=res=>selectNotificationAlerts(res.history).alerts.map(x=>[x.type,x.market_data_at,x.target_weights]);
 assert.deepEqual(signals(after),signals(before));
 assert.deepEqual(after.snapshot.portfolio,before.snapshot.portfolio);
 assert.deepEqual(after.history.map(r=>r.target),before.history.map(r=>r.target));
 const modes=new Set(after.history.map(r=>r.notificationContext.state_values.trend_mode));
 assert.deepEqual(modes,new Set(['BULL','RANGE','BEAR','RECOVERY']));
 console.log(id,after.history.length,signals(after).length,after.snapshot.runtime.state);
 await checkTelegram(def,prices,snap);
}

async function checkTelegram(def,prices,snapshot){
  const originalFetch=globalThis.fetch, now=Date.now;
  const id=def.strategy.id, date=prices['^KS11'].at(-1).Date;
  const cache=new Map([['notification-state:'+id,JSON.stringify(snapshot)]]);
  for(const [ticker,quotes] of Object.entries(prices)){
    cache.set('notification-tail:'+ticker,JSON.stringify(quotes));
    cache.set('market-refresh:'+ticker,JSON.stringify({expected_session:date,history_start:1,history_month:date.slice(0,7)}));
  }
  const env={MARKET_DATA:cache, NOTIFICATION_API_KEY:'fixture',STRATEGY_MANIFEST_URL:'https://fixture/strategies/manifest.json'};
  const request=new Request('https://fixture/notification-evaluations',{method:'POST',headers:{Authorization:'Bearer fixture'},
    body:JSON.stringify({strategy_ids:[id],preview:true})});
  let result;
  try{
    Date.now=()=>Date.parse(date+'T10:00:00Z');
    globalThis.fetch=async url=>{
      assert.equal(new URL(url).hostname,'fixture');
      return new Response(readFileSync('dist/web'+new URL(url).pathname));
    };
    result=(await (await notificationEvaluation(request,env)).json()).evaluations[0];
  }finally{globalThis.fetch=originalFetch;Date.now=now;}
  assert.equal(result.evaluation_status,'READY');
  const gs=vm.createContext({});
  vm.runInContext(readFileSync('docs/google-apps-script/Code.gs','utf8'),gs);
  const change=result.alerts.filter(a=>a.type==='REBALANCE').at(-1);
  for(const event of [change,result.weekly_summary]){
    const text=gs.telegramHtml_(gs.messageFor_(event));
    assert.match(text,/추세: (상승 \(BULL\)|횡보 \(RANGE\)|하락 \(BEAR\)|회복 \(RECOVERY\))/);
    assert.match(text,/코스피 종합지수 \(KOSPI\)/);
    assert.doesNotMatch(text,/\^KS11/);
    assert.equal(event.notification_display.market[0].ticker_code,'^KS11');
    assert.ok(text.includes(def.strategy.name));
    console.log(text.replace(/<\/?(code|b)>/g,''));
    for(const key of ['한국 신호 기준일','시장 상태','코스피 목표 비중','120일 고점 대비','목표 괴리','포트폴리오 비중',...(def.source?['KODEX 코스피','KODEX 머니마켓액티브']:[]),'<code>','%p'])
      assert.ok(text.includes(key),key);
    assert.doesNotMatch(text,/미국 신호|undefined|NaN/);
    if(event===change) assert.match(text,/다음 한국 거래일 시가/);
    else assert.match(text,/주간 시장 브리핑/);
  }
}
