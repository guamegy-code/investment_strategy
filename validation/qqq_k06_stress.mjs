// Node 24, repository root. See docs/research/qqq-k06.md.
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
const hook=registerHooks({load(url,ctx,next){
 const mod=next(url,ctx);
 return url.endsWith('/strategy-runtime.js?probe')?{...mod,source:mod.source+'\nexport {Portfolio};'}:mod;
}});
const {Portfolio}=await import('../data-proxy/src/strategy-runtime.js?probe');
hook.deregister();
const {dates,features,short,long,opens,closes,paths}=JSON.parse(readFileSync(process.argv[2]||'tmp/qqq-stress-2012-01-03.json'));
const n=dates.length;
const pct=x=>+(100*x).toFixed(2);
const end=y=>dates.findLastIndex(d=>d<y);
function stats(z,a=0,b=n-1){
 let peak=z[a],dd=0;
 for(let i=a;i<=b;i++){peak=Math.max(peak,z[i]);dd=Math.min(dd,z[i]/peak-1);}
 return [pct((z[b]/z[a])**(31557600000/(Date.parse(dates[b])-Date.parse(dates[a])))-1),pct(dd)];
}
function sim(t,cost=1,lag=0){
 const p=new Portfolio(.00015*cost,.0002*cost);
 let turn=0,prev=0,rev=0,large=0;
 const trades=[],z=[];
 for(let i=0;i<n;i++){
  const order=t[i-lag];
  if(order){
   const diff=order.QQQ-p.weights(opens[i]).QQQ;
   if(prev&&Math.abs(diff)>1e-6){
    const prior=trades.at(-1);
    if(prior&&prior.diff*diff<0&&i-prior.i<=5){
     rev++;if(Math.min(Math.abs(diff),Math.abs(prior.diff))>=.499)large++;
    }
    trades.push({i,diff});turn+=Math.abs(diff);
   }
   prev++;p.start(order,1,dates[i]);p.update(opens[i],dates[i]);
  }
  z.push(p.value(closes[i]));
 }
 return {z,turn:+turn.toFixed(2),count:trades.length,rev,large};
}
// Shadow accounts continue running while the price-only cap is active.
function protect(base,kind,level=1.5,size=.5,release='fast'){
 let ceiling=1,weight,old;
 return base.map((order,j)=>{
  if(!j)return null;
  const i=j-1,{price,f,dd,fast,mid}=features[i];
  const ratio=short[i]/long[i];
  const active=kind==='crash'?f<=-level&&dd<=-.08:kind==='ratio'?ratio>=level&&dd<=-.08:
   kind==='speed'?f<=-5&&dd<=-.08:
   kind==='joint'?ratio>=level&&f<=-5&&dd<=-.08:false;
  if(ceiling<1&&price>(release==='fast'?fast:mid)&&f>0)ceiling=1;
  else if(ceiling===1&&active)ceiling=size??Math.min(.7,1/ratio**2);
  weight=order?.QQQ??weight;
  const x=Math.min(weight,ceiling);
  const signal=x!==old||(order&&weight<=ceiling);
  old=x;
  if(order&&order.QQQ===x)return order;
  return signal?{QQQ:x,BIL:1-x}:null;
 });
}
function print(name,t){
 const {z,count,rev,large,turn}=sim(t);
 console.log(name,...stats(z),...stats(z,0,end('2020')),...stats(z,end('2020'),end('2021')),...stats(z,end('2021'),end('2026')),...stats(z,end('2026')),count,turn,rev,large,...stats(sim(t,2).z),...stats(sim(t,1,1).z));
}
assert.ok(Object.values(paths).every(t=>t.length===n&&t.every(r=>!r||Math.abs(r.QQQ+r.BIL-1)<1e-8)));
assert.deepEqual(protect(paths.A25,'disabled'),paths.A25);
console.log('name full/DD pre20/DD 2020/DD 21-25/DD 26/DD trades turn rev big double/DD lag/DD');
for(const key of ['hold','A25','A26','B25','B26']){
 const base=paths[key];
 print(key,base);
 for(const rule of ['ratio','speed','joint']){
  print(key+'-'+rule,protect(base,rule));
 }
 print(key+'-continuous',protect(base,'ratio',1.5,null));
}
// Research-only shadow allocations. Average last announced target, not portfolio NAV.
function blend(keys){
 let prev;
 const states=keys.map(()=>0);
 return dates.map((_,i)=>{
  let signal=false;
  keys.forEach((k,j)=>{
   if(paths[k][i]){states[j]=paths[k][i].QQQ;signal=true;}
  });
  if(!signal)return null;
  const x=states.reduce((a,b)=>a+b)/keys.length;
  if(prev!=null&&Math.abs(prev-x)<1e-8)return null;
  prev=x;
  return {QQQ:x,BIL:1-x};
 });
}
for(const name of ['A','B'])for(const thresholds of [[25],[20,25,30],[24,25,26],[20,24,25],[25,26,30],[20,24,25,26,30]]){
 const orders=blend(thresholds.map(x=>name+x));
 print('blend'+name+thresholds.join('/'),orders);
}

for(const level of [7,8,9,10,11,12]){
 for(const key of ['A25','A26','B25','B26']){
  print('fast'+level+key,protect(paths[key],'crash',level));
 }
}
