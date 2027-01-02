import test from 'node:test';
import assert from 'node:assert/strict';
import {compileSeries,preparePriceIndicators} from '../src/price-indicators.js';
import {runStrategy} from '../src/strategy-runtime.js';
const rows=Array.from({length:250},(_,i)=>({
  Date:new Date(Date.UTC(2020,0,1+i)).toISOString().slice(0,10),Open:i+1,Close:i+1
}));
const def={parameters:{days:24},variables:{
  fast:'sma(SPY.close, parameters.days)',slow:'sma(SPY.close, 240)',
  prior:'lag(sma(SPY.close, parameters.days), 24)',risk:'rms(log_return(SPY.close), 240)',
  high:'highest(SPY.close, 5)',low:'lowest(SPY.close, 5)',smooth:'ema(SPY.close, 3)',
  spread:'std(SPY.close, 3)',change:'returns(SPY.close)',three:'roc(SPY.close, 3)'
}};
const series=(r,after='',memory={})=>preparePriceIndicators({SPY:r},['SPY'],{SPY:new Set(['close'])},after,memory,def).data.SPY;
test('nested series, sample deviation and arbitrary ETF periods',()=>{
  const market=series(rows),{compiled,nodes}=compileSeries(def);
  assert.equal(nodes.filter(x=>x.fn==='sma').length,2);
  const v=(k,i=240)=>market[i][compiled.variables[k].split('.')[1]];
  assert.ok(Number.isNaN(v('risk',239)));
  assert.equal(v('fast'),229.5);
  assert.equal(v('slow'),121.5);
  assert.equal(v('prior'),205.5);
  const logs=Array.from({length:240},(_,i)=>Math.log((i+2)/(i+1)));
  assert.ok(Math.abs(v('risk')-Math.hypot(...logs)/Math.sqrt(240))<1e-14);
  assert.equal(v('high'),241);
  assert.equal(v('low'),237);
  assert.equal(v('smooth',1),1.5);
  assert.equal(v('spread'),1);
  assert.equal(v('change'),241/240-1);
  assert.equal(v('three'),241/238-1);
  assert.ok(!Object.hasOwn(rows[240],'series0'));
});
test('resume with overlapping sessions and no future values',()=>{
  const memory={};
  const prefix=series(rows.slice(0,245),'',memory);
  const tail=series(rows.slice(244),rows[244].Date,JSON.parse(JSON.stringify(memory)));
  assert.deepEqual([...prefix,...tail],series(rows));
});
test('reject invalid periods',()=>{
  for(const e of ['std(SPY.close, 1)','ema(SPY.close, 0)','lag(SPY.close, parameters.missing)'])
    assert.throws(()=>compileSeries({variables:{x:e}}),/Invalid period/);
});
test('ordinary YAML can use series directly in a target',()=>{
  const d={strategy:{id:'example'},assets:{required:['SPY']},
    target:[{weights:{SPY:'clamp(sma(SPY.close, 24) / sma(SPY.close, 240), 0, 1)'}}]};
  const result=runStrategy([d],d,{SPY:rows});
  assert.equal(result[0].date,rows[239].Date);
  assert.equal(result[1].target.SPY,1);
});

test('observation advances on a missing ETF day and is applied at next common close',()=>{
  const d={strategy:{id:'gap'},assets:{required:['FUND','CASH'],observations:['^INDEX']},
    variables:{rise:'=sma(INDEX.close, 2) > 3'},
    state:{weight:{initial:0,rules:[{when:'variables.rise',set:1}]}},
    target:[{weights:{FUND:'state.weight',CASH:'1 - state.weight'}}],rebalance:[{when:'changed(state.weight)'}]};
  const ix=rows.slice(0,7),quotes=ix.filter(r=>r.Close!==4);
  const history=runStrategy([d],d,{'^INDEX':ix,FUND:quotes,CASH:quotes});
  assert.equal(history.find(r=>r.date===ix[5].Date).target.FUND,1);
});

test('latest tied trough, preceding peak, and prior-only rank including ties',()=>{
  const input=[5,2,7,2,9].map((Close,i)=>({...rows[i],Close}));
  const spec={variables:{
    age:'bars_since_low(SPY.close, 5)',peak:'peak_before_low(SPY.close, 5)',
    gap:'sma_gap(SPY.close, 2)',rank:'percentile_rank(SPY.close, 3, -1)'
  }};
  const out=preparePriceIndicators({SPY:input},['SPY'],{},'',{},spec).data.SPY;
  const get=(key,i)=>out[i][compileSeries(spec).compiled.variables[key].split('.')[1]];
  assert.equal(get('age',4),1);
  assert.equal(get('peak',4),7);
  assert.equal(get('gap',4),18/11-1);
  assert.equal(get('rank',2),-1);
  assert.equal(get('rank',3),100/3);
  assert.equal(get('rank',4),100);
});
