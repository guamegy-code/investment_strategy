"""Run after kospi_cash.py. Use --refresh to download long KOSPI index history."""
import argparse
from bisect import bisect_right
from collections import Counter

import pandas as pd
import yfinance as yf

from kospi_cash import CACHE, ROOT
from kospi_execution import period_nav, simulate


def research_targets(close, start, mean, width, fixed, early):
    fast = close.ewm(span=20, adjust=False).mean()
    slow = close.ewm(span=200, adjust=False).mean()
    rising = slow.diff(20) > 0
    score = sum(condition.astype(int) for condition in [
        close > fast, close > mean, fast > mean, close.diff(5) > 0,
        close.diff(20) > 0, fast.diff(5) > 0])
    weak = sum(condition.astype(int) for condition in [
        close < fast, close < mean, fast < mean, close.diff(5) < 0,
        close.diff(20) < 0, fast.diff(5) < 0])
    structural = ((weak >= 5) & (close < fast) & (fast < mean) & (mean < slow)
                  & (close.diff(60) < 0) & (slow.diff(20) < 0))
    # QQQ 33 uses BIL as the hurdle. Here KRW cash earns zero.
    turn = (close.diff(20) > 0) & (close.diff(252) < 0)
    confirmed = (score >= 4) & ((score >= 4).rolling(3).sum().eq(3)
                                | turn.rolling(2).sum().eq(2))
    week = pd.Series(pd.to_datetime(close.index).to_period('W'), index=close.index)
    first = week.ne(week.shift())
    bounce = (close > fast) & (close.diff(5) > 0) & ~structural
    data = pd.DataFrame(dict(price=close, avg=mean, rising=rising, width=width,
                             shock=close.pct_change(5) <= -.07,
                             confirmed=confirmed, first=first, bounce=bounce,
                             bear=structural, deep=structural.rolling(10).sum().eq(10),
                             high=close.rolling(120).max(), momentum=close.diff(60)>0)).loc[start:]
    staged = (fixed + early) / 2
    result = {'K14': staged}
    for name in ['K12','K13','K15','K16','K17','K18','K19','K20','K21','K23','K25','K26']:
        weights = [1.]
        sold = peak = None
        guarded = False
        for i, row in enumerate(data.itertuples()):
            if i == 0:
                continue
            ratio = row.price / row.avg - 1
            if ratio < -.03 and sold is None:
                sold, peak = row.price, row.high
            if sold is None or ratio > .03:
                sold = peak = None
                guarded = False
                weights.append(1.)
                continue
            weight = weights[-1]
            if ratio < -.03:
                weight = 0.
            if name == 'K12' and ratio > .015 and row.rising:
                weight = 1.
            elif name == 'K13' and ratio > .015 and row.price <= peak * .90:
                weight = 1.
            elif name == 'K15' and ratio > .015 and row.price <= sold:
                weight = 1.
            elif name in ('K16','K20','K21'):
                weight = staged.iloc[i]
                if not row.bounce or weight != .5:
                    guarded = False
                elif row.first:
                    guarded = True
                if guarded:
                    weight = .75
            elif name == 'K17' and ratio > 0 and row.confirmed and row.momentum:
                weight = 1.
            elif name == 'K18':
                weight = early.iloc[i] if row.deep else max(early.iloc[i], .2)
            elif name == 'K19' and ratio > row.width:
                weight = 1.
            elif name in ('K23','K25','K26'):
                discount = 1 - row.price / peak
                if name != 'K26' and ratio > .015 and discount >= .10:
                    weight = 1.
                elif name == 'K23' and ratio > 0 and row.confirmed and row.momentum:
                    weight = max(weight, .8)
                elif name in ('K25','K26') and row.bounce and row.confirmed and ratio >= -.03:
                    portion = sum(discount >= level for level in (.10,.20,.325)) / 3
                    weight = max(weight, portion)
            if name in ('K20','K21') and row.confirmed and row.momentum and ratio > 0:
                weight = max(weight, .8)
            if name == 'K21' and not row.deep:
                weight = max(weight, .2)
            if weight == 1.:
                sold = peak = None
            weights.append(weight)
        result[name] = pd.Series(weights, index=data.index)
    result['K22'] = (fixed + result['K13']) / 2
    for number in range(27, 42):
        result[f'K{number}'] = adaptive_reentry(data, number)
    result['K43'] = result['K38'].where(data.rising, result['K27'])
    # Shift allocation only when volatility moves between three ranges.
    share = pd.Series(.5, index=data.index)
    share[data.width <= .02] = .25
    share[data.width >= .04] = .75
    result['K44'] = share * result['K38'] + (1 - share) * result['K27']
    for number in (45, 46, 47):
        result[f'K{number}'] = adaptive_reentry(data, number)
    return result


