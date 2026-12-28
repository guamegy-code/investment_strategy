// Index-only experiments. Same close signals, next opening fills and fees as K04.
import assert from 'node:assert/strict';
import {dates, prices, rows, stats, simulate, emaGaps, indicators, pct, windows, a, b, ret, opens} from './kospi_relative.mjs';

const k04 = rows.map(r => r.market.KOSPI.k04);
const k02 = rows.map(r => r.market.KOSPI.k02);
const fast = emaGaps(20), mid = emaGaps(55);
const change5 = prices.map((p,i) => p / prices[i-5] - 1);
const last = dates.length - 1, pre26 = dates.findIndex(d => d >= '2026') - 1;
const calm = i => indicators[i].vol < .015 && change5[i] > -.06;
const crisis = (() => {
  let armed = true, end = 0;
  return fast.map((gap,i) => {
    if (gap > -.05) armed = true;
    if (armed && i >= end && gap <= -.1 && indicators[i].dd >= .35) {
      armed = false;
      end = i + 5;
    }
    return i < end;
  });
})();

// Commit to the dip duration on the trigger date, including the lock on vetoed trades.
function fixedDip(weakDays = 30) {
  let armed = true, lock = 0, end = 0, previous, recovery = 0;
  return k02.map((trend,i) => {
    const vol = indicators[i].vol;
    if (mid[i] > -.02) armed = true;
    if (i >= lock && armed && mid[i] <= -.04 && vol < .015) {
      armed = false;
      lock = i + (i >= 504 && prices[i] / prices[i-504] - 1 < .1 ? weakDays : 20);
      if (change5[i] > -.06) end = lock;
    }
    if (vol >= .0175) end = 0;
    const x = i < end ? 1 : trend;
    if (previous < .5 && x >= .5 && vol >= .025) recovery = i + 20;
    if (mid[i] < -.03 || !x) recovery = 0;
    previous = x;
    return i < recovery ? 1 : x;
  });
}
assert.deepEqual(fixedDip(20), rows.map(r => r.market.KOSPI.k03));
const fixed = days => fixedDip(days).map((x,i) => crisis[i] ? Math.max(x,.5) : x);

function buffered(raw, {floor = .5, grace = 3, confirm = 3, release = .025,
  keep = () => true, early = () => false, earlyDays = 1} = {}) {
  let target = raw[0], end = 0, reserve = 0, raised = 0;
  return raw.map((x,i) => {
    if (raw[i-1] >= .5 && x === 0 && calm(i) && keep(i)) {
      reserve = Math.min(target, floor);
      end = i + grace;
    }
    if (!calm(i) || i >= end || x >= reserve) reserve = 0;
    const next = Math.max(x, reserve);
    raised = next > target ? raised + 1 : 0;
    const urgent = crisis[i] || (indicators[i].vol >= release && mid[i] >= -.03);
    if (next <= target || raised >= confirm || urgent || (raised >= earlyDays && early(i))) {
      target = next;
      raised = 0;
    }
    return target;
  });
}

function cooldown(raw, days, allowCrisis = false) {
  let target = raw[0], sold = -Infinity;
  return raw.map((x,i) => {
    if (target > 0 && x === 0) sold = i;
    target = i - sold <= days && !(allowCrisis && crisis[i]) ? 0 : x;
    return target;
  });
}

// Use signal indices through the penultimate close only. Each maps to a fill at i+1.
// Count once per exit, also looking backwards to capture a sale split over several days.
function activity(w, horizon = 5, start = 1, end = last) {
  const result = {changes:0, mass:0, exits:0, buyback:0, direct:0, directBack:0,
    splitBack:0, fullRound:0, large:0, reverse:0};
  for (let i = Math.max(1,start-1); i < end; i++) {
    const diff = w[i] - w[i-1];
    if (Math.abs(diff) < 1e-8) continue;
    result.changes++;
    result.mass += Math.abs(diff);
    const after = w.slice(i+1, Math.min(end, i+1+horizon));
    const opposite = after.map(x => (w[i]-x) * Math.sign(diff));
    if (opposite.some(d => d > 1e-8)) result.reverse++;
    if (Math.abs(diff) >= .5 && opposite.some(d => d >= .5)) result.large++;
    if (w[i] !== 0) continue;
    result.exits++;
    if (w[i-1] === 1) result.direct++;
    if (!after.some(x => x > 0)) continue;
    result.buyback++;
    if (w[i-1] === 1) result.directBack++;
    if (w.slice(Math.max(0,i-horizon), i).includes(1)) {
      result.splitBack++;
      if (after.includes(1)) result.fullRound++;
    }
  }
  result.mass = +result.mass.toFixed(2);
  return result;
}

