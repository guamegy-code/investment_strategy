import {raw} from './qqq_qr09.mjs';
import {study} from './qqq_qr13.mjs';
import {run,ndx} from './qqq_qr04.mjs';
import {dates,stats,at,full} from './qqq_basics.mjs';
export function daily(x,band=.10,confirm=1){
 let prev=1,dir=0,days=0;
 return x.map((u,i)=>{
  let limit=band;
  if(band==='adaptive'){
   const fall=i>=20?Math.max(0,1-ndx[i]/ndx[i-20]):0;
   limit=.20-Math.min(.15,fall);
  }
  const sign=Math.sign(u-prev);
  if(!sign||(Math.abs(u-prev)<limit&&u!==0&&u!==1)){dir=days=0;return prev;}
  days=dir===sign?days+1:1;
  dir=sign;
  if(days>=confirm){prev=u;dir=days=0;}
  return prev;
 }).slice(-dates.length);
}
if(import.meta.main){
 const x=raw(24,240,'base',240);
 function show(name,w){
 const {z,count,rev,large}=run(w);
 const sub=s=>stats(run(w,at(s)).z,at(s));
 console.log(name,...stats(z),...sub('2007-05-30'),...sub('2012'),count,rev,large,...stats(run(w,0,2).z));
 }
 show('hold',full);
 for(const [key,b,c] of [['daily',.1,1],['15',.15,1],['20',.2,1],['confirm',.1,2],['adaptive','adaptive',1]]){
 const q=daily(x,b,c);
 show('Q01-'+key,q);
 show('C40-'+key,study(20,.05,.02,q).C40);
 }

 for(const [key,down,up] of [['smooth',5,5],['slowSell',5,1],['fastBuy',10,1],['fastSell',1,5]]){
 let filtered=1;
 const y=x.map(u=>{
 const h=u<filtered?down:up;
 filtered=u+(filtered-u)*Math.pow(.5,1/h);
 if(Math.abs(filtered-u)<.005)filtered=u;
 return filtered;
 });
 const q=daily(y);
 show('Q01-'+key,q);
 show('C40-'+key,study(20,.05,.02,q).C40);
 }
}
