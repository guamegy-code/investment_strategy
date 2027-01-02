"""Prepare offline crisis panels. Only the score warm-up uses pre-inception Nasdaq prices."""
import pandas as pd
import numpy as np
import json,sys
from pathlib import Path

def fetch():
    import requests
    for symbol,start,end,field,key in [('SPY',725846400,921196800,'adjclose','Close'),('QQQ',915148800,1356998400,'quote','RawClose')]:
        r=requests.get('https://query1.finance.yahoo.com/v8/finance/chart/'+symbol,params={'period1':start,'period2':end,'interval':'1d'},headers={'User-Agent':'Mozilla/5.0'},timeout=30)
        r.raise_for_status()
        x=r.json()['chart']['result'][0]
        v=x['indicators'][field][0]['adjclose' if field=='adjclose' else 'close']
        pd.DataFrame({'Date':pd.to_datetime(x['timestamp'],unit='s').date,key:v}).to_csv('tmp/qr45'+symbol.lower()+'.csv',index=False)

if '--fetch' in sys.argv:
    fetch()
def read(p):
    return pd.read_csv(p+'.csv',index_col=0,parse_dates=True).sort_index().loc[:'2011-12-30']
def prices(p):
    return read(p)[['Open','High','Low','Close','Volume']]
q=prices('data/research/extended/QQQ')
q['RawClose']=read('tmp/qr45qqq').RawClose
q['Dividends']=read('data/research/pension_proxy/QQQ_raw').Dividends
s=prices('data/SPY')
b=prices('data/research/extended/BIL')
x=prices('tmp/XLF')
credit=read('tmp/BAA10Y').iloc[:,0].dropna()
cape=read('data/shiller_cape').PE10.shift(1)
q['CAPE']=cape.reindex(q.index,method='ffill')
idx=q.index
assert not q.isna().any().any()
for f in [s,b,x]:
    assert idx.isin(f.index).all()
start=idx[0]
ndx=read('tmp/daily,_close').iloc[:,0].dropna()
spy=read('tmp/qr45spy').Close.dropna()
ts=ndx.index.intersection(spy.index)
ts=ts[ts<=start]
assert ts[-1]==start
rate=read('tmp/daily').iloc[:,0].dropna().reindex(ts,method='ffill').shift()
cash=(1+rate/(36000-91*rate)*ts.to_series().diff().dt.days).fillna(1).cumprod()
def extend(f,prior):
    z=prior.reindex(ts)*f.Close.loc[start]/prior.loc[start]
    return pd.concat([pd.DataFrame({'Close':z.iloc[:-1]}),f])
def rows(f):
    return json.loads(f.rename_axis('Date').reset_index().to_json(orient='records',date_format='iso',double_precision=14))
panel={k:rows(v) for k,v in {'QQQ':extend(q,ndx),'SPY':extend(s.loc[idx],spy),'BIL':extend(b.loc[idx],cash),'XLF':x.loc[idx],'BAA10Y':credit.reindex(idx,method='ffill').to_frame('Close')}.items()}
for k,v in panel.items():
    for row in v:
        row['Date']=row['Date'][:10]
        assert row['Close']>0
    print(k,len(v),v[0]['Date'],v[-1]['Date'])
Path('tmp/qr45panel.json').write_text(json.dumps(panel,separators=(',',':')))
