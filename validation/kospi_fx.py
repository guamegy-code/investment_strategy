"""Run after kospi_k01.py and kospi_reserves.py. Pass --refresh to update web quotes."""
from pathlib import Path
import subprocess
import sys
import json
import pandas as pd
import numpy as np

root = Path(__file__).resolve().parents[1]
tmp = root / 'tmp'
out = root / 'results'
out.mkdir(exist_ok=True)
source = pd.read_csv(tmp / 'k01_full.csv', header=[0, 1], index_col=0)
source.xs('KRW=X', axis=1, level=1)[['Open', 'Close']].dropna().reset_index().to_json(
    tmp / 'k01-fx-local.json', orient='records', double_precision=15)
subprocess.run(['node', 'validation/kospi_fx.mjs', *sys.argv[1:]], cwd=root, check=True)
d = pd.read_csv(tmp / 'k01-fx.csv', index_col=0, parse_dates=True).loc[:'2026-12-24']
assert len(d) == 4819 and d.index.is_monotonic_increasing and not d.isna().any().any()
names = dict(kospi='코스피', bil='K01 운영', aligned='BIL 현지 날짜', usd='BIL 환율 고정', cash='원화 무이자', krw='원화 단기금리')
cols = list(names)
monthly = d.resample('ME').last().pct_change().iloc[1:-1] * 100
assert len(monthly) == 234
def opposite(r, threshold=1):
    return r[cols].mul(np.sign(r.kospi), axis=0).lt(-threshold).mul(r.kospi.abs().gt(threshold), axis=0)

flags = opposite(monthly)
print('opposite months', flags.sum().to_dict())
print('no longer opposite at 1%', (flags.bil & ~flags.usd).sum())
print('opposite rolling 20d', opposite(d.pct_change(20)*100).sum().to_dict())
monthly.index = monthly.index.strftime('%Y-%m')
table = monthly[cols+['fx','bill']].rename(columns={**names,'fx':'적용 환율','bill':'BIL 달러 수익률'})
table['운영 역방향 1% 초과'] = flags.bil.to_numpy()
table['환율 고정 역방향 1% 초과'] = flags.usd.to_numpy()
table.to_csv(out/'kospi_fx_monthly.csv',encoding='utf-8-sig',float_format='%.5f',index_label='월')
summary=[]
for start in ['2007-05-31','2012-01-03','2024-08-06']:
    h=d.loc[start:,cols]
    years=(h.index[-1]-h.index[0]).days/365.25
    for k in cols:
        summary.append([start,names[k],100*((h[k].iloc[-1]/h[k].iloc[0])**(1/years)-1),
                        100*(h[k]/h[k].cummax()-1).min()])
pd.DataFrame(summary,columns=['시작일','비교 대상','CAGR (%)','MDD (%)']).to_csv(
    out/'kospi_fx_summary.csv',index=False,encoding='utf-8-sig',float_format='%.3f')
plotly=next((root/'dist/web/assets').glob('plotly.*.js')).read_text(encoding='utf8')
values={'date':d.index.strftime('%Y-%m-%d').tolist(),**{k:d[k].round(8).tolist() for k in cols+['stock','fx','bill']}}
template=(root/'validation/kospi_fx.html').read_text(encoding='utf8')
(out/'kospi_fx.html').write_text(template.replace('__DATA__',json.dumps(values)).replace(
    '__NAMES__',json.dumps(names,ensure_ascii=False)).replace('__PLOTLY__',plotly),encoding='utf8')
