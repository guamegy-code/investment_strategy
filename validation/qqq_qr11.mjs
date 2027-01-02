import assert from 'node:assert/strict';
import {raw,targets} from './qqq_qr09.mjs';
import {ndx,ds,run,long,clip} from './qqq_qr04.mjs';
import {dates,stats,at,end,pct,full} from './qqq_basics.mjs';
// Frozen QR11 reproduction only.
import {previousUsEquitySession} from '../data-proxy/src/us-market-calendar.js';

function overlay(p,q){
 const r=p.map((v,i)=>i?Math.log(v/p[i-1])**2:0);
 const out={Q01:q,A:[],B:[],C:[],D:[]};
 let last=-Infinity;
 for(let i=0;i<p.length;i++){
 const mean=n=>p.slice(i+1-n,i+1).reduce((a,b)=>a+b,0)/n;
 const vol=i<240?Infinity:Math.sqrt(r.slice(i-239,i+1).reduce((a,b)=>a+b,0)/240);
 const drop=i<240?0:-Math.log(p[i]/p[i-10])/(vol*Math.sqrt(10));
 if(drop>=3)last=i;
 const recent=i-last<=20;
 const cap=drop>=3?clip(1.5-drop/3):1;
 const rebound=recent&&p[i]>mean(10)?clip(Math.log(p[i]/Math.min(...p.slice(i-19,i+1)))/(vol*Math.sqrt(20))):0;
 const risk=i>=240&&mean(24)<mean(240);
 const t={A:Math.min(q[i],cap),B:Math.max(q[i],rebound),C:risk?Math.min(q[i],cap):Math.max(q[i],rebound)};
 t.D=.75*q[i]+.25*(drop>=3?cap:recent?rebound:q[i]);
 for(const name of Object.keys(t)){
 const a=out[name],prev=a.at(-1)??1,u=t[name];
 a.push(Math.abs(prev-u)>=.10||u===0||u===1||q[i]!==q[i-1]?u:prev);
 }
 }
 return out;
}
const base=targets(raw(24,240,'base',240));
const expanded=overlay(ndx,Array(ds.length-dates.length).fill(1).concat(base));
const all=Object.fromEntries(Object.entries(expanded).map(([key,w])=>[key,w.slice(-dates.length)]));
for(const [key,w] of Object.entries({hold:full,...all})){
 const {z,count,rev,large}=run(w);
 const sub=x=>stats(run(w,at(x)).z,at(x));
 console.log(key,...stats(z),...sub('2007-05-30'),...sub('2012'),count,rev,large,...stats(run(w,0,2).z),...stats(run(w,0,0,2).z));
 if(!long)console.log('episodes',key,...[['2018-08-29','2018-12-24'],['2020-02-19','2020-03-16'],['2021-12-27','2022-11-03'],['2025-02-19','2025-04-08']].map(([a,b])=>[0,63].map(l=>pct(z[at(b)+l]/z[at(a)]-1)).join('/')));
}
if(!long){
 // Synthetic index and ETF share a path. Cash is flat. Next open equals prior close.
 const results=[];
 for(const date of ['2018-08-29','2020-02-19','2025-02-19']){
 const anchor=ds.indexOf(date),prior=ndx.slice(anchor-500,anchor+1);
 for(const depth of [.2,.35,.5])for(const fall of [10,40,120])for(const rise of [20,60,120]){
 const path=prior.slice();
 for(let i=1;i<=fall+rise;i++)path.push(prior.at(-1)*(1-depth)**(i<=fall?i/fall:1-(i-fall)/rise));
 const arr=path.map((Close,i)=>({Date:ds[anchor-500+i],Open:path[i-1]??Close,Close}));
 let age=0,weight=1;
 const w=overlay(path,path.map((v,i)=>{
  if(i<240)return 1;
  const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
  const h=path.slice(i-240,i+1),fast=mean(h.slice(-24)),slow=mean(h.slice(1));
  age=fast<slow?age+1:0;
  const next=new Date(arr[i].Date+'T00:00:00Z');
  next.setUTCMonth(next.getUTCMonth()+1,1);
  if(previousUsEquitySession(next.toISOString().slice(0,10))===arr[i].Date){
   const scale=Math.sqrt(24*mean(h.slice(1).map((x,j)=>Math.log(x/h[j])**2)));
   const g=(fast/slow-1)/scale,speed=clip((mean(h.slice(-48,-24))/fast-1)/scale);
   const u=clip(1+Math.min(0,g)*Math.min(2,age/24+speed*clip(-g)));
   if(u===0||u===1||Math.abs(weight-u)>=.1)weight=u;
  }
  return weight;
 }));
 for(const [key,t] of Object.entries(w)){
 let equity=t[500],cash=1-equity,low=1;
 for(let i=501;i<path.length;i++){
 if(t[i-1]!==t[i-2]){
 const total=equity+cash,target=t[i-1]*total;
 const net=total-.0007*Math.abs(target-equity);equity=net*t[i-1];cash=net-equity;
 }
 equity*=path[i]/path[i-1];low=Math.min(low,cash+equity);
 }
 results.push({key,fall,dd:pct(low-1),ret:pct(cash+equity-1)});
 }
 }
 }
 for(const fall of [10,40,120])for(const key of Object.keys(all)){
 const a=results.filter(x=>x.key===key&&x.fall===fall);
 assert.equal(a.length,27);
 const med=k=>a.map(x=>x[k]).sort((a,b)=>a-b)[13];
 console.log('scenario',fall,key,med('dd'),med('ret'));
 }
}
