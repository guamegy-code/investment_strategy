import pandas as pd
from kospi_execution import simulate, period_nav
from kospi_cash import CACHE, ROOT

raw = pd.read_csv(CACHE, header=[0,1], index_col=0)
s = raw.Close['^KS11'].dropna()
etf = raw.xs('226490.KS',axis=1,level=1).dropna()
ema = lambda n: s.ewm(span=n,adjust=False).mean()
a,b,c = ema(20),ema(55),ema(200)
score = sum(x.astype(int) for x in [s<a,s<b,a<b,s.diff(5)<0,s.diff(20)<0,a.diff(5)<0])
bear = (score>=5)&(s<a)&(a<b)&(b<c)&(s.diff(60)<0)&(c.diff(20)<0)
flags = pd.DataFrame(dict(bear=bear, normal=(s>b)&(s.diff(60)>0),
    bounce=(s>a)&(s.diff(5)>0), weak=(s<c)&(score>=5),
    crash=(s<=s.rolling(60).max()*.9)&(s<a), above=s>a,
    breakout=s>s.shift().rolling(10).max(), rising=c.diff(20)>=0)).loc[etf.index[0]:]
print('missing',flags.index.difference(etf.index).tolist())

def signals(k):
    mode = 1
    cap = False
    previous = None
    above = bounce = 0
    orders = {}
    for i,r in enumerate(flags.itertuples()):
        above = above+1 if r.above else 0
        bounce = bounce+1 if mode == .6 and r.bounce else 0
        if k in (2,5,6):
            cap = r.crash or (cap and above<2)
        fast = k in (3,5,6)
        if r.bear:
            goal = 0
        elif fast and mode==0 and r.breakout:
            goal = .6
        elif fast and mode==.6 and bounce>=2:
            goal = 1
        elif r.normal:
            goal = 1
        elif mode==0 and r.bounce:
            goal = .6
        elif mode==1 and r.weak and not (k in (4,6) and r.rising):
            goal = .6
        else:
            goal = mode
        if goal==previous or (fast and not r.bear and ((mode==0 and r.breakout) or (mode==.6 and bounce>=2))):
            mode = goal
        previous = goal
        target = min(mode,.6) if cap else mode
        if not i or target!=last:
            orders[i] = target
        last = target
    return orders

def run(orders, cost, delay):
    return simulate(flags.index, prices, orders, cost, delay)

def band_orders(span, width, recovery=None):
    average = ema(span)
    target = pd.Series(float('nan'), index=flags.index)
    if recovery is None:
        recovery = s > average * (1 + width)
    target.loc[recovery.reindex(target.index)] = 1
    target.loc[(s < average * (1 - width)).reindex(target.index)] = 0
    target.iloc[0] = 1  # same initial purchase as K0
    target = target.ffill().reset_index(drop=True)
    return target[target.ne(target.shift())].to_dict()


prices = dict(zip(etf.index,zip(etf.Open,etf.Close)))
rules = [{0:1}]+[signals(k) for k in range(1,7)]
rules.append(band_orders(55, .03))
output = ROOT / 'results'
output.mkdir(exist_ok=True)
rows = []
for case,cost,delay in [('base',.00035,1),('double',.0007,1),('delay',.00035,2)]:
    nav = pd.DataFrame({f'K{k}':run(rule,cost,delay) for k,rule in enumerate(rules)})
    if case=='base':
        nav.to_csv(ROOT/'results/kospi_nav.csv')
    periods = {'full':nav,'dev':nav.loc[:'2020-12-31'],'recent':period_nav(nav,2021,2026),'ex26':nav.loc[:'2025-12-31']}
    for n in (3,5):
        for year in range(2016,2027-n):
            periods[f'{year}-{year+n-1}'] = period_nav(nav,year,year+n-1)
    for label,x in periods.items():
        years = (pd.Timestamp(x.index[-1])-pd.Timestamp(x.index[0])).days/365.2425
        ret = (x.iloc[-1]/x.iloc[0])**(1/years)-1
        dd = (x/x.cummax()-1).min()
        for key in nav:
            rows.append([case,label,key,100*ret[key],100*dd[key],ret[key]>ret.K0 and dd[key]>dd.K0])
report = pd.DataFrame(rows,columns=['case','period','strategy','CAGR','MDD','win'])
report.to_csv(ROOT/'results/kospi_comparison.csv',index=False)
print(report.query("period=='full' and case=='base'").round(2))
print(report.pivot(index='strategy',columns=['case','period'],values='win')['base'].sum(axis=1))
print(report.query("period in ['recent','ex26','full']").pivot(index='strategy',columns=['case','period'],values='win').astype(int).to_string())

# Relative wealth changes only while cash is held, including round-trip costs.
episodes = []
for k in (2, 7):
    nav = run(rules[k], .00035, 1)
    hold = run(rules[0], .00035, 1)
    relative = nav / hold
    start = None
    for i, weight in rules[k].items():
        if i+1 >= len(flags):
            continue
        date = flags.index[i+1]
        pos = relative.index.searchsorted(date)
        if weight < 1 and start is None:
            start = pos
        elif weight == 1 and start is not None:
            episodes.append([k,relative.index[start],relative.index[pos],True,
                             relative.iloc[pos]/relative.iloc[start-1]-1])
            start = None
    if start is not None:
        episodes.append([k,relative.index[start],relative.index[-1],False,
                         relative.iloc[-1]/relative.iloc[start-1]-1])
    from math import prod
    assert abs(prod(1+r[-1] for r in episodes if r[0]==k)-relative.iloc[-1]) < 1e-8
pd.DataFrame(episodes,columns=['k','sell','end','closed','relative_return']).to_csv(
    output/'kospi_episodes.csv',index=False)

# Reproduce the exploratory grid and test nearby settings.
settings = []
for span in [10,20,40,55,100,200,50,60]:
    average = ema(span)
    for width in [0,.01,.02,.03,.05,.025,.035]:
        entries = {'mean':s>average,'band':s>average*(1+width),'ema20':s>a,'roc5':s.diff(5)>0}
        for name,entry in entries.items():
            if span in (50,60) or width in (.025,.035):
                if span not in (50,55,60) or width not in (.025,.03,.035) or name!='band':
                    continue
            orders = band_orders(span,width,entry)
            v = run(orders,.00035,1)
            years = (pd.Timestamp(v.index[-1])-pd.Timestamp(v.index[0])).days/365.2425
            settings.append([span,width,name,len(orders),100*(v.iloc[-1]**(1/years)-1),
                             100*(v/v.cummax()-1).min()])
grid = pd.DataFrame(settings,columns=['span','width','entry','orders','CAGR','MDD'])
grid.to_csv(output/'kospi_grid.csv',index=False)
