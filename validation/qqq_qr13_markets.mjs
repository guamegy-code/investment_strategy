import {readFileSync} from 'node:fs';
import {kospiSessions} from './kospi_reference.mjs';
import {ndx,ds,clip} from './qqq_qr04.mjs';
import {dates,prices,pct} from './qqq_basics.mjs';
import {raw,targets} from './qqq_qr09.mjs';
import assert from 'node:assert/strict';
const kr=readFileSync('tmp/k01_index.csv','utf8').trim().split(/\r?\n/).slice(3).map(l=>l.split(','));
const stop='2026-12-24';
function vol(p,i,j){
 const r=p.slice(i,j+1).map((x,k)=>Math.log(x/p[i+k-1]));
 const m=r.reduce((s,x)=>s+x,0)/r.length;
 return pct(Math.sqrt(r.reduce((s,x)=>s+(x-m)**2,0)/(r.length-1)*252));
}
for(const [name,d,p] of [['NDX',ds,ndx],['KOSPI',kr.map(a=>a[0]),kr.map(a=>+a[1])]]){
 for(const factor of [1,.75,1.25]){
 const lo=d.findIndex(x=>x>='2000')-1,hi=d.findLastIndex(x=>x<=stop);
 const drift=Math.log(p[hi]/p[lo])/(hi-lo);
 const path=factor===1?p:p.map((x,i)=>p[lo]*Math.exp(factor*Math.log(x/p[lo])+(1-factor)*(i-lo)*drift));
 analyze(name,d,path,factor);
 }
}
function analyze(name,d,p,factor){
 const arr=d.map((Date,i)=>({Date,Open:p[i],Close:p[i]}));
 const rows=kospiSessions({'^KS11':arr,KRW_CASH:arr},['^KS11','KRW_CASH']);
 const k=new Map(rows.map(r=>[r.date,r.market.KOSPI.k06]));
 const k06=d.map(day=>k.get(day));
 const r=p.map((x,i)=>i?Math.log(x/p[i-1])**2:0);
 let age=0;
 const under=[];
 const q=p.map((x,i)=>{
  if(i<240)return 1;
  const avg=(v,n,b=i)=>v.slice(b+1-n,b+1).reduce((a,b)=>a+b,0)/n;
  const scale=Math.sqrt(avg(r,240))*Math.sqrt(24),ma=avg(p,24),g=(ma/avg(p,240)-1)/scale;
  under[i]=g<0;age=g<0?age+1:0;
  const speed=clip((avg(p,24,i-24)/ma-1)/scale);
  return clip(1+Math.min(0,g)*Math.min(2,age/24+speed*clip(-g)));
 });
 function review(month){
  let prev=1;
  return q.map((u,i)=>{
   if((!month||d[i].slice(0,7)!==d[i+1]?.slice(0,7))&&(Math.abs(u-prev)>=.1||u===0||u===1))prev=u;
   return prev;
  });
 }
 const monthly=review(true),daily=review(false);
 if(name==='NDX'&&factor===1){const expected=targets(raw(24,240,'base',240));assert(monthly.slice(-dates.length,-1).every((v,i)=>Math.abs(v-expected[i])<1e-10));}
 for(const [from,to] of [['2000',stop],['2000','2009-12-31'],['2010','2019-12-31'],['2012',stop],['2020',stop]]){
 const i=d.findIndex(x=>x>=from),j=d.findLastIndex(x=>x<=to);
 const count=w=>w.slice(i,j).filter((u,h)=>u!==w[i+h-1]).length;
 assert(k06.slice(i,j+1).every(Number.isFinite));
 if(factor!==1&&from!=="2000")continue;
 console.log(name,factor,from,to,j-i+1,vol(p,i,j),pct(under.slice(i,j+1).filter(Boolean).length/(j-i+1)),count(monthly),count(daily),count(k06));
 if(name==='NDX'&&factor===1)console.log('QQQ vol',vol(prices,dates.findIndex(x=>x>=from),dates.findLastIndex(x=>x<=to)));
 }
}
