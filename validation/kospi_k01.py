"""Compare K01 and K01P with the cached K96 research series."""
import argparse
import json
import subprocess
import pandas as pd
import yfinance as yf
from kospi_reserves import ROOT, candidates, load


def records(frame):
    return frame[['Open', 'Close']].dropna().rename_axis('Date').reset_index().to_dict('records')


if __name__ == '__main__':
    stock, original, assets, _ = load(False)
    data = {'226490.KS': records(stock), '488770.KS': records(assets['488770.KS'])}
    parser = argparse.ArgumentParser()
    parser.add_argument('--refresh', action='store_true')
    cache = ROOT / 'tmp/k01_index.csv'
    if parser.parse_args().refresh or not cache.exists():
        yf.set_tz_cache_location(str(ROOT / '.yf-cache'))
        prices = yf.download(['^KS11'], start='1996-12-11', end='2026-12-25', auto_adjust=True, progress=False)
        assert prices.Close.count().min() >= 7394
        prices.to_csv(cache)
    prices = pd.read_csv(cache, header=[0, 1], index_col=0)
    data['^KS11'] = records(prices.xs('^KS11', axis=1, level=1))
    rates = pd.read_csv(ROOT/'tmp/kospi_rate.csv', index_col=0, parse_dates=True).iloc[:,0]
    rates.index += pd.DateOffset(months=2)
    days = pd.date_range('1991-03-01', '2026-12-24')
    cash = (1 + rates.reindex(days,method='ffill')/36500).shift(1,fill_value=1).cumprod()*100
    data['KRW_CASH'] = cash.reindex(pd.to_datetime(prices.index)).tolist()
    close = prices.Close['^KS11'].dropna()
    signals = candidates(close, close.index[252])
    diff = (signals.K96.reindex(original.index) - original.K96).abs()
    print('Original K96 changes', diff[diff > 1e-9].index.tolist())
    assert diff.iloc[1:].max() < 1e-9
    subprocess.run(['node', 'validation/kospi_k01.mjs'], cwd=ROOT, check=True,
                   input=json.dumps(dict(data=data, expected=signals['K96'].to_dict(), k98=signals['K98'].to_dict())), text=True)