def adaptive_reentry(data, number):
    weights = [1.]
    peak = None
    blocked_until = -1
    last_buy = -100
    stage = 0
    had_shock = False
    below = above = days_out = 0
    for i, row in enumerate(data.itertuples()):
        if i == 0:
            continue
        gap = row.price / row.avg - 1
        lower = row.width if number in (27,41) else .03
        if number in (32, 33, 36):
            lower = min(.03, row.width)
        weight = weights[-1]
        below = below + 1 if gap < -lower else 0
        above = above + 1 if gap > 0 else 0
        days_out = days_out + 1 if weight < 1 else 0
        if gap < -lower:
            if number == 45 and weight == 1 and row.rising and below == 1 and not row.shock:
                weights.append(weight)
                continue
            if peak is None:
                peak = row.high
            if number == 28:
                stage = max(stage, sum(1 - row.price / peak >= t for t in (.10,.20,.325)))
            if number == 29 and weight > 0 and i - last_buy <= 20:
                blocked_until = i + 20
            weight = 0.
        elif peak is not None:
            discount = 1 - row.price / peak
            early = number in (28, 29) or (number in (31,33,35) and row.width <= .03)
            allow_entry = number != 37 or data.iloc[i-1].price > data.iloc[i-1].avg
            if number == 46 and had_shock:
                allow_entry = above >= 2
            upper = max(.03, row.width) if number in (39,40) else .03
            if (gap > upper and allow_entry) or (early and gap > .015 and discount >= .10 and i > blocked_until):
                weight = 1.
            else:
                level = sum(discount >= threshold for threshold in (.10, .20, .325))
                if number == 28:
                    while stage and discount < (.085, .175, .275)[stage-1]:
                        stage -= 1
                    stage = max(stage, level)
                    level = stage
                if row.bounce and row.confirmed and i > blocked_until:
                    if number == 47 and days_out >= 60 and gap > 0:
                        level = max(level, 2 if days_out >= 120 else 1)
                    if number in (38,40,41,45,46,47) and row.width >= .06:
                        level = 0
                    if number == 45 and not row.rising:
                        level = 0
                    if number == 46 and had_shock and above < 2:
                        level = 0
                    if number in (33,34,35,36) and row.width > .03 and gap <= 0:
                        level = 0
                    if number == 30:
                        if row.rising and had_shock and level:
                            level = min(3, level + 1)
                        elif not row.rising:
                            level = min(1, level)
                    weight = max(weight, level / 3)
        if weight == 1:
            peak = None
            stage = 0
            had_shock = False
        else:
            had_shock = row.shock or had_shock
            if weight > weights[-1]:
                last_buy = i
        weights.append(weight)
    return pd.Series(weights, index=data.index)


