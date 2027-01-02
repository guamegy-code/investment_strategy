import {model,feats} from './qqq_qr12.mjs';
import {ndx,ds,run,long,clip,fill} from './qqq_qr04.mjs';
import {dates,stats,at,end,pct,full,orders,sim} from './qqq_basics.mjs';
import assert from 'node:assert/strict';
const ref=model(),q=ref.Q01,n=q.length,cut=ds.length-n,a=at('2007-05-30'),b=at('2012');
export function study(period=20,high=.05,low=.02,q=ref.Q01){
 const out={One:[],A:[],B:[],C:[],D:[],E:[],F:[],C40:[],AC:[]};
 const m=ndx.map((p,i)=>p/ndx[i-period]-1);
 let start=-Infinity,last=-Infinity,peak=0,wait=1,split=-Infinity,accepted=false,later=false,allow=false,dropSize=0,fadeSize=0;
 for(let i=0;i<n;i++){
 const j=i+cut,x=q[i],{drop,f,risk,sd}=feats[j];
 if(x!==1||q[i-1]!==1||drop>=3||feats[j-1]?.drop>=3||f>=.02||i-start>=10)start=-Infinity;
 if(!Number.isFinite(start)&&x===1&&q[i-1]===1&&drop<3&&feats[j-1]?.drop<3&&m[j]<low&&f<0){
 peak=Math.max(...m.slice(Math.max(0,j-10),j+1));
 if(peak>=high){
 start=i;accepted=later=false;wait=-f>=.25*risk?1:2;
 dropSize=.6*clip(-f/risk);
 fadeSize=.6*clip((peak-m[j])/(2*high));
 }
 }
 if(i===start+1){
 accepted=ndx[j]<=ndx[j-1];
 allow=i-last>5;
 }
 if(i===start+wait)later=ndx[j]<=ndx[j-wait];
 const active=Number.isFinite(start)&&accepted;
 const u=active?.7:x;
 out.One.push(u);
 out.A.push(active?1-dropSize:x);
 out.B.push(Number.isFinite(start)&&later?.7:x);
 out.C.push(active?1-fadeSize:x);
 out.C40.push(active?1-Math.min(.4,fadeSize):x);
 out.AC.push(active?1-Math.min(.4,(dropSize+fadeSize)/2):x);
 if(i&&out.One[i-1]===.7&&u===1&&sd<.015)split=i;
 if(sd>=.015||u!==1)split=-Infinity;
 out.D.push(i-split<2?.85:u);
 out.E.push(Math.max(u,ref.Dip[i]>x?ref.Dip[i]:0));
 if(i&&out.F[i-1]===.7&&u===1)last=i;
 out.F.push(active&&allow?.7:x);
 }
 return out;
}
if(import.meta.main){
const result=study();
assert.deepEqual(result.One,ref.One);
for(const [key,w] of Object.entries({hold:full,Q01:q,...result})){
 const {z,count,rev,large,turn}=run(w);
 const sub=(s,l=0)=>stats(run(w,s,l).z,s);
 console.log(key,...stats(z),...sub(a),...sub(b),count,rev,large,turn,...sub(0,2),...sub(a,2),...stats(run(w,0,0,2).z));
 if(long)continue;
 const t=orders(w,a);
 let seed=37;
 const tests=Array.from({length:100},()=>{
 const due=Array(n).fill(-1);
 t.forEach((o,i)=>{const j=i+Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32));if(o&&j<n)due[j]=i;});
 let last=-1;
 return stats(sim(due.map(i=>i>last?t[last=i]:null),1,0,fill).z,a);
 });
 console.log('stress',key,...[0,1].map(i=>tests.map(x=>x[i]).sort((a,b)=>a-b)[50]),...stats(z,0,end('2026')));
}
for(const [field,vals] of [[0,[16,18,20,22,24]],[1,[.04,.045,.05,.055,.06]],[2,[.01,.015,.02,.025,.03]]]){
 for(const x of vals){
 const args=[20,.05,.02];args[field]=x;
 const w=study(...args).One;
 const {z,count}=run(w);
 console.log('G',field,x,...stats(z),...stats(run(w,a).z,a),count);
 }
}


}
