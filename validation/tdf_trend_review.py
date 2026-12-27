"""Compare the notification runtime's TDF signal against KODEX on common dates."""
import json
import subprocess
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
JS = """
import {readFileSync} from 'node:fs';
import {buildTdf2050Proxy, TDF2050_PROXY_COMPONENT_WEIGHTS as weights}
  from './data-proxy/src/strategy-runtime.js';
const data = JSON.parse(readFileSync('tmp/dd-full.json','utf8').replace(/^\\uFEFF/, '')).data;
const inputs = Object.fromEntries(Object.keys(weights).map(t => [t, data[t].map(
  r => ({Date:r.date, Open:r.open, High:r.high, Low:r.low, Close:r.close})
)]));
console.log(JSON.stringify(buildTdf2050Proxy(inputs).map(r => [r.Date,r.Close])));
"""


def prices():
    rows = json.loads(subprocess.check_output(
        ['node', '--input-type=module', '-e', JS], cwd=ROOT))
    usd = pd.Series(dict(rows))
    kr = json.loads((ROOT / 'tmp/dd-kr.json').read_text(encoding='utf-8-sig'))['data']
    actual, fx = [pd.DataFrame(kr[t]).set_index('date').sort_index().close
                  for t in ('434060.KS', 'KRW=X')]
    won = usd * fx.reindex(usd.index).ffill()
    frame = pd.DataFrame(dict(actual=actual, usd=usd, won=won)).dropna().sort_index()
    frame.index = pd.to_datetime(frame.index)
    assert frame.index.is_unique and (frame > 0).all().all()
    partial = usd * fx.reindex(usd.index).ffill() ** .742
    native = pd.concat({name: series.pct_change(20) for name, series in
                        dict(actual=actual, usd=usd, won=won, partial=partial).items()},
                       axis=1).dropna()
    print("20 sessions on each own calendar, partial = 74.2% FX sensitivity")
    compare(native)
    return frame


def compare(r):
    a = r.actual
    for name, b in r.drop(columns='actual').items():
        print(name, len(a), 'corr, same%, actual up%, down recall%, MAE pp',
              np.round([a.corr(b), (np.sign(a) == np.sign(b)).mean()*100,
                        (a > 0).mean()*100, (b[a < 0] < 0).mean()*100,
                        (a-b).abs().mean()*100], 3))


if __name__ == '__main__':
    p = prices()
    print(p.iloc[[0, -1]])
    dd = p/p.cummax()-1
    print(pd.DataFrame(dict(total=p.iloc[-1]/p.iloc[0]-1, mdd=dd.min(), trough=dd.idxmin())))
    for n in (1, 5, 20, 60):
        print(n)
        r = p.pct_change(n).dropna()
        compare(r)
        if n == 20:
            for year, part in r.groupby(r.index.year):
                print(year)
                compare(part)
            print("proxy moves >= 2%")
            compare(r[r.won.abs() >= .02])
            print("material moves")
            compare(r[r.actual.abs() >= .02])
            print('largest gaps')
            print(r.loc[(r.actual-r.won).abs().nlargest(4).index])
    print('calendar months')
    compare(p.groupby(p.index.to_period('M')).last().pct_change().dropna().iloc[:-1])