def participation_targets(close, mean, base):
    slow = close.ewm(span=200, adjust=False).mean()
    rising = slow.diff(20) > 0
    strong = rising & (slow.pct_change(20) > .01) & (mean > slow)
    five = close.pct_change(5)
    decline = -five.rolling(20, min_periods=1).min()
    shock = (five <= -.07).rolling(20).max().eq(1)
    data = pd.DataFrame(dict(price=close, avg=mean, rising=rising, strong=strong,
                             decline=decline, rebound=close/close.rolling(20).min()-1,
                             five=five, shock=shock, base=base)).loc[base.index]
    previous = 1.
    sold = None
    missed = False
    recovered = False
    streak = 0
    verified = False
    failures = 0
    entry = None
    rows = []
    for row in data.itertuples():
        if row.base == 1:
            if sold is not None:
                missed = row.price > sold
            sold = None
            recovered = False
        elif previous == 1:
            sold = row.price
        if sold is not None:
            if row.price < sold * .97 or row.base < previous:
                recovered = False
            elif row.price > sold and row.price > row.avg:
                recovered = True
        # Each overlay uses the original K43 history, including virtual exits.
        reclaim = 1. if recovered else row.base
        floor = max(row.base, .3) if row.rising else row.base
        boost = row.base
        if row.shock and row.price > row.avg and row.five > .03:
            boost = max(boost, 1. if row.five > .05 else .5)
        cushion = sold is not None and missed and row.price >= .95 * sold
        memory = max(row.base, .5) if cushion else row.base
        trend = max(row.base, .5) if row.strong else row.base
        # Compare partial, rising-trend and confirmed reclaim entries on K50.
        partial = max(boost, .5) if recovered else boost
        bullish = reclaim if recovered and row.rising else boost
        confirmed = reclaim if recovered and row.five > 0 and row.price > row.avg else boost

        # K56 scales the accelerated target, leaving K43's exposure intact.
        scaled = row.base
        if boost > row.base:
            scaled = max(row.base, boost * min(1., row.decline / .14))

        # K57 requires two consecutive closes above both levels before entry.
        if not recovered:
            verified = False
        above = recovered and row.price > sold and row.price > row.avg
        streak = streak + 1 if above else 0
        verified = verified or streak >= 2
        patient = max(boost, .5) if verified else boost

        # K58 scores completed K53 overlay episodes using index closes only.
        if row.base == 1:
            failures = 0
            entry = None
        elif partial > row.base:
            if entry is None:
                entry = row.price
        elif entry is not None:
            failures = min(2, failures + 1) if row.price < entry else 0
            entry = None
        restrained = row.base + (partial - row.base) * .5 ** failures

        from_low = row.base
        if row.shock and row.price > row.avg and row.rebound > .05:
            from_low = max(row.base, 1. if row.rebound > .10 else .5)
        regime = partial if row.rising else boost
        rows.append((reclaim, floor, boost, memory, trend, partial, bullish, confirmed,
                     scaled, patient, restrained, from_low, regime))
        previous = row.base
    return pd.DataFrame(rows, index=base.index, columns=[f'K{i}' for i in range(48, 61)])


