import assert from 'node:assert/strict';
import {balanced as A,pending,trend} from './kospi_signal_delay.mjs';
import {base,safe,trial as B,vol} from './kospi_continuous.mjs';
import {fixed,buffered,k04,activity,mid,crisis,performance,pre26} from './kospi_whipsaw.mjs';
import {simulate,dates,stats,indicators,b,pct,ret} from './kospi_relative.mjs';

const raw=fixed(30);
const crisisWeight=indicators.map(({dd})=>1/(1+Math.exp((.4-dd)/.025)));
function combine({round=true,trim=0,reserve=0,depth=0,cap=.75,band=.25,mix=.25,event=false,edge=.03,days=30}={}){
 const source=days===30?raw:fixed(days);
 const state=days===30&&edge===.03?base:buffered(source,{floor:1/3,early:i=>mid[i]>edge,earlyDays:2});
 let target;
 return state.map((x,i)=>{
  const change=!i||x!==state[i-1]||crisis[i]!==crisis[i-1];
  if(!change&&(event||crisis[i]))return target;
  const cut=trim&&x===.8;
  const hold=reserve&&x===1/3&&source[i]===0;
  if((cut||hold)&&!change)return target;
  if(crisis[i]){
   if(x!==.5)return target=x;
   return target=Math.min(cap,.5+depth*(crisisWeight[i]-.5));
  }
  const ref=!round?x:[1,2/3,.5,1/3,0].find(q=>q<=x);
  let y=ref>0&&ref<1?ref+mix*(trend[i]-ref):ref;
  if(cut)y=Math.min(.8,(vol[i-5]/vol[i])**trim);
  if(hold)y=Math.min(target,.5,reserve/Math.max(vol[i],Math.abs(mid[i])));
  if(!i||crisis[i-1]||cut||hold||Math.abs(y-target)>=band||((x===0||x===1)&&change))target=y;
  return target;
 });
}
const core=combine({trim:2,reserve:.005}),depthOnly=combine({depth:.5});
const control=combine({trim:0,reserve:0});
assert.deepEqual(control,A);
const lag=(w,d)=>simulate([...Array(d).fill(0),...w.slice(0,-d)]);
function show(name,w){
 const v=simulate(w),m=activity(w),p=performance(v);
 console.log(name,p.cagr,p.mdd,m.changes,m.mass,m.buyback,m.directBack,m.large,p.total10s,p.excess3p10,p.cagr20,p.mdd20,p.ytd,...stats(lag(w,1)),...stats(lag(w,2)));
}
if(import.meta.main){
console.log('case CAGR MDD ch mass back direct large 10s p10 c20 dd20 ytd delay1 delay2');
for(const [name,w] of Object.entries({k04,safe,A,B,trim:combine({trim:2}),reserve:combine({reserve:.005}),core,all:combine({trim:2,reserve:.005,depth:.5}),depthOnly}))show(name,w);
}

