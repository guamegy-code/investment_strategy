"""Check K84 thresholds without changing the K59 or K50 signal histories."""
from itertools import product

import pandas as pd

from kospi_extended import CACHE, ROOT, defense_targets, simulate, targets


def evaluate(market, close, prices):
    signals = targets(close, prices.index[0])
    quotes = dict(zip(prices.index, zip(prices.Open, prices.Close)))
    mean = close.ewm(span=55, adjust=False).mean()
    for days, surge, drop in product((15, 20, 25), (.20, .25, .30), (.075, .10, .125)):
        variant = defense_targets(close, mean, signals.K59, signals.K50,
                                  vol_days=days, surge_threshold=surge, first_drop=drop)
        if (days, surge, drop) == (20, .25, .10):
            pd.testing.assert_series_equal(variant.K84, signals.K84)
        weights = variant.K84.reset_index(drop=True)
        orders = weights[weights.ne(weights.shift())].to_dict()
        for delay in (1, 2):
            nav = simulate(signals.index, quotes, orders, .00035, delay)
            years = (pd.Timestamp(nav.index[-1])-pd.Timestamp(nav.index[0])).days/365.2425
            yield dict(market=market, days=days, surge=surge, drop=drop, delay=delay,
                       CAGR=100*(nav.iloc[-1]**(1/years)-1), MDD=100*(nav/nav.cummax()-1).min())


if __name__ == '__main__':
    raw = pd.read_csv(CACHE, header=[0,1], index_col=0)
    index = pd.read_csv(ROOT/'tmp/kospi_long.csv', index_col=0)
    rows = list(evaluate('etf', raw.Close['^KS11'].dropna(), raw.xs('226490.KS',axis=1,level=1).dropna()))
    rows.extend(evaluate('index', index.Close, index.loc['1997':]))
    grid = pd.DataFrame(rows)
    grid.to_csv(ROOT/'results/kospi_k84_sensitivity.csv', index=False)
    print(grid.groupby(['market','delay'])[['CAGR','MDD']].agg(['min','max']).round(3))
    print(grid.query("market=='etf' and CAGR>=15 and MDD>=-15").groupby('delay').size())
