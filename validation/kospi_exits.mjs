import assert from 'node:assert/strict';
import {F,J,signals,short,daily,run} from './kospi_k04.mjs';
import {dates,prices,opens,closes,Portfolio,simulate,stats,pct,ret,b} from './kospi_relative.mjs';
import {product} from './kospi_product.mjs';
const index='^KS11',start08=dates.indexOf('2008-10-16'),start11=dates.indexOf('2011-10-05');
const pre26=dates.findIndex(d=>d>='2026')-1;
const reference=simulate(F);
// No same-close execution. For split orders rebalance halfway at next open,
// then to target at that day's close. The two stages share a single account.
function execute(w,mode){
 const p=new Portfolio();
 const target=x=>({[index]:x,KRW_CASH:1-x});
 return dates.map((_,i)=>{
   if(i&&w[i-1]!==w[i-2]){
     const x=w[i-1];
     if(mode==='split')p.rebalance(opens[i],target((p.weights(opens[i])[index]+x)/2));
     p.rebalance(mode==='open'?opens[i]:closes[i],target(x));
   }
   return p.value(closes[i]);
 });
}
assert.deepEqual(execute(J,'open'),simulate(J));
function variant({floor=.5,take=Infinity,stop=Infinity,rule='fixed',limit=.04}={}){
 let armed=true,until=0,entry,allocation;
 return F.map((x,i)=>{
   if(short[i]>-.05)armed=true;
   const t=signals[i];
   if(armed&&i>=until&&short[i]<=-.1&&t.dd>=.35){
     until=i+5;armed=false;entry=i;
     allocation=rule==='risk'?(t.vol>=limit?.25:.5):rule==='depth'?(t.dd>=limit?.75:.25):floor;
   }
   if(i>=until)return x;
   if(i>entry){
     const move=prices[i]/prices[entry]-1;
     if(move>=take||move<=-stop){until=i;return x;}
     if(rule==='confirm')allocation=move>=limit?.75:.25;
     if(rule==='reduce')allocation=move<=-limit?.25:.5;
   }
   return Math.max(x,allocation);
 });
}
assert.deepEqual(variant(),J);
function metrics(name,w,mode='open'){
 const v=mode==='late'?simulate([0,...w.slice(0,-1)]):execute(w,mode);
 const relative=v.map((x,i)=>x/prices[i]);
 const runs=daily.map(([i,j])=>run(relative,i,j));
 const j=daily.find(([s])=>s===start11)[1];
 console.log(name,...stats(v),...stats(v,b),stats(v,0,pre26)[0],pct(ret(v,pre26,v.length-1)),
   pct(ret(v,start08,start08+6)),run(relative,start11,j),Math.max(...runs),runs.filter(x=>x>=1000).length,
   pct(Math.min(...daily.map(([s,e])=>ret(relative,s,e)))),w.slice(1,-1).filter((x,i)=>x!==w[i]).length);
}
console.log('name cagr dd cagr20 dd20 cagrPre26 ytd26 oct08 run11 worst n1000 min10 trades');
for(const mode of ['open','close','split','late'])metrics('J-'+mode,J,mode);
for(const floor of [.25,.375,.625,.75])metrics('floor'+floor,variant({floor}));
for(const n of [.02,.03,.04,.05,.06,.08,.1]){
 metrics('take'+n,variant({take:n}));
 metrics('stop'+n,variant({stop:n}));
 metrics('reduce'+n,variant({rule:'reduce',limit:n}));
 metrics('confirm'+n,variant({rule:'confirm',limit:n}));
 metrics('risk'+n,variant({rule:'risk',limit:n}));
}
for(const n of [.375,.4,.425,.45,.475,.5])metrics('depth'+n,variant({rule:'depth',limit:n}));
// Scale the trigger and the exposure steps to realised daily volatility.
function scaled(w,mult,days){
 let stop=0,until=0,entry=0,unit=0;
 return w.map((x,i)=>{
   const t=signals[i];
   if(i>=until&&t.dd>=.2&&t.vol<.035&&t.r5>0&&t.r1<-mult*t.vol){
     entry=prices[i];unit=t.vol;stop=t.low;until=i+days;
   }
   if(prices[i]<stop||t.vol>=.035)until=0;
   return i<until?Math.max(x,.25+.25*[1,2,3].filter(n=>prices[i]>=entry*(1+n*unit)).length):x;
 });
}
for(const n of [1,1.25,1.5,1.75,2])for(const d of [5,10,20])metrics('scale/'+n+'/'+d,scaled(J,n,d));
const depth=variant({rule:'depth',limit:.4}),models={J,depth};
for(const [id,w] of Object.entries(models)){
 const v=simulate(w,2);
 console.log('double',id,...stats(v));
 const years=[...new Set(dates.filter((d,i)=>depth[i]!==J[i]).map(d=>d.slice(0,4)))];
 if(id==='depth')for(const year of years){
   const without=w.map((x,i)=>dates[i].startsWith(year)?J[i]:x);
   console.log('omit',year,...stats(simulate(without)));
 }
 for(const mode of ['close','split','late'])metrics(id+'-'+mode,w,mode);
}
product('ETF',true,models);
product('proxy',false,models);
