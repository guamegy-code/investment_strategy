import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {C,D} from './kospi_speed.mjs';
import {base,mix} from './kospi_active.mjs';
import {rows,Portfolio,opens,closes,simulate,dates,prices,windows,stats,pct,ret,a,b,indicators,emaGaps} from './kospi_relative.mjs';
const s=dates.indexOf('2011-10-05'),f=emaGaps(20),m=emaGaps(55);
const low=prices.map((p,i)=>Math.min(...prices.slice(Math.max(0,i-19),i+1)));
const ref=simulate(C).map((x,i)=>x/prices[i]);
const hybrid=mix([C,D]);
function test(name,w,cost=1){
 const v=simulate(w,cost),rel=v.map((x,i)=>x/prices[i]);
 const runs=windows[2].map(([start,end])=>{
   let longest=0,run=0;
   for(let i=start+1;i<=end;i++){
     run=rel[i]<rel[start]?run+1:0;
     longest=Math.max(longest,run);
   }
   return {start,longest,win:rel[end]>rel[start]};
 });
 const sorted=runs.map(r=>r.longest).sort((x,y)=>x-y),mid=sorted.length/2;
 console.log(name,...stats(v),...stats(v,b),pct(ret(v,a,b)),runs.find(r=>r.start===s).longest,
 (sorted[mid-1]+sorted[mid])/2,sorted.at(-1),pct(runs.filter(r=>r.win).length/runs.length),
 pct(ret(v,s,dates.findIndex(d=>d>='2012')-1)),w.slice(1,-1).filter((x,i)=>w[i]!==x).length);
}
console.log('name CAGR DD CAGR20 DD20 total10s run11 median worst win10 end11 trades');
for(const [name,w] of Object.entries({K02:base,C,D,hybrid}))test(name,w);
function early(w,threshold,days,mode){
 let until=0,armed=true;
 return w.map((x,i)=>{
   if(prices[i]===low[i]){armed=true;until=0;}
   const confirm=mode==='turn'?prices[i]>prices[i-1]&&prices[i-1]>prices[i-2]:
    mode==='higher'?low[i]>low[i-5]:prices[i]>Math.max(prices[i-1],prices[i-2],prices[i-3]);
   if(armed&&indicators[i].dd>.12&&prices[i]>=low[i]*(1+threshold)&&confirm&&indicators[i].vol<.035){
     until=i+days;armed=false;
   }
   return i<until?Math.max(x,.5):x;
 });
}
function relative(w,n,gap,mode){
 return w.map((x,i)=>{
   if(i<n||indicators[i].vol>=.015||m[i]<-.06)return x;
   const lag=1-ref[i]/ref[i-n];
   if(mode==='gradual')return Math.max(x,.25*Math.min(3,Math.max(0,Math.floor(lag/gap))));
   if(mode==='rebound'&&f[i]<0)return x;
   return lag>=gap?Math.max(x,.5):x;
 });
}
for(const mode of ['turn','higher','break'])for(const t of [.02,.04,.06])for(const days of [5,10,20])
 test([mode,t,days].join('/'),early(C,t,days,mode));
for(const mode of ['floor','gradual','rebound'])for(const n of [126,252,504,756])for(const gap of [.03,.05,.1])
 test([mode,n,gap].join('/'),relative(C,n,gap,mode));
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
const equity=quotes('tmp/kospi.csv','226490.KS'),fund=quotes('tmp/kospi_defensive.csv','488770.KS');
function product(label,actual,models,cost=1){
 const bars=dates.flatMap((d,i)=>{
   const stock=equity.get(d),cash=fund.get(d);
   if(!stock||actual&&!cash)return [];
   return [{i,op:{stock:stock.open,cash:actual?cash.open:opens[i].KRW_CASH},
      cl:{stock:stock.close,cash:actual?cash.close:closes[i].KRW_CASH}}];
 });
 const first=bars[0].i,last=bars.at(-1).i;
 console.log(label,dates[first],dates[last],bars.length,'missing',last-first+1-bars.length,'total CAGR MDD changes');
 for(const [name,w] of Object.entries({hold:base.map(()=>1),...models})){
   const p=new Portfolio(.00015*cost,.0002*cost);
   const v=Array(first).fill(1);
   let prev;
   for(const {i,op,cl} of bars){
     const x=w[i];
     p.update(op,dates[i]);
     if(x!==prev)p.start({stock:x,cash:1-x},1,dates[i]);
     prev=x;
     while(v.length<i)v.push(v.at(-1));
     v.push(p.value(cl));
   }
   if(actual&&name==='K01')assert.ok(Math.abs(v.at(-1)-2.7590029051456932)<1e-5);
   console.log(label,name,pct(v.at(-1)-1),...stats(v,first,last),p.rebalances.filter(e=>e.ExecutionDate).length-1);
 }
}
const models={K02:base,C,D,hybrid};
product('proxy',false,models);
product('actual',true,models);
product('cost2',true,models,2);
console.log('missing',dates.filter(d=>d>='2024-08-06'&&(!equity.has(d)||!fund.has(d))));
product('K01P',true,{K01:indicators.map((_,i)=>rows[i].market.KOSPI.k01)});