def defense_targets(close, mean, base, accelerated, *, vol_days=20, surge_threshold=.25,
                    first_drop=.10, reduced=None):
    fast = close.ewm(span=20, adjust=False).mean()
    slow = close.ewm(span=200, adjust=False).mean()
    returns = close.pct_change()
    vol = returns.rolling(vol_days).std()
    peak = close.rolling(60).max()
    decline = 1 - close / peak
    surge = close.pct_change(60) >= surge_threshold
    armed = surge.rolling(20).max().eq(1)

    def cap(start, stop, level):
        limit = pd.Series(float('nan'), index=close.index)
        limit[start] = level
        limit[stop] = 1.
        return limit.ffill().fillna(1.)

    def apply(limit):
        return base.clip(upper=limit.reindex(base.index))

    trailing = cap(armed & (decline >= .05), (decline <= .01) | ~armed, .5)
    volatility = cap(vol >= .02, vol < .015, .75)
    high_vol = cap(vol >= .03, vol < .02, .5)
    heat = (close > fast * 1.05) & (close > mean * 1.10) & (close > slow * 1.20)
    cooling = cap(heat, close < mean * 1.03, .7)
    fading = (close.pct_change(5) < 0) & (close < fast) & armed
    breakdown = cap(fading, (close > fast * 1.03) | ~armed, .3)

    # K65 locks the high during an overheated rally and buys back in two steps.
    limit = 1.
    anchor = None
    staged = []
    for date, price in close.items():
        if anchor is None and heat.at[date]:
            anchor = price
            limit = .6
        if anchor is not None:
            anchor = max(price, anchor)
            if price <= anchor * .9:
                limit = 1.
                anchor = None
            elif price <= anchor * .95:
                limit = .8
        staged.append(limit)
    defensive = pd.DataFrame({
        'K61': apply(trailing), 'K62': apply(volatility.clip(upper=high_vol)),
        'K63': apply(cooling), 'K64': apply(breakdown),
        'K65': apply(pd.Series(staged, index=close.index))
    })
    defensive['K66'] = apply(high_vol)
    defensive['K67'] = apply(volatility.clip(upper=high_vol).clip(lower=.6))
    defensive['K68'] = apply(high_vol.clip(lower=.6))
    defensive['K69'] = apply(high_vol.clip(lower=.65))
    defensive['K70'] = apply(cap(vol >= .025, vol < .02, .5))
    defensive['K71'] = apply(cap(vol >= .025, vol < .02, .6))
    defensive['K72'] = apply(cap(vol >= .02, vol < .018, .75).clip(upper=high_vol))
    defensive['K73'] = apply(cap((vol >= .02) & armed, vol < .015, .75).clip(upper=high_vol))
    # Interpolation after inspecting K70/K71. Keep these exploratory settings explicit.
    for number, exposure in [(74, .55), (75, .575), (76, .58)]:
        defensive[f'K{number}'] = apply(cap(vol >= .025, vol < .02, exposure))
    normal_limit = cap(vol >= .025, vol < .02, .6).clip(upper=high_vol)
    defensive['K77'] = apply(normal_limit)
    defensive['K78'] = apply(normal_limit.where(close > slow, 1.))
    defensive['K79'] = apply(normal_limit.where(armed, 1.))

    # Release after a deep drop, then rearm only near the rolling high.
    near_high = cap(decline >= .15, decline <= .05, 0.).eq(1)
    defensive['K80'] = apply(normal_limit.where(near_high, 1.))
    spike = vol >= 1.25 * vol.shift(5)
    active = cap((vol >= .025) & spike, vol < .02, 0.).eq(0)
    defensive['K81'] = apply(normal_limit.where(active, 1.))
    defensive['K82'] = defensive.K77.where(near_high.reindex(base.index), accelerated)

    # Release thirds of the reserved allocation only on a bounce.
    levels = sum((decline >= drop).astype(int) for drop in (first_drop, .20, .325))
    bounce = (close > fast) & (close.diff(5) > 0)
    cycle = normal_limit.eq(1.).cumsum()
    released = levels.where(bounce & (normal_limit < 1.), 0).groupby(cycle).cummax()
    staged_limit = normal_limit + (1 - normal_limit) * released / 3
    defensive['K83'] = apply(staged_limit)
    defensive['K84'] = apply(staged_limit.where(armed, 1.))
    defensive['K85'] = accelerated.clip(upper=staged_limit.reindex(base.index))
    defensive['K86'] = defensive.K83.where(armed.reindex(base.index), accelerated)
    reference = defensive.K84
    early = cap(armed & (vol >= .02) & spike, (vol < .018) | ~armed, .75)
    slowing = (close.pct_change(5) < close.pct_change(5).shift(5)) & (close < fast)
    deceleration = cap(armed & slowing, (close >= peak) | ~armed, .4)
    # A failed breakout is a visit within 2% of the prior high followed by a down day.
    prior = peak.shift(1)
    failed = close.between(.98 * prior, prior) & (returns < 0)
    repeated = failed.rolling(10).sum() >= 2
    resistance = cap(armed & repeated, (close >= peak) | ~armed, .4)
    drop = close.pct_change(5)
    speed = cap(armed & (drop <= -.05), (close > fast) | ~armed, .4)
    severe = cap(armed & (drop <= -.10), (close > fast) | ~armed, .2)
    speed = speed.clip(upper=severe)
    for number, limit in enumerate((early, deceleration, resistance, speed), start=87):
        defensive[f'K{number}'] = reference.clip(upper=limit.reindex(base.index))

    # Defer an immediate reversal for one session unless a fresh shock occurs.
    entry = (reference.shift() == 0) & (reference > 0)
    reversal = entry.shift(fill_value=False) & (reference == 0) & (drop.reindex(base.index) > -.07)
    defensive['K91'] = reference.where(~reversal, reference.shift())
    # Confirm a new position from cash before committing capital in high volatility.
    wait = entry & (vol.reindex(base.index) >= .025)
    defensive['K92'] = defensive.K90.mask(wait, 0.)
    defensive['K93'] = reference.mask(wait, 0.)
    # Test limited protection against breaks after a quiet market.
    quiet_break = (vol < .015) & (decline >= .05) & (drop <= -.03)
    reset = (decline < .02) | (close > mean * 1.015) | (vol >= .02)
    for number, trigger in [(94, quiet_break), (95, quiet_break & (close < slow * 1.1))]:
        trim = cap(trigger, reset, .8)
        defensive[f'K{number}'] = defensive.K93.clip(upper=trim.reindex(base.index))
    defensive['K96'] = quiet_spike_target(close, reference)
    defensive['K97_no_wait'] = quiet_spike_target(close, reference, wait_threshold=float('inf'))
    defensive['K97_no_trim'] = defensive.K93
    defensive['K97_no_surge_filter'] = quiet_spike_target(close, defensive.K83)
    defensive['K97_no_release'] = quiet_spike_target(close, defensive.K79)
    defensive['K97_no_cap'] = quiet_spike_target(close, base)
    defensive['K98'] = defensive.K96.where(slow.diff(20).gt(0).reindex(base.index), reference)

    # Today's volatility ranked against the previous 252 observations only.
    history = vol.shift(1).rolling(252)
    mild = cap(vol >= history.quantile(.90), vol < history.quantile(.75), .6)
    extreme = cap(vol >= history.quantile(.95), vol < history.quantile(.75), .5)
    relative = mild.clip(upper=extreme).where(history.count().eq(252), normal_limit)
    group = relative.eq(1.).cumsum()
    recovery = levels.where(bounce & (relative < 1.), 0).groupby(group).cummax()
    adjusted = relative + (1 - relative) * recovery / 3
    defensive['K99'] = quiet_spike_target(close, apply(adjusted.where(armed, 1.)))
    for label, core in (reduced or {}).items():
        capped = core.clip(upper=staged_limit.where(armed, 1.).reindex(base.index))
        defensive['K97_' + label] = quiet_spike_target(close, capped)

    # Collapse the two-step cap to one threshold. Reuse K96's entry threshold.
    for line in (.025, .03):
        active = cap(vol >= line, vol < .02, 0.).eq(0)
        restored = levels.where(bounce & active, 0).groupby((~active).cumsum()).cummax()
        for ceiling in (.5, .6):
            upper = ceiling + (1 - ceiling) * restored / 3
            name = f'K100_{int(line*1000)}_{int(ceiling*100)}'
            if line == .025 and ceiling == .5:
                name = 'K100'
            defensive[name] = quiet_spike_target(close, apply(upper.where(active & armed, 1.)))
    # K101 confirms reentry in both regimes and trims only in an uptrend.
    rising = slow.diff(20).gt(0).reindex(base.index)
    defensive['K101'] = defensive.K96.where(rising, defensive.K93)
    defensive['K102'] = (defensive.K96 + defensive.K98) / 2
    return defensive


