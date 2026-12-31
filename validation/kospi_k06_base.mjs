import {model,delay} from './kospi_k06_dynamic.mjs';
import {dates,prices,rows,simulate,stats,b,Portfolio,opens} from './kospi_relative.mjs';
import {activity,crisis,pre26} from './kospi_whipsaw.mjs';
import assert from 'node:assert/strict';
const E=model(0,20,3,.1,true);
const risk=prices.map((_,i)=>{
 let sum=0;
 for(let j=Math.max(1,i-19);j<=i;j++)sum+=Math.log(prices[j]/prices[j-1])**2;
 return Math.max(.01,100*Math.sqrt(sum));
});
function turnover(t){
 const p=new Portfolio(.00015,.0002);
 let total=0;
 for(let i=0;i<t.length;i++){
  if(i&&t[i-1]!==t[i-2])total+=Math.abs(t[i-1]-p.weights(opens[i])['^KS11']);
  p.update(opens[i],dates[i]);
  if(t[i]!==t[i-1])p.start({'^KS11':t[i],KRW_CASH:1-t[i]},1,dates[i]);
 }
 return total.toFixed(2);
}
const cut=dates.findIndex(d=>d>='2010')-1;
const sq=prices.map((p,i)=>i?Math.log(p/prices[i-1])**2:0);
function variant(n=120,power=0,depth=.2,limit=10,minimum=n){
 let target;
 return E.map((x,i)=>{
  if(i&&x===E[i-1]&&crisis[i]===crisis[i-1])return target;
  if(crisis[i]||x!==1||rows[i].market.KOSPI.drawdown120> -depth)return target=x;
  const long=i<minimum?risk[i]:100*Math.sqrt(20*sq.slice(Math.max(1,i-n+1),i+1).reduce((a,b)=>a+b,0)/Math.min(i,n));
  return target=Math.min(1,limit/risk[i]*(long/risk[i])**power);
 });
}
const K=variant(),L=variant(250,.5);
const v=simulate(L),q=rows.map(r=>r.market.KOSPI);
assert.deepEqual(stats(v,cut),[17.23,-15.73]);
const ratio=risk.map((r,i)=>r/risk[i-5]);
function defend(base,kind,threshold,days=10,size=.3,growth=1){
 let since=-Infinity,peak=-Infinity;
 return base.map((x,i)=>{
  if(x!==1||crisis[i]||base[i-1]!==1||crisis[i-1]){since=peak=-Infinity;return x;}
  const {roc20:m,roc5:f}=q[i];
  if(m>=5)peak=i;
  if(i-since<days&&f<2)return 1-size;
  since=-Infinity;
  const trigger=kind==='vol'?ratio[i]>=threshold&&f<0:
   kind==='mix'?i-peak<=10&&m<threshold&&f<0&&ratio[i]>=growth:kind==='fade'?i-peak<=10&&m<threshold&&f<0:
   kind==='both'?ratio[i]>=threshold&&m>0&&f<0:
   kind==='slow'?m<0&&f<0&&ratio[i]<threshold:
   f<=-threshold&&m>0;
  if(trigger){since=i;return 1-size;}
  return x;
 });
}
export {E,K,L,q,cut,risk,ratio,defend,turnover};
