import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {data} from './kospi_relative.mjs';
import {parseYaml,strategySnapshot,runStrategyIncremental,selectNotificationAlerts} from '../data-proxy/src/strategy-runtime.js';
import {notificationEvaluation} from '../data-proxy/src/index.js';
const text=file=>readFileSync(file,'utf8');
const root='dist/web/strategies/';
const manifest=JSON.parse(text(root+'manifest.json'));
const defs=JSON.parse(text(root+manifest.enabled_bundle));
const variant=structuredClone(defs);
for(const id of ['k04-kospi-rebound','k05-kospi-adaptive']){
 const def=variant.find(d=>d.strategy.id===id);
 const yaml=text(root+manifest.strategies.find(x=>x.id===id).path).replaceAll('\r','')
 .replace('state:\n',`state:
  trend_mode:
    initial: RANGE
    rules:
      - when: KOSPI.drawdown120 <= -0.10 and KOSPI.roc5 > 0 and KOSPI.roc20 > 0
        set: RECOVERY
      - when: KOSPI.roc20 <= -3 or KOSPI.drawdown120 <= -0.10
        set: BEAR
      - when: KOSPI.roc20 >= 3
        set: BULL
      - otherwise: true
        set: RANGE
`)
 .replace('  states:\n',`  states:
    trend_mode:
      label: 추세
      values: {BULL: 상승, RANGE: 횡보, BEAR: 하락, RECOVERY: 회복}
      alerts: []
`);
 const parsed=parseYaml(yaml);
 assert.deepEqual(parsed.notifications.states.trend_mode.alerts,[]);
 Object.assign(def,{state:parsed.state,notifications:parsed.notifications});
}
// Shape-only fixtures for the mapped notification formatter, never ETF performance.
const mapped=Object.fromEntries(['226490.KS','488770.KS'].map((t,i)=>[t,i?data.KRW_CASH:data['^KS11']]));
for(const id of ['k05-kospi-adaptive','k04p-kospi-kodex']){
 const def=variant.find(d=>d.strategy.id===id);
 const prices=def.source?{'^KS11':data['^KS11'],...mapped}:data;
 const cut=prices['^KS11'].at(-501).Date;
 const slice=fn=>Object.fromEntries(Object.entries(prices).map(([k,v])=>[k,v.filter(r=>fn(r.Date))]));
 const original=defs.find(d=>d.strategy.id===id);
 const snap=strategySnapshot(defs,original,slice(d=>d<=cut));
 const tail=slice(d=>d>=cut);
 const evaluate=(all,d)=>runStrategyIncremental(all,d,tail,structuredClone(snap));
 const before=evaluate(defs,original),after=evaluate(variant,def);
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
      if(new URL(url).pathname.endsWith(manifest.enabled_bundle))return new Response(JSON.stringify(variant)); return new Response(readFileSync('dist/web'+new URL(url).pathname));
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


