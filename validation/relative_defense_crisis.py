"""Compare the new rules on the same historical proxies as 33/34."""
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'src/legacy-python/validation'))
import strategy31_reentry_review as review

adaptive = review.adaptive


def read(path):
    return pd.read_csv(path, index_col='Date', parse_dates=True)


def compare(period, proxy, directory):
    start, end = adaptive.LOCK['periods'][period]
    if proxy != 'personal':
        spy = read(adaptive.DATA_DIR / 'SPY.csv')
        equity = spy if proxy == 'SPY' else read(adaptive.EXTENDED_DATA_DIR / 'QQQ.csv')
        tdf = review.build_proxy_frame({
            'SPY': spy, 'VXUS': equity, 'BND': read(adaptive.EXTENDED_DATA_DIR / 'BND.csv')
        }, observation_lag=1)
        tdf.to_csv(directory / 'TDF2050_PROXY.csv', index_label='Date')
    for number in ((33, 35) if proxy == 'personal' else (34, 36)):
        definition = review.load_strategy_definition(next((ROOT/'strategies').glob(f'{number}_*.yaml')))
        definition['parameters'].update(valuation_arm_score=30., valuation_breakdown_points=4.)
        strategy = review.DeclarativeStrategy(definition)
        engine = adaptive.core.StableDelayBacktest(
            strategy, data_dir=directory, tickers=strategy.required_tickers,
            start_date=start, end_date=end)
        data = [{'Date': date, 'Open': engine.get_prices(row, 'Open'),
                 'Close': engine.get_prices(row, 'Close'),
                 'Market': engine.get_market(engine.market_data.loc[date])}
                for date, row in engine.data.iterrows()]
        # The shared runner records a TDF target, so use the portfolio directly for both.
        portfolio = review.Portfolio(commission=.00015, slippage=.00020)
        portfolio.cash = adaptive.core.CAPITAL
        pending, values = None, {}
        for i, row in enumerate(data):
            pending = adaptive.core.execute_due(portfolio, pending, i, row)
            signal = strategy.evaluate(row['Date'], row['Market'], portfolio)
            pending = adaptive.core.queue_order(pending, signal, i, 0, initial=i == 0)
            values[row['Date']] = portfolio.value(row['Close'])
        nav = pd.Series(values)
        cagr = (nav.iloc[-1]/nav.iloc[0])**(365.25/(nav.index[-1]-nav.index[0]).days)-1
        print(period, proxy, number, len(nav), f'{cagr:.3%}', f'{(nav/nav.cummax()-1).min():.3%}', flush=True)


if __name__ == '__main__':
    for period in ('DOTCOM_PROXY', 'GFC_PROXY'):
        for proxy in ('personal', 'SPY', 'QQQ'):
            with TemporaryDirectory(dir=ROOT/'tmp') as temp:
                compare(period, proxy, adaptive.core.prepare(Path(temp), proxy=True))
