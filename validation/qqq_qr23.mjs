import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {D,build,q} from './qqq_qr20.mjs';
import {daily} from './qqq_qr14.mjs';
import {x,indicators} from './qqq_qr15.mjs';
import {feats} from './qqq_qr12.mjs';
import {study} from './qqq_qr13.mjs';
import {ndx,long,clip} from './qqq_qr04.mjs';
import {dates,orders,sim,stats,at,end,opens,closes,full} from './qqq_basics.mjs';
import {valuationInput,buildValuationTable,applyValuationTable} from '../data-proxy/src/valuation-basis.js';
import {addIndicators,parseYaml,runStrategy} from '../data-proxy/src/strategy-runtime.js';
const n=dates.length,cut=ndx.length-n,a=at('2012'),baseR=build('base',false,true);
const Q01=daily(x),cases={hold:full,Q01,Q01C:study(20,.05,.02,Q01).C40,D};
for(const mode of ['negative','simple','regime','blend','flat']){
 cases[mode]=D.map((d,i)=>{
 if(mode==="simple"?!(i&&q[i]===1&&d===1&&D[i-1]!==q[i-1]):d===baseR[i])return d;
 const {f,sd}=feats[i+cut],r=indicators[i+cut].regime;
 const k=clip(1+f/Math.max(.001,sd*Math.sqrt(5)));
 const factor={negative:k,simple:k,regime:r,blend:r*k,flat:.5}[mode];
 return d+factor*((mode==='simple'?D[i-1]:baseR[i])-d);
 });
}
async function pension(){
 const raw=JSON.parse(readFileSync('tmp/qqq-k06-1231.json')).data,data={};
 for(const t of ['QQQ','BIL','SPY','XLF','BAA10Y']){
 data[t]=addIndicators(raw[t].map(r=>({Date:r.date,Open:r.open,High:r.high,Low:r.low,Close:r.close,Volume:r.volume,RawClose:r.raw_close,Dividends:r.dividends||0})));
 }
 applyValuationTable(data,buildValuationTable(await valuationInput(data,'2026-12')));
 const d=parseYaml(readFileSync('strategies/35_qqq_relative_defense.yaml','utf8'));
 const input=Object.fromEntries(Object.entries(data).map(([t,h])=>[t,h.filter(r=>r.Date>=dates[a])]));
 const h=runStrategy([d],d,input);
 assert.deepEqual(h.map(r=>r.date),dates.slice(a));
 return Array(a).fill(null).concat(h.map(r=>r.target||null));
}
const report=(name,t)=>{
 const {z,count,rev,turn}=sim(t);
 console.log('common',name,...stats(z,a),...stats(sim(t,1,0,closes).z,a),...stats(sim(t,1,2).z,a),count,rev,turn);
};
if(!long)report('P35',await pension());
for(const [key,w] of Object.entries(cases)){
 assert(w.every(v=>v>=0&&v<=1));
 const t=orders(w),{z,count,rev}=sim(t);
 console.log('full',key,...stats(z),...stats(sim(t,1,0,closes).z),count,rev);
 if(long)continue;
 report(key,orders(w,a));
 if(!['D','negative','simple'].includes(key))continue;
 const alt=buy=>sim(t,1,0,opens.map((p,i)=>(i===1||w[i-1]>w[i-2])===buy?closes[i]:p)).z;
 for(const [label,b] of [['buy',alt(true)],['sell',alt(false)],['D',sim(orders(D)).z],['Q01',sim(orders(Q01)).z]]){
 const years=[];
 for(let y=1999;y<=2026;y++){
 const i=Math.max(0,end(String(y))),j=end(String(y+1));
 const diff=Math.log(b[j]/b[i])-Math.log(z[j]/z[i]);
 years.push([y,diff]);
 }
 const sorted=years.sort((u,v)=>Math.abs(v[1])-Math.abs(u[1]));
 const gap=sorted.slice(1).reduce((s,r)=>s+r[1],0);
 console.log(key,label,years.filter(r=>r[1]>1e-7).length,years.filter(r=>r[1]<-1e-7).length,sorted.slice(0,3).map(([y,d])=>y+'='+(d*100).toFixed(2)).join(' '),'restLog',(100*gap).toFixed(2));
 }
}
