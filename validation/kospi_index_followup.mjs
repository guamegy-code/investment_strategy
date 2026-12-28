import assert from 'node:assert/strict';
import {dates,prices,rows,stats,simulate,emaGaps,indicators,pct,windows,b} from './kospi_relative.mjs';
const J=rows.map(r=>r.market.KOSPI.k04),fast=emaGaps(20),mid=emaGaps(55),slow=emaGaps(200);
const n=dates.length;
const daily=[];
for(let i=0,j=0;i<n;i++){
 const d=(+dates[i].slice(0,4)+10)+dates[i].slice(4);
 while(j<n&&dates[j]<d)j++;
 if(j===n)break;
 daily.push([i,j]);
}
assert.equal(daily.length,4695);
const idx=d=>dates.findIndex(x=>x>=d);
const last=idx('2026')-1,old=idx('2010')-1;
const data=prices.map((p,i)=>{
 const span=k=>prices.slice(Math.max(0,i-k+1),i+1);
 const low=span(60),bottom=Math.min(...low);
 const age=low.length-1-low.lastIndexOf(bottom);
 const high=k=>Math.max(...span(k+1).slice(0,-1));
 return {...indicators[i],age,up:p/bottom-1,change:p/prices[i-5]-1,
  break5:p>high(5),break10:p>high(10),break20:p>high(20),
  quiet:indicators[i].vol<indicators[i-10]?.vol,
  shock:1-bottom/Math.max(...span(120)),slope:p/(1+mid[i])>prices[i-10]/(1+mid[i-10])};
});
function metrics(w,cost=1){
 const v=simulate(w,cost),rel=v.map((x,i)=>x/prices[i]);
 const runs=daily.map(([i,j])=>{
   let high=0,cur=0;
   for(let k=i+1;k<=j;k++){
     cur=rel[k]<rel[i]?cur+1:0;
     high=Math.max(high,cur);
   }
   return high;
 });
 const worst=Math.max(...runs),date=dates[runs.indexOf(worst)];
 const win=windows.slice(0,2).map(p=>pct(p.filter(([s,e])=>rel[e]>rel[s]).length/p.length));
 const changes=w.slice(1,-1).filter((x,i)=>w[i]!==x).length;
 return [...stats(v),...stats(v,b),worst,runs.filter(x=>x>=1000).length,
  runs[idx('2008-10-24')],runs[idx('2011-10-05')],runs.sort((a,b)=>a-b)[4225],
  pct(Math.min(...daily.map(([s,e])=>rel[e]/rel[s]-1))),...win,changes,date,stats(v,0,last)[0]];
}
const show=(name,w,cost)=>console.log(name,...metrics(w,cost));
console.log('model CAGR MDD CAGR20 MDD20 worst count1000 run08 run11 p90 min10 win3 win5 changes worstStart pre26');
show('K04',J);
function reclaim(kind,horizon,floor=.5,dd=.15,wait=5){
 let until=-1,armed=true;
 return J.map((x,i)=>{
   const t=data[i];
   if(!t.age){armed=true;until=-1;}
   if(armed&&t.shock>=dd&&t.age>=wait&&t.age<=30&&t[kind]&&fast[i]>0){
     until=i+horizon;armed=false;
   }
   if(fast[i]<-.03)until=-1;
   return i<until?Math.max(floor,x):x;
 });
}
function confirm(side,days,scope,w=J,cap=.015){
 let age=0,prior=w[0];
 return w.map((x,i)=>{
   if(i&&x!==w[i-1]){age=0;prior=w[i-1];}
   const ok={all:true,calm:data[i].vol<cap,below:slow[i]<0,above:slow[i]>0}[scope];
   return age++<days&&ok&&((side==='sell'&&x<prior)||(side==='buy'&&x>prior))?(prior+x)/2:x;
 });
}
if(process.argv.includes('--scan')){
 for(const kind of ['break5','break10','break20','quiet','slope'])for(const h of [5,10,20,40])for(const wait of [3,10])
 show([kind,h,wait].join('/'),reclaim(kind,h,.5,.15,wait));
 for(const side of ['sell','buy'])for(const h of [1,2,3,5])for(const scope of ['all','calm','below','above'])
 show([side,h,scope].join('/'),confirm(side,h,scope));
}
function counter(kind,k,h,threshold,cap=.015,floor=.5){
 let until=-1;
 return J.map((x,i)=>{
   const t=data[i],r=prices[i]/prices[i-k]-1;
   const dip=kind==='vol'?r<=-threshold*t.vol*Math.sqrt(k):r<=-threshold;
   if(i>=until&&dip&&t.vol<cap&&x<1)until=i+h;
   if(t.vol>=.02)until=-1;
   return i<until?Math.max(floor,x):x;
 });
}
if(process.argv.includes('--counter')){
 for(const kind of ['vol','fixed'])for(const k of [1,3,5,10])for(const h of [3,5,10,20])for(const threshold of kind==='vol'?[1,1.5,2]:[.02,.03,.04])
 show([kind,k,h,threshold].join('/'),counter(kind,k,h,threshold));
}
// Rebuild from the K02 stream. Keep the crisis floor and the recovery overlay fixed.
function model({skip='',entry=.04,calm=.015,exit=.0175,veto=.06,hold=20,lengths=[20,30,40],regime=.1}={}){
 function leg(days){
  let armed=true,end=0,next=0;
  return rows.map(({market},i)=>{
   const t=data[i];
   if(mid[i]>-entry/2)armed=true;
   if(i>=next&&armed&&mid[i]<=-entry&&t.vol<calm){
     next=i+days;armed=false;
     if(t.change> -veto)end=next;
   }
   if(t.vol>=exit)end=0;
   return i<end?1:market.KOSPI.k02;
  });
 }
 function recover(weights){
  let until=0;
  return weights.map((x,i)=>{
    if(x>=.5&&weights[i-1]<.5&&data[i].vol>=.025)until=i+20;
    if(mid[i]<-.03||!x)until=0;
    return i<until?1:x;
  });
 }
 const a=recover(leg(hold)),legs=lengths.map(leg);
 const d=recover(J.map((_,i)=>legs.reduce((sum,z)=>sum+z[i],0)/legs.length));
 let armed=true,until=0;
 return a.map((x,i)=>{
   if(fast[i]>-.05)armed=true;
   if(i>=until&&armed&&fast[i]<=-.1&&data[i].dd>=.35){if(dates[i]!==skip)until=i+5;armed=false;}
   const base=prices[i]/prices[i-504]-1<regime?d[i]:x;
   return i<until?Math.max(.5,base):base;
 });
}
assert.deepEqual(model(),J);
if(process.argv.includes('--period')){
 for(const h of [10,15,20,25,30,35,40,50,60,80])for(const width of [0,5,10])if(h>width)
 show('hold/'+h+'/'+width,model({lengths:[h-width,h,h+width]}));
 for(const [key,vs] of Object.entries({entry:[.03,.035,.045,.05],veto:[.04,.05,.07,.08],calm:[.01,.012,.014,.016],exit:[.015,.016,.018,.019,.02,.025],hold:[10,15,25,30,40]}))
 for(const v of vs)show(key+'/'+v,model({[key]:v}));
}
const variants={single30:[30],single40:[40],dual:[30,40],triple:[30,35,40]};
for(const [name,lengths] of Object.entries(variants)){
 const w=model({lengths});
 show(name,w);
 show(name+'-staged',confirm('buy',2,'calm',w));
}
function ladder(w,days=2,cap=.015){
 let until=0,half=0;
 return w.map((x,i)=>{
   if(x!==w[i-1]){
     until=0;
     if(x>w[i-1]&&data[i].vol<cap){until=i+days;half=(x+w[i-1])/2;}
   }
   if(data[i].vol>=cap)until=0;
   return i<until?half:x;
 });
}
const A=model({lengths:[30]}),B=ladder(A),dual=ladder(model({lengths:[30,40]}));
for(const [id,w] of Object.entries({J,A,B,dual})){
 show(id,w);show(id+'2cost',w,2);
 show(id+'delay',[0,...w.slice(0,-1)]);
 const omitted=model({skip:'2008-11-20',lengths:id==='J'?[20,30,40]:id==='dual'?[30,40]:[30]});
 show(id+'omit08',id==='B'||id==='dual'?ladder(omitted):omitted);
 const v=simulate(w);
 console.log('periods',id,...[0,old,b,last].map((s,i)=>stats(v,s,[old,b,last,n-1][i])));
}
if(process.argv.includes('--stress')){
 for(const period of [26,28,30,32,34])for(const days of [1,2,3])for(const cap of [.0125,.015,.0175])
  show('grid/'+[period,days,cap].join('/'),ladder(model({lengths:[period]}),days,cap));
}
// Re-select each January using five completed calendar years only.
// This tests parameter selection, not a holdout for the strategy idea.
const candidates=[20,25,30,35,40].map(h=>{
 const w=ladder(model({lengths:[h]}));
 return {h,w,v:simulate(w)};
});
let pick,year;
const adaptive=dates.map((d,i)=>{
 const y=+d.slice(0,4);
 if(y<2004)return J[i];
 if(year!==y){
   const past=idx(String(y-5))-1;
   const score=c=>c.v[i-1]/c.v[past];
   pick=candidates.reduce((x,z)=>score(z)>score(x)?z:x);
   console.log('pick',y,pick.h);
   year=y;
 }
 return pick.w[i];
});
const ensemble=J.map((_,i)=>candidates.reduce((s,c)=>s+c.w[i],0)/candidates.length);
const from=idx('2004')-1;
for(const [name,w] of Object.entries({J,B,ensemble,adaptive})){
 const v=simulate(w),r=v.map((x,i)=>x/prices[i]);
 const sub=daily.filter(([s])=>s>from);
 const worst=Math.min(...sub.map(([s,e])=>r[e]/r[s]-1));
 console.log('since2004',name,...stats(v,from),...stats(v,from,last),pct(worst));
 if(name==='ensemble'||name==='adaptive')show(name,w);
}
for(const [id,w] of Object.entries({J,B})){
 const v=simulate(w);
 const yearResults=[];
 for(let year=1998;year<=2026;year++){
   const s=idx(String(year))-1,e=year===2026?n-1:idx(String(year+1))-1;
   yearResults.push(pct(v[e]/v[s]-1));
 }
 console.log('annual',id,...yearResults);
}
for(const [name,w] of Object.entries({J,B})){
 const v=simulate(w),s=idx('2011-10-05');
 for(const yr of [2011,2012,2013,2014,2015,2016,2017]){
   const e=idx(String(yr+1))-1;
   console.log('path',name,yr,pct(v[e]/v[s]-1),pct(prices[e]/prices[s]-1));
 }
}
for(const y of [2008,2011,2012,2022,2024,2025]){
 show('neutral'+y,B.map((x,i)=>dates[i].startsWith(String(y))?J[i]:x));
}
// A brief recrossing can split one prolonged weak period into two shorter runs.
for(const [name,w] of Object.entries({J,A,B,dual,ensemble,adaptive})){
 const v=simulate(w),r=v.map((x,i)=>x/prices[i]);
 const counts=daily.map(([s,e])=>{
   let below=0,final=0,negative=0;
   for(let i=s+1;i<=e;i++)if(r[i]<r[s]){
     below++;final=i-s;negative+=1-r[i]/r[s];
   }
   return {below:pct(below/(e-s)),final,negative:pct(negative/(e-s))};
 });
 const percentile=(field,p)=>counts.map(x=>x[field]).sort((x,y)=>x-y)[Math.floor(p*counts.length)];
 console.log('burden',name,percentile('below',.5),percentile('below',.9),percentile('below',.99999),percentile('negative',.9),
   ...['2008-10-24','2011-10-05','2010-01-04'].flatMap(d=>Object.values(counts[idx(d)])));
}
