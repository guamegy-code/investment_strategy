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
const offset=at('2000-03-10'),cal=calendar(q,extended);
const rows=[];
const ref=test(q,1,false,cal,offset,({date,market:m},sig,u)=>{
 const x=m.QQQ,p=m.SPY,b=m.BAA10Y;
 rows.push({date,bear:u.trend_mode==='BEAR',q20:x.roc20,q60:x.roc60,spy20:p.roc20,rel20:100*((100+x.roc20)/(100+p.roc20)-1),spyWeak:+(p.close<p.ema200),baa:b.close,change:b.close-b.close/(1+b.roc20/100),credit:+(u.credit_guard==='TRUE'),hard:+(u.deep_guard==='TRUE'||u.financial_guard==='TRUE'),limit:u.valuation_limit});
});
assert.deepEqual(stats(ref.z,offset),[15.41,-16.93]);
const episodes=[];
for(let j=0;j<rows.length;j++){
 if(!rows[j].bear)continue;
 const start=j;
 while(rows[j]?.bear)j++;
 const i=start+offset+1,e=j+offset+1;
 assert(e<dates.length);
 const ret=k=>100*(opens[e][k]/opens[i][k]-1);
 const {bear,...info}=rows[start];
 const trough=Math.min(...closes.slice(i,e).map(r=>r.QQQ/opens[i].QQQ-1),0);
 episodes.push({...info,entry:dates[i],exit:dates[e],days:e-i,qqq:ret('QQQ'),bil:ret('BIL'),low:100*trough,edge:ret('BIL')-ret('QQQ')});
}
const lines=[Object.keys(episodes[0]),...episodes.map(r=>Object.values(r).map(x=>typeof x==='number'?+x.toFixed(3):x))];
writeFileSync('docs/research/qqq-qr70.csv',lines.map(r=>r.join(',')).join('\n')+'\n');
console.log(episodes.length,episodes.reduce((s,r)=>s+r.days,0));
for(const x of lines)console.log([0,1,3,5,6,7,8,9,13,14,16,17].map(i=>x[i]).join(' '));