const candidate=(opts={})=>combine({depth:.5,event:true,reserve:.005,...opts});
const C=candidate(),fixed50=candidate({depth:0});
// Reset entire episodes even when the five sessions straddle New Year.
function reset(w,ref,pattern){
 let revert=false;
 return w.map((x,i)=>{
  if(crisis[i]&&!crisis[i-1])revert=pattern.test(dates[i]);
  return crisis[i]&&revert?ref[i]:x;
 });
}
const noTwo=reset(C,fixed50,/^(2008|2026)/);
const noThree=reset(C,fixed50,/^(1997|2008|2026)/);
assert.ok(C.every((x,i)=>crisis[i]||x===fixed50[i]));
assert.ok(C.every((x,i)=>!crisis[i]||base[i]!==.5||(x>=.25&&x<=.75)));
assert.deepEqual(reset(C,fixed50,/./),fixed50);
const narrow=candidate({depth:.2});
export {candidate,narrow,reset,fixed50};
if(import.meta.main){
for(const [id,w] of Object.entries({k04,A,B,C,narrow,fixed50})){
 const reversals=[.25,.4,.5,.6,.75].map(min=>w.slice(1,-1).filter((x,j)=>{
  const diff=x-w[j];
  return Math.abs(diff)>=min&&w.slice(j+2,Math.min(j+7,w.length-1)).some(y=>(x-y)*Math.sign(diff)>=min);
 }).length);
 assert.equal(reversals[2],activity(w).large);
 console.log('reversals',id,reversals,performance(simulate(w)).excess3p50);
}
const cases={A,B,C,narrow,fixed50,noTwo,noThree,unrounded:candidate({round:false}),noReserve:candidate({reserve:0}),noEvent:candidate({event:false}),uncapped:candidate({depth:1,cap:1})};
for(const depth of [.1,.2,.3,.4,.5]){
 const w=candidate({depth});
 console.log('depth',depth,stats(simulate(w)),stats(simulate(reset(w,fixed50,/^(1997|2008|2026)/))),activity(w).mass);
}
const at=yr=>dates.findIndex(d=>d>=String(yr))-1;
for(const [name,w] of Object.entries(cases)){
 show(name,w);
 const v=simulate(w);
 const s=[0,at(1999),at(2010),b,pre26,v.length-1];
 console.log('periods',name,JSON.stringify(s.slice(1).map((e,i)=>stats(v,s[i],e))),stats(v,at(1999)),stats(v,0,pre26),stats(simulate(w,2)),JSON.stringify(activity(w)),activity(w,10).buyback);
}
for(const [name,w] of Object.entries({A,B,C})){
 const v=simulate(w);
 const years=[];
 for(let y=1998;y<=2025;y++)if(y!==2008)years.push(ret(v,at(y),at(y+1)));
 console.log('calendarEx08',name,pct(years.reduce((p,v)=>p*(1+v),1)**(1/years.length)-1));
}
const single=[];
for(let i=0;i<dates.length;i++)if(crisis[i]&&!crisis[i-1]){
 const w=C.slice();
 for(let j=i;crisis[j];j++)w[j]=fixed50[j];
 single.push([dates[i],stats(simulate(w))[0]]);
}
console.log('one event reset',JSON.stringify(single));
if(process.argv.includes('--stress')){
 const quant=(v,p)=>v.slice().sort((a,b)=>a-b)[Math.floor(p*v.length)];
 const span=v=>[.1,.5,.9].map(p=>quant(v,p));
 let seed=20261228;
 function rand(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;}
 for(const [p0,p1] of [[.7,.9],[.4,.8]]){
  const waits=Array.from({length:150},()=>dates.map(()=>{const u=rand();return u<p0?0:u<p1?1:2;}));
  let ref;
  for(const [name,w] of Object.entries({A,B,C,narrow,fixed50,noTwo})){
   const vs=waits.map(wait=>{
    const {filled}=pending(w,wait);
    return [...stats(simulate(filled)),activity(filled).buyback,activity(filled).directBack];
   });
   if(name==='A')ref=vs;
   console.log('delay',p0,name,...[0,1,2,3].map(k=>span(vs.map(v=>v[k]))),vs.filter(([r,d],i)=>r>ref[i][0]&&d>ref[i][1]).length);
  }
 }
 for(const depths of [[.25,.5,.75],[.1,.2,.3]]){
 const tests=[];
 for(const days of [25,30,35])for(const mix of [.2,.25,.3])for(const band of [.2,.25,.3])
 for(const reserve of [.003,.005,.007])for(const depth of depths){
  const w=candidate({days,mix,band,reserve,depth,cap:1});
  const sub=reset(w,candidate({days,mix,band,reserve,depth:0}),/^(1997|2008|2026)/);
  tests.push([...stats(simulate(w)),activity(w).buyback,activity(w).changes,...stats(simulate(sub)),activity(w).directBack]);
 }
 const [ar,ad]=stats(simulate(A));
 console.log('grid',depths,tests.length,...tests[0].map((_,i)=>span(tests.map(t=>t[i]))),tests.filter(t=>t[0]>ar&&t[1]>ad).length,tests.filter(t=>t[4]>ar&&t[5]>ad).length);
 }
}
}

