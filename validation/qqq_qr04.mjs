import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const long=process.argv.includes('--index');
process.argv.splice(2);
process.env.QR03_INDEX=process.env.QR03_LONG=long?'1':'0';
const {dates,prices,orders,sim,stats,at,end,full,closes,opens,pct}=await import('./qqq_basics.mjs');
const idx=new Map(readFileSync('tmp/daily,_close.csv','utf8').trim().split(/\r?\n/).slice(1).map(l=>l.split(',')).filter(r=>+r[1]>0).map(([d,p])=>[d,+p]));
const ds=[...[...idx.keys()].filter(d=>d<dates[0]),...dates];
const ndx=ds.map((d,i)=>idx.get(d)??idx.get(ds[i-1]));
assert(ndx.every(x=>x>0));
const clip=x=>Math.max(0,Math.min(1,x));
function build(p,d,k=1){
 const w={base:[],A:[],B:[],C:[],D:[],E:[],F:[],CD:[]};
 const r=p.map((x,i)=>i?Math.log(x/p[i-1])**2:0);
 let age=0,week=[],rebound=0;
 for(let i=0;i<p.length;i++){
  const month=d[i].slice(0,7)!==d[i+1]?.slice(0,7);
  const wk=x=>Math.floor((Date.parse(x)+3*86400000)/604800000);
  const weekly=wk(d[i])!==wk(d[i+1]);
  const mean=(a,n)=>a.slice(i+1-n,i+1).reduce((s,x)=>s+x,0)/n;
  const n=Math.round(20*k),v=Math.round(250*k);
  const t={};
  if(i>=v){
   const vol=Math.sqrt(mean(r,v)),gap=l=>(mean(p,n)/mean(p,Math.round(l*k))-1)/(vol*Math.sqrt(n));
   const g=gap(200),b=clip(1+g);
   age=g<0?age+1:0;
   if(weekly)week=[...week.slice(-3),b];
   t.base=t.B=b;
   t.A=week.reduce((s,x)=>s+x,0)/week.length;
   t.C=clip(1+g*Math.min(2,age/n));
   t.D=Math.min(b,vol/Math.sqrt(mean(r,n)));
   t.E=(clip(1+gap(150))+b+clip(1+gap(250)))/3;
   t.CD=Math.min(t.C,vol/Math.sqrt(mean(r,n)));
   const dd=1-p[i]/Math.max(...p.slice(i-249,i+1));
   const trigger=dd>=.2&&p[i]>mean(p,n)&&p[i-1]<=p.slice(i-n,i).reduce((s,x)=>s+x,0)/n;
   if(trigger)rebound=.4+.2*clip((dd-.2)/.2);
   if(month&&!trigger)rebound=0;
   t.F=Math.max(b,rebound);
  }
  for(const [name,a] of Object.entries(w)){
   const prev=a.at(-1)??1,x=t[name]??1;
   const review=name==='A'?weekly:name==='B'||month||(name==='F'&&rebound>prev);
   const change=Math.abs(x-prev)>=(name==='B'?.2:.1)||(name!=='B'&&(x===0||x===1));
   a.push(review&&change?x:prev);
  }
 }
 return Object.fromEntries(Object.entries(w).map(([name,a])=>[name,a.slice(-dates.length)]));
}
const fill=long?closes:opens;
const run=(w,s=0,lag=0,c=1)=>sim(orders(w,s),c,lag,fill);
export {build,run,ndx,ds,long,clip,fill};
if(import.meta.main){
const variants={hold:full,...build(ndx,ds)},alt=build(prices,dates),lo=build(ndx,ds,.8),hi=build(ndx,ds,1.2);
const h=run(full).z;
const m=dates.flatMap((d,i)=>i&&dates[i-1].slice(0,7)!==d.slice(0,7)?[i]:[]);
console.log('name full 2012 since2007 T2 T3 count rev large turn double alt lo hi worst5/10 pre26');
for(const [name,w] of Object.entries(variants)){
 assert(w.every(x=>x>=0&&x<=1));
 const {z,count,rev,large,turn}=run(w);
 const sub=s=>stats(run(w,at(s)).z,at(s));
 const worst=[60,120].map(n=>pct(Math.min(...m.slice(n).map((b,i)=>(z[b]/z[m[i]])**(12/n)-(h[b]/h[m[i]])**(12/n)))));
 console.log(name,...stats(z),...sub('2012'),...sub('2007-05-30'),...stats(run(w,0,1).z),...stats(run(w,0,2).z),count,rev,large,turn,...stats(run(w,0,0,2).z),...[alt,lo,hi].flatMap(a=>stats(run(a[name]??w).z)),...worst,...stats(z,0,end('2026')));
 if(!long){
 let seed=37;
 const t=orders(w);
 const trials=Array.from({length:100},()=>{
 const due=Array(dates.length).fill(-1);
 t.forEach((o,i)=>{const j=i+Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32));if(o&&j<t.length)due[j]=i;});
 let last=-1;
 return stats(sim(due.map(i=>i>last?t[last=i]:null)).z);
 });
 console.log('random',name,...[0,1].flatMap(k=>{const a=trials.map(r=>r[k]).sort((a,b)=>a-b);return [a[5],a[50],a[95]]}));
 }
}
}
