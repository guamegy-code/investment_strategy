"""Cache unadjusted OHLC and distributions without overwriting the original K04 inputs."""
from pathlib import Path
import yfinance as yf

if __name__ == '__main__':
    yf.set_tz_cache_location('.yf-cache')
    frame = yf.download('226490.KS',start='2024-08-01',end='2026-12-25',
                        actions=True,auto_adjust=False,progress=False)
    if len(frame)<577 or str(frame.index[-1].date())!='2026-12-24':
        raise ValueError('Incomplete history')
    frame.to_csv(Path('tmp/k04_raw_stock.csv'))
