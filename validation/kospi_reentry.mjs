import assert from 'node:assert/strict';
import {k04,fixed,buffered,activity,performance,cases,crisis,mid,fast,change5,pre26} from './kospi_whipsaw.mjs';
import {dates,stats,simulate,indicators,pct,ret,a,b} from './kospi_relative.mjs';
const raw=fixed(30);
const make=(options={},w=raw)=>buffered(w,{floor:1/3,...options});
const levels=(w,mode)=>w.map((x,i)=>{
 if(mode==='four')return Math.round(x*3)/3;
 if(mode==='safe')return [1,2/3,.5,1/3,0].find(level=>level<=x);
 if(['five','full'].includes(mode))return x===.5 ? .5 : Math.round(x*3)/3;
 if(mode==='three')return Math.round(x*2)/2;
 return x;
});
const quick={above:i=>mid[i]>0, up:i=>fast[i]>0&&change5[i]>0,
 trend:i=>mid[i]>.03, strong:i=>change5[i]>.05, recovery:i=>fast[i]>0&&mid[i]>0&&change5[i]>0};
const filters={all:()=>true,dip:i=>mid[i]<-.02,near:i=>mid[i]>-.04,quiet:i=>indicators[i].vol<.01,soft:i=>change5[i]>-.04};
function show(name,w){
 const v=simulate(w),t=activity(w),p=performance(v);
 console.log(name,p.cagr,p.mdd,t.changes,t.buyback,t.splitBack,t.large,t.mass,p.cagr20,p.mdd20,p.ytd,p.total10s,...stats(simulate([0,...w.slice(0,-1)])));
}
console.log('case CAGR DD changes rebuy split large mass CAGR20 DD20 YTD 2010s late DDlate');
for(const key of ['K04','confirmOnly','third','half'])show(key,cases[key]);
for(const [name,keep] of Object.entries(filters))show(name,make({keep}));
for(const mode of ['four','five','three'])show('rounding-'+mode,levels(cases.third,mode));
for(const [name,early] of Object.entries(quick))for(const earlyDays of [1,2])show(name+earlyDays,make({early,earlyDays}));

assert.deepEqual(make(),cases.third);
function candidate(mode,{days=30,edge=.03,drop=.02,grace=3,release=.025,earlyDays=2}={}){
 const w=make({keep:i=>mode==='full'||mode==='safe'||mid[i]<-drop,early:i=>mid[i]>edge,earlyDays,grace,release},fixed(days));
 return levels(w,mode);
}
const five=candidate('five'),four=candidate('four');
assert.ok(five.every((x,i)=>!crisis[i]||x>=.5));
assert.ok(four.every((x,i)=>x===five[i]||five[i]===.5&&x===2/3));
const delayed=w=>simulate([0,...w.slice(0,-1)]);
const variants={k04,confirm:cases.confirmOnly,third:cases.third,five,four,full:candidate('full'),safe:candidate('safe')};
for(const [name,w] of Object.entries(variants)){
 const v=simulate(w);
 const dd=stats(v,b)[1];
 let peak=b;
 for(let i=b+1;i<v.length;i++){
  if(v[i]>v[peak])peak=i;
  if(pct(ret(v,peak,i))===dd){console.log(name,'drawdown',dates[peak],dates[i]);break;}
 }
 show(name,w);
 console.log('detail',name,performance(v),activity(w),activity(w,10).buyback,activity(w,5,b+1).buyback,
 'double',stats(simulate(w,2)),'periods',stats(v,0,a-1),stats(v,a,b),stats(v,b,pre26));
}
for(const mode of ['full','safe'])show(mode+'-normal',candidate(mode,{edge:Infinity}));
const normal=candidate('safe',{edge:Infinity});
assert.ok(variants.safe.every((x,i)=>!crisis[i]||x>=.5));
show('instant',candidate('safe',{earlyDays:1}));
const selected=variants.safe;
const vf=simulate(selected),vn=simulate(normal);
const diffs=[];
for(let i=1;i<selected.length-2;i++){
 if(selected[i]===normal[i])continue;
 const start=i;
 while(i<selected.length-2&&selected[i+1]!==normal[i+1])i++;
 diffs.push([dates[start+1],pct(ret(vf,start,i+2)-ret(vn,start,i+2))]);
}
console.log('fast episodes',diffs.length,diffs.filter(x=>x[1]>0).length,diffs.sort((a,b)=>a[1]-b[1]).slice(0,3),diffs.slice(-3));
if(process.argv.includes('--stress')){
 const base=stats(simulate(k04)),late=stats(delayed(k04));
 for(const mode of ['five','four','full','safe']){
  const results=[];
  for(const days of [25,30,35])for(const edge of [.025,.03,.035])for(const drop of (['full','safe'].includes(mode)?[.02]:[.015,.02,.025]))
   for(const grace of [2,3,4])for(const release of [.02,.025,.03]){
    const w=candidate(mode,{days,edge,drop,grace,release});
    const [r,d]=stats(simulate(w)),[lr,ld]=stats(delayed(w));
    results.push({r,d,lr,ld,...activity(w)});
   }
  const range=key=>{const sorted=results.map(x=>x[key]).sort((a,b)=>a-b);return [sorted[0],sorted[Math.floor(sorted.length/2)],sorted.at(-1)];};
  console.log('stress',mode,results.length,...['r','d','buyback','splitBack','changes'].map(range),
   results.filter(x=>x.r>base[0]&&x.d>base[1]).length,results.filter(x=>x.lr>late[0]&&x.ld>late[1]).length);
 }
}
