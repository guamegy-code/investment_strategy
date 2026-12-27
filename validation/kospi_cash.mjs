import {readFileSync, writeFileSync, mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {addIndicators, parseYaml, runStrategy} from '../data-proxy/src/strategy-runtime.js'

const def = parseYaml(readFileSync(new URL('./kospi_cash.yaml', import.meta.url), 'utf8'))
const data = JSON.parse(readFileSync(0, 'utf8'))
data.KOSPI = addIndicators(data.KOSPI)
const history = runStrategy([def], def, data)
const hold = {...def, state:{}, target:[{weights:{KODEX:1}}], rebalance:[]}
const benchmark = runStrategy([hold], hold, data)
assert.deepEqual(history.map(r => r.date), benchmark.map(r => r.date))
const weights = {normal:1, cautious:0.6, defensive:0}
const band = {...hold, target:[{weights:{KODEX:0.7}}], rebalance:[{when:'target_deviation() >= 5%'}]}
const balanced = runStrategy([band], band, data)
const rows = ['date,mode,signal_weight,close_weight,strategy,hold,band70']
for (const [i,r] of history.entries()) {
  assert.ok(r.value > 0 && r.weights.KODEX >= -1e-8 && r.weights.KODEX <= 1.000001)
  assert.ok(r.state in weights)
  if (i && (i === 1 || history[i-1].state !== history[i-2].state)) {
    const goal = weights[history[i-1].state]
    if (goal === 0 || goal === 1) assert.ok(Math.abs(r.weights.KODEX - goal) < 1e-6)
    else assert.ok(r.weights.KODEX > 0 && r.weights.KODEX < 1)
  }
  rows.push([r.date,r.state,weights[r.state],r.weights.KODEX,r.value,benchmark[i].value,balanced[i].value].join(','))
}
mkdirSync('results',{recursive:true})
writeFileSync('results/kospi_cash.csv',rows.join('\n')+'\n')

function stats(series) {
  const first = series[0], last = series.at(-1)
  const years = (Date.parse(last.date)-Date.parse(first.date))/86400000/365.2425
  let peak = first.value, mdd = 0, exposure = 0
  for (const row of series) {
    peak = Math.max(peak,row.value)
    mdd = Math.min(mdd,row.value/peak-1)
    exposure += row.weights.KODEX
  }
  const pct = v => (100*v).toFixed(2)+'%'
  return {cagr:pct((last.value/first.value)**(1/years)-1),mdd:pct(mdd),mean:pct(exposure/series.length)}
}
console.log(history[0],history.at(-1),history.length)
console.log('Mode changes',history.filter((r,i)=>i && history[i-1].state!==r.state).length)
for (const [start,end] of [['','9999'],['','2024-12-30'],['2024-12-30','9999']]) {
  const period = series => series.filter(r => r.date>=start && r.date<=end)
  console.log(start,end,stats(period(history)),stats(period(benchmark)),stats(period(balanced)))
}
