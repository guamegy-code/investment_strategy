// Node 24, repository root. See docs/research/qqq-k06.md.
import {readFileSync,readdirSync} from 'node:fs';
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {valuationInput,buildValuationTable,applyValuationTable} from '../data-proxy/src/valuation-basis.js';
import {kospiSessions} from './kospi_reference.mjs';
const hook=registerHooks({load(url,ctx,next){
 const mod=next(url,ctx);
  if(!url.endsWith('/strategy-runtime.js?probe'))return mod;
 const marker='ctx=this.context(market,portfolio,weights);let rebalance=false';
 assert.equal(String(mod.source).split(marker).length,2);
 const source=String(mod.source).replace(marker,'if(probe.apply)weights=probe.apply(date,weights);'+marker);
 return {...mod,source:source+'\nexport {Portfolio}; export const probe={};'};
}});
const {Portfolio,probe,addIndicators,parseYaml,runStrategy}=await import('../data-proxy/src/strategy-runtime.js?probe');
hook.deregister();
const raw=JSON.parse(readFileSync(process.argv[2]||'tmp/qqq-k06-1231.json')).data;
const data={};
for(const t of ['QQQ','BIL','SPY','XLF','BAA10Y']){
 data[t]=addIndicators(raw[t].map(r=>({Date:r.date,Open:r.open,High:r.high,Low:r.low,Close:r.close,Volume:r.volume,RawClose:r.raw_close,Dividends:r.dividends||0})));
}
applyValuationTable(data,buildValuationTable(await valuationInput(data,'2026-12')));
const load=n=>parseYaml(readFileSync('strategies/'+readdirSync('strategies').find(f=>f.startsWith(n+'_')),'utf8'));
const d=load(35);
console.log(Object.keys(d.state).length, Object.values(d.state).reduce((s,v)=>s+v.rules.length,0),data.QQQ.find(r=>Number.isFinite(r.VALUATION_SCORE)).Date);
const start=process.argv[3]||'2012-01-03';
const input=Object.fromEntries(Object.entries(data).map(([t,h])=>[t,h.filter(r=>r.Date>=start)]));
function baseline(disable=[],def=d){
 const dd=structuredClone(def);
 for(const key of disable)dd.state[key].rules=[{otherwise:true,set:dd.state[key].initial}];
 return runStrategy([dd],dd,input);
}
const hist=baseline();
const dates=hist.map(r=>r.date),n=dates.length;
console.log('range',dates[0],dates.at(-1),n,hist.filter(r=>r.target).length);
const maps=Object.fromEntries(Object.entries(data).map(([t,h])=>[t,new Map(h.map(r=>[r.Date,r]))]));
const q=dates.map(d=>maps.QQQ.get(d));
function quotes(field){return dates.map(d=>Object.fromEntries(['QQQ','BIL'].map(t=>[t,maps[t].get(d)[field]])));}
const opens=quotes('Open'),closes=quotes('Close');
const pct=x=>+(100*x).toFixed(2);
const end=y=>dates.findLastIndex(d=>d<y);
function stats(z,a=0,b=n-1){
 let peak=z[a],dd=0;
 for(let i=a;i<=b;i++){peak=Math.max(peak,z[i]);dd=Math.min(dd,z[i]/peak-1);}
 return [pct((z[b]/z[a])**(31557600000/(Date.parse(dates[b])-Date.parse(dates[a])))-1),pct(dd)];
}
// Orders indexed by normal fill date, the session after the close signal.
function orders(h){
 assert.deepEqual(h.map(r=>r.date),dates);
 return h.map(r=>r.target||null);
}
function sim(t,cost=1,lag=0){
 const p=new Portfolio(.00015*cost,.0002*cost);
 let turn=0,prev=0,rev=0,large=0;
 const trades=[],z=[];
 for(let i=0;i<n;i++){
  const order=t[i-lag];
  if(order){
   const diff=order.QQQ-p.weights(opens[i]).QQQ;
   if(prev&&Math.abs(diff)>1e-6){
    const prior=trades.at(-1);
    if(prior&&prior.diff*diff<0&&i-prior.i<=5){
     rev++;if(Math.min(Math.abs(diff),Math.abs(prior.diff))>=.499)large++;
    }
    trades.push({i,diff});turn+=Math.abs(diff);
   }
   prev++;p.start(order,1,dates[i]);p.update(opens[i],dates[i]);
  }
  z.push(p.value(closes[i]));
 }
 return {z,turn:+turn.toFixed(2),count:trades.length,rev,large};
}
function fromWeights(w){
 return dates.map((_,i)=>i&&(i===1||w[i-1]!==w[i-2])?{QQQ:w[i-1],BIL:1-w[i-1]}:null);
}
const pool=new Map();
function show(name,t){
 const {z,turn,count,rev,large}=sim(t);
 pool.set(name,{z,t});
 console.log(name,...stats(z),...stats(z,0,end('2026')),...stats(z,0,end('2020')),...stats(z,end('2020'),end('2026')),...stats(z,end('2026')),count,turn,rev,large,...stats(sim(t,2).z),...stats(sim(t,1,1).z));
 return z;
}
console.log('name full/DD pre26/DD pre20/DD 20-25/DD 26/DD trades turn flips big double/DD lag/DD');
show('hold',fromWeights(q.map(()=>1)));
const original=show('35',orders(hist));
assert.ok(hist.every((r,i)=>Math.abs(r.value-original[i])<1e-9));
if(process.env.QR10_EXPORT==='1'){console.log('QR10DATA '+JSON.stringify({dates,t:orders(hist),original}));}else{ if(!process.argv.includes('--quick')) show('33',orders(baseline([],load(33))));
const credit=['financial_guard','credit_guard','deep_guard'];
if(!process.argv.includes('--quick')) for(const [key,disabled] of Object.entries({noXLF:['financial_guard'],noCredit:credit,noVal:['defense_mode'],noReentry:['guarded_reentry'],lean:[...credit,'guarded_reentry'],leanPrice:[...credit,'guarded_reentry','defense_mode']}))show(key,orders(baseline(disabled)));
// Reuse only the index signal generator with the QQQ warmup (no FX or cash conversion).
const proxy=kospiSessions({'^KS11':data.QQQ},['^KS11'],{date:'2003-12-31'});
const signals=new Map(proxy.map(r=>[r.date,r.market.KOSPI]));
for(const key of ['k04','k05','k06'])show(key,fromWeights(dates.map(d=>signals.get(d)[key])));

// Research-only definition. Preserve precedence: 60% cap after all stricter caps.
function reduced(){
 const dd=structuredClone(d);
 delete dd.notifications;
 dd.assets.observations=['SPY','BAA10Y'];
 for(const key of Object.keys(dd.state))if(key.startsWith('financial_')||['native_qqq_target','guarded_reentry','reentry_week','reentry_target'].includes(key))delete dd.state[key];
 for(const key of Object.keys(dd.variables))if(key.startsWith('financial_'))delete dd.variables[key];
 dd.target=dd.target.slice(2).filter(r=>!r.when?.includes('financial_guard'));
 dd.target.splice(dd.target.findIndex(r=>r.when?.includes('RECOVERY')),0,{when:"state.relative_defense == 'TRUE'",weights:{QQQ:'60%',BIL:'40%'}});
 dd.rebalance[0].when="changed(state.relative_defense) or changed(state.credit_guard) or changed(state.deep_guard) or target_deviation() >= 7.5% or weight_deviation('QQQ') <= -4%";
 return dd;
}
const simple=reduced();
console.log('reduced',Object.keys(simple.state).length,Object.values(simple.state).reduce((s,v)=>s+v.rules.length,0));
show('S',orders(baseline([],simple)));
for(const name of ['noXLF','noReentry'])if(pool.has(name)){
 const ref=pool.get(name==='noXLF'?'35':'S');
 const diff=ref.t.flatMap((t,i)=>JSON.stringify(t)!==JSON.stringify(pool.get(name).t[i])?[dates[i]]:[]);
 console.log('different orders',name,diff.length,diff.slice(0,8));
}
const features=dates.map(d=>{
 const {roc5:f,roc20:m,drawdown120:dd}=signals.get(d);
 const x=maps.QQQ.get(d);
 return {f,m,dd,price:x.Close,fast:x.EMA20,slow:x.EMA200,mid:x.EMA55};
});
const sq=data.QQQ.map((r,i)=>i?Math.log(r.Close/data.QQQ[i-1].Close)**2:0);
const idx=new Map(data.QQQ.map((r,i)=>[r.Date,i]));
function volatility(d,n){
 const i=idx.get(d);
 return 100*Math.sqrt(20*sq.slice(i+1-n,i+1).reduce((a,b)=>a+b,0)/n);
}
const short=dates.map(d=>volatility(d,20)),long=dates.map(d=>volatility(d,250));
assert.ok(features.every(x=>Object.values(x).every(Number.isFinite)));
// Overlay on the shadow account. Preserve explicit rebalances and target resets.
function overlay(source,{fade=false,limit=false,k=.5,edge=1,size=.3,days=10}={}){
 const base=pool.get(source).t;
 let prev=0,exposure=0,peak=-Infinity,until=-Infinity,armed=false,prevBase=0;
 return dates.map((_,j)=>{
  if(!j)return null;
  const i=j-1,{m,f,dd}=features[i];
  const x=base[j]?.QQQ??prevBase;
  if(x!==prevBase){
   exposure=limit&&x===1&&dd<=-.20?Math.min(1,10/short[i]*Math.sqrt(long[i]/short[i])):x;
  }
  if(exposure!==1||prevBase!==1)peak=until=-Infinity;
  else if(fade){
   if(m>=5)peak=i;
   if(i>=until||f>=2){
    const trigger=i-peak<=10&&m<edge&&f<0;
    if(trigger&&i>until)armed=-2*f/short[i]>=k;
    until=trigger?i+days:-Infinity;
   }
  }
  const w=i<until&&armed?1-size:exposure;
  const order=base[j]||w!==prev?{QQQ:w,BIL:1-w}:null;
  prevBase=x;prev=w;return order;
 });
}
for(const key of ['35','S']){
 for(const [name,opts] of Object.entries({N1:{fade:true},N2:{fade:true,edge:2},L2:{limit:true},both:{fade:true,limit:true}}))
  show(key+name,overlay(key,opts));
}
// Independent QQQ-only comparator. Confirmed long trend loss, EMA55 recovery.
function trend(days,cap){
 let broken=0,rebound=0,weight=1;
 return features.map(({price,mid,slow,f})=>{
  broken=price<slow&&mid<slow?broken+1:0;
  rebound=price>mid&&f>0?rebound+1:0;
  if(broken>=days)weight=cap;
  else if(rebound>=3)weight=1;
  return weight;
 });
}
for(const cap of [0,.5]){
 const key='trend'+cap;
 show(key,fromWeights(trend(10,cap)));
 show(key+'N1',overlay(key,{fade:true}));
}
// Prune 13 financial states while keeping the original reentry logic.
function prune(){
 const dd=structuredClone(d);
 delete dd.notifications;
 dd.assets.observations=['SPY','BAA10Y'];
 for(const k of ['variables','state'])for(const key of Object.keys(dd[k]))if(key.startsWith('financial_'))delete dd[k][key];
 dd.state.native_qqq_target.rules=dd.state.native_qqq_target.rules.filter(r=>!r.when?.includes('financial_guard'));
 dd.state.guarded_reentry.rules[0].when=dd.state.guarded_reentry.rules[0].when.replace(" or state.financial_guard == 'TRUE'",'');
 dd.rebalance[0].when=dd.rebalance[0].when.replace(' or changed(state.financial_guard)','');
 dd.target=dd.target.filter(r=>!r.when?.includes('financial_guard'));
 assert.ok(!JSON.stringify(dd).includes('financial_'));
 return dd;
}
const P=prune(),pHist=baseline([],P);
console.log('P states',Object.keys(P.state).length,'daily value diffs',pHist.filter((r,i)=>Math.abs(r.value-original[i])>1e-9).length);
show('P',orders(pHist));
console.log('pruned order differences',pool.get('P').t.filter((o,i)=>JSON.stringify(o)!==JSON.stringify(pool.get('35').t[i])).length);
if(process.argv.includes('--target')){
 // Set the target before evaluating allocation deviation. Do not touch the deployed engine.
 const byDate=new Map(dates.map((d,i)=>[d,i]));
 for(const [label,source] of [['A',P],['B',simple]]){
  if(process.argv.includes('--robust')&&label==='A')continue;
  const variants=process.argv.includes('--robust')?[['daily',25,250],['daily',26,250],['daily',24,250],['daily',25,120],['daily',25,60],['dailyStrict',25,250]]:[['locked',25],['daily',25],['strict',25],['locked',26],['strict',26]];
  for(const [mode,threshold,window=250] of variants){
   const def=structuredClone(source);
   def.parameters.valuation_breakdown_points=threshold;
   let last,scaled;
   probe.apply=(date,w)=>{
    const x=w.QQQ,i=byDate.get(date);
    if(last!==x||mode.startsWith('daily')){
     last=x;
     scaled=w;
     if(x>=.6&&x<=.8){
      const ratio=short[i]/volatility(date,window);
      const cash=Math.min(.5,(1-x)*((mode==='strict'||mode==='dailyStrict')?Math.max(1,ratio):ratio));
      scaled={QQQ:1-cash,BIL:cash};
     }
    }
    return {...scaled};
   };
   const h=baseline([],def);
   probe.apply=null;
   const tag=label+mode+threshold+'-'+window; const z=show(tag,orders(h));
   assert.ok(z.every((x,i)=>Math.abs(x-h[i].value)<1e-9));
   if(mode==='daily'&&threshold===25&&window===250&&label==='B'){
    const excluded=(v,skip)=>{
     let days=0,log=0;
     for(let i=1;i<n;i++){
      if(skip.includes(dates[i].slice(0,4)))continue;
      days+=(Date.parse(dates[i])-Date.parse(dates[i-1]))/86400000;
      log+=Math.log(v[i]/v[i-1]);
     }
     return pct(Math.expm1(log*365.25/days));
    };
    for(const skip of [['2020'],['2020','2026']])console.log('excluded',skip,excluded(original,skip),excluded(z,skip));
    let seed=313;
    const trials=[[],[]];
    for(let k=0;k<200;k++){
     const lag=dates.map(()=>Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32)));
     for(const [j,path] of [pool.get('35').t,orders(h)].entries()){
      const due=Array(n).fill(-1);
      path.forEach((o,i)=>{if(o&&i+lag[i]<n)due[i+lag[i]]=i;});
      let last=-1;
      const shifted=due.map(i=>i>last?path[last=i]:null);
      trials[j].push(stats(sim(shifted).z));
     }
    }
    for(const trial of trials)console.log('random median',...[0,1].map(k=>trial.map(row=>row[k]).sort((x,y)=>x-y)[100]));
    console.log('wins',trials[1].filter((row,i)=>row[0]>trials[0][i][0]).length);
   }
   const gaps=dates.flatMap((d,i)=>i===0||d.slice(0,7)!==dates[i-1].slice(0,7)?[i]:[]);
   const diffs=gaps.slice(0,-60).map((i,j)=>stats(z,i,gaps[j+60])[0]-stats(original,i,gaps[j+60])[0]).sort((a,b)=>a-b);
   console.log('annual',tag,Array.from({length:15},(_,j)=>{const a=Math.max(0,end(String(2012+j))),b=end(String(2013+j));return pct(z[b]/z[a]-original[b]/original[a]);}).join(','));
   console.log('paired',tag,diffs.filter(x=>x>0).length,diffs.length,diffs[Math.floor(diffs.length/2)].toFixed(2));
  }
 }
 process.exit(0);
}
if(process.argv.includes('--stress-input')){
 const {writeFileSync}=await import('node:fs');
 const paths={hold:pool.get('hold').t,A25:pool.get('P').t,B25:pool.get('S').t};
 for(const [name,def] of [['A',P],['B',simple]]){
  for(const value of [20,24,26,30]){
   const trial=structuredClone(def);
   trial.parameters.valuation_breakdown_points=value;
   paths[name+value]=orders(baseline([],trial));
  }
 }
 writeFileSync('tmp/qqq-stress-'+start+'.json',JSON.stringify({dates,features,short,long,opens,closes,paths}));
 process.exit(0);
}
if(!process.argv.includes('--quick')){
 for(const [key,values] of Object.entries({valuation_arm_score:[60,70],valuation_breakdown_points:[20,24,26,30],relative:[4,6]})){
  for(const x of values){
   const dd=structuredClone(d);
   if(key==='relative'){
    const rule=dd.state.relative_defense.rules[0];
    rule.when=rule.when.replace('<= -5','<= -'+x);
    assert.ok(rule.when.includes('<= -'+x));
   }else dd.parameters[key]=x;
   show(key+x,orders(baseline([],dd)));
  }
 }
}
// V: continuous sizing on a shadow portfolio's partial rebalance dates only.
// Apply only to 60-80% allocations; leave stronger defensive targets untouched.
function variable(source,nLong,power){
 const vol=dates.map(d=>volatility(d,nLong));
 return pool.get(source).t.map((o,j)=>{
  if(!o||o.QQQ<.6||o.QQQ>.8)return o;
  const cash=Math.min(.5,(1-o.QQQ)*(short[j-1]/vol[j-1])**power);
  return {QQQ:1-cash,BIL:cash};
 });
}
for(const name of ['S','35'])for(const [days,k] of [[250,.5],[120,.5],[250,1]])
 show(name+'V'+days+'/'+k,variable(name,days,k));
