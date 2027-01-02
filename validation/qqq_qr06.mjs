import {calc,evaluate} from './qqq_qr05.mjs';
import {ndx,ds,clip} from './qqq_qr04.mjs';
import {dates} from './qqq_basics.mjs';
import assert from 'node:assert/strict';

export function candidates(p,d,offset=0,k=1){
 const series={QR05A:[],A:[],B:[],C:[],D:[],E:[],F:[]};
 const r=p.map((x,i)=>i?Math.log(x/p[i-1])**2:0);
 const scales=[1.2,1,1.4].map(f=>[20,200,250].map(x=>Math.round(x*k*f)));
 const age=[0,0,0];
 let recovery=0;
 const week=x=>Math.floor((Date.parse(x)+259200000)/604800000);
 for(let i=0;i<p.length;i++){
  const j=i-offset;
  const monthly=j>=0&&j+1<d.length&&d[j].slice(0,7)!==d[j+1].slice(0,7);
  const weekly=i+1<d.length&&week(d[i])!==week(d[i+1]);
  const mean=(x,n,b=i)=>x.slice(b+1-n,b+1).reduce((a,v)=>a+v,0)/n;
  const t={};
  let shock=false;
  const legs=scales.map(([n,l,v],id)=>{
   if(i<v)return 1;
   const vol=Math.sqrt(mean(r,v)),ma=mean(p,n),gap=(ma/mean(p,l)-1)/(vol*Math.sqrt(n));
   age[id]=gap<0?age[id]+1:0;
   const base=clip(1+gap*Math.min(2,age[id]/n));
   if(id===0){
    const cap=vol/Math.sqrt(mean(r,n));
    const rising=ma>mean(p,n,i-5)&&p[i]>ma;
    recovery=rising?recovery+1:0;
    t.QR05A=base;
    t.A=Math.min(base,cap);
    t.B=recovery>=5?Math.max(base,.5):base;
    t.C=Math.max(base,.5*clip(1+gap/2));
    // Positive gap: up or sideways. Negative gap: recovery or decline.
    t.D=gap>=0?(rising?1:t.A):(rising?t.C:t.A);
    shock=Math.log(p[i]/p[i-5]) < -2*vol*Math.sqrt(5);
    t.F=shock?t.A:base;
   }
   return base;
  });
  t.E=legs.reduce((a,b)=>a+b,0)/3;
  for(const [name,w] of Object.entries(series)){
   const prev=w.at(-1)??1,u=t[name]??1;
   const review=monthly||(name==='B'&&weekly&&recovery>=5&&u>prev)||(name==='F'&&shock&&u<prev);
   w.push(review&&(Math.abs(u-prev)>=.1||u===0||u===1)?u:prev);
  }
 }
 return Object.fromEntries(Object.entries(series).map(([name,w])=>[name,w.slice(-dates.length)]));
}
if(import.meta.main)evaluate(candidates,v=>assert.deepEqual(v.QR05A,calc(ndx,ds).A));
