import {make,report} from './qqq_qr42.mjs';
import {a,extended,d} from './qqq_qr41.mjs';
import {readFileSync} from 'node:fs';
import {parseYaml} from '../data-proxy/src/strategy-runtime.js';
import {dates,stats,at} from './qqq_basics.mjs';
import assert from 'node:assert/strict';
const cfg=parseYaml(readFileSync(new URL('qqq_qr44.yaml',import.meta.url),'utf8').replace(/^\uFEFF/,''));
function original(disable=false){
 const def=structuredClone(d);
 if(disable){
  const keep=r=>!r.when?.includes('state.stage');
  def.state.native_qqq_target.rules=def.state.native_qqq_target.rules.filter(keep);
  def.target=def.target.filter(keep);
 }
 return def;
}
function model(key,center=25,width=3,drop=.10){
 const def=make('B',center,width,6,{smooth:true});
 def.parameters.drop_b=-drop;
 if(key==='BC')return def;
 Object.assign(def.parameters,cfg.parameters);
 Object.assign(def.variables,cfg.variables);
 const {cash}=def.state;
 delete def.state.cash;
 def.state.buy={initial:0,rules:[{when:'state.stage > 0',set:cfg.fraction[key]},{otherwise:true,set:0}]};
 const expr=cash.rules[0].set;
 const matches=expr.match(/ and state.stage == 0\) \* parameters.warning_cash/g);
 assert.equal(matches?.length,6);
 cash.rules[0].set=expr.replaceAll(' and state.stage == 0) * parameters.warning_cash',') * parameters.warning_cash * (1 - state.buy)');
 def.state.cash=cash;
 return def;
}
function compare(key,on,off){
 let x=1,y=1,from=null,changed=0,days=0;
 for(let i=a;i<dates.length;i++){
  x=on.t[i]?.QQQ??x;y=off.t[i]?.QQQ??y;
  if(Math.abs(x-y)>1e-8){
   days++;
   if(from===null){changed++;from=i;console.log('start',key,dates[i],x.toFixed(3),y.toFixed(3));}
  }else if(from!==null){
   console.log('end',key,dates[i],(100*Math.log((on.z[i]/on.z[from-1])/(off.z[i]/off.z[from-1]))).toFixed(3));
   from=null;
  }
 }
 console.log('diff',key,changed,days,(100*Math.log(on.z.at(-1)/off.z.at(-1))).toFixed(3));
}
const suite=import.meta.main?(process.env.QR44||'main'):null;
if(suite==='main'){
 const on=report('35',original(),false),off=report('35-A',original(true),!extended);
 compare('35',on,off);
 const ref=report('BC',model('BC'),false);
 if(!extended)assert.deepEqual(stats(ref.z,a),[20.65,-16.4]);
 for(const key of Object.keys(cfg.fraction)){
  const alt=report(key,model(key),!extended);
  compare(key,ref,alt);
 }
}
if(suite==='threshold'){
 for(const drop of [.08,.09,.10,.11,.12]){
  const def=original();def.parameters.drop_b=-drop;
  report('35drop'+drop,def,false);
  report('BCdrop'+drop,model('BC',25,3,drop),false);
 }
}
if(suite==='centers'){
 for(const center of [23,24,26,27]){
  for(const key of ['BC','A'])report(key+center,model(key,center),false);
 }
}
if(suite==='audit'){
 for(const label of ['35','BC']){
  const original35=label==='35';
  const on=report(label,original35?original():model('BC'),false);
  const off=report(label+'-A',original35?original(true):model('A'),false);
  let x=1,y=1;
  for(let i=a;i<dates.length;i++){
   const p=on.t[i]?.QQQ??x,r=off.t[i]?.QQQ??y;
   if(Math.abs(p-r)>1e-8&&Math.abs(x-y)<1e-8)console.log('entry',label,dates[i],x.toFixed(3),p.toFixed(3),r.toFixed(3));
   x=p;y=r;
  }
  const delta=(i,j)=>100*Math.log((on.z[j]/on.z[i])/(off.z[j]/off.z[i]));
  console.log('ex2019and2020',label,delta(a,at('2019')-1)+delta(at('2021')-1,dates.length-1));
 }
}
if(suite==='split'){
 for(const key of ['hold','buy','locked']){
  const def=original();
  if(key==='locked'){
   const state={};
   for(const [k,v] of Object.entries(def.state)){
    if(k==='native_qqq_target')state.allow_buy=cfg.split.memory;
    state[k]=v;
   }
   def.state=state;
  }
  for(const r of def.state.native_qqq_target.rules)if(r.when?.includes('state.stage')){
   if(key!=='hold')r.when+=" and "+cfg.split[key]+" == 1";
   else r.set="=1 - "+cfg.split.hold;
  }
  for(const r of def.target)if(r.when?.includes('state.stage')){
   if(key!=='hold')r.when+=" and "+cfg.split[key]+" == 1";
   else{
    const x=cfg.split.hold;
    r.weights={QQQ:'1 - '+x,BIL:x};
   }
  }
  if(key==='hold')def.state.guarded_reentry.rules.unshift({when:"state.stage > 0 and state.defense_mode == 'WARNING'",set:'FALSE'});
  report('35-'+key,def,true);
 }
}

export {original,model};