def quiet_spike_target(close, reference, wait_threshold=.025, growth=1.25, drawdown=.04):
    vol = close.pct_change().rolling(20).std()
    decline = 1 - close / close.rolling(60).max()
    trigger = (vol < .015) & (vol >= growth * vol.shift(5)) & (decline >= drawdown)
    reset = (decline < .02) | (close > close.ewm(span=55, adjust=False).mean() * 1.015) | (vol >= .02)
    limit = pd.Series(float('nan'), index=close.index)
    limit[trigger] = .8
    limit[reset] = 1.
    entry = (reference.shift() == 0) & (reference > 0)
    wait = entry & (vol.reindex(reference.index) >= wait_threshold)
    return reference.mask(wait, 0.).clip(upper=limit.ffill().fillna(1.).reindex(reference.index))


def targets(close, start):
    mean = close.ewm(span=55, adjust=False).mean()
    width = (2.5 * close.pct_change().rolling(20).std()).clip(.015, .06)

    def band(lower, upper):
        values = pd.Series(float('nan'), index=close.index)
        values[close < mean * (1 - lower)] = 0
        values[close > mean * (1 + upper)] = 1
        values = values.loc[start:].copy()
        values.iloc[0] = 1
        return values.ffill()

    fixed = band(.03, .03)
    early = band(.03, .015)
    signals = pd.DataFrame({
        'K0': 1., 'K7': fixed, 'K8': early,
        'K9': (fixed + band(.015, .015)) / 2,
        'K10': band(width, width),
        **research_targets(close, start, mean, width, fixed, early)
    })
    signals['K24'] = .75 * signals.K13 + .25 * signals.K10
    signals['K42'] = (signals.K27 + signals.K38) / 2
    signals = signals.join(participation_targets(close, mean, signals.K43))
    rising = close.ewm(span=200, adjust=False).mean().diff(20).gt(0).reindex(signals.index)
    reduced = {
        'no_rebound': signals.K43,
        'no_switch': signals.K38,
        'no_dip': fixed.where(rising, band(width, .03)),
        'no_vol_exit': signals.K38.where(rising, signals.K26),
        'no_dip_block': signals.K26.where(rising, signals.K27),
    }
    shock = close.pct_change(5).le(-.07).rolling(20).max().eq(1)
    rebound = close / close.rolling(20).min() - 1
    eligible = shock & (close > mean)
    floor = pd.Series(0., index=close.index)
    floor[eligible & (rebound > .05)] = .5
    floor[eligible & (rebound > .10)] = 1.
    for label, core in reduced.items():
        if label != 'no_rebound':
            reduced[label] = core.clip(lower=floor.reindex(core.index))
    return signals.join(defense_targets(close, mean, signals.K59, signals.K50, reduced=reduced))


