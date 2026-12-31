import {M1,M4,adjust} from './kospi_k06_n.mjs';
import {q,cut} from './kospi_k06_base.mjs';
import {dates,windows,prices,simulate,stats,pct} from './kospi_relative.mjs';
import {pre26} from './kospi_whipsaw.mjs';
import assert from 'node:assert/strict';
const series={M1:simulate(M1),N1:simulate(adjust(M1,'weak',.5)),N2:simulate(adjust(M4,'weak',.5))};
assert.deepEqual(stats(series.N1),[20.17,-20.97]);
function quant(a,p){const s=[...a].sort((x,y)=>x-y),i=(s.length-1)*p;return +((s[Math.floor(i)]+s[Math.ceil(i)])/2).toFixed(2);}
function recovery(z){
 let peak=0,low=0,dd=0,start=0,max=0,from,to;
 for(let i=1;i<z.length;i++){
  if(z[i]/z[peak]-1<dd){dd=z[i]/z[peak]-1;low=i;start=peak;}
  if(z[i]>=z[peak]||i===z.length-1){
   if(i-peak>max){max=i-peak;from=peak;to=i;}
   if(z[i]>=z[peak])peak=i;
  }
 }
 const end=z.findIndex((x,i)=>i>low&&x>=z[start]);
 return [dates[start],dates[low],dates[end],end-low,max,dates[from],dates[to]];
}
function mode(x){
 if(x.drawdown120<=-.1&&x.roc5>0&&x.roc20>0)return 'RECOVERY';
 if(x.roc20<=-3||x.drawdown120<=-.1)return 'BEAR';
 return x.roc20>=3?'BULL':'RANGE';
}
for(const [name,z] of Object.entries({...series,KOSPI:prices})){
 console.log(name,...stats(z),...recovery(z));
 for(const pairs of windows){
  const r=pairs.map(([s,e])=>{
   const [c,d]=stats(z,s,e);
   return {s,c,d,ex:c-stats(prices,s,e)[0],win:z[e]/z[s]>prices[e]/prices[s]};
  });
  const worst=r.reduce((a,b)=>a.c<b.c?a:b);
  console.log(pairs.length,quant(r.map(x=>x.c),.5),worst.c,dates[worst.s],quant(r.map(x=>x.d),.5),pct(r.filter(x=>x.win).length/r.length),...[.1,.5,.9].map(p=>+quant(r.map(x=>x.ex),p).toFixed(2)));
 }
 const groups={};
 for(let i=1;i<z.length;i++){
  const g=groups[mode(q[i-1])]??={n:0,sum:0};
  g.n++;g.sum+=Math.log(z[i]/z[i-1]);
 }
 console.log(Object.entries(groups).map(([s,g])=>[s,g.n,+(1e4*g.sum/g.n).toFixed(2)]));
}
for(const [n,z] of Object.entries(series)){
 console.log(n,stats(z,0,pre26),stats(z,cut,pre26));
 for(const years of [[1998,2008],[1997,1998,1999,2000,2001,2007,2008,2009]]){
  let days=0,r=0,dd=0,p=0;
  for(let i=1;i<z.length;i++)if(!years.includes(+dates[i].slice(0,4))){
   days+=(Date.parse(dates[i])-Date.parse(dates[i-1]))/86400000;
   r+=Math.log(z[i]/z[i-1]);p=Math.max(p,r);dd=Math.min(dd,r-p);
  }
  console.log(years.length,pct(Math.expm1(r*365.25/days)),pct(Math.expm1(dd)));
 }
}
for(const pairs of windows){
 for(const [a,b] of [['N1','N2'],['N1','M1']]){
  const diff=pairs.map(([s,e])=>stats(series[a],s,e)[0]-stats(series[b],s,e)[0]);
  console.log(a,b,pairs.length,quant(diff,.5),diff.filter(d=>d>0).length,diff.filter(d=>d===0).length);
 }
}
