import {candidates} from './qqq_qr06.mjs';
import {evaluate} from './qqq_qr05.mjs';
import {ndx,ds,clip,run,long} from './qqq_qr04.mjs';
import {dates,prices,stats,at,end,pct} from './qqq_basics.mjs';
import assert from 'node:assert/strict';
if(import.meta.main&&!long){
 const x=candidates(ndx,ds).A,y=candidates(prices,dates).A;
 for(const w of [x,y]){
 const {z}=run(w);
 let peak=0,a,b,dd=0;
 z.forEach((v,i)=>{if(v>z[peak])peak=i;if(v/z[peak]-1<dd){a=peak;b=i;dd=v/z[a]-1}});
 console.log('drawdown',dates[a],dates[b],pct(dd));
 }
 console.log('signal differences',dates.flatMap((d,i)=>d.slice(0,7)!==dates[i+1]?.slice(0,7)&&Math.abs(x[i]-y[i])>.08?[ [d,pct(x[i]),pct(y[i])] ]:[]).slice(0,15));
}
const cut=ds.length-dates.length;
export const bridge=ndx.slice(0,cut).map(x=>x*prices[0]/ndx[cut]).concat(prices);
if(import.meta.main&&!long){
 const z=candidates(bridge,ds).A;
 console.log('warm',...stats(run(z).z),pct(z[end('2000-05')]));
}
export function study(p,d,offset=0,k=1){
 const out={QR05A:[],QR06A:[],A:[],B:[],C:[],D:[],E:[],F:[],CF:[]};
 const [n,l,v]=[24,240,300].map(x=>Math.round(x*k));
 const r=p.map((x,i)=>i?Math.log(x/p[i-1])**2:0);
 let age=0;
 const week=x=>Math.floor((Date.parse(x)+259200000)/604800000);
 for(let i=0;i<p.length;i++){
 const j=i-offset,monthly=j>=0&&j+1<d.length&&d[j].slice(0,7)!==d[j+1].slice(0,7);
 const weekly=i+1<d.length&&week(d[i])!==week(d[i+1]);
 const mean=(x,len,b=i)=>x.slice(b+1-len,b+1).reduce((a,b)=>a+b,0)/len;
 const t={};
 if(i>=v){
 const vol=Math.sqrt(mean(r,v)),scale=vol*Math.sqrt(n),ma=mean(p,n),g=(ma/mean(p,l)-1)/scale;
 age=g<0?age+1:0;
 const a=age/n,base=clip(1+g*Math.min(2,a)),def=Math.min(base,vol/Math.sqrt(mean(r,n)));
 const up=clip((ma/mean(p,n,i-5)-1)/(vol*Math.sqrt(5)));
 t.QR05A=base;t.QR06A=def;
 t.A=Math.min(base,vol/Math.sqrt(mean(r,2*n)));
 t.B=Math.max(base,.5*clip(1+g/2)*clip(1-age/l));
 t.C=Math.max(base,up*clip((p[i]/ma-1)/scale));
 t.D=def+(base-def)*clip(g);
 t.E=(base+def)/2;
 t.F=clip(1+Math.min(0,g)*Math.min(2,a+clip((mean(p,n,i-n)/ma-1)/scale)));
 t.CF=Math.max(t.F,up*clip((p[i]/ma-1)/scale));
 }
 for(const [name,w] of Object.entries(out)){
 const prev=w.at(-1)??1,u=t[name]??1;
 w.push((monthly||((name==='C'||name==='CF')&&weekly&&u>prev))&&(Math.abs(u-prev)>=.1||u===0||u===1)?u:prev);
 }
 }
 return Object.fromEntries(Object.entries(out).map(([key,w])=>[key,w.slice(-dates.length)]));
}
if(import.meta.main){const res=evaluate(study,v=>{
 const old=candidates(ndx,ds);
 assert.deepEqual(v.QR05A,old.QR05A);assert.deepEqual(v.QR06A,old.A);
});
if(import.meta.main&&!long){
 const paired=study(bridge,ds);
 for(const [name,w] of Object.entries(res)){
 if(name==='hold')continue;
 const z=run(w).z;
 console.log('detail',name,...stats(run(paired[name]).z),...stats(z,end('2000'),end('2003')),...['2009-03','2019-01','2023-01'].map(d=>{const i=at(d);return pct(z[i+19]/z[i-1]-1)}));
 }
}
}
