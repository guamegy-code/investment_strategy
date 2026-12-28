import {k04,fixed,buffered,activity,performance,crisis,mid,fast,change5,pre26} from './kospi_whipsaw.mjs';
import {dates,stats,simulate,indicators,pct,ret,a,b,prices} from './kospi_relative.mjs';
import assert from 'node:assert/strict';
const raw=fixed(30),base=buffered(raw,{floor:1/3,early:i=>mid[i]>.03,earlyDays:2});
const safe=base.map(x=>[1,2/3,.5,1/3,0].find(q=>q<=x));
const from=dates.indexOf('2023-08-01'),to=dates.indexOf('2023-10-31');
const lag=(w,d)=>simulate([...Array(d).fill(0),...w.slice(0,w.length-d)]);
function show(label,w){
 const v=simulate(w),m=activity(w);
 console.log(label,...stats(v),...stats(lag(w,1)),...stats(lag(w,2)),m.changes,m.mass,m.buyback,m.directBack,m.large,pct(ret(v,from,to)),stats(v,b)[1],pct(ret(v,pre26,v.length-1)));
}
if(import.meta.main){
console.log('case CAGR DD D1 DD1 D2 DD2 changes mass buyback direct large augOct23 dd20 ytd');
show('K04',k04);show('safe',safe);show('base',base);
}
const vol=indicators.map(x=>x.vol);

function cap(band){
 let prev;
 return base.map((x,i)=>{
  const y=Math.min(x,.015/vol[i]);
  if(!i||x!==base[i-1]||crisis[i]!==crisis[i-1]||Math.abs(y-prev)>=band)prev=y;
  return prev;
 });
}
if(import.meta.main){show('daily',cap(0));show('band10',cap(.1));}
function sizing({ratio=0,reserve=.005,limit=0,shock=0,center=.40,trim=0,dip=0,confirm=3,edge=.03,days=30,skip='',grace=3}={}){
 const r=fixed(days),w=buffered(r,{floor:1/3,early:i=>mid[i]>edge,earlyDays:2,confirm,grace});
 let y;
 return w.map((x,i)=>{
 if(i&&w[i-1]===x&&crisis[i-1]===crisis[i])return y;
 const prior=y;
 y=x;
 if(x===.8&&ratio)y=Math.min(.8,(vol[i-5]/vol[i])**ratio);
 else if(crisis[i]&&x===.5&&shock&&!dates[i].startsWith(skip||"none"))y=limit+(1-2*limit)/(1+Math.exp((center-indicators[i].dd)/shock));
 else if(x===1/3&&r[i]===0&&reserve)y=Math.min(prior,.5,reserve/Math.max(vol[i],Math.abs(mid[i])));
 else if(x>0&&x<1&&trim)y=Math.min(x,trim/vol[i]);
 else if(x===1&&mid[i]<-.04&&dip)y=Math.min(1,dip/-mid[i]);
 return y;
 });
}
assert.deepEqual(sizing({reserve:0}),base);
const model=opts=>sizing({edge:0,ratio:2,shock:.025,...opts});
const trial=model();
const matched=sizing({edge:0,reserve:0});
export {model,safe,base,trial,matched,vol};
if(import.meta.main){
show('matched',matched);
show('matchedRounded',matched.map(x=>[1,2/3,.5,1/3,0].find(q=>q<=x)));
show('fixed08and26',trial.map((x,i)=>crisis[i]&&/^(2008|2026)/.test(dates[i])?matched[i]:x));
for(const [name,w] of Object.entries({safe,trial,matched})){
 const vs=[0,1,2].map(d=>lag(w,d));
 console.log('sensitivity',name,[1,2].map(d=>{
 const s=dates.findIndex(x=>x>='1998')-1;
 const diff=[];
 for(let start=s;start<pre26;){
 const year=+dates[start+1].slice(0,4);
 const end=dates.findIndex(x=>x>=String(year+1))-1;
 diff.push(pct(ret(vs[d],start,end)-ret(vs[0],start,end)));
 start=end;
 }
 diff.sort((a,b)=>a-b);
 return [diff.length,diff[0],(diff[13]+diff[14])/2,diff.at(-1)];
 }));
}
assert.ok(trial.every(x=>x>=0&&x<=1));
for(const [id,w] of Object.entries({safe,trial,fast3:model({edge:.03}),noDepth:model({shock:0}),noTrim:model({ratio:0}),noReserve:model({reserve:0}),
  cap75:model({limit:.25}),fixed08:model({skip:'2008'}),fixed26:model({skip:'2026'}),dip:model({dip:.04})})){
 show(id,w);
}
for(const [name,w] of Object.entries({safe,trial})){
 const v=simulate(w);
 console.log(name,performance(v),activity(w),activity(w,10).buyback,stats(simulate(w,2)));
 for(let i=from;i<=to;i++)if(w[i]!==w[i-1])console.log(dates[i+1],pct(w[i]));
 for(const d of [0,1,2]){
  const s=lag(w,d);
  console.log(name,d,...[0,a,b,pre26].map((start,i)=>stats(s,start,[a-1,b,pre26,s.length-1][i])));
 }
}
for(let i=0;i<trial.length;i++)if(crisis[i]&&!crisis[i-1])console.log('shock',dates[i],pct(indicators[i].dd),pct(trial[i]));
if(process.argv.includes('--stress')){
 const tests=[];
 const ref=[0,1,2].map(d=>stats(lag(safe,d)));
 for(const ratio of [1,1.5,2])for(const reserve of [.005,.0075,.01])for(const center of [.38,.4,.42])
 for(const shock of [.02,.025,.03])for(const days of [25,30,35]){
  const w=model({ratio,reserve,center,shock,days});
  tests.push({m:activity(w),s:[0,1,2].map(d=>stats(lag(w,d)))});
 }
 const range=f=>{const z=tests.map(f).sort((a,b)=>a-b);return [z[0],z[Math.floor(z.length/2)],z.at(-1)]};
 console.log('stress',tests.length,range(t=>t.m.buyback),range(t=>t.m.directBack));
 for(const d of [0,1,2])console.log('lag',d,range(t=>t.s[d][0]),range(t=>t.s[d][1]),tests.filter(t=>t.s[d][0]>ref[d][0]&&t.s[d][1]>ref[d][1]).length);
}
}

