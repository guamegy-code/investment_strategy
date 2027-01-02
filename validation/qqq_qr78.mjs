import {stitched} from './qqq_qr46.mjs';
import {a,input,test,dependencies,preparedRows,requiredMarketFields} from './qqq_qr41.mjs';
import {dates,stats,sim,at,closes,opens} from './qqq_basics.mjs';
import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {parseYaml} from '../data-proxy/src/strategy-runtime.js';
const load=k=>parseYaml(readFileSync('strategies/'+readdirSync('strategies').find(f=>f.startsWith(k+'_')),'utf8'));
const q=load('Q04'),cfg=parseYaml(readFileSync('validation/qqq_qr65.yaml','utf8').replace(/^\uFEFF/,''));
const extended={...stitched(),'^NDX':input['^NDX']};
function calendar(d,data){
 const cal=preparedRows(d,dependencies(d,new Map([[d.strategy.id,d]])),data,requiredMarketFields(d));
 for(const r of cal)for(const p of ['open','close'])r[p]=Object.fromEntries(Object.entries(r.valuationMarket).map(([t,v])=>[t,v[p]]));
 return cal;
}
const start=at('2000-03-10'),cal=calendar(q,extended),rows=[];
test(q,1,false,cal,start,(r,s,u)=>rows.push({mode:u.trend_mode,credit:u.credit_guard,hard:u.deep_guard==='TRUE'||u.financial_guard==='TRUE'}));
const out=['signal,exitSignal,days,credit,hard,exitMode,QQQ,BIL'];
for(let i=0;i<rows.length;){
 if(rows[i].mode!=='CAUTION'){i++;continue;}
 const j=i;
 while(rows[i]?.mode==='CAUTION')i++;
 if(i+start+1>=dates.length){console.log('incomplete',dates[start+j]);break;}
 const ret=k=>+(100*(opens[start+i+1][k]/opens[start+j+1][k]-1)).toFixed(3);
 out.push([dates[start+j],dates[start+i],i-j,rows[j].credit,+rows[j].hard,rows[i].mode,ret('QQQ'),ret('BIL')].join(','));
}
writeFileSync('docs/research/qqq-qr78.csv',out.join('\n')+'\n');
