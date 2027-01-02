import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {D,q} from './qqq_qr20.mjs';
import {caps} from './qqq_qr26.mjs';
import {ndx,long,clip} from './qqq_qr04.mjs';
import {feats} from './qqq_qr12.mjs';
import {dates,at,end,orders,sim,stats,closes,pct} from './qqq_basics.mjs';
const n=dates.length,cut=ndx.length-n,a=at('2007-05-30'),b=at('2012');
function ema(span){
 let v=ndx[0];
 return ndx.map(p=>v+=2/(span+1)*(p-v));
}
const fast=ema(20),mid=ema(55),slow=ema(200);
const run=(w,start=0,lag=0)=>sim(orders(w,start),1,lag);
const ref=run(D).z;
function episodes(c){
 const out=[];
 for(let i=0;i<n;){
 if(c[i]===1){i++;continue;}
 const s=i,k=cut+s;
 while(i<n&&c[i]<1)i++;
 const {sd,f,m}=feats[k];
 out.push({s,e:i,cap:c[s],sd,f,m,slope:mid[k]/mid[k-5]-1,below:ndx[k]<mid[k],bear:mid[k]<slow[k],overlap:q[s]!==D[s]});
 }
 return out;
}
const apply=(c)=>D.map((w,i)=>Math.min(w,c[i]));
const c=caps(200,'scaled'),base=apply(c),events=episodes(c);
if(!long){
 assert.deepEqual(stats(run(base).z),[14.47,-34.45]);
 const z=run(base).z,rows=[];
 for(const ev of events){
 const {s,e}=ev;
 const prefix=base.slice();

 for(let i=s;i<e;i++)prefix[i]=D[i];
 const ignored=run(prefix).z;
 const early=base.slice();
 early[e-1]=D[e-1];
 const first=run(early).z;
 const j=Math.min(n-1,e+1);
 const diff=(x,y)=>100*Math.log(x[j]/y[j]);
 rows.push({from:dates[s],until:dates[e]||'open',days:e-s,...ev,impact:diff(z,ignored),beforeLast:diff(first,ignored),last:diff(z,first),effective:base.slice(s,e).some((v,i)=>v!==D[s+i])});
 }
 writeFileSync('tmp/qr27-events.csv',[Object.keys(rows[0]).join(','),...rows.map(x=>Object.values(x).join(','))].join('\n'));
 for(const [key,test] of Object.entries({all:r=>true,below:r=>r.below,bear:r=>r.bear,fall:r=>r.slope<0,lowVol:r=>r.sd<.015,overlap:r=>r.overlap,short:r=>r.days<=5,hard:r=>r.m<-.05,ordinary:r=>!([2000,2001,2002,2007,2008,2009,2020,2022].includes(+r.from.slice(0,4)))})){
 const a=rows.filter(r=>test(r)&&r.effective);
 console.log(key,a.length,a.filter(r=>r.impact<0).length,...['impact','beforeLast','last'].map(v=>a.reduce((s,r)=>s+r[v],0).toFixed(2)));
 }
 console.log(rows.sort((a,b)=>a.impact-b.impact).slice(0,5).map(r=>[r.from,r.days,r.impact.toFixed(2),r.last.toFixed(2)]));
}
function variant(c,mode,limit=.015){
 let cap=1,age=0,admit=false;
 return D.map((w,i)=>{
 const k=i+cut;
 if(c[i]===1){cap=1;age=0;return w;}
 if(!age){
 cap=c[i];
 const linked=D[i]!==q[i],high=feats[k].sd>=limit;
 admit=mode==='overlap'||mode==='bridge'?linked:mode==='vol'?high:mode==='either'?linked||high:true;
 }
 age++;
 if(!admit)return w;

 const wait=mode==='wait'||mode==='stage';
 if(wait&&age<=3)return w;
 if(mode==='step'&&age<=3)return Math.min(w,(1+cap)/2);
 const above=ndx[k]>fast[k];
 const release=mode==='early'||mode==='stage'||mode==='bridge';
 if(above&&release)cap=1;
 if(above&&mode==='half')cap=(1+cap)/2;
 if(above&&mode==='smooth')cap+= (1-cap)*clip((ndx[k]/fast[k]-1)/Math.max(.001,feats[k].sd));
 return Math.min(w,cap);
 });
}
console.log('name CAGR DD count rev turn close BIL DD T3 DD 2012 DD crisisDD');
for(const span of [200,120]){
 const c=caps(span,'scaled');
 for(const mode of ['D','base','overlap','either','bridge','vol','wait','step','early','half','smooth','stage']){
 const w=mode==='D'?D:variant(c,mode);
 if(mode==='base')assert.deepEqual(w,apply(c));
 const {z,count,rev,turn}=run(w);
 const sub=(i,l=0)=>stats(run(w,i,l).z,i);
 console.log(span+mode,...stats(z),count,rev,turn,...long?[]:[stats(sim(orders(w),1,0,closes).z)[0],...sub(a),...sub(a,2),...sub(b),...[[2000,2002],[2007,2009],[2020,2020],[2022,2022]].map(([y,e])=>stats(z,end(String(y)),end(String(e+1)))[1])]);
 }
}

for(const span of [120,200]){
 const c=caps(span,'scaled');
 for(const mode of ['D','overlap','vol','either']){
 if(span===200&&mode==='D')continue;
 const w=mode==='D'?D:variant(c,mode);
 const {z,trades}=run(w);
 const big=trades.filter(({i,diff},j)=>j&&i-trades[j-1].i<=5&&diff*trades[j-1].diff<0&&Math.min(Math.abs(diff),Math.abs(trades[j-1].diff))>=.30).length;
 if(['vol','either'].includes(mode))console.log('range',span,mode,...[.012,.0135,.015,.0165,.018].map(v=>stats(run(variant(c,mode,v)).z).join('/')));
 if(long){
 const split=at("1999-03-10");
 console.log("split",span,mode,...stats(z,0,split-1),...stats(run(w,split).z,split));
 continue;
 }
 const large=trades.flatMap(({i,diff},j)=>j&&i-trades[j-1].i<=5&&diff*trades[j-1].diff<0&&Math.min(Math.abs(diff),Math.abs(trades[j-1].diff))>=.30?[dates[i]]:[]);
 console.log('large',span,mode,large.join(','));
 const ys=[];
 for(let y=1999;y<=2026;y++){
 const i=Math.max(0,end(String(y))),j=end(String(y+1));
 const delta=Math.log(z[j]/z[i])-Math.log(ref[j]/ref[i]);
 if(Math.abs(delta)>1e-6)ys.push([y,delta]);
 }
 ys.sort((x,y)=>y[1]-x[1]);
 const t=orders(w,a);let seed=37;
 const trials=Array.from({length:100},()=>{
 const due=Array(n).fill(-1);
 t.forEach((o,i)=>{const j=i+Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32));if(o&&j<n)due[j]=i;});
 let last=-1;
 return stats(sim(due.map(i=>i>last?t[last=i]:null)).z,a);
 });
 const top=ys[0];
 console.log('stress',span,mode,big,...[0,1].map(k=>trials.map(r=>r[k]).sort((x,y)=>x-y)[50]),...stats(sim(orders(w),2).z),ys.filter(r=>r[1]>0).length,ys.filter(r=>r[1]<0).length,top?.[0],pct(top?.[1]||0),pct(ys.slice(1).reduce((s,r)=>s+r[1],0)));
 }
}