function retest(w,{band=.03,near=20,far=60,days=20,stop=.03,weight=.5}={}){
 let until=0,bottom=0,armed=true;
 return w.map((x,i)=>{
   if(i<far)return x;
   const old=Math.min(...prices.slice(i-far,i-near+1));
   if(prices[i]===low[i])armed=true;
   if(armed&&Math.abs(low[i]/old-1)<=band&&indicators[i].dd>=.12&&
      prices[i]>prices[i-1]&&prices[i-1]>prices[i-2]&&prices[i]>=low[i]*1.02&&indicators[i].vol<.035){
     until=i+days;bottom=low[i];armed=false;
   }
   if(prices[i]<bottom*(1-stop))until=0;
   return i<until?Math.max(weight,x):x;
 });
}
for(const band of [.02,.03,.05])for(const near of [20,30,40])for(const days of [10,20,30])
 test('retest/'+[band,near,days].join('/'),retest(C,{band,near,days}));
// Switch to longer dip exposure only during sustained relative weakness.
function switchCD(n,gap){
 let extended=false;
 return C.map((x,i)=>{
   const lag=i<n?0:1-ref[i]/ref[i-n];
   if(lag>=gap)extended=true;
   if(lag<=0)extended=false;
   return extended?D[i]:x;
 });
}
for(const n of [126,252,504,756])for(const gap of [.03,.05,.1])test('switch/'+[n,gap].join('/'),switchCD(n,gap));
const E=switchCD(756,.05);
assert.deepEqual(E.slice(dates.indexOf('2024-08-06')),C.slice(dates.indexOf('2024-08-06')));
test('E2',E,2);test('Edelay',[0,...E.slice(0,-1)]);
for(const n of [630,693,756,819,882])for(const gap of [.03,.04,.05,.06,.07])
 test('stress/'+[n,gap].join('/'),switchCD(n,gap));
product('extended',false,{E});
product('livePair',true,{E});
for(const [id,w] of Object.entries({C,D,E})){
 const v=simulate(w),rel=v.map((x,i)=>x/prices[i]);
 const wins=windows.map(p=>pct(p.filter(([i,j])=>rel[j]>rel[i]).length/p.length));
 console.log('wins',id,...wins,'worst10',pct(Math.min(...windows[2].map(([i,j])=>ret(rel,i,j)))),
 'changes from C',dates.filter((_,i)=>w[i]!==C[i]&&w[i-1]===C[i-1]).join(','));
}
// E alternatives. Only trailing closes and the simulated C path are available.
function regimes(mode,n,gap){
 let useD=false;
 return C.map((x,i)=>{
   if(i<n)return x;
   const growth=prices[i]/prices[i-n]-1;
   const lag=1-ref[i]/ref[i-n];
   if(mode==='index')useD=growth<gap;
   if(mode==='quiet')useD=Math.abs(growth)<gap;
   if(mode==='peak'){
     const peak=Math.max(...ref.slice(i-n,i+1));
     useD=ref[i]/peak<=1-gap;
   }
   if(mode==='direct')useD=lag>=gap;
   if(mode==='vote')useD=[252,504,756].filter(k=>i>=k&&ref[i]/ref[i-k]<=1-gap).length>=2;
   return useD?D[i]:x;
 });
}
for(const mode of ['index','quiet','peak','direct','vote']){
 const horizons=mode==='vote'?[756]:[126,252,504,756];
 for(const n of horizons)for(const gap of [.03,.05,.1,.15,.2])
   test([mode,n,gap].join('/'),regimes(mode,n,gap));
}
const F=regimes('index',504,.10),G=regimes('quiet',756,.15);
for(const [key,w] of Object.entries({E,F,G})){
 test(key,w);test(key+'-cost',w,2);test(key+'-lag',[0,...w.slice(0,-1)]);
 const v=simulate(w),rel=v.map((x,i)=>x/prices[i]);
 console.log('check',key,'episodes',dates.filter((_,i)=>w[i]!==C[i]&&w[i-1]===C[i-1]).length,
   'win',...windows.map(p=>pct(p.filter(([i,j])=>rel[j]>rel[i]).length/p.length)),
   'min10',pct(Math.min(...windows[2].map(([i,j])=>ret(rel,i,j)))),'pre2010',...stats(v,0,a-1));
}
for(const [key,mode,n,gap] of [['F','index',504,.1],['G','quiet',756,.15]])
 for(const dn of [-126,-63,0,63,126])for(const dg of [-.05,-.025,0,.025,.05])
  test([key,n+dn,gap+dg].join('/'),regimes(mode,n+dn,gap+dg));
product('proxyFG',false,{E,F,G});
product('actualFG',true,{E,F,G});
