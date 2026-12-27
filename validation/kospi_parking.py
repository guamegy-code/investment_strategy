"""K108-112. Stock signals use only KOSPI closes. Run after kospi_reserves.py."""
import argparse
from statistics import median

import numpy as np
import pandas as pd
import yfinance as yf

from kospi_reserves import load, ROOT, COST, YEAR, PRINCIPAL, FUNDS

TREASURY = ROOT / 'tmp/kospi_treasury.csv'
NAMES = ('226490', '488770', '114260')


def treasury(refresh):
    if refresh or not TREASURY.exists():
        yf.set_tz_cache_location(str(ROOT/'.yf-cache'))
        history = yf.Ticker('114260.KS').history(start='2015-01-01', end='2026-12-27', auto_adjust=False)
        history.index = history.index.strftime('%Y-%m-%d')
        if len(history) < 2000:
            raise ValueError('Incomplete treasury quotes')
        history.to_csv(TREASURY)
    frame = pd.read_csv(TREASURY, index_col=0)
    frame = frame.loc[frame.Volume > 0].copy()
    frame['turnover'] = frame.Volume * frame.Close
    frame['Open'] *= frame['Adj Close']/frame.Close
    frame['Close'] = frame['Adj Close']
    return frame


def allocations(close, stock, hurdle=8):
    changed = stock.diff().abs().gt(1e-9)
    busy = changed.rolling(20, min_periods=1).sum().ge(3)
    falling = close.ewm(span=200, adjust=False).mean().diff(20).lt(0).reindex(stock.index)
    # One decision per stock target change. Group past holding durations by
    # full exit vs partial exposure and retain the last five completed intervals.
    completed = {True: [], False: []}
    last = None
    choices = []
    for i, weight in enumerate(stock):
        if last is None or changed.iloc[i]:
            if last is not None and stock.iloc[last] < 1:
                completed[stock.iloc[last] == 0].append(i-last)
            last = i
            past = completed[weight == 0][-5:]
            park = median(past) >= hurdle if past else weight == 0
            liquid = .3 if busy.iloc[i] else 0.
            bond = .5 if falling.iloc[i] else 0.
        choices.append((park, liquid, bond))
    policy = pd.DataFrame(choices, index=stock.index, columns=['park','liquid','bond'])
    reserve = 1-stock
    def mix(money, government=0.):
        return pd.DataFrame({'stock':stock, 'money':reserve*money, 'bond':reserve*government})
    return {'K96':mix(0.), 'K104':mix(1.), 'K108':mix(1-policy.liquid),
            'K109':mix(policy.park), 'K110':mix(.7,.3),
            'K111':mix(1-policy.bond, policy.bond), 'K112':mix(stock.eq(0))}


def run(dates, opens, closes, turnover, weights, fee, lag, extra=0.):
    # A new target cancels a pending purchase. Only sale-funded equity is delayed.
    schedule = weights.loc[dates[0]:].shift().reindex(dates).dropna()
    orders = schedule[schedule.ne(schedule.shift()).any(axis=1)].T.to_dict('list')
    shares = np.zeros(3)
    costs = np.array([fee,fee,fee+extra])
    cash = 1.
    pending = 0.
    nav, trades = [], []
    for day, op, cl, amount in zip(dates, opens, closes, turnover):
        if day in orders:
            target = np.array(orders[day])
            held = shares * op
            gross = cash + held.sum()
            net = gross
            for _ in range(6):
                trade = target * net - held
                net = gross - costs @ np.abs(trade)
            pending = 0.
            if lag and trade[0] > 0:
                pending = min(max(0., trade[0] - cash/(1+fee)),
                              max(0., -trade[1:].sum())*(1-fee)/(1+fee))
                trade[0] -= pending
        elif pending > 0:
            trade = np.array([min(pending, cash/(1+fee)), 0., 0.])
            pending = 0.
        else:
            nav.append(cash + shares @ cl)
            continue
        cash -= trade.sum() + costs @ np.abs(trade)
        shares += trade / op
        assert cash >= -1e-9 and min(shares * op) >= -1e-9
        for j in np.flatnonzero(np.abs(trade)>1e-9):
            value = trade[j]*PRINCIPAL
            trades.append((day,NAMES[j],value,abs(value)*costs[j],100*abs(value)/amount[j]))
        nav.append(cash + shares @ cl)
    return pd.Series(nav,index=dates), trades


def main(refresh):
    stock, signals, assets, _ = load(False)
    money = assets[FUNDS['K104']]
    bond = treasury(refresh)
    stock['turnover'] = stock.Volume * stock.Close
    close = pd.read_csv(ROOT/'tmp/kospi.csv',header=[0,1],index_col=0).Close['^KS11'].dropna()
    targets = allocations(close,signals.K96)
    dates = stock.index.intersection(money.index).intersection(bond.index).intersection(signals.index).sort_values()
    results, log = [], []
    short = assets[FUNDS['K106']]
    long_dates = stock.index.intersection(short.index).intersection(bond.index).intersection(signals.index).sort_values()
    for window, calendar in [('common',dates),('ex26',dates[dates<'2026']),('2026',dates[dates>='2026']),
                             ('short_proxy',long_dates),('pre_money',long_dates[long_dates<dates[0]])]:
        proxy = window in ('short_proxy','pre_money')
        reserve_asset = short if proxy else money
        arrays = [np.column_stack([asset.loc[calendar,field] for asset in (stock,reserve_asset,bond)])
                  for field in ('Open','Close','turnover')]
        assert all((values>0).all() for values in arrays)
        years = (pd.Timestamp(calendar[-1])-pd.Timestamp(calendar[0])).days/YEAR
        for name, weights in targets.items():
            for case, fee, lag, extra in [('base',COST,False,0.),('double',2*COST,False,0.),
                                          ('lag',COST,True,0.),('both',2*COST,True,0.),
                                          ('bond_10bp',COST,False,.001),('bond_25bp',COST,False,.0025)]:
                nav, trades = run(calendar,*arrays,weights,fee,lag,extra)
                reserve = [t for t in trades if t[1]!=NAMES[0]]
                results.append(dict(window=window,start=calendar[0],end=calendar[-1],days=len(calendar),
                    strategy=name,case=case,reserve_ticker='153130' if proxy else '488770',
                    CAGR=100*(nav.iloc[-1]**(1/years)-1),
                    MDD=100*(nav/nav.cummax()-1).min(),final_krw=nav.iloc[-1]*PRINCIPAL,
                    reserve_trades=len(reserve),fees_krw=sum(t[3] for t in trades),
                    reserve_fees_krw=sum(t[3] for t in reserve),
                    max_reserve_pct=max((t[4] for t in reserve),default=0)))
                if window=='common' and case=='base':
                    log.extend((name,*t) for t in trades)
    report = pd.DataFrame(results)
    report.to_csv(ROOT/'results/kospi_parking.csv',index=False)
    pd.DataFrame(log,columns=['strategy','day','ticker','amount','cost','turnover_pct']).to_csv(
        ROOT/'results/kospi_parking_trades.csv',index=False)
    print(report.query("window=='common' and case=='base'").round(3).to_string(index=False))
    print(report.query("window=='common'").pivot(index='strategy',columns='case',values='CAGR').round(3))
    print(report.query("case=='base'").pivot(index='strategy',columns='window',values='CAGR').round(3))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--refresh',action='store_true')
    main(parser.parse_args().refresh)
