import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const indexOnly=process.argv.includes('--index');
process.env.QR03_INDEX=indexOnly?'1':'0';
const long=indexOnly||process.argv.includes('--long');
process.env.QR03_LONG=long?'1':'0';
process.argv.splice(2);
const {dates,prices,orders,sim,stats,at,end,signal,cross,full,closes,opens,pct}=await import('./qqq_basics.mjs');
const idx=new Map(readFileSync('tmp/daily,_close.csv','utf8').trim().split(/\r?\n/).slice(1).map(l=>l.split(',')).filter(r=>+r[1]>0));
if(!long){
 const x=[],y=[],paired=[];
 for(let i=1;i<dates.length;i++){
  if(!idx.has(dates[i])||!idx.has(dates[i-1]))continue;
  paired.push(dates[i]);x.push(prices[i]/prices[i-1]-1);y.push(idx.get(dates[i])/idx.get(dates[i-1])-1);
 }
 const avg=a=>a.reduce((s,v)=>s+v,0)/a.length;
 const cov=(a,b)=>avg(a.map((v,i)=>v*b[i]))-avg(a)*avg(b);
 const diff=x.map((v,i)=>v-y[i]);
 console.log('paired, corr, annual TE %, index CAGR',x.length,cov(x,y)/Math.sqrt(cov(x,x)*cov(y,y)),pct(Math.sqrt(252*cov(diff,diff))),pct((idx.get(dates.at(-1))/idx.get(dates[0]))**(31557600000/(Date.parse(dates.at(-1))-Date.parse(dates[0])))-1));
 for(const a of ['1999','2004','2012']){
  const delta=diff.filter((_,i)=>paired[i]>=a);
  console.log(a,'annual TE',pct(Math.sqrt(252*cov(delta,delta))));
 }
 const r=JSON.parse(readFileSync('tmp/ndx.json')).chart.result[0],q=r.indicators.quote[0];
 const early=r.timestamp.filter(t=>t*1000<Date.parse('1999-01-01')).length;
 console.log('equal prior close',q.open.slice(1,early).filter((v,i)=>v===q.close[i]).length,early-1);
}
const ret=prices.map((p,i)=>i?Math.log(p/prices[i-1])**2:0);
function make(k=1){
 const [s,l,v]=[20,200,250].map(d=>Math.round(d*k));
 const w={A:[],B:[],C:[],D:[],E:[]};
 const clip=x=>Math.min(1,Math.max(0,x));
 for(let i=0;i<dates.length;i++){
  const monthly=dates[i].slice(0,7)!==dates[i+1]?.slice(0,7);
  const mean=(a,n)=>a.slice(i+1-n,i+1).reduce((x,y)=>x+y,0)/n;
  const target={};
  if(i>=v){
   const vol=Math.sqrt(mean(ret,v)),ratio=Math.sqrt(mean(ret,s))/vol;
   const gap=(mean(prices,s)/mean(prices,l)-1)/(vol*Math.sqrt(s));
   target.A=clip(1/ratio);
   target.B=clip(.5+.5*gap);
   target.C=target.D=clip(1+gap);
   target.E=clip(1+Math.min(0,gap)*ratio);
  }
  for(const [key,a] of Object.entries(w)){
   const prev=a.at(-1)??1,t=target[key]??1;
   const review=monthly||(key==='D'&&t>prev);
   a.push(review&&(Math.abs(t-prev)>=.10||t===1||t===0)?t:prev);
  }
 }
 return w;
}
const variants={QR00:full,QR01d:signal([200]),QR01m:signal([200],true),QR02d:signal([20,55,200]),QR02m:signal([20,55,200],true),split:cross(1,true,'split'),lock:cross(1,true,'lock'),...make()};
const fill=long?closes:opens;
const run=(w,start=0)=>sim(orders(w,start),1,0,fill);
const hold=run(full).z;
console.log('name full/DD',long?'1986-98/DD':'BIL/DD','2012/DD count rev large turn T3 close windows5/10 pre26');
for(const [name,w] of Object.entries(variants)){
 assert(w.every(x=>x>=0&&x<=1));
 const {z,count,rev,large,turn}=run(w);
 const section=d=>stats(run(w,at(d)).z,at(d));
 const windows=[60,120].map(n=>{
  const m=dates.flatMap((d,i)=>i&&d.slice(0,7)!==dates[i-1].slice(0,7)?[i]:[]);
  const gaps=m.slice(n).map((b,i)=>pct((z[b]/z[m[i]])**(12/n)-(hold[b]/hold[m[i]])**(12/n)));
  return [pct(gaps.filter(x=>x>0).length/gaps.length),Math.min(...gaps)];
 });
 console.log(name,...stats(z),...(long?stats(z,0,end('1999')):section('2007-05-30')),...section('2012'),count,rev,large,turn,'T3',...stats(sim(orders(w),1,2,fill).z),'close',...stats(sim(orders(w),1,0,closes).z),'windows',...windows.flat(),'pre26',...stats(z,0,end('2026')));
}
for(const k of [.8,1.2])for(const [name,w] of Object.entries(make(k)))console.log(k,name,...stats(run(w).z));
