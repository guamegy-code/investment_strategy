import {C,D} from './kospi_speed.mjs';
import {dates,prices,windows,stats,pct,ret,b,indicators,emaGaps,simulate} from './kospi_relative.mjs';
import assert from 'node:assert/strict';
const g=prices.map((p,i)=>p/prices[i-504]-1),F=C.map((x,i)=>g[i]<.1?D[i]:x);
const short=emaGaps(20),mid=emaGaps(55),long=emaGaps(200);
const signals=prices.map((p,i)=>{
 const low=Math.min(...prices.slice(Math.max(0,i-19),i+1));
 const change=n=>p/prices[i-n]-1;
 return {...indicators[i],low,up:p/low-1,r1:change(1),r5:change(5),r60:change(60),r252:change(252)};
});
const start=dates.indexOf('2011-10-05'),end11=dates.findIndex(d=>d>='2012')-1;
function run(rel,s,e){
 let max=0,current=0;
 for(let i=s+1;i<=e;i++){
   current=rel[i]<rel[s]?current+1:0;
   max=Math.max(max,current);
 }
 return max;
}
function report(key,w,cost=1){
 assert.ok(w.every(x=>x>=0&&x<=1));
 const v=simulate(w,cost),rel=v.map((x,i)=>x/prices[i]);
 const runs=windows[2].map(([s,e])=>run(rel,s,e)).sort((x,y)=>x-y);
 const win=windows.map(p=>pct(p.filter(([i,j])=>rel[j]>rel[i]).length/p.length));
 console.log(key,...stats(v),...stats(v,b),pct(ret(v,start,end11)),run(rel,start,windows[2].find(p=>p[0]===start)[1]),
 runs.at(-1),runs[Math.floor(.9*runs.length)],(runs[113]+runs[114])/2,...win,
 w.slice(1,-1).filter((x,i)=>x!==w[i]).length,pct(Math.min(...windows[2].map(([i,j])=>ret(rel,i,j)))));
}
if(import.meta.main){
console.log('id CAGR MDD CAGR20 MDD20 ret11 run11 worst p90 median win3 win5 win10 changes minRel10');
report('C',C);report('F',F);
}
function allocate(mode,param){
 return C.map((x,i)=>{
   const t=signals[i];
   if(i<504)return x;
   if(mode==='vol')return g[i]<.1+param*(.01-t.vol)?D[i]:x;
   if(mode==='three')return g[i]>=.1?x:g[i]<-param?(x+D[i])/2:D[i];
   if(mode==='trend')return long[i]>0&&t.r60>param&&short[i]>0?Math.max(.75,F[i]):F[i];
   if(mode==='slope')return g[i]<.1&&mid[i]>-param?D[i]:x;
 });
}
if(import.meta.main){
for(const [mode,params] of Object.entries({vol:[-10,-5,5,10,15],three:[.05,.1,.15,.2],trend:[.05,.1,.15,.2],slope:[.02,.04,.06,.08]}))
 for(const param of params)report(mode+'/'+param,allocate(mode,param));
}
// After a large decline, look for support rather than buying on the first new low.
function probe(w,mode,dd,hold,weight=.5,volCap=.035){
 let until=0,stop=0,entry=0;
 return w.map((x,i)=>{
   const t=signals[i];
   const ok={flush:t.r1<-.04&&t.r5>0,turn:t.r1>0&&t.r5>0,
     retest:t.up<=.03&&t.r1<0&&t.r5>0,base:t.up<=.03&&t.up>0&&t.r1<-.03,
     cross:t.r5>0&&signals[i-1]?.r5<=0,fast:t.r1>0&&short[i]>-.04&&short[i-1]<=-.04}[mode];
   if(i>=until&&t.dd>=dd&&t.vol<volCap&&ok){
      until=i+hold;stop=t.low;entry=prices[i];
   }
   if(prices[i]<stop||t.vol>=volCap)until=0;
   if(i>=until)return x;
   const floor=weight||(.25+.25*[.02,.04,.06].filter(a=>prices[i]>=entry*(1+a)).length);
   return Math.max(x,floor);
 });
}
if(import.meta.main){
for(const mode of ['flush','turn','retest','base','cross','fast'])for(const dd of [.15,.2,.25])for(const hold of [5,10,20])
 for(const weight of [.5,0])report([mode,dd,hold,weight].join('/'),probe(F,mode,dd,hold,weight));
}
const daily=[];
for(let i=0;i<dates.length;i++){
 const target=String(+dates[i].slice(0,4)+10)+dates[i].slice(4);
 if(target>dates.at(-1))break;
 let j=i+2300;
 while(dates[j]<target)j++;
 while(dates[j-1]>=target)j--;
 daily.push([i,j]);
}
function audit(name,w){
 const v=simulate(w),r=v.map((x,i)=>x/prices[i]);
 const all=daily.map(([i,j])=>({start:dates[i],len:run(r,i,j),gain:ret(r,i,j)})).sort((x,y)=>y.len-x.len);
 console.log('daily',name,all.length,all[0].start,all[0].len,all[Math.floor(all.length*.1)].len,
 all[Math.floor(all.length*.5)].len,pct(all.filter(a=>a.gain>0).length/all.length),pct(Math.min(...all.map(a=>a.gain))),
 all.filter(a=>a.len>=1000).length);
 let from;
 const fv=simulate(F);
 for(let i=0;i<w.length;i++){
   if(w[i]!==F[i]&&from==null)from=i;
   if(w[i]===F[i]&&from!=null){
     console.log('diff',name,dates[from],dates[i],pct(ret(v,from,i)-ret(fv,from,i)));
     from=null;
   }
 }
}
const H=probe(F,'flush',.2,20,0),I=probe(F,'base',.25,10,0);
if(import.meta.main){
for(const [name,w] of Object.entries({F,H,I}))audit(name,w);
}
// Short, capped allocation after a severely stretched decline. No extension.
function crisis(w,gap,days,cap,mode,draw=.35){
 let until=0,armed=true;
 return w.map((x,i)=>{
   const t=signals[i];
   if(short[i]>-gap/2)armed=true;
   const hit=mode==='fall'?t.r1<-.05:mode==='bounce'?t.r1>0:mode==='deep'?t.dd>=draw:true;
   if(armed&&i>=until&&short[i]<=-gap&&hit){until=i+days;armed=false;}
   return i<until?Math.max(x,cap):x;
 });
}
function review(key,w,cost=1){
 const v=simulate(w,cost),rel=v.map((x,i)=>x/prices[i]);
 const runs=daily.map(([i,j])=>run(rel,i,j)).sort((x,y)=>y-x);
 console.log(key,...stats(v),...stats(v,b),runs[0],runs.filter(x=>x>=1000).length,runs[469],runs[2347],
 pct(Math.min(...daily.map(([i,j])=>ret(rel,i,j)))),w.slice(1,-1).filter((x,i)=>w[i]!==x).length);
}
if(import.meta.main){
if(process.argv.includes('--grid'))for(const mode of ['fall','bounce','deep','any'])for(const gap of [.1,.125,.15,.175,.2])for(const days of [5,10,20])
 review('crisis/'+[mode,gap,days].join('/'),crisis(F,gap,days,.5,mode));
}
const J=crisis(F,.1,5,.5,'deep'),K=crisis(H,.1,5,.5,'deep');
if(import.meta.main){
for(const [id,w] of Object.entries({F,H,J,K})){
 report(id,w);
 review('check/'+id,w);
 review('double/'+id,w,2);
 review('delay/'+id,[0,...w.slice(0,-1)]);
 if(id==='J'||id==='K')audit(id,w);
}
if(process.argv.includes('--stress')){
 for(const gap of [.08,.1,.12])for(const days of [4,5,6])for(const draw of [.3,.35,.4])
 review('near/'+[gap,days,draw].join('/'),crisis(F,gap,days,.5,'deep',draw));
}
}
import {product} from './kospi_product.mjs';
import {mix} from './kospi_active.mjs';
const L=mix([3,5,7].map(n=>crisis(F,.1,n,.5,'deep')));
const M=crisis(F,.1,5,.25,'deep');
const models={F,J,K,L,M};
if(import.meta.main){
for(const [id,w] of Object.entries(models)){
 const v=simulate(w),last=dates.findIndex(d=>d>='2026')-1;
 console.log('period',id,...stats(v,0,last),pct(ret(v,last,v.length-1)),stats(v,last)[1]);
 review('risk/'+id,w);
 review('lag/'+id,[0,...w.slice(0,-1)]);
}
product('proxy',false,models);
product('ETF',true,models);
product('ETF2',true,models,2);
product('ETFdelay',true,Object.fromEntries(Object.entries(models).map(([id,w])=>[id,[0,...w.slice(0,-1)]])));
assert.equal(stats(simulate(F))[0],16.05);
assert.equal(stats(simulate(C))[0],15.48);
// Counterfactuals isolate the contribution of the two periods used to design these rules.
review('K-without-2011-probe',K.map((x,i)=>dates[i].startsWith('2011')?J[i]:x));
review('J-without-2026',J.map((x,i)=>dates[i].startsWith('2026')?F[i]:x));
for(const [id,w] of Object.entries({F,J,K})){
 const v=simulate(w);
 const rel=v.map((x,i)=>x/prices[i]);
 for(const d of ['2008-10-24','2011-10-05']){
   const [i,j]=daily.find(([i])=>dates[i]===d);
   console.log('start',id,d,run(rel,i,j),pct(ret(rel,i,j)));
 }
}
}
export {F,J,K,signals,short,daily,run};