def samples(nav, windows):
    for label, (first, last) in windows.items():
        sample = period_nav(nav, first, last)
        days = (pd.Timestamp(sample.index[-1]) - pd.Timestamp(sample.index[0])).days
        yield label, sample, days
    # Omit returns and elapsed days together, preserving every historical decision.
    dates = pd.to_datetime(nav.index)
    elapsed = dates.to_series().diff().dt.days.fillna(0)
    returns = nav.pct_change().fillna(0)
    for year in dates.year.unique():
        keep = dates.year != year
        retained = returns.copy()
        retained.loc[~keep] = 0
        linked = (1 + retained).cumprod()
        yield f'omit-{year}', linked, elapsed[keep].sum()
        yield f'year-{year}', period_nav(nav, year, year), elapsed[~keep].sum()


def rebound_sensitivity(market, close, signals, prices):
    shock = close.pct_change(5).le(-.07).rolling(20).max().eq(1)
    eligible = shock & (close > close.ewm(span=55, adjust=False).mean())
    for window in (15, 20, 25):
        rebound = close / close.rolling(window).min() - 1
        for trigger in (.04, .05, .06):
            floor = pd.Series(0., index=close.index)
            floor[eligible & (rebound > trigger)] = .5
            floor[eligible & (rebound > 2 * trigger)] = 1.
            target = signals.K43.clip(lower=floor.reindex(signals.index))
            if window == 20 and trigger == .05:
                pd.testing.assert_series_equal(target, signals.K59, check_names=False)
            weights = target.reset_index(drop=True)
            orders = weights[weights.ne(weights.shift())].to_dict()
            for delay in (1, 2):
                nav = simulate(signals.index, prices, orders, .00035, delay)
                years = (pd.Timestamp(nav.index[-1]) - pd.Timestamp(nav.index[0])).days / 365.2425
                yield dict(market=market, window=window, trigger=trigger, delay=delay,
                           CAGR=100*(nav.iloc[-1]**(1/years)-1), MDD=100*(nav/nav.cummax()-1).min())


