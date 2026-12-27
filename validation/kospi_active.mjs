import {simulate,dates,prices,rows,windows,stats,pct,ret,a,b,indicators,emaGaps} from './kospi_relative.mjs';
const base=rows.map(r=>r.market.KOSPI.k02);
const gaps=emaGaps(55),fast=emaGaps(20);
const loss=prices.map((p,i)=>1-p/prices[i-5]);
// Long-only adjustment to K02. A blocked signal consumes this dip as well.
function active({adaptive,hold=20,cool=0,limit=.06,enter=.04,calm=.015,cap=.0175,mode='fast',floor=1}={}){
  let next=0,end=0,armed=true,target=0;
  return base.map((x,i)=>{
    const {vol}=indicators[i];
    if(gaps[i]>-enter/2)armed=true;
    if(i>=next&&armed&&gaps[i]<=-enter&&vol<calm){
      armed=false;
      end=i+(adaptive?adaptive(vol):hold);
      next=mode==='legacy'?0:end+cool;
      target=loss[i]>=limit?0:floor;
      if(mode==='staged')target=.5;
      if(mode==='soft')target=loss[i]>=.07?0:loss[i]>=.05?.5:1;
    }
    if(vol>=cap)end=0;
    if(i>=end)return x;
    if(mode==='staged'&&fast[i]>=-.02)target=1;
    if(mode==='dynamic')return Math.max(x,vol>=.0125?.5:target);
    return Math.max(x,target);
  });
}
function report(label,w,cost=1){
  const v=simulate(w,cost),rel=v.map((x,i)=>x/prices[i]);
  const win=windows.map(pairs=>pct(pairs.filter(([s,e])=>rel[e]>rel[s]).length/pairs.length));
  const behind=pct(rel.slice(a+1,b+1).filter(x=>x<rel[a]).length/(b-a));
  const worst=Math.min(...windows[2].map(([s,e])=>ret(rel,s,e)));
  const trades=w.slice(1,-1).filter((x,i)=>x!==w[i]).length;
  console.log(label,...stats(v),pct(ret(v,a,b)),behind,...win,pct(worst),...stats(v,b),...stats(v,0,a-1),trades);
}
if(import.meta.main){
console.log('model CAGR DD 2010-19 behind win3 win5 win10 worstRel10 CAGR20 DD20 CAGRpre DDpre trades');
report('K02',base);
report('B',active({mode:'legacy',hold:40,limit:1,floor:.75}));
report('C',active({mode:'legacy',hold:40,limit:1}));
for(const mode of ['staged','dynamic','soft'])report(mode,active({mode,limit:1}));
for(const hold of [5,10,15,20,25,30,40])report('fast'+hold,active({hold}));
report('cool20',active({cool:20}));
for(const [id,w] of Object.entries({K02:base,fast:active(),cool20:active({cool:20})})){
  report(id+'-cost2',w,2);
  report(id+'-delay', [0,...w.slice(0,-1)]);
}
}
function mix(legs){
  return base.map((_,i)=>legs.reduce((sum,w)=>sum+w[i],0)/legs.length);
}
const blend=mix([active(),active({hold:30}),active({hold:40})]);
export {base,active,blend,mix};
import {readFileSync} from 'node:fs';
if(import.meta.main){
report('blend',blend);
report('blend2',blend,2);
report('blendDelay',[0,...blend.slice(0,-1)]);
function duration(name,w){
  const rel=simulate(w).map((x,i)=>x/prices[i]);
  const result=windows[2].map(([s,e])=>{
    let count=0,run=0,longest=0;
    for(let i=s+1;i<=e;i++){
      if(rel[i]<rel[s]){count++;longest=Math.max(longest,++run);}
      else run=0;
    }
    return {s:dates[s],behind:pct(count/(e-s)),longest};
  });
  const median=k=>{const arr=result.map(r=>r[k]).sort((x,y)=>x-y),m=arr.length>>1;return (arr[m]+arr[(arr.length-1)>>1])/2;};
  console.log('duration',name,median('behind'),median('longest'),result.find(r=>r.s===dates[a]),
    result.reduce((x,y)=>x.longest>y.longest?x:y));
}
for(const [id,w] of Object.entries({base,fast:active(),blend,long:active({hold:30})}))duration(id,w);
const diversified=mix([.035,.04,.045].flatMap(enter=>[.055,.06,.065].flatMap(limit=>
  [20,30,40].map(hold=>active({hold,enter,limit})))));
report('diversified',diversified);
duration('diversified',diversified);
if(process.argv.includes('--grid')){
  for(const enter of [.035,.04,.045])for(const limit of [.055,.06,.065])
    for(const calm of [.014,.015,.016])for(const cap of [.017,.0175,.018]){
      const legs=[20,30,40].map(hold=>active({hold,enter,limit,calm,cap}));
      const key=[enter,limit,calm,cap].join('/');
      report('fast/'+key,legs[0]);
      report('blend/'+key,mix(legs));
    }
}

const qqq=readFileSync('data/QQQ.csv','utf8').trim().split(/\r?\n/).slice(1).map(line=>{
  const [date,price]=line.split(',');
  return {date,p:+price};
});
const kospi=dates.map((date,i)=>({date,p:prices[i]}));
for(const from of ['2010','2020','2025','2026']){
  const to=from==='2010'?'2019-12-31':qqq.at(-1).date;
  const vols=[kospi,qqq].map(series=>{
    const s=series.filter(r=>r.date>=from&&r.date<=to);
    const returns=s.slice(1).map(({p},i)=>p/s[i].p-1);
    const mean=returns.reduce((x,y)=>x+y,0)/returns.length;
    return pct(Math.sqrt(252*returns.reduce((x,y)=>x+(y-mean)**2,0)/(returns.length-1)));
  });
  console.log('vol KOSPI QQQ',from,to,...vols);
}
// Faster re-entry in volatile markets only after a short recovery.
function recovery(w,threshold,days,floor){
  let until=0;
  return w.map((x,i)=>{
    if(indicators[i].vol>=threshold && fast[i]>0 && loss[i]<0 && fast[i-1]<=0)until=i+days;
    if(fast[i]<-.02)until=0;
    return i<until?Math.max(floor,x):x;
  });
}
const y26=dates.findIndex(d=>d>='2026')-1;
for(const [key,w] of Object.entries({K02:base,fast:active(),blend})){
 const v=simulate(w);
 console.log('YTD',key,pct(ret(v,y26,v.length-1)),stats(v,y26)[1],w.slice(y26).filter((x,i)=>x!==base[y26+i]).length);
}
for(const threshold of [.015,.02,.025])for(const days of [5,10,20]){
  const w=recovery(active(),threshold,days,.5);
  report(['recover',threshold,days].join('/'),w);
}
}