// Full-to-cash exits followed by any purchase. Attribute only the open-to-open
// move of the underlying during the flat period, not P&L of the whole strategy.
function examples(w) {
  for (let i=1; i<last; i++) {
    if (w[i-1] !== 1 || w[i] !== 0) continue;
    const offset = w.slice(i+1, Math.min(last,i+6)).findIndex(x => x > 0);
    if (offset < 0) continue;
    const j = i+1+offset;
    console.log('round', dates[i+1], dates[j+1], pct(w[j]),
      pct(opens[j+1]['^KS11']/opens[i+1]['^KS11']-1));
  }
}
function performance(v) {
  const [cagr, mdd] = stats(v);
  const [cagr20, mdd20] = stats(v,b);
  const excess = windows[0].map(([s,e]) => ret(v,s,e)-ret(prices,s,e)).sort((x,y)=>x-y);
  return {cagr, mdd, cagr20, mdd20, pre26:stats(v,0,pre26)[0],
    total10s:pct(ret(v,a,b)), ytd:pct(ret(v,pre26,last)),
    excess3p10:pct(excess[Math.floor(excess.length * .1)]),
    excess3p50:pct((excess[Math.floor((excess.length-1)/2)] + excess[Math.floor(excess.length/2)])/2)};
}
// Trips through zero after a staged sale belong in the broader measure too.
assert.equal(activity([1,.5,0,1,1]).splitBack, 1);
assert.equal(activity([1,.5,0,1,1]).directBack, 0);
assert.equal(activity([1,0,0,0,0,0,.5,.5]).directBack, 1);
assert.equal(activity([1,0,0,0,0,0,0,.5,.5]).directBack, 0);
assert.equal(activity([1,0,1],5,1,2).buyback, 0);
const raw = fixed(30);
const cases = {
  K04:k04, cooldown5:cooldown(k04,5), cooldownExceptCrisis:cooldown(k04,5,true), locked:raw,
  confirmOnly:buffered(raw,{grace:0}), half:buffered(raw), third:buffered(raw,{floor:1/3}),
};
export {k04, fixed, buffered, activity, performance, cases, crisis, mid, fast, change5, pre26};
if (import.meta.main) {
console.log(dates[0], dates[last], dates.length, windows[0].length, 'KOSPI', performance(prices));
examples(k04);
for (const month of ['2021-08','2024-10']) {
  for (let i=1; i<last; i++) {
    if (!dates[i+1].startsWith(month)) continue;
    if (k04[i] !== k04[i-1] || cases.third[i] !== cases.third[i-1]) {
      console.log('fill K04/third',dates[i+1],pct(k04[i]),pct(cases.third[i]));
    }
  }
}
for (const [label,w] of Object.entries(cases)) {
  assert.ok(w.every(x => x >= 0 && x <= 1));
  if (label !== 'cooldown5') assert.ok(w.every((x,i) => !crisis[i] || x >= .5));
  console.log(label, JSON.stringify({
    ...performance(simulate(w)), ...activity(w),
    split10:activity(w,10).splitBack, buyback10:activity(w,10).buyback,
    from2020:activity(w,5,b+1),
    summer22:activity(w,5,dates.findIndex(d=>d>='2022-06'),
      dates.findIndex(d=>d>='2022-08')-1).changes,
    doubleCost:stats(simulate(w,2)), extraDay:stats(simulate([0,...w.slice(0,-1)])),
  }));
}
if (process.argv.includes('--stress')) {
  const [baseReturn,baseDD] = stats(simulate(k04));
  for (const floor of [.5,1/3]) {
    const trials = [];
    for (const days of [25,30,35]) {
      const series = fixed(days);
      for (const grace of [2,3,4]) for (const confirm of [2,3,4]) for (const release of [.02,.025,.03]) {
        const w = buffered(series,{floor,grace,confirm,release});
        const [cagr,mdd] = stats(simulate(w));
        trials.push({cagr,mdd, ...activity(w)});
      }
    }
    const range = key => {
      const sorted = trials.map(t => t[key]).sort((x,y)=>x-y);
      return [sorted[0],sorted[Math.floor(sorted.length/2)],sorted.at(-1)];
    };
    console.log('neighbours',floor,trials.length,range('cagr'),range('mdd'),range('buyback'),
      range('splitBack'),range('changes'),trials.filter(t=>t.cagr>baseReturn && t.mdd>baseDD).length);
  }
}
}
