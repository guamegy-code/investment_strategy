import {make,report} from './qqq_qr42.mjs';
import {extended,weight} from './qqq_qr41.mjs';
import {readFileSync} from 'node:fs';
import {parseYaml} from '../data-proxy/src/strategy-runtime.js';
import {dates,stats,at} from './qqq_basics.mjs';
import assert from 'node:assert/strict';
const config=parseYaml(readFileSync(new URL('qqq_qr43.yaml',import.meta.url),'utf8').replace(/^\uFEFF/,''));
function candidate(key,center=25,width=3,shock=.08,nodes=6){
 const def=make('B',center,width,nodes,{smooth:key.includes('C'),strict:key.includes('E')});
 if(key.includes('P')){
  def.assets.observations.push('^NDX');
  Object.assign(def.parameters,config.parameters,{selloff:shock});
  Object.assign(def.variables,config.variables);
  Object.assign(def.state,config.state);
  for(const r of def.target)r.weights=weight('min(1 - state.cash_floor, '+r.weights.QQQ+')');
 }
 return def;
}
const suite=process.env.QR43||'main';
if(suite==='main')for(const key of ['B','BC','BE','BCE']){
 const {z}=report(key,candidate(key),!extended);
 if(!extended&&key==='B')assert.deepEqual(stats(z,at('2012')),[20.65,-16.51]);
}
if(suite==='shock')for(const [center,width] of [[25,3],[27,1]]){
 for(const key of ['B','BP']){
  const {z}=report(key+center+'/'+width,candidate(key,center,width),!extended);
  console.log('shockDD',key,center,...[2018,2020,2022,2025].map(y=>stats(z,at(String(y))-1,at(String(y+1))-1)[1]));
 }
}
if(suite==='range')for(const center of [23,24,26,27])for(const key of ['B','BC','BE','BCE'])report(key+center,candidate(key,center),false);
if(suite==='stress')for(const selloff of [.07,.09])for(const [center,width] of [[25,3],[27,1]])report('BP'+center+'-'+selloff,candidate('BP',center,width,selloff),false);
if(suite==='audit'){
 for(const key of ['B','BC','BE','BCE'])report(key+'12nodes',candidate(key,25,3,.08,12),false);
 for(const key of ['B','BP']){
  const {t}=report(key+'-audit',candidate(key),false);
  console.log('fills',key,t.flatMap((o,i)=>o&&dates[i]>='2020-02'&&dates[i]<'2020-05'?[dates[i]+'@'+o.QQQ.toFixed(3)]:[]).join(' '));
 }
}
