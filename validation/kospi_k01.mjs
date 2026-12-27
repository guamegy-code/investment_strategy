import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {notificationEvaluation} from '../data-proxy/src/index.js';
import {kospiSessions} from '../data-proxy/src/kospi.js';
import {krwCashRows} from '../data-proxy/src/krw-cash.js';
import {parseYaml,runStrategy,strategySnapshot,runStrategyIncremental,strategyTickers,selectNotificationAlerts} from '../data-proxy/src/strategy-runtime.js';
import {J} from './kospi_k04.mjs';
import {C} from './kospi_speed.mjs';
import {dates,simulate} from './kospi_relative.mjs';
const k03=Object.fromEntries(dates.map((d,i)=>[d,C[i]]));
const k04=Object.fromEntries(dates.map((d,i)=>[d,J[i]]));
const {data,expected,k98}=JSON.parse(readFileSync(0,'utf8'));
const cash=krwCashRows(Date.parse('1996-12-11')/1000,Date.parse('2026-12-25')/1000);
const daily=new Map(cash.map(r=>[r.date,r.close]));
data['^KS11'].forEach((row,i)=>assert.ok(Math.abs(data.KRW_CASH[i]-daily.get(row.Date))<1e-8));
data.KRW_CASH=cash.map(r=>({Date:r.date,Open:r.open,Close:r.close}));
const defs=['K01_kospi_trend','K01P_kospi_kodex','K02_kospi_regime','K03_kospi_recovery','K04_kospi_rebound','K04P_kospi_kodex'].map(name=>parseYaml(readFileSync('strategies/'+name+'.yaml','utf8')));
const rows=kospiSessions(data,strategyTickers(defs,defs[0]));
// Resume inside both 20-session windows, including across non-trading days.
const tickers=strategyTickers(defs,defs[3]);
let memory={},offset=0;
const cashByDay=new Map(data.KRW_CASH.map(q=>[q.Date,q]));
const seen=new Set();
for(let i=0;i<data['^KS11'].length;i+=7){
  const index=data['^KS11'].slice(i,i+7);
  const chunk=kospiSessions({'^KS11':index,KRW_CASH:index.map(q=>cashByDay.get(q.Date))},tickers,memory);
  for(const row of chunk)assert.deepEqual(row,rows[offset++]);
  if(memory.k04?.remaining>0)seen.add("rebound");
  memory=JSON.parse(JSON.stringify(memory));
  for(const timer of ['dip','recovery'])if(memory.k03?.[timer]>0)seen.add(timer);
}
assert.equal(offset,rows.length);
assert.equal(seen.size,3);
assert.equal(rows[0].date,'1997-12-23');
assert.deepEqual(strategyTickers(defs,defs[0]),['^KS11','KRW_CASH']);
assert.deepEqual(strategyTickers(defs,defs[1]),['^KS11','226490.KS','488770.KS']);
assert.ok(rows.every(row=>Math.abs(row.market.KOSPI.k02-k98[row.date])<1e-9));
assert.equal(rows.length,Object.keys(expected).length);
const differences=rows.filter(r=>Math.abs(expected[r.date]-r.market.KOSPI.k01)>1e-9);
console.log('K96',rows.length,differences.length,differences.slice(0,4).map(r=>[r.date,expected[r.date],r.market.KOSPI.k01]));
const source=readFileSync('src/web/app.js','utf8');
class Worker {
  constructor(code) {
    this.self={postMessage:data=>this.onmessage({data})};
    vm.runInNewContext(code,{self:this.self});
  }
  postMessage(data){this.self.onmessage({data});}
  terminate(){}
}
const context=vm.createContext({
  kospiSessions, Worker, window:{Worker}, setTimeout,clearTimeout,
  URL:{createObjectURL:blob=>blob.code,revokeObjectURL(){}},Blob:class{constructor([code]){this.code=code;}},
  document:{createElement:()=>({}),head:{appendChild(){},append(){}},
    getElementById:()=>({textContent:'{}',nextElementSibling:{},classList:{toggle(){},contains:()=>false},addEventListener(){}})},
  localStorage:{getItem:()=>null},MutationObserver:class{observe(){}}
});
function report(label,history){
  let peak=1,mdd=0;
  for(const {value} of history){peak=Math.max(peak,value);mdd=Math.min(mdd,value/peak-1);}
  const years=(Date.parse(history.at(-1).date)-Date.parse(history[0].date))/86400000/365.25;
  console.log(label,history[0].date,history.at(-1).date,history.length,
    {total:history.at(-1).value-1,cagr:history.at(-1).value**(1/years)-1,mdd});
}
vm.runInContext(source.slice(0,source.indexOf('function indicatorTickerData(')).replace('\napplyImmediateUiState(savedUiState);',''),context);
vm.runInContext(source.slice(source.indexOf('const SIMPLE_ROTATION_ASSET_CLASSES={'),source.indexOf('function mountDateRangePicker(')),context);
const originalWeights=expected;
for(const def of defs){
  const expected=def===defs[4]||def.source===defs[4].strategy.id?k04:def===defs[3]?k03:def===defs[2]?k98:originalWeights;
  const tickers=strategyTickers(defs,def);
  const end=tickers.map(t=>data[t].at(-1).Date).sort()[0];
  const prices=Object.fromEntries(tickers.map(t=>[t,data[t].filter(r=>r.Date<=end)]));
  const history=runStrategy(defs,def,prices);
  report(def.strategy.id,history);
  if(def===defs[3]||def===defs[4]){
    const reference=simulate(def===defs[3]?C:J);
    assert.equal(history.length,C.length);
    history.forEach((r,i)=>{
      assert.equal(r.date,dates[i]);
      assert.equal(rows[i].market.KOSPI[def===defs[3]?"k03":"k04"],expected[r.date],r.date);
      assert.ok(Math.abs(r.value-reference[i])<1e-9,r.date);
    });
  }
  if(!def.source){
    const common=history.filter(r=>r.date>='2007-05-31');
    report('KRW_CASH common',common.map(r=>({...r,value:r.value/common[0].value})));
  }
  if(def.source){
    const hold={...defs.find(d=>d.strategy.id===def.source),target:[{weights:{'^KS11':'100%',KRW_CASH:'0%'}}],rebalance:[]};
    report('226490',runStrategy([hold,def],def,prices));
  }
  const web=await context.backgroundRun(def,prices,defs);
  assert.equal(web.length,history.length);
  const cut=history.at(-101).date;
  const slice=fn=>Object.fromEntries(tickers.map(t=>[t,prices[t].filter(r=>fn(r.Date))]));
  const snapshot=strategySnapshot(defs,def,slice(d=>d<=cut));
  if(def.source||def===defs[3]||def===defs[4])await checkTelegram(def,prices,snapshot);
  const resumed=runStrategyIncremental(defs,def,slice(d=>d>=cut),JSON.parse(JSON.stringify(snapshot)));
  if(def.source){
    const prior=structuredClone(snapshot);
    const weights=prior.runtime.notificationTargetWeights;
    weights.BIL=weights.KRW_CASH;
    delete weights.KRW_CASH;
    const migrated=runStrategyIncremental(defs,def,slice(d=>d>=cut),prior);
    assert.deepEqual(migrated,resumed);
    if(def===defs[1])assert.ok(Math.abs(history.at(-1).value-2.7590029051456932)<1e-5);
    else {
      assert.equal(def.source,defs[4].strategy.id);
      assert.deepEqual(tickers,['^KS11','226490.KS','488770.KS']);
      assert.equal(history.length,577);
      assert.equal(Math.round((history.at(-1).value-1)*10000),24122);
    }
  }
  assert.deepEqual(resumed.snapshot,strategySnapshot(defs,def,prices));
  assert.equal(resumed.history.length,100);
  const alerts=selectNotificationAlerts(resumed.history).alerts.filter(event=>event.type==='REBALANCE');
  assert.ok(alerts.length>0);
  for(const alert of alerts){
    const equity=expected[alert.market_data_at];
    const [stock,cash]=def.source?['226490.KS','488770.KS']:['^KS11','KRW_CASH'];
    assert.ok(Math.abs((alert.target_weights[stock]||0)-equity)<1e-9);
    assert.ok(Math.abs((alert.target_weights[cash]||0)-(1-equity))<1e-9);
    assert.equal(alert.mapped_products,Boolean(def.source));
  }
  assert.equal(resumed.snapshot.runtime.state.equity,expected[history.at(-1).date]);
  for(const [i,row] of history.entries()){
    assert.equal(row.date,web[i].date);
    assert.ok(Math.abs(row.value-web[i].value)<1e-9);
    if (i>0) {
      const equity=expected[history[i-1].date];
      assert.ok(Number.isFinite(equity));
      assert.equal(Boolean(row.target),i===1 || equity!==expected[history[i-2].date],row.date);
      if(row.target)assert.ok(Math.abs((row.target[def.source?'226490.KS':'^KS11']||0)-equity)<1e-9,row.date);
    }
    assert.deepEqual(web[i].target && {...web[i].target},row.target);
  }
}
assert.equal(differences.length,0);

// Replay the built Pages bundle, Worker preview and bound Sheet formatter offline.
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
