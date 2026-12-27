import pandas as pd


def simulate(dates, prices, orders, cost, delay, trades=None):
    cash,units = 1,0
    pending = None
    values = {}
    for i,date in enumerate(dates):
        if i-delay in orders:
            pending = orders[i-delay]
        if date not in prices:
            continue
        price,close = prices[date]
        if pending is not None:
            trade = pending*(cash+units*price)-units*price
            trade = min(trade,cash/(1+cost))
            if trades is not None and abs(trade) > 1e-10:
                trades.append(date)
            cash -= trade+abs(trade)*cost
            units += trade/price
            pending = None
        values[date] = cash+units*close
    return pd.Series(values)


def period_nav(nav, start, end):
    # Include the previous year's final close to capture the first day's return.
    prior = nav.loc[nav.index < str(start)].tail(1)
    return pd.concat([prior, nav.loc[str(start):f'{end}-12-31']])


