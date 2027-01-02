import assert from 'node:assert/strict';
import {D,build} from './qqq_qr20.mjs';
import {ndx,long,clip} from './qqq_qr04.mjs';
import {feats} from './qqq_qr12.mjs';
import {dates,orders,sim,stats,at,opens,closes} from './qqq_basics.mjs';
const n=dates.length,cut=ndx.length-n,a=at('2007-05-30'),baseR=build('base',false,true);
const cases={D,baseR};
for(const mode of ['shock','down','ramp','center','negative','half','wide']){
 cases[mode]=D.map((d,i)=>{
 if(d===baseR[i])return d;
 const {f,sd,recent}=feats[i+cut],x=f/Math.max(.001,sd*Math.sqrt(5));
 const k={shock:+!recent,down:+(f>=0),ramp:clip(x),center:clip(.5+x/2),negative:clip(1+x),half:clip(2*x),wide:clip(.5*x)}[mode];
 return k===1?baseR[i]:d+k*(baseR[i]-d);
 });
}
const years=(Date.parse(dates.at(-1))-Date.parse(dates[0]))/31557600000;
const next=opens.slice(1).concat(opens.at(-1));
for(const [name,w] of Object.entries(cases)){
 assert(w.every(v=>v>=0&&v<=1));
 const t=orders(w),u=orders(w,a);
 const run=(e,l=0,o=t)=>sim(o,1,l,e);
 const {z,count,trades}=run(opens);
 const big=trades.filter(({i,diff},j)=>j&&i-trades[j-1].i<=5&&diff*trades[j-1].diff<0&&Math.min(Math.abs(diff),Math.abs(trades[j-1].diff))>=.30).length;
 if(long){console.log(name,...stats(z));continue;}
 const hybrid=(buy,start=0,lag=0)=>opens.map((p,i)=>{
 const k=i-lag;
 return (k===start+1||w[k-1]>w[k-2])===buy?p:closes[i];
 });
 console.log(name,...stats(z),stats(run(hybrid(true)).z)[0],stats(run(hybrid(false)).z)[0],...stats(run(closes).z),...stats(run(opens,0,u).z,a),...stats(run(opens,2,u).z,a),count,big);
 const mix=hybrid(false);
 console.log('mixed',name,...stats(run(hybrid(false,a),0,u).z,a),...stats(run(hybrid(false,a,2),2,u).z,a),...stats(sim(t,2,0,mix).z));
 { const e=opens;
 const c=run(e).z,pre=sim(t,1,0,e,next).z,post=sim(t,1,0,e,opens).z;
 let night=0,day=0,fee=0;
 for(let i=1;i<n;i++){
 night+=Math.log(pre[i-1]/c[i-1]);
 day+=Math.log(c[i]/post[i]);
 fee+=Math.log(post[i]/pre[i-1]);
 }
 assert(Math.abs(night+day+fee-Math.log(c.at(-1)))<1e-8);
 console.log('log',name,'open',...[night,day,fee].map(v=>(v*100/years).toFixed(3)));
 }
}
if(!long)for(const key of Object.keys(cases).concat(["Dmix","downmix","negativemix"])){
 const t=orders(cases[key.replace('mix','')],a);
 let seed=37;
 const trials=Array.from({length:100},()=>{
 const due=Array(n).fill(-1);
 t.forEach((o,i)=>{const j=i+Math.floor(3*((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32));if(o&&j<n)due[j]=i;});
 let last=-1;
 const delayed=due.map(i=>i>last?t[last=i]:null);
 let previous=-1;
 const prices=delayed.map((o,i)=>{
 if(!o)return opens[i];
 const buy=o.QQQ>previous;previous=o.QQQ;
 return buy?closes[i]:opens[i];
 });
 return stats(sim(delayed,1,0,key.endsWith('mix')?prices:opens).z,a);
 });
 console.log('random',key,...[0,1].map(i=>trials.map(x=>x[i]).sort((a,b)=>a-b)[50]));
}