const starts=dates.flatMap((d,i)=>!i||d.slice(0,7)!==dates[i-1].slice(0,7)?[i]:[]);
const median=a=>{const s=[...a].sort((x,y)=>x-y);return +((s[(s.length-1)>>1]+s[s.length>>1])/2).toFixed(2);};
for(const name of ['35','S','SV250/0.5','35V250/0.5','35N1','k06']){
 const {t,z}=pool.get(name);
 const lagged=sim(t,1,2).z;
 const rolling=starts.slice(0,-60).map((i,j)=>{
  const e=starts[j+60];
  const [r,dd]=stats(z,i,e);
  return {r,dd,diff:r-stats(original,i,e)[0],win:z[e]/z[i]>pool.get('hold').z[e]/pool.get('hold').z[i]};
 });
 const deltas=rolling.map(r=>r.diff);
 console.log('five-year',name,rolling.length,median(rolling.map(r=>r.r)),Math.min(...rolling.map(r=>r.r)),median(rolling.map(r=>r.dd)),pct(rolling.filter(r=>r.win).length/rolling.length),median(deltas),'T3',stats(lagged));
 const effects=[];
 for(let year=2012;year<=2026;year++){
  const a=Math.max(0,end(String(year))),b=end(String(year+1));
  effects.push([year,pct(z[b]/z[a]-original[b]/original[a])]);
 }
 console.log('annual vs 35',name,effects.map(x=>x[1]).join(','));
}
// Closed loop: keep the original rebalance tests, but let the next day's
// weight-sensitive rules see actual holdings after each resized order.
function feedback(def,power){
 const startOrder=Portfolio.prototype.start;
 const byDate=new Map(dates.map((day,i)=>[day,i]));
 Portfolio.prototype.start=function(target,days,date,reason){
  if(target.QQQ>=.6&&target.QQQ<=.8){
   const i=byDate.get(date);
   const cash=Math.min(.5,(1-target.QQQ)*(short[i]/long[i])**power);
   target={QQQ:1-cash,BIL:cash};
  }
  return startOrder.call(this,target,days,date,reason);
 };
 try{
  const h=baseline([],def),t=orders(h);
  Portfolio.prototype.start=startOrder;
  const z=sim(t).z;
  assert.ok(h.every((r,i)=>Math.abs(r.value-z[i])<1e-9));
  return t;
 }finally{Portfolio.prototype.start=startOrder;}
}
for(const [name,def] of [['A',P],['B',simple]]){
 for(const k of [.5,1])show(name+'live'+k,feedback(def,k));
}
function trough(z){
 let peak=0,dd=0,period=[];
 for(let i=1;i<n;i++){
  if(z[i]>z[peak])peak=i;
  const draw=z[i]/z[peak]-1;
  if(draw<dd){dd=draw;period=[dates[peak],dates[i]];}
 }
 return period.join('/');
}
for(const key of ['35','Alive1','valuation_breakdown_points26']){
 if(pool.has(key))console.log('trough',key,trough(pool.get(key).z));
}
if(process.argv.includes('--target')){
 // Set the target before evaluating allocation deviation. Do not touch the deployed engine.
 const byDate=new Map(dates.map((d,i)=>[d,i]));
 for(const [label,source] of [['A',P],['B',simple]]){
  if(process.argv.includes('--robust')&&label==='A')continue;
  const variants=process.argv.includes('--robust')?[['daily',25,250],['daily',26,250],['daily',24,250],['daily',25,120],['daily',25,60],['dailyStrict',25,250]]:[['locked',25],['daily',25],['strict',25],['locked',26],['strict',26]];
  for(const [mode,threshold,window=250] of variants){
   const def=structuredClone(source);
   def.parameters.valuation_breakdown_points=threshold;
   let last,scaled;
   probe.apply=(date,w)=>{
    const x=w.QQQ,i=byDate.get(date);
    if(last!==x||mode.startsWith('daily')){
     last=x;
     scaled=w;
     if(x>=.6&&x<=.8){
      const ratio=short[i]/volatility(date,window);
      const cash=Math.min(.5,(1-x)*((mode==='strict'||mode==='dailyStrict')?Math.max(1,ratio):ratio));
      scaled={QQQ:1-cash,BIL:cash};
     }
    }
    return {...scaled};
   };
   const h=baseline([],def);
   probe.apply=null;
   const tag=label+mode+threshold+'-'+window; const z=show(tag,orders(h));
   assert.ok(z.every((x,i)=>Math.abs(x-h[i].value)<1e-9));
   if(mode==='daily'&&threshold===25&&window===250&&label==='B'){
    const excluded=(v,skip)=>{
     let days=0,log=0;
     for(let i=1;i<n;i++){
      if(skip.includes(dates[i].slice(0,4)))continue;
      days+=(Date.parse(dates[i])-Date.parse(dates[i-1]))/86400000;
      log+=Math.log(v[i]/v[i-1]);
     }
     return pct(Math.expm1(log*365.25/days));
    };
    for(const skip of [['2020'],['2020','2026']])console.log('excluded',skip,excluded(original,skip),excluded(z,skip));
    let seed=313;
    const trials=[[],[]];
    for(let k=0;k<200;k++){
     const lag=dates.map(()=>Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32)));
     for(const [j,path] of [pool.get('35').t,orders(h)].entries()){
      const due=Array(n).fill(-1);
      path.forEach((o,i)=>{if(o&&i+lag[i]<n)due[i+lag[i]]=i;});
      let last=-1;
      const shifted=due.map(i=>i>last?path[last=i]:null);
      trials[j].push(stats(sim(shifted).z));
     }
    }
    for(const trial of trials)console.log('random median',...[0,1].map(k=>trial.map(row=>row[k]).sort((x,y)=>x-y)[100]));
    console.log('wins',trials[1].filter((row,i)=>row[0]>trials[0][i][0]).length);
   }
   const gaps=dates.flatMap((d,i)=>i===0||d.slice(0,7)!==dates[i-1].slice(0,7)?[i]:[]);
   const diffs=gaps.slice(0,-60).map((i,j)=>stats(z,i,gaps[j+60])[0]-stats(original,i,gaps[j+60])[0]).sort((a,b)=>a-b);
   console.log('annual',tag,Array.from({length:15},(_,j)=>{const a=Math.max(0,end(String(2012+j))),b=end(String(2013+j));return pct(z[b]/z[a]-original[b]/original[a]);}).join(','));
   console.log('paired',tag,diffs.filter(x=>x>0).length,diffs.length,diffs[Math.floor(diffs.length/2)].toFixed(2));
  }
 }
 process.exit(0);
}
if(process.argv.includes('--stress-input')){
 const {writeFileSync}=await import('node:fs');
 const paths={hold:pool.get('hold').t,A25:pool.get('P').t,B25:pool.get('S').t};
 for(const [name,def] of [['A',P],['B',simple]]){
  for(const value of [20,24,26,30]){
   const trial=structuredClone(def);
   trial.parameters.valuation_breakdown_points=value;
   paths[name+value]=orders(baseline([],trial));
  }
 }
 writeFileSync('tmp/qqq-stress-'+start+'.json',JSON.stringify({dates,features,short,long,opens,closes,paths}));
 process.exit(0);
}
if(!process.argv.includes('--quick')){
 const alt=structuredClone(P);
 alt.parameters.valuation_breakdown_points=26;
 show('A-vol26',feedback(alt,1));
}
for(const name of ['35','Alive1','Blive0.5']){
 const {t,z}=pool.get(name);
 const rr=starts.slice(0,-60).map((a,j)=>stats(z,a,starts[j+60])[0]-stats(original,a,starts[j+60])[0]);
 console.log('detail',name,'5yr median gap',median(rr),'ahead',rr.filter(x=>x>0).length,'target counts',t.filter(x=>x).length);
}
}
