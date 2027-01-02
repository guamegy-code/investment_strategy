import {build,run,ndx,ds,long,clip,fill} from './qqq_qr04.mjs';
import {dates,prices,orders,sim,stats,at,end,full,pct} from './qqq_basics.mjs';
import assert from 'node:assert/strict';
const old=build(ndx,ds),s=at('2007-05-30');
const hist=[full,old.C,old.CD].map(w=>run(w,s).z);
if(import.meta.main&&!long){
for(let y=2007;y<=2026;y++){
 const a=Math.max(s,end(String(y))),b=end(String(y+1));
 console.log(y,...hist.map(z=>pct(z[b]/z[a]-1)));
}
for(const z of hist.slice(1)){
 const x=dates.flatMap((d,i)=>i>s&&d.slice(0,7)!==dates[i+1]?.slice(0,7)?[i]:[]);
 console.log(x.map((b,i)=>{const a=x[i-1]??s;return [dates[b],pct(z[b]/z[a]-hist[0][b]/hist[0][a]),pct(hist[0][b]/hist[0][a]-1)]}).sort((a,b)=>a[1]-b[1]).slice(0,7));
}
}
function calc(p,d,offset=0,k=1){
 const w={C04:[],CD04:[],A:[],B:[],C:[],D:[],E:[],F:[]};
 const r=p.map((x,i)=>i?Math.log(x/p[i-1])**2:0);
 const age=[0,0],wk=x=>Math.floor((Date.parse(x)+259200000)/604800000);
 for(let i=0;i<p.length;i++){
 const avg=(x,n)=>x.slice(i+1-n,i+1).reduce((a,b)=>a+b,0)/n;
 const month=j=>j>=0&&j+1<d.length&&d[j].slice(0,7)!==d[j+1].slice(0,7);
 const t={};
 for(const j of [0,1]){
 const [n,l,v]=[20,200,250].map(x=>Math.round(x*k*(j?1.2:1)));
 if(i<v)continue;
 const vol=Math.sqrt(avg(r,v)),ma=avg(p,n),g=(ma/avg(p,l)-1)/(vol*Math.sqrt(n));
 age[j]=g<0?age[j]+1:0;
 const a=age[j]/n,c=clip(1+g*Math.min(2,a));
 if(j){t.A=c;continue;}
 const cap=vol/Math.sqrt(avg(r,n));
 t.C04=t.B=c;t.CD04=Math.min(c,cap);
 t.C=clip(1+g*2*a/(1+a));
 t.D=g<0?t.CD04:c;
 t.E=Math.max(c,clip((p[i]/ma-1)/(vol*Math.sqrt(n))));
 t.F=Math.max(.25,c);
 }
 for(const [name,x] of Object.entries(w)){
 const prev=x.at(-1)??1,u=t[name]??1;
 const review=month(i-offset-(name==='B'?2:0))||(name==='E'&&u>prev&&wk(d[i])!==wk(d[i+1]));
 x.push(review&&(Math.abs(u-prev)>=.1||u===0||u===1)?u:prev);
 }
 }
 return Object.fromEntries(Object.entries(w).map(([name,x])=>[name,x.slice(-dates.length)]));
}
export {calc};
export function evaluate(calc,check){
const variants={hold:full,...calc(ndx,ds)};
check(variants);
const shifts=[-5,-2,0,2,5].map(x=>calc(ndx,ds,x)),alt=calc(prices,dates);
const parts=[.8,1.2].map(k=>calc(ndx,ds,0,k));
const m=dates.flatMap((d,i)=>i&&dates[i-1].slice(0,7)!==d.slice(0,7)?[i]:[]);
const h=run(full).z;
console.log('name full 07 12 T3 T3_07 count rev large double alt pre26 gaps5/10');
for(const [name,w] of Object.entries(variants)){
 assert(w.every(x=>x>=0&&x<=1));
 const {z,count,rev,large}=run(w);
 const sub=(x,a=s,lag=0)=>stats(run(x,a,lag).z,a);
 const worst=[60,120].map(n=>pct(Math.min(...m.slice(n).map((b,i)=>(z[b]/z[m[i]])**(12/n)-(h[b]/h[m[i]])**(12/n)))));
 console.log(name,...stats(z),...sub(w),...sub(w,at('2012')),...sub(w,0,2),...sub(w,s,2),count,rev,large,...stats(run(w,0,0,2).z),...sub(alt[name]??w,0),...stats(z,0,end('2026')),...worst);
 if(long||name==='hold')continue;
 const nav=run(w,s).z;
 console.log('years',name,...[2008,2009,2019,2020,2022,2023,2025].map(y=>pct(nav[end(String(y+1))]/nav[end(String(y))]-1)));
 console.log('shift07',name,...shifts.flatMap(a=>sub(a[name])),'period',...parts.flatMap(a=>sub(a[name],0)));
 let seed=37;
 const t=orders(w,s);
 const trials=Array.from({length:100},()=>{
 const due=Array(dates.length).fill(-1);
 t.forEach((o,i)=>{const j=i+Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32));if(o&&j<t.length)due[j]=i;});
 let last=-1;
 return stats(sim(due.map(i=>i>last?t[last=i]:null),1,0,fill).z,s);
 });
 console.log('random07',name,...[0,1].flatMap(k=>{const a=trials.map(r=>r[k]).sort((a,b)=>a-b);return [a[5],a[50],a[95]]}));
}
return variants;
}
if(import.meta.main){
const variants=evaluate(calc,variants=>{for(const key of ['C','CD'])assert.deepEqual(variants[key+'04'].slice(0,-1),old[key].slice(0,-1));});
for(const k of [1.1,1.15,1.2,1.25,1.3]){
 const w=calc(ndx,ds,0,k).C04;
 if(k===1.2)assert.deepEqual(w,variants.A);
 console.log('near',k,...stats(run(w).z),...stats(run(w,s).z,s));
}

}
