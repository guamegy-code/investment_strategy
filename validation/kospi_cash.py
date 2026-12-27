"""Run the research YAML against Yahoo adjusted KRW prices using the project runtime."""
import argparse
import json
import subprocess
from pathlib import Path

import pandas as pd
import yfinance as yf

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "tmp/kospi.csv"


def load(refresh=False):
    if refresh or not CACHE.exists():
        CACHE.parent.mkdir(exist_ok=True)
        yf.set_tz_cache_location(str(ROOT / ".yf-cache"))
        frame = yf.download(["^KS11", "226490.KS"], start="2010-01-01",
                            end="2026-12-27", auto_adjust=True, progress=False)
    else:
        frame = pd.read_csv(CACHE, header=[0, 1], index_col=0, parse_dates=True)
    if not frame.index.is_unique or not frame.index.is_monotonic_increasing:
        raise ValueError("Invalid trading calendar")
    data = {}
    for alias, ticker in [("KOSPI", "^KS11"), ("KODEX", "226490.KS")]:
        rows = frame.xs(ticker, axis=1, level=1).dropna().copy()
        if len(rows) < 200 or not (rows[["Open", "High", "Low", "Close"]] > 0).all().all():
            raise ValueError(f"Invalid prices for {ticker}")
        rows["Date"] = rows.index.strftime("%Y-%m-%d")
        data[alias] = rows.to_dict("records")
    if refresh or not CACHE.exists():
        frame.to_csv(CACHE)
    return data


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--refresh", action="store_true")
    subprocess.run(["node", "validation/kospi_cash.mjs"], cwd=ROOT, check=True,
                   input=json.dumps(load(parser.parse_args().refresh), allow_nan=False).encode())
