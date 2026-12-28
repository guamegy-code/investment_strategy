import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dates,prices,opens,closes,pct,stats,Portfolio,simulate} from './kospi_relative.mjs';
import {J,F,daily,run,signals,short} from './kospi_k04.mjs';

function read(path,id){
 const [fields,symbols,,...lines]=readFileSync(path,'utf8').trim().split(/\r?\n/).map(l=>l.split(','));
 const col=name=>fields.findIndex((f,i)=>f===name&&symbols[i]===id);
 const out=new Map();
 for(const r of lines){
   if(r[0]<'2024-08-06'||!(+r[col('Volume')]>0))continue;
   const get=name=>+r[col(name)];
   const q={open:get('Open'),close:get('Close'),adj:get('Adj Close'),div:get('Dividends'),volume:get('Volume')};
   assert.ok(q.open>0&&q.close>0&&q.adj>0&&q.div>=0);
   assert.equal(get('Stock Splits')+get('Capital Gains'),0);
   out.set(r[0],q);
 }
 return out;
}
const funds=[read('tmp/k04_raw_stock.csv','226490.KS'),read('tmp/kospi_defensive.csv','488770.KS')];
const days=dates.flatMap((d,i)=>funds.every(f=>f.has(d))?[{d,i,q:funds.map(f=>f.get(d))}]:[]);
assert.equal(days.length,577);
for(const [k,f] of funds.entries()){
 let prev,events=0,largest=0,ordinary=0;
 for(const [d,q] of f){
   if(prev){
     const residual=10000*Math.abs(q.adj/prev.adj-(q.close+q.div)/prev.close);
     largest=Math.max(largest,residual);
     if(!q.div)ordinary=Math.max(ordinary,residual);
   }
   if(q.div){events++;assert.ok(days.some(x=>x.d===d));}
   prev=q;
 }
 console.log('fund',k,'events',events,'max residual bp',largest,'ordinary',ordinary);
 assert.ok(ordinary<.1);
}
for(let i=days[0].i;i<dates.length;i++)if(!funds.every(f=>f.has(dates[i])))
 console.log('missing',dates[i],J[i-1],J[i]);
