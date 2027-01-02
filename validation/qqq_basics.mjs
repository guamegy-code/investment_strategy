import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
const hook=registerHooks({load(url,ctx,next){
 const mod=next(url,ctx);
 return url.endsWith('/strategy-runtime.js?probe')?{...mod,source:mod.source+'\nexport {Portfolio};'}:mod;
}});
const {Portfolio}=await import('../data-proxy/src/strategy-runtime.js?probe');
hook.deregister();
const raw=JSON.parse(readFileSync(process.argv[2]||'tmp/qqq-k06-1231.json')).data;
function join(t){
 const old=readFileSync('data/research/extended/'+t+'.csv','utf8').trim().split(/\r?\n/).slice(1).map(line=>{
  const [date,c,,,o]=line.split(',');
  return {date,open:+o,close:+c};
 });
 const current=raw[t].filter(r=>r.date<='2026-12-30');
 const pivot=current[0],prior=old.find(r=>r.date===pivot.date);
 const k=pivot.close/prior.close;
 console.log(t,pivot.date,k);
 return new Map([...old.filter(r=>r.date<pivot.date).map(r=>({...r,open:r.open*k,close:r.close*k})),...current].map(r=>[r.date,r]));
}
const equity=join('QQQ'),cash=join('BIL');
if(process.env.QR03_LONG==='1'){
 const csv=f=>readFileSync('tmp/'+f+'.csv','utf8').trim().split(/\r?\n/).slice(1).map(l=>l.split(',')).filter(r=>Number.isFinite(parseFloat(r[1])));
 const index=new Map(csv('daily,_close').map(([d,x])=>[d,+x]));
 const rates=csv('daily');
 const first=[...equity.keys()][0],k=equity.get(first).close/index.get(first);
 let j=0,v=1,last;
 const prior=[];
 for(const [d,x] of index){
  if(d>(process.env.QR03_INDEX==='1'?'2026-12-30':first))break;
  if(last){
   while(rates[j+1][0]<=last)j++;
   const y=+rates[j][1]/100;
   v*=1+y/(360-91*y)*(Date.parse(d)-Date.parse(last))/86400000;
  }
  if(d<first||process.env.QR03_INDEX==='1')prior.push([d,x*k,v]);
  last=d;
 }
 const h=cash.get(first).close/v;
 for(const [map,key,m] of [[equity,1,1],[cash,2,h]]){
  const tail=[...map];map.clear();
  for(const r of prior)map.set(r[0],{open:r[key]*m,close:r[key]*m});
  if(process.env.QR03_INDEX!=='1')for(const [d,r] of tail)map.set(d,r);
 }
}
const dates=[...equity.keys()].filter(d=>cash.has(d));
console.log('sessions',dates[0],dates.at(-1),dates.length,'missing',equity.size-dates.length);
const quotes=key=>dates.map(d=>({QQQ:equity.get(d)[key],BIL:cash.get(d)[key]}));
const opens=quotes('open'),closes=quotes('close');
assert.ok([...opens,...closes].every(r=>r.QQQ>0&&r.BIL>0));
const n=dates.length;
const pct=x=>+(100*x).toFixed(2);
const end=y=>dates.findLastIndex(d=>d<y);
function stats(z,a=0,b=n-1){
 let peak=z[a],dd=0;
 for(let i=a;i<=b;i++){peak=Math.max(peak,z[i]);dd=Math.min(dd,z[i]/peak-1);}
 return [pct((z[b]/z[a])**(31557600000/(Date.parse(dates[b])-Date.parse(dates[a])))-1),pct(dd)];
}
function sim(t,cost=1,lag=0,execution=opens,marks=closes){
 const p=new Portfolio(.00015*cost,.0002*cost);
 let turn=0,prev=0,rev=0,large=0;
 const trades=[],z=[];
 for(let i=0;i<n;i++){
  const order=t[i-lag];
  if(order){
   const diff=order.QQQ-p.weights(execution[i]).QQQ;
   if(prev&&Math.abs(diff)>1e-6){
    const prior=trades.at(-1);
    if(prior&&prior.diff*diff<0&&i-prior.i<=5){
     rev++;if(Math.min(Math.abs(diff),Math.abs(prior.diff))>=.499)large++;
    }
    trades.push({i,diff});turn+=Math.abs(diff);
   }
   prev++;p.start(order,1,dates[i]);p.update(execution[i],dates[i]);
  }
  z.push(p.value(marks[i]));
 }
 return {z,turn:+turn.toFixed(2),count:trades.length,rev,large,trades};
}
const prices=closes.map(r=>r.QQQ);
const at=d=>dates.findIndex(x=>x>=d);
function signal(periods,monthly=false,band=0){
 const flags=periods.map(()=>1);
 return prices.map((p,i)=>{
  if(i>=Math.max(...periods)-1&&(!monthly||dates[i+1]?.slice(0,7)!==dates[i].slice(0,7))){
   periods.forEach((days,j)=>{
    const mean=prices.slice(i-days+1,i+1).reduce((a,b)=>a+b,0)/days;
    if(p>mean*(1+band))flags[j]=1;
    if(p<mean*(1-band))flags[j]=0;
   });
  }
  return flags.reduce((a,b)=>a+b,0)/flags.length;
 });
}
function orders(w,start=0){
 return dates.map((d,i)=>i>start&&(i===start+1||w[i-1]!==w[i-2])?{QQQ:w[i-1],BIL:1-w[i-1]}:null);
}
const periods=['2007-05-30','2012-01-03'];
function show(name,w){
 const t=orders(w),{z,count,turn,rev,large}=sim(t);
 const sections=periods.flatMap(d=>stats(sim(orders(w,at(d))).z,at(d)));
 console.log(name,...stats(z),...sections,count,turn,rev,large,...stats(sim(t,2).z),...stats(sim(t,1,2).z));
 if(name.includes('base')||name==='QR00'||name.includes('month')||['lockM1','splitM1','lock1'].includes(name)){
  const starts=dates.flatMap((d,i)=>i&&dates[i-1].slice(0,7)!==d.slice(0,7)?[i]:[]);
  const windows=starts.slice(0,-60).map((a,i)=>[a,starts[i+60]]);
  const r=windows.map(([a,b])=>stats(z,a,b)[0]);
  console.log('segments',name,...['2004','2010','2020','2026','2027'].flatMap((d,i)=>stats(z,i?end(['2004','2010','2020','2026'][i-1]):0,end(d))),
    '5y',r.length,Math.min(...r),pct(windows.filter(([a,b])=>z[b]/z[a]>hold[b]/hold[a]+1e-10).length/r.length));
 }
}
if(import.meta.main)console.log('name full/DD BIL/DD 2012/DD count turn rev large double/DD T3/DD');
const full=prices.map(()=>1),hold=sim(orders(full)).z;
if(import.meta.main){
show('QR00',full);
for(const [name,periods] of Object.entries({QR01:[200],QR02:[20,55,200]})){
 show(name+'base',signal(periods));
 show(name+'month',signal(periods,true));
 for(const band of [.01,.02,.03])show(name+'band'+band,signal(periods,false,band));
 for(const k of [.8,1.2]){
  const p=periods.map(x=>Math.round(x*k));
  show(name+'daily'+k,signal(p));
  show(name+'monthly'+k,signal(p,true));
 }
}
}
// Trend crossover uses smoothed prices to avoid reacting to every one-day move.
function cross(k,monthly,mode){
 const [a,b,c]=[20,55,200].map(x=>Math.round(k*x));
 let w=1;
 return prices.map((_,i)=>{
  if(i<c-1||monthly&&dates[i+1]?.slice(0,7)===dates[i].slice(0,7))return w;
  const [s,m,l]=[a,b,c].map(d=>prices.slice(i+1-d,i+1).reduce((x,y)=>x+y,0)/d);
  if(mode==='split')w=((s>l)+(m>l))/2;
  else if(mode==='aligned')w=s<m&&m<l?0:1;
  else if(s<m&&m<l)w=0;
  else if(s>m&&m>l)w=1;
  return w;
 });
}
export {Portfolio,dates,prices,orders,sim,stats,at,end,signal,cross,full,closes,opens,pct};
if(import.meta.main){
for(const mode of ['split','aligned','lock'])for(const k of [1,.8,1.2]){
 show(mode+k,cross(k,false,mode));
 show(mode+'M'+k,cross(k,true,mode));
}
const variants=[full,signal([200],true),cross(1,true,'split'),cross(1,true,'lock')];
for(const w of variants){
 const t=orders(w),z=sim(t).z;
 assert.ok(w.every(x=>x>=0&&x<=1));
 const result=[];
 for(const a of ['2000','2004','2010','2012']){
  const s=at(a);result.push(stats(z,s));
 }
 let seed=313;
 const trials=Array.from({length:200},()=>{
  const due=Array(n).fill(-1);
  t.forEach((o,i)=>{const lag=Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32));if(o&&i+lag<n)due[i+lag]=i;});
  let last=-1;
  return stats(sim(due.map(i=>i>last?t[last=i]:null)).z);
 });
 console.log('carry',JSON.stringify(result),'random',...[0,1].map(k=>trials.map(r=>r[k]).sort((a,b)=>a-b)[100]));
}
}
