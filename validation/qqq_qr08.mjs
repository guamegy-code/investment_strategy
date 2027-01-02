import assert from 'node:assert/strict';
import {study,bridge} from './qqq_qr07.mjs';
import {evaluate} from './qqq_qr05.mjs';
import {ndx,ds,clip,run,long} from './qqq_qr04.mjs';
import {dates,stats,at,end,pct} from './qqq_basics.mjs';

export function test08(p,d,offset=0,k=1){
 const out={QR07F:[],QR07CF:[],A:[],B:[],C:[],D:[],E:[],F:[],AD:[]};
 const [n,l,v]=[24,240,300].map(x=>Math.round(x*k));
 const r=p.map((x,i)=>i?Math.log(x/p[i-1])**2:0);
 let age=0;
 const week=x=>Math.floor((Date.parse(x)+259200000)/604800000);
 const raw=[];
 for(let i=0;i<p.length;i++){
 const j=i-offset,month=j>=0&&j+1<d.length&&d[j].slice(0,7)!==d[j+1].slice(0,7);
 const weekly=j>=0&&j+1<d.length&&week(d[j])!==week(d[j+1]);
 const mean=(x,len,b=i)=>x.slice(b+1-len,b+1).reduce((a,b)=>a+b,0)/len;
 const t={};
 if(i>=v){
 const vol=Math.sqrt(mean(r,v)),scale=vol*Math.sqrt(n),ma=mean(p,n),slow=mean(p,l),g=(ma/slow-1)/scale;
 age=g<0?age+1:0;
 const speed=h=>clip((mean(p,n,i-h)/ma-1)/(vol*Math.sqrt(h)));
 const target=x=>clip(1+Math.min(0,g)*Math.min(2,age/n+x));
 const f=target(speed(n));
 const buy=clip((ma/mean(p,n,i-5)-1)/(vol*Math.sqrt(5)))*clip((p[i]/ma-1)/scale);
 t.QR07F=f;t.QR07CF=Math.max(f,buy);
 t.A=target(speed(n)*clip(-g));
 t.B=target((speed(Math.round(n/2))+speed(n)+speed(2*n))/3);
 const last=mean(p,l,i-n);
 const improving=slow>=last||slow/last>last/mean(p,l,i-2*n);
 t.C=improving?t.QR07CF:f;
 t.D=Math.max(f,buy/(1+Math.max(0,-g)));
 t.AD=Math.max(t.A,buy/(1+Math.max(0,-g)));
 t.E=(f+Math.min(f,vol/Math.sqrt(mean(r,n))))/2;
 raw.push(f);
 t.F=raw.slice(-20).reduce((a,b)=>a+b,0)/Math.min(20,raw.length);
 }
 for(const [name,w] of Object.entries(out)){
 const prev=w.at(-1)??1,u=t[name]??1;
 const review=name==='F'?weekly:month||(['QR07CF','C','D','AD'].includes(name)&&weekly&&u>prev);
 w.push(review&&(Math.abs(u-prev)>=.1||u===0||u===1)?u:prev);
 }
 }
 return Object.fromEntries(Object.entries(out).map(([name,w])=>[name,w.slice(-dates.length)]));
}
if(import.meta.main){
 const result=evaluate(test08,v=>{
 const old=study(ndx,ds);
 assert.deepEqual(v.QR07F,old.F);assert.deepEqual(v.QR07CF,old.CF);
 });
 if(!long){
 const alt=test08(bridge,ds);
 for(const [name,w] of Object.entries(result)){
 const z=run(w,at('2007-05-30')).z;
 console.log('quarters',name,...['2009','2019','2022'].flatMap(y=>[y+'-04',y+'-07',y+'-10',String(+y+1)].map((x,i)=>pct(z[end(x)]/z[end([y,y+'-04',y+'-07',y+'-10'][i])]-1))));
 console.log('paired and Q1 09/19/22/23',name,...stats(run(alt[name]??w).z),...['2009','2019','2022','2023'].map(y=>pct(z[end(y+'-04')]/z[end(y)]-1)));
 }
 }
}
