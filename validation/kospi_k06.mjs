import {simulate,dates,prices,opens,stats,rows,data,b,a,pct,ret} from './kospi_relative.mjs';
import {activity,crisis,pre26} from './kospi_whipsaw.mjs';
import {parseYaml,runStrategy} from '../data-proxy/src/strategy-runtime.js';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const def=parseYaml(readFileSync('strategies/K05_kospi_adaptive.yaml','utf8'));
const h=runStrategy([def],def,data);
assert.deepEqual(h.map(r=>r.date),dates);
const w=rows.map(r=>r.market.KOSPI.k05), mode=rows.map(({market:{KOSPI:q}})=>q.drawdown120<=-.1 && q.roc5>0 && q.roc20>0?"RECOVERY":q.roc20<=-3||q.drawdown120<=-.1?"BEAR":q.roc20>=3?"BULL":"RANGE");
const v=simulate(w);
console.log(dates[0],dates.at(-1),stats(prices),pct(ret(prices,a,b)));
for(const s of new Set(mode)){
 let count=0,log=0,index=0,changes=0;
 // Signal at close i, exposure from next open until following open.
 for(let i=0;i<w.length-2;i++)if(mode[i]===s){
  count++;changes+=+(i>0&&w[i]!==w[i-1]);
  const r=Math.log(opens[i+2]['^KS11']/opens[i+1]['^KS11']);
  index+=r;log+=(w[i]-1)*r;
 }
 console.log(s,count,changes,10000*index/count,10000*log/count);
}
function tilt(states,k,direction=0){
 let target;
 return w.map((x,i)=>{
  if(i&&x===w[i-1])return target;
  if(direction*(x-w[i-1])<0||!states.includes(mode[i])||crisis[i]||x===0||x===1)return target=x;
  return target=x+k*(k>0?1-x:x);
 });
}
const cut=dates.findIndex(d=>d>='2004')-1;
function show(name,t){
 const z=simulate(t),m=activity(t);
 console.log(name,...stats(z),m.changes,m.large,m.buyback,...[1,2].flatMap(d=>stats(simulate(t.map((_,i)=>t[i-d]??0)))),...stats(simulate(t,2)),...stats(z,0,cut),...stats(z,cut,b),pct(ret(z,a,b)),...stats(z,b,pre26),...stats(z,b));
}
console.log('name CAGR MDD changes large buyback T2/DD T3/DD double/DD through03/DD 04-19/DD total10s 20-25/DD since20/DD'); show('K05',w);
for(const s of ['BULL','RANGE','BEAR','RECOVERY','BULL RECOVERY'])for(const k of [-.25,.25,.5])show(s+k,tilt(s,k));
assert.ok(h.every((r,i)=>Math.abs(r.value-v[i])<1e-9));
for(const s of ['RANGE','RANGE BEAR'])for(const dir of [0,1,-1])for(const k of [.15,.25,.35,.5])show(s+'/'+dir+'/'+k,tilt(s,-k,dir));
for(const k of [0,.35,.5,.75,1]){
 const t=tilt('RANGE BEAR',-k), z=simulate(t);
 const diff={};
 for(let i=1;i<t.length;i++){
  const y=dates[i].slice(0,4);
  diff[y]=(diff[y]||0)+Math.log(z[i]/z[i-1]*v[i-1]/v[i]);
 }
 const d=Object.values(diff).sort((a,b)=>b-a);
 show(k,t);
 console.log('annual',d.filter(x=>x>1e-8).length,d.filter(x=>x< -1e-8).length,d[0],d.slice(3).reduce((a,b)=>a+b,0),'turn',t.reduce((s,x,i)=>s+Math.abs(x-(t[i-1]??0)),0),stats(z,0,pre26));
}
for(const k of [.5,.75])for(const band of [.1,.2,.3]){
 let last;
 const filtered=tilt('RANGE BEAR',-k).map((x,i)=>{
  if(!i||x===0||x===1||crisis[i]||crisis[i-1]||Math.abs(last-x)>=band)last=x;
  return last;
 });
 console.log('through25',stats(simulate(filtered),0,pre26)); show('band'+k+'/'+band,filtered);
}
