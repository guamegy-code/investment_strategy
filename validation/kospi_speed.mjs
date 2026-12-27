import assert from 'node:assert/strict';
import {simulate,dates,prices,windows,stats,pct,ret,a,b,indicators,emaGaps} from './kospi_relative.mjs';
import {base,active,blend,mix} from './kospi_active.mjs';
const A=active(),f=emaGaps(20),m=emaGaps(55),s=emaGaps(200);
const start=dates.indexOf('2011-10-05'),last=dates.findIndex(d=>d>='2026')-1;
const v=simulate(A);
if(process.argv.includes('--trace'))for(let i=1;i<dates.length;i++){
 if((i>=last||i>=start&&dates[i]<'2012-05')&&(i===start||A[i]!==A[i-1]||dates[i].slice(0,7)!==dates[i-1].slice(0,7)))
 console.log(dates[i],Math.round(prices[i]),pct(indicators[i].vol),pct(f[i]),pct(m[i]),pct(A[i]),pct(ret(v,i>=last?last:start,i)));
}
const end=prices.length-1;
const features=prices.map((p,i)=>({
 vol:indicators[i].vol,dd:indicators[i].dd,
 up:p/Math.min(...prices.slice(Math.max(0,i-9),i+1))-1,
 heat:f[i]>.05&&m[i]>.1&&s[i]>.2
}));
function overlay(w,{hot=0,step=0,vol=.025,days=10,dd=.15,cut=.05}={}){
 let peak=0,until=0,weight=0,armed=true;
 return w.map((x,i)=>{
   const t=features[i],p=prices[i];
   if(hot&&t.heat)peak=Math.max(peak,p);
   if(peak){
     peak=Math.max(peak,p);
     const drop=1-p/peak;
     if(drop>=2*cut)peak=0;
     else if(hot===1)x=Math.min(x,drop>=cut?.8:.6);
     else if(hot===2)x=Math.min(x,drop>=cut?.25:.5);
     else if(hot===3&&drop>=cut)x=Math.min(x,.25);
   }
   if(step){
     if(t.up===0){armed=true;weight=0;until=0;}
     if(armed&&t.dd>=dd&&t.vol>=vol&&t.up>=step){
       until=i+days;armed=false;
     }
     if(i<until){
       weight=Math.max(weight,Math.min(4,Math.floor(t.up/step))*.25);
       x=Math.max(x,weight);
     }
   }
   return x;
 });
}
function evaluate(name,w,cost=1){
 const z=simulate(w,cost),rel=z.map((x,i)=>x/prices[i]);
 const pairs=windows[2];
 const behind=pct(rel.slice(a+1,b+1).filter(x=>x<rel[a]).length/(b-a));
 let run=0,longest=0;
 for(let i=start+1;i<=pairs.find(([d])=>d===start)[1];i++){
   run=rel[i]<rel[start]?run+1:0;longest=Math.max(longest,run);
 }
 const trades=w.slice(1,-1).filter((x,i)=>x!==w[i]).length;
 console.log(name,...stats(z),...stats(z,b),pct(ret(z,a,b)),behind,longest,
 pct(pairs.filter(([i,j])=>rel[j]>rel[i]).length/pairs.length),pct(ret(z,last,end)),stats(z,last)[1],trades,...stats(z,0,last));
}
if(import.meta.main){
console.log('name CAGR DD CAGR20 DD20 10-19 behind longest11 win10 YTD DD26 trades CAGRpre26 DDpre26');
evaluate('K02',base);evaluate('A',A);evaluate('B',blend);
for(const threshold of [.008,.01,.012,.014]){
 for(const hold of [30,40])evaluate('adaptive/'+threshold+'/'+hold,active({adaptive:vol=>vol>=threshold?20:hold}));
}
for(const hot of [1,2,3])for(const cut of [.04,.05,.06])evaluate('hot/'+hot+'/'+cut,overlay(A,{hot,cut}));
for(const step of [.01,.015,.02,.025])for(const days of [5,10,20])evaluate('step/'+step+'/'+days,overlay(A,{step,days}));
}
// Retain confirmed recovery exposure until the trend breaks again.
function latch(w,{vol=.02,stop=.03,trigger=.5,days=20}={}){
 let until=0;
 return w.map((x,i)=>{
   if(x>=trigger&&w[i-1]<trigger&&features[i].vol>=vol)until=i+days;
   if(m[i]<-stop||x===0)until=0;
   return i<until?1:x;
 });
}
// After overheating, wait for a drawdown and keep a reduced weight until EMA20 recovers.
function trail(w,{cut=.08,cap=.25,release=.02,threshold=.02}={}){
 let peak=0,defend=false;
 return w.map((x,i)=>{
   if(defend&&f[i]>release){defend=false;peak=0;}
   if(features[i].heat&&features[i].vol>=threshold)peak=Math.max(peak,prices[i]);
   if(peak){
     peak=Math.max(peak,prices[i]);
     if(prices[i]<=peak*(1-cut)&&f[i]<0)defend=true;
   }
   if(x===0){peak=0;defend=false;}
   return defend?Math.min(x,cap):x;
 });
}
const C=latch(A,{vol:.025}),D=latch(blend,{vol:.025});
export {C,D};
if(import.meta.main){
for(const vol of [.015,.02,.025])for(const trigger of [.25,.5,1])
 evaluate('latch/'+vol+'/'+trigger,latch(A,{vol,trigger}));
for(const threshold of [.015,.02,.025,.03])for(const cut of [.06,.08,.1,.12])
 evaluate('trail/'+threshold+'/'+cut,trail(A,{threshold,cut}));
for(const [id,w] of Object.entries({C,D})){
 evaluate(id,w);evaluate(id+'cost2',w,2);evaluate(id+'delay',[0,...w.slice(0,-1)]);
}
const z=simulate(C);
let entry;
for(let i=0;i<=end;i++){
 if(C[i]!==A[i]&&entry==null)entry=i;
 if(entry!=null&&C[i]===A[i]){
  console.log('episode',dates[entry],dates[i],pct(ret(z,entry,Math.min(i+1,end))),pct(ret(v,entry,Math.min(i+1,end))));
  entry=null;
 }
}
for(const vol of [.02,.0225,.025,.0275,.03])for(const days of [10,15,20,25,30])
 for(const stop of [.02,.03,.04])evaluate('grid/'+[vol,days,stop].join('/'),latch(A,{vol,days,stop}));
for(let year=2011;year<=2019;year++){
 const i=dates.findIndex(d=>d>=String(year+1))-1;
 console.log('path',year,pct(ret(prices,start,i)),pct(ret(z,start,i)),pct(ret(simulate(D),start,i)));
}
// Range filter: absolute displacement / total distance travelled over n sessions.
function range(w,n,threshold,limit){
 let distance=0;
 return w.map((x,i)=>{
   if(i)distance+=Math.abs(prices[i]-prices[i-1]);
   if(i<n)return x;
   if(i>n)distance-=Math.abs(prices[i-n]-prices[i-n-1]);
   const efficiency=Math.abs(prices[i]-prices[i-n])/distance;
   return efficiency<threshold&&features[i].vol<limit?Math.max(x,.5):x;
 });
}
for(const n of [20,60,120])for(const threshold of [.05,.1,.15])for(const limit of [.01,.015])
 evaluate('range/'+[n,threshold,limit].join('/'),range(C,n,threshold,limit));
// Re-enter only after the short-term volatility spike has subsided.
function easing(w,threshold,ratio,days){
 let until=0;
 return w.map((x,i)=>{
  const t=features[i];
  if(i>=20&&features[i-20].vol>=threshold&&t.vol<features[i-20].vol*ratio&&f[i]>0&&s[i]<0)until=i+days;
  if(m[i]<-.04)until=0;
  return i<until?1:x;
 });
}
for(const threshold of [.015,.02,.025,.03])for(const ratio of [.5,.65,.8])for(const days of [10,20,40])
 evaluate('ease/'+[threshold,ratio,days].join('/'),easing(C,threshold,ratio,days));

for(const [name,w] of Object.entries({K02:base,A,B:blend,C,D})){
 assert.ok(w.every(x=>x>=0&&x<=1));
 const values=simulate(w),rel=values.map((x,i)=>x/prices[i]);
 const longest=windows[2].map(([s,e])=>{
   let max=0,run=0;
   for(let i=s+1;i<=e;i++){
     run=rel[i]<rel[s]?run+1:0;
     max=Math.max(max,run);
   }
   return max;
 }).sort((x,y)=>x-y);
 const mid=longest.length/2;
 console.log('rolling',name,(longest[mid-1]+longest[mid])/2,longest.at(-1),
   ...windows.map(pairs=>pct(pairs.filter(([s,e])=>rel[e]>rel[s]).length/pairs.length)));
}
assert.equal(stats(v)[0],14.89);
assert.equal(stats(simulate(blend))[0],14.94);
console.log('index YTD',pct(ret(prices,last,end)),stats(prices,last)[1]);
}