def compare(market, close, asset, windows, sensitivity, rebounds):
    signals = targets(close, asset.index[0])
    prices = dict(zip(asset.index, zip(asset.Open, asset.Close)))
    rebounds.extend(rebound_sensitivity(market, close, signals, prices))
    for span in (180, 200, 220):
        trend = close.ewm(span=span, adjust=False).mean()
        for lookback in (15, 20, 25):
            rising = trend.diff(lookback).gt(0).reindex(signals.index)
            target = signals.K38.where(rising, signals.K27)
            if span == 200 and lookback == 20:
                pd.testing.assert_series_equal(target, signals.K43, check_names=False)
            weights = target.reset_index(drop=True)
            changes = weights[weights.ne(weights.shift())].to_dict()
            values = simulate(signals.index, prices, changes, .00035, 1)
            years = (pd.Timestamp(values.index[-1]) - pd.Timestamp(values.index[0])).days / 365.2425
            sensitivity.append(dict(market=market, ema=span, lookback=lookback,
                                    CAGR=100*(values.iloc[-1]**(1/years)-1),
                                    MDD=100*(values/values.cummax()-1).min()))
    assert asset.index.isin(signals.index).all()
    orders = {}
    for name, weights in signals.items():
        weights = weights.reset_index(drop=True)
        orders[name] = weights[weights.ne(weights.shift())].to_dict()
    for case, cost, delay in [('base', .00035, 1), ('double', .0007, 1),
                              ('delay', .00035, 2), ('combined', .0007, 2)]:
        trades = {name: [] for name in orders}
        nav = pd.DataFrame({
            name: simulate(signals.index, prices, changes, cost, delay, trades[name])
            for name, changes in orders.items()
        })
        if case == 'base':
            nav.join(signals.add_suffix('_signal')).to_csv(ROOT / f'results/kospi_{market}_daily.csv')
        omitted = {name: Counter('omit-' + date[:4] for date in dates)
                   for name, dates in trades.items()}
        for label, sample, days in samples(nav, windows):
            total = sample.iloc[-1] / sample.iloc[0] - 1
            cagr = (1 + total) ** (365.2425 / days) - 1
            mdd = (sample / sample.cummax() - 1).min()
            for name in nav:
                dates = trades[name]
                count = (bisect_right(dates, sample.index[-1]) - bisect_right(dates, sample.index[0])
                         - omitted[name][label])
                yield dict(market=market, case=case, period=label, strategy=name,
                           trades=count,
                           start=sample.index[0], end=sample.index[-1],
                           total=100*total[name], CAGR=100*cagr[name], MDD=100*mdd[name],
                           win=cagr[name] > cagr.K0 and mdd[name] > mdd.K0)


