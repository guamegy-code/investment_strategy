import {cases} from './qqq_qr29.mjs';
import {long} from './qqq_qr04.mjs';
import {parseYaml,evaluate,input} from './qqq_qr28.mjs';
import {Portfolio,dates,at,orders,sim,stats,opens,closes} from './qqq_basics.mjs';
import {compileSeries,preparePriceIndicators} from '../data-proxy/src/price-indicators.js';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const cfg=parseYaml(readFileSync(new URL('qqq_qr32.yaml',import.meta.url),'utf8').replace(/^\uFEFF/,''));
const field=compileSeries(cfg).compiled.variables.sd.split('.')[1];
const sd=preparePriceIndicators(input,['^NDX'],{NDX:new Set(['close'])},'',{},cfg).data['^NDX'].slice(-dates.length).map(r=>r[field]??0);
const targets=cases.vol5,start=at('2007-05-30');
const round=x=>+x.toFixed(3);
// Match opposite fills FIFO within five sessions, using each unit at most once.
function unwind(trades){
 let open=[],sum=0;
 for(const {i,diff} of trades){
  open=open.filter(t=>i-t.i<=5);
  let left=diff;
  while(open.length&&left*open[0].left<0){
   const size=Math.min(Math.abs(left),Math.abs(open[0].left));
   const signed=Math.sign(left)*size;
   sum+=size;left-=signed;open[0].left+=signed;
   if(!open[0].left)open.shift();
  }
  if(left)open.push({i,left});
 }
 return sum;
}
assert.equal(unwind([{i:1,diff:1},{i:6,diff:-.5},{i:7,diff:-.5}]),.5);
function test(key,s=0,lag=0,cost=1,parameters=cfg.parameters){
 const p=new Portfolio(.00015*cost,.0002*cost),z=[],trades=[];
 let pending=null,replaced=0,turn=0,rev=0,big=0;
 for(let i=0;i<dates.length;i++){
  const j=i-lag-1;
  const first=j===s;
  const fresh=first||(j>s&&targets[j]!==targets[j-1]);
  if(fresh||pending!==null){
   const current=p.weights(opens[i]).QQQ;
   if(fresh&&pending!==null)replaced++;
   const goal=fresh?targets[j]:pending;
   const fraction=fresh&&!first?evaluate(cfg.execution_fraction[key],{
    market:{},parameters,variables:{sd:sd[j]},state:{gap:goal-current,sell:+(goal<current)}
   }):1;
   assert(fraction>0&&fraction<=1);
   const QQQ=fraction===1?goal:current+(goal-current)*fraction;
   pending=fraction<1?goal:null;
   const diff=QQQ-current,prev=trades.at(-1);
   if(!first&&Math.abs(diff)>1e-6){
    if(prev&&i-prev.i<=5&&diff*prev.diff<0){
     rev++;
     if(Math.min(Math.abs(diff),Math.abs(prev.diff))>=.30)big++;
    }
    trades.push({i,diff});turn+=Math.abs(diff);
   }
   p.start({QQQ,BIL:1-QQQ},1,dates[i]);p.update(opens[i],dates[i]);
  }
  z.push(p.value(closes[i]));
 }
 if(key==='Q02')assert.deepEqual(z,sim(orders(targets,s),cost,lag).z);
 // Combine consecutive same-direction fills before counting large reversals.
 const groups=[];
 for(const {i,diff} of trades){
  const last=groups.at(-1);
  if(last&&i===last.end+1&&last.diff*diff>0){last.diff+=diff;last.end=i;}
  else groups.push({i,end:i,diff});
 }
 const grouped=groups.filter(({i,diff},k)=>{
  const prev=groups[k-1];
  return prev&&i-prev.end<=5&&diff*prev.diff<0&&Math.min(Math.abs(prev.diff),Math.abs(diff))>=.30;
 }).length;
 return {z,metrics:stats(z,s),activity:[trades.length,replaced,rev,big,round(turn),round(unwind(trades)),grouped]};
}
for(const key of Object.keys(cfg.execution_fraction)){
 const {z,metrics,activity}=test(key);
 if(long){console.log(key,metrics,stats(z,0,at('1999-03-10')-1));continue;}
 console.log(key,metrics,activity,'double',test(key,0,0,2).metrics,'actual',...[0,1,2].map(l=>test(key,start,l).metrics),'recent',test(key,at('2012')).metrics);
}
if(!long){
 const base=test('Q02').z;
 for(const threshold of [0,.2,.3,.4,.5]){
  for(const equal of [.4,.5,.6]){
   const params={...cfg.parameters,threshold,equal};
   const {z,metrics,activity}=test('selective',0,0,1,params);
   const years=[];
   for(let y=1999;y<=2026;y++){
    const i=Math.max(0,at(String(y))-1),j=y===2026?z.length-1:at(String(y+1))-1;
    years.push([y,100*Math.log((z[j]/z[i])/(base[j]/base[i]))]);
   }
   years.sort((a,b)=>b[1]-a[1]);
   console.log(threshold,equal,metrics,activity,'best',years[0][0],round(years[0][1]),'rest',round(years.slice(1).reduce((n,r)=>n+r[1],0)));
  }
 }
}
