"""K103-K107. Run after kospi_cash.py. Use --refresh to fetch defensive prices and rates."""
import argparse

import pandas as pd
import yfinance as yf

from kospi_operations import COST, YEAR, PRINCIPAL, candidates
from kospi_cash import CACHE, ROOT

FUNDS = {'K104':'488770.KS', 'K105':'423160.KS', 'K106':'153130.KS'}
RATE = 'IR3TIB01KRM156N'
FUND_FILE = ROOT/'tmp/kospi_defensive.csv'
RATE_FILE = ROOT/'tmp/kospi_rate.csv'


def load(refresh):
    if refresh or not FUND_FILE.exists():
        yf.set_tz_cache_location(str(ROOT/'.yf-cache'))
        funds = yf.download(list(FUNDS.values()), start='2014-01-01', end='2026-12-27',
                            auto_adjust=False, actions=True, progress=False)
        if not all(funds.Close[t].count() > 100 for t in FUNDS.values()):
            raise ValueError('Incomplete fund download')
        funds.to_csv(FUND_FILE)
    if refresh or not RATE_FILE.exists():
        rates = pd.read_csv('https://fred.stlouisfed.org/graph/fredgraph.csv?id='+RATE)
        rates[['observation_date', RATE]].to_csv(RATE_FILE, index=False)
    funds = pd.read_csv(FUND_FILE, header=[0,1], index_col=0)
    rates = pd.read_csv(RATE_FILE, index_col=0, parse_dates=True)[RATE].dropna()/100
    rates.index += pd.DateOffset(months=2)
    raw = pd.read_csv(CACHE, header=[0,1], index_col=0)
    stock = raw.xs('226490.KS', axis=1, level=1).dropna()
    signals = candidates(raw.Close['^KS11'].dropna(), stock.index[0])
    assets = {}
    for ticker in FUNDS.values():
        frame = funds.xs(ticker, axis=1, level=1).dropna()
        frame = frame.loc[frame.Volume > 0].copy()
        frame['turnover'] = frame.Volume * frame.Close
        frame['Open'] *= frame['Adj Close']/frame.Close
        frame['Close'] = frame['Adj Close']
        assert (frame[['Open','Close']] > 0).all().all()
        assets[ticker] = frame
    return stock, signals, assets, rates


def orders(signal, dates):
    # Preserve signal days even if an ETF price is missing.
    latest = signal.loc[dates[0]:].shift().reindex(dates).dropna()
    return latest[latest.ne(latest.shift())].to_dict()


def simulate_pair(bars, schedule, cost, lag, interest, use_fund):
    cash, equity, reserve = 1., 0., 0.
    pending_buy = False
    nav, trades = [], []
    for day, op, cl, safe_op, safe_cl, turnover, accrual in bars:
        if interest:
            cash *= accrual
        target = schedule.get(day)
        if pending_buy and target is None:
            # Spend only the sale proceeds. A fresh target supersedes this order.
            equity += cash / ((1 + cost) * op)
            cash = 0.
        pending_buy = False
        if target is not None:
            old = equity * op
            safe = reserve * safe_op
            gross = cash + old + safe
            # Solve for post-fee target values, covering both ETF legs.
            net = gross
            for _ in range(6):
                stock_trade = target * net - old
                fund_trade = (1-target) * net - safe if use_fund else 0.
                net = gross - cost * (abs(stock_trade) + abs(fund_trade))
            if lag and use_fund and fund_trade < -1e-10 and stock_trade > 0:
                pending_buy = True
                stock_trade = 0.
            fee = cost * (abs(stock_trade) + abs(fund_trade))
            cash -= stock_trade + fund_trade + fee
            equity += stock_trade / op
            reserve += fund_trade / safe_op
            if abs(fund_trade) > 1e-10:
                trades.append((day, fund_trade * PRINCIPAL, turnover, 100*abs(fund_trade)*PRINCIPAL/turnover))
            assert min(cash, equity * op, reserve * safe_op) >= -1e-9
        nav.append(cash + equity*cl + reserve*safe_cl)
    return pd.Series(nav), trades


def evaluate(window, stock, signals, assets, rates, tickers, results, log):
    dates = stock.index
    for t in tickers:
        dates = dates.intersection(assets[t].index)
    dates = dates.intersection(signals.index).sort_values()
    days = pd.to_datetime(dates)
    years = (days[-1]-days[0]).days / YEAR
    # Apply only the rate available at the start of each accrual day.
    daily = pd.date_range(days[0], days[-1])
    known = rates.reindex(daily, method='ffill')
    assert known.notna().all() and (daily[-1]-rates.index[-1]).days < 62
    account = (1+known.shift(1, fill_value=0)/365).cumprod().loc[days]
    accrual = account.pct_change().fillna(0)+1
    schedules = {s:orders(signals[s], dates) for s in ('K0','K96','K98')}
    cases = [('K0','K0',None), ('K96','K96',None), ('K98','K98',None), ('K103','K96',None)]
    cases.extend((k,'K96',t) for k,t in FUNDS.items() if t in tickers)
    if window.startswith('common'):
        cases.extend(('K107_'+k,'K98',t) for k,t in FUNDS.items())
    for name, core, ticker in cases:
        fund = assets[ticker].loc[dates] if ticker else None
        safe = fund[['Open','Close','turnover']].values if ticker else [(1,1,1)]*len(dates)
        bars = [(day, op, cl, *extra, factor) for day,(op,cl),extra,factor in zip(
            dates, stock.loc[dates,['Open','Close']].values, safe, accrual)]
        for scenario,cost,lag in [('base',COST,False),('double',2*COST,False),('lag',COST,True)]:
            nav, trades = simulate_pair(bars, schedules[core], cost, lag, name=='K103', bool(ticker))
            results.append(dict(window=window, start=dates[0], end=dates[-1], observations=len(dates),
                case=scenario, strategy=name, core=core, ticker=ticker, CAGR=100*(nav.iloc[-1]**(1/years)-1),
                MDD=100*(nav/nav.cummax()-1).min(), final_krw=nav.iloc[-1]*PRINCIPAL,
                fund_trades=len(trades), median_turnover_krw=fund.turnover.median() if ticker else None,
                max_trade_pct=max((r[3] for r in trades),default=0)))
            if scenario=='base':
                log.extend((window,name,ticker,*trade) for trade in trades)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--refresh', action='store_true')
    stock, signals, assets, rates = load(parser.parse_args().refresh)
    results, log = [], []
    for window, tickers in [('full',[]), *[(k,[t]) for k,t in FUNDS.items()], ('common',list(FUNDS.values()))]:
        evaluate(window, stock, signals, assets, rates, tickers, results, log)
    evaluate('common_ex26', stock.loc[:'2025-12-31'], signals, assets, rates, list(FUNDS.values()), results, log)
    report = pd.DataFrame(results)
    for metric in ['CAGR','MDD']:
        bench = report.set_index(['window','case','strategy'])[metric]
        report[metric+'_delta_pp'] = [r[metric]-bench[r.window,r.case,r.core] for _,r in report.iterrows()]
    (ROOT/'results').mkdir(exist_ok=True)
    report.to_csv(ROOT/'results/kospi_reserves.csv',index=False)
    pd.DataFrame(log,columns=['window','strategy','ticker','date','amount_krw','turnover_krw','trade_pct']).to_csv(
        ROOT/'results/kospi_reserve_trades.csv',index=False)
    print(report.query("case=='base' and (window in ['full','common'] or strategy==window)").round(4).to_string(index=False))
