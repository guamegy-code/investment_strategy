"""Local sensitivity around K96, including combined cost and execution stress."""
from itertools import product

import pandas as pd

from kospi_extended import CACHE, ROOT, quiet_spike_target, simulate, targets


def evaluate(market, close, asset):
    signals = targets(close, asset.index[0])
    quotes = dict(zip(asset.index, zip(asset.Open, asset.Close)))
    for wait, growth, drawdown in product((.02, .025, .03), (1.2, 1.25, 1.3), (.03, .04, .05)):
        weights = quiet_spike_target(close, signals.K84, wait, growth, drawdown)
        if (wait, growth, drawdown) == (.025, 1.25, .04):
            pd.testing.assert_series_equal(weights, signals.K96, check_names=False)
        weights = weights.reset_index(drop=True)
        orders = weights[weights.ne(weights.shift())].to_dict()
        for delay, cost in product((1, 2), (.00035, .0007)):
            nav = simulate(signals.index, quotes, orders, cost, delay)
            years = (pd.Timestamp(nav.index[-1])-pd.Timestamp(nav.index[0])).days / 365.2425
            yield dict(market=market, wait=wait, growth=growth, drawdown=drawdown,
                       delay=delay, cost=cost, CAGR=100*(nav.iloc[-1]**(1/years)-1),
                       MDD=100*(nav/nav.cummax()-1).min())


if __name__ == '__main__':
    raw = pd.read_csv(CACHE, header=[0,1], index_col=0)
    index = pd.read_csv(ROOT/'tmp/kospi_long.csv', index_col=0)
    rows = list(evaluate('etf', raw.Close['^KS11'].dropna(), raw.xs('226490.KS',axis=1,level=1).dropna()))
    rows.extend(evaluate('index', index.Close, index.loc['1997':]))
    grid = pd.DataFrame(rows)
    grid.to_csv(ROOT/'results/kospi_k96_sensitivity.csv', index=False)
    grid['meets_goal'] = (grid.CAGR >= 15) & (grid.MDD >= -15)
    print(grid.query("market=='etf'").groupby(['delay','cost']).meets_goal.sum())
    print(grid.query("wait==.025 and growth==1.25 and drawdown==.04").to_string(index=False))
