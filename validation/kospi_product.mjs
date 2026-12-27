import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {base} from './kospi_active.mjs';
import {Portfolio,opens,closes,dates,stats,pct} from './kospi_relative.mjs';

function quotes(file,ticker){
 const [fields,symbols,,...lines]=readFileSync(file,'utf8').trim().split(/\r?\n/).map(l=>l.split(','));
 const col=k=>fields.findIndex((f,i)=>f===k&&symbols[i]===ticker);
 const op=col('Open'),cl=col('Close'),adj=col('Adj Close'),vol=col('Volume');
 assert.ok(Math.min(op,cl,vol)>0);
 return new Map(lines.filter(r=>+r[vol]>0).map(r=>{
   const scale=adj<0?1:r[adj]/r[cl];
   assert.ok(r[op]*scale>0&&r[cl]*scale>0);
   return [r[0],{open:r[op]*scale,close:r[cl]*scale}];
 }));
}
const equity=quotes('tmp/kospi.csv','226490.KS'),fund=quotes('tmp/kospi_defensive.csv','488770.KS');
export function product(label,actual,models,cost=1){
 const bars=dates.flatMap((d,i)=>{
   const stock=equity.get(d),cash=fund.get(d);
   if(!stock||actual&&!cash)return [];
   return [{i,op:{stock:stock.open,cash:actual?cash.open:opens[i].KRW_CASH},
      cl:{stock:stock.close,cash:actual?cash.close:closes[i].KRW_CASH}}];
 });
 const first=bars[0].i,last=bars.at(-1).i;
 console.log(label,dates[first],dates[last],bars.length,'missing',last-first+1-bars.length,'total CAGR MDD changes');
 for(const [name,w] of Object.entries({hold:base.map(()=>1),...models})){
   const p=new Portfolio(.00015*cost,.0002*cost);
   const v=Array(first).fill(1);
   let prev;
   for(const {i,op,cl} of bars){
     const x=w[i];
     p.update(op,dates[i]);
     if(x!==prev)p.start({stock:x,cash:1-x},1,dates[i]);
     prev=x;
     while(v.length<i)v.push(v.at(-1));
     v.push(p.value(cl));
   }
   if(actual&&name==='K01')assert.ok(Math.abs(v.at(-1)-2.7590029051456932)<1e-5);
   console.log(label,name,pct(v.at(-1)-1),...stats(v,first,last),p.rebalances.filter(e=>e.ExecutionDate).length-1);
 }
}
export const missingDays=dates.filter(d=>d>=fund.keys().next().value&&(!equity.has(d)||!fund.has(d)));
