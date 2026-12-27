"""Execution and funding scenarios for KOSPI candidates. Run after kospi_extended.py."""
from datetime import date
from math import isclose

import pandas as pd

from kospi_extended import CACHE, ROOT, simulate, targets

COST = .00035
PRINCIPAL = 100_000_000
YEAR = 365.2425


def candidates(close, start):
    all_signals = targets(close, start)
    return all_signals[['K0', 'K50', 'K84', 'K96', 'K98', 'K101', 'K102']]


def annual_irr(payments, end, value):
    flows = [(amount, (end - day).days / YEAR) for day, amount in payments]
    low, high = -.9999, 1.
    def future(rate):
        return sum(amount * (1 + rate)**years for amount, years in flows)
    while future(high) < value:
        high *= 2
    for _ in range(70):
        mid = (low + high) / 2
        if future(mid) > value:
            high = mid
        else:
            low = mid
    return 100 * (low + high) / 2


def account(bars, orders, monthly=False, rate=0., cost=COST):
    # One unit of contributed principal. Value fund units immediately before each deposit.
    payments = []
    cash = shares = fund_units = 0.
    previous = None
    weight = 0.
    payment = 1 / len({day[:7] for day in bars}) if monthly else 1.
    history = {}
    for day, (opening, closing) in bars.items():
        now = date.fromisoformat(day)
        if previous:
            cash *= (1 + rate)**((now - previous).days / YEAR)
        deposit = not previous or (monthly and now.month != previous.month)
        inflow = payment if deposit else 0.
        before = cash + shares * opening
        if deposit:
            unit_price = before / fund_units if fund_units else 1.
            fund_units += payment / unit_price
            payments.append((now, payment))
            cash += payment
        if day in orders:
            weight = orders[day]
            trade = weight * (before + inflow) - shares * opening
        else:
            # Allocate only the new deposit; do not reset drifting holdings.
            trade = inflow * weight / (1 + cost * weight)
        trade = min(trade, cash / (1 + cost))
        shares += trade / opening
        cash -= trade + abs(trade) * cost
        assert cash >= -1e-10 and shares >= -1e-10
        value = cash + shares * closing
        history[day] = value / fund_units
        previous = now
    assert isclose(sum(amount for _, amount in payments), 1.)
    return pd.Series(history), value, annual_irr(payments, now, value), len(payments)


def metrics(nav):
    years = (date.fromisoformat(nav.index[-1]) - date.fromisoformat(nav.index[0])).days / YEAR
    return dict(CAGR=100 * ((nav.iloc[-1]/nav.iloc[0])**(1/years) - 1),
                MDD=100 * (nav / nav.cummax() - 1).min())


def evaluate(market, close, asset, results, missed):
    signals = candidates(close, asset.index[0])
    bars = dict(zip(asset.index, zip(asset.Open, asset.Close)))
    at_close = {day: (c, c) for day, (_, c) in bars.items()}
    calendar = list(signals.index)
    assert list(bars) == [day for day in calendar if day in bars]
    for name, weights in signals.items():
        w = weights.reset_index(drop=True)
        orders = w[w.ne(w.shift())].to_dict()
        fills = {}
        pending = None
        for i, day in enumerate(calendar):
            if i - 1 in orders:
                pending = orders[i-1]
            if day in bars and pending is not None:
                fills[day] = pending
                pending = None
        base = simulate(calendar, bars, orders, COST, 1)
        for case, prices, delay, cost in [
                ('open', bars, 1, COST), ('close', at_close, 1, COST),
                ('delay', bars, 2, COST), ('double', bars, 1, COST*2),
                ('combined', bars, 2, COST*2)]:
            nav = simulate(calendar, prices, orders, cost, delay)
            results.append(dict(market=market, strategy=name, case=case, **metrics(nav),
                                final_krw=nav.iloc[-1]*PRINCIPAL))
        if market != 'etf':
            continue
        for monthly in (False, True):
            for rate in (0., .02, .04):
                nav, value, irr, count = account(bars, fills, monthly, rate)
                if not monthly and not rate:
                    assert (nav - base).abs().max() < 1e-9
                case = ('monthly' if monthly else 'lump') + f'_{rate:.0%}'
                results.append(dict(market=market, strategy=name, case=case, **metrics(nav),
                                    final_krw=value*PRINCIPAL, XIRR=irr, deposits=count))
        # Omit exactly one scheduled execution. Use the newest available target next session.
        days = list(bars)
        indexed = {i: fills[day] for i, day in enumerate(days) if day in fills}
        for i, target in indexed.items():
            shifted = indexed.copy()
            del shifted[i]
            if i + 1 < len(days):
                shifted.setdefault(i + 1, target)
            nav = simulate(days, bars, shifted, COST, 0)
            missed.append(dict(strategy=name, missed=days[i], target=target, **metrics(nav),
                               final_change_pct=100*(nav.iloc[-1]/base.iloc[-1]-1),
                               final_change_krw=(nav.iloc[-1]-base.iloc[-1])*PRINCIPAL))


if __name__ == '__main__':
    raw = pd.read_csv(CACHE, header=[0,1], index_col=0)
    index = pd.read_csv(ROOT/'tmp/kospi_long.csv', index_col=0)
    results, missed = [], []
    evaluate('etf', raw.Close['^KS11'].dropna(), raw.xs('226490.KS',axis=1,level=1).dropna(), results, missed)
    evaluate('index', index.Close, index.loc['1997':], results, missed)
    report = pd.DataFrame(results)
    report.to_csv(ROOT/'results/kospi_execution.csv', index=False)
    errors = pd.DataFrame(missed)
    errors.to_csv(ROOT/'results/kospi_missed.csv', index=False)
    print(report[report.case.isin(['open','close','delay','combined'])].pivot(
        index=['market','strategy'],columns='case',values=['CAGR','MDD']).round(2).to_string())
    print(errors.loc[errors.groupby('strategy').final_change_pct.idxmin()].round(3).to_string(index=False))
