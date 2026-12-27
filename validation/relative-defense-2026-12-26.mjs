// Run from repository root with Node 24. See docs/research/relative-defense-2026-12-26.md.
import {readFileSync, readdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {addIndicators, buildTdf2050Proxy, parseYaml, runStrategy} from '../data-proxy/src/strategy-runtime.js'
import {valuationInput, buildValuationTable, applyValuationTable} from '../data-proxy/src/valuation-basis.js'

const raw = JSON.parse(readFileSync(process.argv[2] || 'tmp/dd-full.json')).data
const data = {}
for (const [ticker, rows] of Object.entries(raw)) {
  data[ticker] = addIndicators(rows.filter(r => r.date <= '2026-12-22').map(r => ({
    Date:r.date, Open:r.open, High:r.high, Low:r.low, Close:r.close,
    Volume:r.volume, RawClose:r.raw_close, Dividends:r.dividends || 0
  })))
}
applyValuationTable(data, buildValuationTable(await valuationInput(data, '2026-12')))
data.TDF2050_PROXY = buildTdf2050Proxy(data)
for (const t in data) data[t] = data[t].filter(r => r.Date >= '2012-01-03')

function candidate(n, threshold, days) {
  const name = readdirSync('strategies').find(f => f.startsWith(n+'_'))
  const d = parseYaml(readFileSync('strategies/'+name, 'utf8'))
  if (!threshold) return d
  const cap = n === 33 ? 60 : 40
  d.state.early = {initial:'FALSE', rules:[
    {when:"state.early == 'FALSE' and QQQ.close < QQQ.ema200 and variables.relative_roc20 <= -"+threshold,
     set:'TRUE', confirm:days},
    {when:"state.early == 'TRUE' and QQQ.close > QQQ.ema200 and QQQ.roc5 > 0",
     set:'FALSE', confirm:2}
  ]}
  d.target.unshift({
    when:"state.early == 'TRUE' and state.reentry_target > "+cap+'%',
    weights:n === 33 ? {QQQ:'60%', BIL:'40%'} : {QQQ:'40%', TDF2050_PROXY:'30%', BIL:'30%'}
  })
  d.rebalance[0].when = '('+d.rebalance[0].when.trim()+') or changed(state.early)'
  return d
}

function stats(h) {
  let peak = h[0].value, mdd = 0
  for (const r of h) {
    peak = Math.max(peak, r.value)
    mdd = Math.min(mdd, r.value/peak - 1)
  }
  const years = (Date.parse(h.at(-1).date)-Date.parse(h[0].date))/31557600000
  const cagr = (h.at(-1).value/h[0].value)**(1/years)-1
  return [cagr, mdd, h.at(-1).value/peak-1].map(v => (100*v).toFixed(2))
}

console.log('strategy,threshold,days,priorCAGR,priorMDD,CAGR,MDD,endDD,recentMDD,events')
for (const n of (process.argv.includes('--products-only') ? [] : [33,34])) {
  for (const [threshold, days] of [[0,1],[5,1],[4,1],[6,1],[5,2]]) {
    const d = candidate(n, threshold, days)
    const h = runStrategy([d], d, data)
    assert.equal(h[0].date, '2012-01-03')
    assert.equal(h.at(-1).date, '2026-12-22')
    if (threshold === 5 && days === 1) {
      const published = load(n+2)
      const actual = runStrategy([published], published, data)
      assert.equal(actual.length, h.length)
      for (const [i, row] of h.entries()) assert.deepEqual(actual[i], row, row.date)
      console.error(n+2, 'matched daily replay', h.length)
    }
    const prior = stats(h.filter(r => r.date < '2026-08'))
    const recent = stats(h.filter(r => r.date >= '2026-10-06'))
    console.log([n, threshold, days, ...prior.slice(0,2), ...stats(h), recent[1],
      h.filter(r => r.target).length].join(','))
  }
}
function load(number) {
  const file = readdirSync('strategies').find(f => f.startsWith(number+'_'))
  return parseYaml(readFileSync('strategies/'+file, 'utf8'))
}

if (process.argv[3]) {
  const domestic = JSON.parse(readFileSync(process.argv[3])).data
  // Sensitivity only. The Dec 4 adjusted series has a discontinuity before
  // the Dec 14 distribution. Extend its adjustment factor back to earlier rows.
  if (process.argv.includes('--cash-sensitivity')) {
    const rows = domestic['488770.KS']
    const i = rows.findIndex(r => r.date === '2026-12-04')
    assert.ok(i > 0)
    const factor = r => r.close/r.raw_close
    const ratio = factor(rows[i])/factor(rows[i-1])
    console.log('Cash adjustment sensitivity', ratio)
    for (const row of rows.slice(0,i)) {
      for (const key of ['open','high','low','close']) row[key] *= ratio
    }
  }
  for (const [ticker, rows] of Object.entries(domestic)) {
    data[ticker] = addIndicators(rows.filter(r => r.date <= '2026-12-22').map(r => ({
      Date:r.date, Open:r.open, High:r.high, Low:r.low, Close:r.close, Volume:r.volume
    })))
  }
  for (const n of [35,36]) {
    const source = load(n)
    const product = load(n+'P')
    const original = load(n-2)
    assert.equal(product.source, source.strategy.id)
    assert.deepEqual(product.products, load(n === 35 ? '30P' : '34P').products)
    for (const base of [original, source]) {
      const label = (base === original ? n-2 : n)+'P'
      const mapped = load(label)
      assert.equal(mapped.source, base.strategy.id)
      assert.deepEqual(mapped.products, product.products)
      const h = runStrategy([base, mapped], mapped, data)
      const trades = h.filter(r => r.target)
      for (const {target} of trades) {
        assert.ok(Math.abs(Object.values(target).reduce((a,b) => a+b,0)-1) < 1e-9)
        assert.ok(Object.values(target).every(w => w >= -1e-9))
      }
      console.log(label, base.strategy.id, h[0].date, h.at(-1).date, h.length,
        'CAGR/MDD/endDD', stats(h), 'autumn MDD', stats(h.filter(r => r.date >= '2026-10-01'))[1],
        'return', (100*(h.at(-1).value/h[0].value-1)).toFixed(2),
        trades.filter(r => r.date >= '2026-10').map(r => [r.date,r.target]))
    }
  }
}

