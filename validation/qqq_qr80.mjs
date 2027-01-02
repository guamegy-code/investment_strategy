import {stitched} from './qqq_qr46.mjs';
import {a,input,test,dependencies,preparedRows,requiredMarketFields} from './qqq_qr41.mjs';
import {dates,stats,sim,at,closes,opens} from './qqq_basics.mjs';
import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {parseYaml} from '../data-proxy/src/strategy-runtime.js';
const load=k=>parseYaml(readFileSync('strategies/'+readdirSync('strategies').find(f=>f.startsWith(k+'_')),'utf8'));
const q=load('Q04'),cfg=parseYaml(readFileSync('validation/qqq_qr65.yaml','utf8').replace(/^\uFEFF/,''));
const out=['start,case,cagr,mdd,trades,rev5,turnover,2018,2020,2022,2025'];
const extended={...stitched(),'^NDX':input['^NDX']};
function calendar(d,data){
 const cal=preparedRows(d,dependencies(d,new Map([[d.strategy.id,d]])),data,requiredMarketFields(d));
 for(const r of cal)for(const p of ['open','close'])r[p]=Object.fromEntries(Object.entries(r.valuationMarket).map(([t,v])=>[t,v[p]]));
 return cal;
}
const rules=parseYaml(readFileSync('validation/qqq_qr75.yaml','utf8').replace(/^\uFEFF/,''));
const cfg80=parseYaml(readFileSync('validation/qqq_qr80.yaml','utf8').replace(/^\uFEFF/,''));
const mode=process.env.QR80||'grid',start=at('2000-03-10'),full=calendar(q,extended);
const lines=['start,delay,case,cagr,mdd,trades,rev5,no22Cagr,no22Mdd,logDiff,otherLog'],details=['start,delay,case,year,logDiff'];
const weights=x=>({QQQ:x,BIL:'1 - ('+x+')'});
function group(off,delay,cases){
 const cal=off===a?calendar(q,input):full.slice(off-start);
 let ref;
 for(const [name,b,c] of cases){
  const d=structuredClone(q);
  if(b!==null)d.target[0].weights=weights(b==='scale'?rules.continuous:rules.fixed.replace('WEIGHT',String(b)));
  if(c!==null)d.target.splice(4,0,{when:rules.caution.when,weights:weights(c==='scale'?cfg80.scale:cfg80.limit.replace('CAP',String(c)))});
  const {z,t}=test(d,delay,false,cal,off);
  const {count,rev,z:check}=sim(t);
  assert(check.every((v,i)=>Math.abs(v-z[i])<1e-7));
  if(name==='Q04'||mode==='top')ref=z;
  const perf=stats(z,off);
  if(off===start&&delay===1&&['Q04','QR74','QR78'].includes(name))assert.deepEqual(perf,[{Q04:15.41,QR74:15.56,QR78:15.67}[name],-16.93]);
  const delta={};let v=1,h=1,dd=0,days=0;
  for(let i=off+1;i<dates.length;i++){
   const y=dates[i].slice(0,4);
   delta[y]=(delta[y]||0)+100*Math.log(z[i]/z[i-1]*ref[i-1]/ref[i]);
   if(y==='2022')continue;
   v*=z[i]/z[i-1];h=Math.max(h,v);dd=Math.min(dd,v/h-1);days+=(Date.parse(dates[i])-Date.parse(dates[i-1]))/86400000;
  }
  let total=0,rest=0;
  for(const [y,x] of Object.entries(delta)){
   total+=x;if(!['2006','2018','2019','2022','2023'].includes(y))rest+=x;
   if(Math.abs(x)>.0001)details.push([dates[off],delay,name,y,x.toFixed(4)].join(','));
  }
  lines.push([dates[off],delay,name,...perf,count,rev,(100*(v**(365.25/days)-1)).toFixed(3),(100*dd).toFixed(2),mode==='top'?'':total.toFixed(3),mode==='top'?'':rest.toFixed(3)].join(','));
  console.log(lines.at(-1));
 }
}
const main=[['Q04',null,null],['QR74',.5,null],['QR78',.5,.25],['QR82','scale','scale'],['QR80',.5,0]];
if(mode==='grid')group(start,1,[...main,...cfg80.bear.flatMap(b=>cfg80.caution.filter(c=>b!==.5||![0,.25].includes(c)).map(c=>['B'+b+'C'+c,b,c]))]);
else if(mode==='delay')for(const l of [2,3,5])group(start,l,main);
else if(mode==='starts')for(const y of ['2003','2007','2012','2015','2020','2022'])group(at(y),1,main);
else if(mode==='top'){
 const top=[['B1C0',1,0]];
 for(const y of ['2003','2007','2012','2015','2020','2022'])group(at(y),1,top);
 for(const l of [2,3,5])group(start,l,top);
}else throw Error(mode);
for(const [suffix,values] of [['',lines],['-years',details]])writeFileSync('docs/research/qqq-qr80-'+mode+suffix+'.csv',values.join('\n')+'\n');