const hold=J.map(()=>1);
function replay({amount=1e7,w=J,mode='open',slip=2,wait=10,integer=true,adjust=false,round=false,sweep=false,delay=-1}={}){
 const fee=.00015,ask=(1+slip/10000)*(1+fee),bid=(1-slip/10000)*(1-fee);
 const qty=[0,0],due=new Map(),orders=[];
 let cash=amount,receivable=0,paid=0,prev,peak=amount,dd=0,nav=amount,residual=0,maxUse=0,highDate,tradeDays=0;
 const schedule=new Map();
 for(const [n,{i}] of days.entries()){
   if(prev!==w[i]){
     const side=w[i]>(prev??0)?'buy':'sell';
     // A newer instruction replaces any unfilled target for the same session.
     schedule.set(n+1+(mode==='late'||mode===side+'Late'||delay===n?1:0),{x:w[i],side});
   }
   prev=w[i];
 }
 const units=x=>integer?Math.floor(x+1e-10):x;
 for(const [n,{d,q}] of days.entries()){
   if(!adjust){
     const entitlement=q.reduce((s,r,k)=>s+qty[k]*r.div,0);
     receivable+=entitlement;
     due.set(n+wait,entitlement);
     const deposit=due.get(n)||0;
     paid+=deposit;cash+=deposit;receivable-=deposit;
   }
   const quote=field=>q.map(r=>r[field]*(adjust?r.adj/r.close:1));
   const total=p=>cash+qty[0]*p[0]+qty[1]*p[1]+receivable;
   const turnover=[0,0];
   function trade(p,target){
     const available=total(p)-receivable;
     const desired=[target,1-target].map((x,k)=>units(available*x/p[k]));
     if(integer&&round&&target>0&&target<1)desired[0]=Math.round(available*target/p[0]);
     if(round)desired[1]=units(Math.max(0,available-desired[0]*p[0])/p[1]);
     for(const k of [0,1]){
       const sell=Math.max(0,qty[k]-desired[k]);
       cash+=sell*p[k]*bid;qty[k]-=sell;turnover[k]+=sell;
     }
     for(const k of [0,1]){
       const buy=Math.min(Math.max(0,desired[k]-qty[k]),units(Math.max(0,cash)/(p[k]*ask)));
       cash-=buy*p[k]*ask;qty[k]+=buy;turnover[k]+=buy;
     }
     assert.ok(cash>=-1e-5&&qty.every(x=>x>=0&&(!integer||Number.isInteger(x))));
   }
   const op=quote('open'),cl=quote('close');
   if(schedule.has(n)){
     const {x:target,side}=schedule.get(n);
     const split=mode==='split'||mode===side+'Split';
     if(split)trade(op,(target+qty[0]*op[0]/(total(op)-receivable))/2);
     trade(mode==='close'||split||mode===side+'Close'?cl:op,target);
     orders.push({n,d,target});
   }else if(sweep&&due.get(n)>0&&orders.length)trade(op,orders.at(-1).target);
   nav=total(cl);peak=Math.max(peak,nav);dd=Math.min(dd,nav/peak-1);
   if(n)residual+=cash/nav;
   if(turnover.some(x=>x>0))tradeDays++;
   turnover.forEach((v,k)=>{if(v/q[k].volume>maxUse){maxUse=v/q[k].volume;highDate=d;}});
 }
 return {ret:pct(nav/amount-1),dd:pct(dd),idle:pct(residual/(days.length-1)),paid:Math.round(paid),
  pending:Math.round(receivable),use:pct(maxUse),highDate,tradeDays,orders};
}
function show(label,opts){
 const {orders,...result}=replay(opts);
 console.log(label,...Object.values(result));
}
console.log('scenario total DD avgIdle dividendsPaid receivable maxDailyVolumeShare date fills');
const check=replay({adjust:true,integer:false});
assert.equal(check.ret,241.22);
assert.equal(check.orders.length,34);
show('adjusted',{adjust:true,integer:false});
show('fractional',{integer:false});
for(const amount of [1e6,5e6,1e7,5e7,1e8]){
 for(const [label,opts] of Object.entries({hold:{w:hold},F:{w:F},J:{},nearest:{round:true},sweep:{sweep:true}}))
   show(label+amount,{amount,...opts});
}
for(const mode of ['open','split','close','late'])for(const slip of [2,10,25,50])show(mode+slip,{mode,slip});
for(const wait of [0,5,10,20])show('cash'+wait,{wait});
const reference=replay();
const delayed=reference.orders.map(({n,d,target})=>({d,target,impact:+(replay({delay:n-1}).ret-reference.ret).toFixed(2)})).sort((x,y)=>x.impact-y.impact);
console.log('delay',delayed.length,delayed.filter(x=>x.impact<0).length,delayed.slice(0,3),delayed.slice(-3));
for(const wait of [0,5,10,20])show('sweep'+wait,{sweep:true,wait});
for(const mode of ['sellLate','buyLate','sellClose','buyClose','buySplit'])show(mode,{mode});
const events=[];
for(let i=0;i<J.length;i++)if(J[i]!==F[i]){
 const first=i;
 while(i+1<J.length&&J[i+1]!==F[i+1])i++;
 events.push([first,i]);
}
assert.equal(events.length,14);
function path(w,cost=1){
 const v=simulate(w,cost),rel=v.map((x,i)=>x/prices[i]);
 const lengths=daily.map(([i,j])=>run(rel,i,j));
 return [...stats(v),Math.max(...lengths),lengths.filter(x=>x>=1000).length,
   pct(Math.min(...daily.map(([i,j])=>rel[j]/rel[i]-1)))];
}
console.log('excluded end CAGR MDD longest n1000 worst10');
console.log('all F',...path(F));
console.log('all J',...path(J));
for(const [i,j] of events){
 const weights=J.map((x,n)=>n>=i&&n<=j?F[n]:x);
 console.log(dates[i],dates[j],...path(weights));
}
for(const mode of ['buy','sell']){
 const w=J.map((x,i)=>i&&(mode==='buy'?x>J[i-1]:x<J[i-1])?J[i-1]:x);
 console.log('index delay',mode,...path(w));
}
function timing(weights,mode){
 const p=new Portfolio(),target=x=>({'^KS11':x,KRW_CASH:1-x});
 return dates.map((_,i)=>{
   if(i&&weights[i-1]!==weights[i-2]){
     const x=weights[i-1],side=x>(weights[i-2]??0)?'buy':'sell';
     const split=mode===side+'Split';
     if(split)p.rebalance(opens[i],target((p.weights(opens[i])['^KS11']+x)/2));
     p.rebalance(split||mode===side+'Close'?closes[i]:opens[i],target(x));
   }
   return p.value(closes[i]);
 });
}
assert.deepEqual(timing(J,'open'),simulate(J));
const segments=[0,...['2010','2020','2026'].map(y=>dates.findIndex(d=>d>=y)-1),dates.length-1];
for(const mode of ['open','buyClose','sellClose','buySplit','sellSplit']){
 const v=timing(J,mode);
 console.log('index',mode,...stats(v),...segments.slice(1).map((e,i)=>stats(v,segments[i],e)[0]));
}
// Derive the original signals from past prices even if F already exceeds the floor.
function exposure(rule){
 let armed=true,until=0,last=-Infinity,floor=0;
 return F.map((x,i)=>{
   if(short[i]>-.05)armed=true;
   if(i>=until&&armed&&short[i]<=-.1&&signals[i].dd>=.35){
     floor=rule(i,i-last);last=i;until=i+5;armed=false;
   }
   return i<until?Math.max(x,floor):x;
 });
}
assert.deepEqual(exposure(()=>.5),J);
const candidates={J,depth:exposure(i=>signals[i].dd>=.4?.75:.25)};
for(const lookback of [20,40,60,120]){
 for(const high of [.5,.75]){
  candidates['repeat'+lookback+'_'+high]=exposure((i,e)=>e<=lookback?high:.25);
 }
}
for(const [key,w] of Object.entries(candidates)){
 const excluded=w.map((x,i)=>dates[i].startsWith('2008')?J[i]:x);
 const omit=w.map((x,i)=>dates[i]>='2008-11-20'&&dates[i]<='2008-11-26'?F[i]:x);
 const v=simulate(w);
 console.log('trial',key,...path(w),...stats(simulate(excluded)),...path(omit).slice(0,3),replay({w}).ret,stats(v,0,segments.at(-2))[0]);
}
assert.equal(reference.ret,236.62);
assert.equal(reference.tradeDays,34);
assert.equal(reference.dd,-12.99);
assert.equal(path(J)[2],1739);
assert.ok(days.every(({i},n)=>!n||i===days[n-1].i+1||J.slice(days[n-1].i,i).every(x=>x===J[i])));