def robustness(report):
    rows = []
    for (market, case), group in report.groupby(['market', 'case']):
        annual = group[group.period.str.startswith('year-')].pivot(
            index='period', columns='strategy', values='total')
        up = annual.K0 > 0
        for name, g in group.groupby('strategy'):
            omit = g[g.period.str.startswith('omit-')]
            excess = annual[name] - annual.K0
            row = dict(market=market, case=case, strategy=name,
                       omit_wins=omit.win.sum(), n=len(omit),
                       worst=omit.loc[omit.CAGR_delta_pp.idxmin(), 'period'],
                       min_excess=omit.CAGR_delta_pp.min(), min_mdd_gain=omit.MDD_delta_pp.min(),
                       up=excess[up].mean(), down=excess[~up].mean())
            for length in (3, 5):
                rolling = g[g.period.str.startswith(f'{length}y-')]
                row[f'roll{length}'] = rolling.win.sum()
                row[f'windows{length}'] = len(rolling)
            rows.append(row)
    return pd.DataFrame(rows)


def main(refresh):
    path = ROOT / 'tmp/kospi_long.csv'
    if refresh or not path.exists():
        yf.set_tz_cache_location(str(ROOT / '.yf-cache'))
        data = yf.Ticker('^KS11').history(start='1980-01-01', end='2026-12-27', auto_adjust=False)
        if data.empty or data.index[0].year > 1997:
            raise ValueError('Missing crisis history')
        data.index = data.index.strftime('%Y-%m-%d')
        data[['Open','Close']].to_csv(path)
    index = pd.read_csv(path, index_col=0)
    assert index.index.is_unique and index.index.is_monotonic_increasing and (index > 0).all().all()
    raw = pd.read_csv(CACHE, header=[0,1], index_col=0)
    etf = raw.xs('226490.KS', axis=1, level=1).dropna()
    close = raw.Close['^KS11'].dropna()
    (ROOT / 'results').mkdir(exist_ok=True)
    windows = {'full':(2015,2026), 'ex26':(2015,2025), 'dev':(2015,2020), 'recent':(2021,2026)}
    for size in (3,5):
        for year in range(2016, 2027-size):
            windows[f'{size}y-{year}'] = (year, year+size-1)
    sensitivity = []
    rebounds = []
    rows = list(compare('etf', close, etf, windows, sensitivity, rebounds))
    stress = {'long':(1997,2026), 'preETF':(1997,2014), 'Asia':(1997,1998),
              'GFC':(2008,2009), 'covid':(2020,2020)}
    for size in (3, 5):
        for year in range(1998, 2027-size):
            stress[f'{size}y-{year}'] = (year, year+size-1)
    rows.extend(compare('index', index.Close, index.loc['1997':], stress, sensitivity, rebounds))
    pd.DataFrame(rebounds).to_csv(ROOT/'results/kospi_k59_sensitivity.csv', index=False)
    pd.DataFrame(sensitivity).to_csv(ROOT/'results/kospi_k43_sensitivity.csv', index=False)
    report = pd.DataFrame(rows)
    for metric in ['CAGR','MDD']:
        benchmark = report[report.strategy == 'K0'].set_index(['market','case','period'])[metric]
        report = report.join(benchmark.rename('benchmark'), on=['market','case','period'])
        report[metric+'_delta_pp'] = report[metric] - report.pop('benchmark')
    report.to_csv(ROOT/'results/kospi_extended.csv', index=False)
    variants = report[report.strategy.str.startswith('K97_')].copy()
    original = report[report.strategy == 'K96'].set_index(['market','case','period'])
    for metric in ('CAGR', 'MDD'):
        variants = variants.join(original[metric].rename('original'), on=['market','case','period'])
        variants[metric+'_lost_pp'] = variants.pop('original') - variants[metric]
    variants.to_csv(ROOT/'results/kospi_k97_ablation.csv', index=False)
    robustness(report).to_csv(ROOT/'results/kospi_robustness.csv', index=False)
    base = report[report.case=='base']
    print(base[base.period.isin(['full','long','preETF','ex26'])].pivot(
        index='strategy', columns='period', values=['CAGR','MDD']).round(2).to_string())
    print(report.query("period in ['full','ex26','preETF']").pivot(
        index='strategy',columns=['period','case'],values='win').astype(int).to_string())


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--refresh', action='store_true')
    main(parser.parse_args().refresh)
