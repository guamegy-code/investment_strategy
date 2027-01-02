// Frozen pre-migration oracle for regression tests and historical research only.
/** K01 through K06. Keep this function self-contained for the browser's calculation worker.
 * All state advances on KRX closes, including dates missing from product quotes.
 */
export function kospiSessions(data, tickers, memory = {}) {
  const index = '^KS11';
  const first = tickers.includes('BIL') ? '2004-01-02' : '1996-12-11';
  if (!memory.date && (!data[index]?.length || data[index][0].Date > first))
    throw Error('K01 requires KOSPI history from '+first);
  const mapped = !tickers.includes('BIL');
  const products = mapped ? tickers.filter(t => t !== index) : [];
  const quotes = products.map(t => new Map(data[t].map(row => [row.Date, row])));
  const rows = [];
  const us = data.BIL || [];
  let fx = data['KRW=X'] || [];
  if (!mapped && (!memory.date || memory.date <= '2008-08-25') && (memory.fx || fx[0]?.Date <= '2008-07-30')) {
    // Fed H.10, KRW per USD, https://fred.stlouisfed.org/series/DEXKOUS
    // Fill only the historical gap. Never replace a primary observation.
    const missing = [
      ['07-31',1011.50],['08-01',1015.75],['08-04',1016.75],['08-05',1017],
      ['08-06',1015.50],['08-07',1016],['08-08',1028],['08-11',1030],
      ['08-12',1034.20],['08-13',1039.50],['08-14',1039.50],['08-15',1039.30],
      ['08-18',1042.80],['08-19',1051.30],['08-20',1047.30],['08-21',1053.60],['08-22',1062.30],
    ];
    const dates = new Set(fx.map(row=>row.Date));
    fx = fx.concat(missing.map(([day,Close])=>({Date:'2008-'+day,Close}))
      .filter(row=>row.Date>=(memory.date||'')&&!dates.has(row.Date))).sort((a,b)=>a.Date.localeCompare(b.Date));
  }
  let u = 0, f = 0;
  const state = memory;
  state.prices ??= [];
  state.returns ??= [];
  state.fast ??= [];
  state.slow ??= [];
  state.vols ??= [];
  state.shocks ??= [];
  state.surges ??= [];
  state.branches ??= [{weight:1}, {weight:1}];
  function push(list, value, size) {
    list.push(value);
    if (list.length > size) list.shift();
  }
  function ema(previous, price, span) {
    const alpha = 2 / (span + 1);
    return previous == null ? price : previous * (1 - alpha) + price * alpha;
  }
  function advance(date, price) {
    const p = state.prices;
    if (p.length) push(state.returns, price / p.at(-1) - 1, 20);
    push(p, price, 253);
    push(state.fast, ema(state.fast.at(-1), price, 20), 6);
    push(state.slow, ema(state.slow.at(-1), price, 200), 21);
    state.mean = ema(state.mean, price, 55);
    const fast = state.fast.at(-1), mean = state.mean;
    const rising = state.slow.at(-1) > state.slow.at(-21);
    const change = n => price / p.at(-1-n) - 1;
    const average = state.returns.reduce((sum,v) => sum+v,0)/20;
    const vol = Math.sqrt(state.returns.reduce((sum,v) => sum+(v-average)**2,0)/19);
    push(state.vols, vol, 6);
    push(state.shocks, change(5) <= -.07, 20);
    push(state.surges, change(60) >= .25, 20);
    const score = [price>fast, price>mean, fast>mean, change(5)>0, change(20)>0,
      fast>state.fast.at(-6)].filter(Boolean).length;
    state.recover = score >= 4 ? (state.recover || 0)+1 : 0;
    state.turn = change(20)>0 && change(252)<0 ? (state.turn || 0)+1 : 0;
    const confirmed = score>=4 && (state.recover>=3 || state.turn>=2);
    const bounce = price>fast && change(5)>0;
    const drawdown = 1 - price / Math.max(...p.slice(-60));
    const steps = drop => [.1,.2,.325].filter(level => drop >= level).length;
    if (vol < .02) state.cap = 1;
    else if (vol >= .03) state.cap = .5;
    else if (vol >= .025) state.cap = Math.min(state.cap ?? 1,.6);
    if (state.cap === 1) state.release = 0;
    else if (bounce) state.release = Math.max(state.release || 0, steps(drawdown));
    if (vol < .015 && vol >= 1.25*state.vols.at(-6) && drawdown>=.04) state.trim = true;
    if (drawdown<.02 || price>mean*1.015 || vol>=.02) state.trim = false;
    if (p.length < 253) return;
    const width = Math.min(.06, Math.max(.015, 2.5*vol));
    const gap = price/mean - 1;
    // K27 and K38 retain independent entry peaks through regime switches.
    if (state.started) state.branches.forEach((branch, i) => {
      if (gap < -(i ? .03 : width)) {
        branch.peak ??= Math.max(...p.slice(-120));
        branch.weight = 0;
      } else if (branch.peak != null) {
        if (gap > .03) branch.weight = 1;
        else if (bounce && confirmed && (!i || width < .06))
          branch.weight = Math.max(branch.weight, steps(1-price/branch.peak)/3);
        if (branch.weight === 1) branch.peak = null;
      }
    });
    state.started = true;
    let target = state.branches[rising ? 1 : 0].weight;
    const rebound = price/Math.min(...p.slice(-20)) - 1;
    if (state.shocks.includes(true) && price>mean && rebound>.05)
      target = Math.max(target, rebound>.10 ? 1 : .5);
    if (state.surges.includes(true))
      target = Math.min(target, state.cap + (1-state.cap)*state.release/3);
    const wait = state.previous === 0 && target>0 && vol>=.025;
    state.previous = target;
    const k01 = wait ? 0 : Math.min(target, state.trim ? .8 : 1);
    // K98 uses the K84 target when EMA200 is flat or falling.
    const k02 = rising ? k01 : target;

    // Each dip lock includes its signal close even if a shock vetoes entry.
    function dip(k, duration) {
      if (gap > -.02) k.armed = true;
      if (!k.lock && k.armed && gap <= -.04 && vol < .015) {
        k.armed = false;
        k.lock = duration;
        k.dip = change(5) > -.06 ? duration : 0;
      }
      if (vol >= .0175) k.dip = 0;
      const adjusted = k.dip ? 1 : k02;
      if (k.lock) k.lock--;
      if (k.dip) k.dip--;
      return adjusted;
    }
    function recover(k, adjusted) {
      if (k.prior < .5 && adjusted >= .5 && vol >= .025) k.recovery = 20;
      if (gap < -.03 || adjusted === 0) k.recovery = 0;
      k.prior = adjusted;
      const weight = k.recovery ? 1 : adjusted;
      if (k.recovery) k.recovery--;
      return weight;
    }
    const k = state.k03 ??= {armed:true, lock:0, dip:0, recovery:0};
    const leg20 = dip(k,20);
    const k03 = recover(k,leg20);

    // K04-J: advance each leg even when the 504-session filter selects K03.
    const j = state.k04 ??= {closes:[], leg30:{armed:true}, leg40:{armed:true},
      recovery:0, armed:true, remaining:0};
    const blended = recover(j,(leg20 + dip(j.leg30,30) + dip(j.leg40,40))/3);
    push(j.closes,price,505);
    const weak = j.closes.length===505 && price/j.closes[0]-1 < .1;
    const base = weak ? blended : k03;
    const fastGap = price/fast-1;
    if (fastGap > -.05) j.armed = true;
    const drop120 = 1-price/Math.max(...p.slice(-120));
    if (j.armed && !j.remaining && fastGap <= -.1 && drop120 >= .35) {
      j.armed = false;
      j.remaining = 5;
    }
    const k04 = j.remaining ? Math.max(base,.5) : base;
    // K05 fixes the lock duration on entry. Only the crash clock is shared with K04.
    const h = state.k05 ??= {armed:true, remaining:0, reserve:0, raised:0, signal:1, target:1};
    const crash = j.remaining > 0;
    const recovered = recover(h,dip(h,weak ? 30 : 20));
    const raw = crash ? Math.max(recovered,.5) : recovered;
    const calm = vol < .015 && change(5) > -.06;
    if (h.raw >= .5 && raw === 0 && calm) {
      h.reserve = Math.min(h.signal,1/3);
      h.remaining = 3;
    }
    if (!calm || !h.remaining || raw >= h.reserve) h.reserve = 0;
    if (h.remaining) h.remaining--;
    h.raw = raw;
    const next = Math.max(raw,h.reserve);
    h.raised = next > h.signal ? h.raised+1 : 0;
    const urgent = crash || (vol >= .025 && gap >= -.03);
    const before = h.signal;
    if (next <= before || urgent || h.raised >= 3 || (h.raised >= 2 && gap > .03)) {
      h.signal = next;
      h.raised = 0;
    }
    // Evaluate the continuous target once per signal change, not on daily price drift.
    const x = h.signal;
    if (x !== before || crash !== h.crash) {
      if (crash) {
        h.target = x === .5 ? .5 + .2*(1/(1+Math.exp((.4-drop120)/.025))-.5) : x;
      } else if (x === 0 || x === 1) {
        h.target = x;
      } else if (x === 1/3 && raw === 0) {
        h.target = Math.min(h.target,.5,.005/Math.max(vol,Math.abs(gap)));
      } else {
        const ref = [2/3,.5,1/3,0].find(q=>q<=x);
        const trend = vol ? Math.max(0,Math.min(1,.5+(gap+fastGap)/(6*vol))) : .5;
        const desired = ref + .25*(trend-ref);
        if (h.crash || Math.abs(desired-h.target) >= .30) h.target = desired;
      }
      h.crash = crash;
    }
    if (j.remaining) j.remaining--;
    const k06 = adaptiveDefense(h.target, crash, drop120, change(5)*100, change(20)*100);
    return {k01, k02, k03, k04, k05:h.target, k06};
  }
  function adaptiveDefense(source, crash, depth, five, twenty) {
    const s = state.k06 ??= {squares:[], base:1, exposure:1, age:11, remaining:0};
    const prices = state.prices;
    if (s.source != null) push(s.squares, Math.log(prices.at(-1)/prices.at(-2))**2, 250);
    const recent = s.squares.slice(-20);
    const sum = (a,b)=>a+b;
    const risk = Math.max(.01,100*Math.sqrt(recent.reduce(sum,0)));
    const prior = s.exposure;
    const previousBase = s.base;
    // Only reconsider the continuous allocation when K05 changes its target.
    if (source !== s.source) {
      if (crash || source===0 || source===1 || s.source==null) s.base=source;
      else {
        const scale = 100*Math.sqrt(recent.reduce(sum,0)*20/recent.length) || 1;
        const desired = source*(.1+.9/(1+Math.exp(-4*(twenty-3)/scale)));
        if (s.crash || Math.abs(desired-s.base)>=.30) s.base=desired;
      }
    }
    // Size full re-entry once, using only returns available at the signal close.
    if (s.base!==previousBase || crash!==s.crash) {
      s.exposure=s.base;
      if (!crash && s.base===1 && depth>=.20) {
        const long=s.squares.length<250 ? risk : 100*Math.sqrt(20*s.squares.reduce(sum,0)/250);
        s.exposure=Math.min(1,10/risk*Math.sqrt(long/risk));
      }
    }
    // Track the original defense window even when the first decline is too small.
    if (s.exposure!==1 || prior!==1 || crash || s.crash) {
      s.remaining=0;
      s.age=11;
    } else {
      s.age=twenty>=5 ? 0 : Math.min(11,s.age+1);
      const continuing=s.remaining>0 && five<2;
      if (!continuing) {
        const trigger=s.age<=10 && twenty<1 && five<0;
        if (trigger && !s.active) s.trim=-2*five/risk>=.5;
        s.remaining=trigger ? 10 : 0;
      }
    }
    s.crash=crash;
    s.source=source;
    s.active=s.remaining>0;
    const target=s.active && s.trim ? .7 : s.exposure;
    if (s.remaining) s.remaining--;
    return target;
  }
  const latest = mapped ? products.map(t => data[t].at(-1)?.Date || '').sort()[0] : '9999';
  for (const row of data[index]) {
    const date = row.Date;
    if (date < first || date <= (state.date || '') || date > latest) continue;
    if (!(row.Close > 0)) throw Error('Invalid KOSPI close on ' + date);
    const weight = advance(date, Number(row.Close));
    state.date = date;
    if (weight == null) continue;
    const prices = {[index]:{open:Number(row.Open),close:Number(row.Close)}};
    const close = prices[index].close;
    for (const days of [1,5,20])
      prices[index]['roc'+days] = 100*(close/state.prices.at(-1-days)-1);
    prices[index].drawdown120 = close/Math.max(...state.prices.slice(-120))-1;
    if (mapped) {
      if (!quotes.every(map => map.has(date))) continue;
      products.forEach((t,i) => {
        const product = quotes[i].get(date);
        prices[t] = {open:Number(product.Open), close:Number(product.Close)};
      });
    } else {
      // Only US and FX closes already known before the Korean session.
      while (u < us.length && us[u].Date < date) {
        state.billDate = us[u].Date;
        state.bill = Number(us[u++].Close);
      }
      while (f < fx.length && fx[f].Date < date) {
        state.fxDate = fx[f].Date;
        state.fx = Number(fx[f++].Close);
      }
      if (!(state.bill > 0 && state.fx > 0)) continue;
      if (Date.parse(date)-Math.min(Date.parse(state.billDate),Date.parse(state.fxDate))>7*86400000)
        throw Error('Stale K01 BIL or FX price on '+date);
      const won = state.bill * state.fx;
      prices.BIL = {open:won, close:won};
    }
    if (!Object.values(prices).every(q => q.open>0 && q.close>0)) throw Error('Invalid K01 prices on '+date);
    rows.push({date, market:{...prices,KOSPI:{...prices[index],...weight}}, valuationMarket:prices});
  }
  return rows;
}
