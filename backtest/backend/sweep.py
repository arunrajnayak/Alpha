"""
Parameter sweep for momentum backtest.
Runs multiple backtests varying one dimension at a time from baseline,
then key interaction combos.
"""

import json
import os
import sys
import time
from copy import deepcopy
from itertools import product

from engine import run_backtest, DEFAULT_PARAMS

DATA_PATH = os.path.join(os.path.dirname(__file__), "..", "data", "backtest_data.json")

# Baseline params
BASELINE = {
    "portfolioSize": 25,
    "exitRankMultiplier": 2,
    "sharpeWeight": 0.7,
    "proximityWeight": 0.3,
    "skipMonths": 1,
    "athRecencyMonths": 6,
    "athProximityPct": 25,
    "volumeThresholdCr": 2,
    "cashCallEnabled": True,
    "cashCallMA": 50,
    "initialCapital": 1000000,
    "txnCostPct": 0.2,
}


def load_data():
    print("Loading stock data...", flush=True)
    with open(DATA_PATH) as f:
        data = json.load(f)
    print(f"Loaded {len(data['stocks'])} stocks", flush=True)
    return data


def run_single(stock_data, index_candles, params, label):
    start = time.time()
    result = run_backtest(stock_data, index_candles, params)
    elapsed = time.time() - start
    m = result["metrics"]
    return {
        "label": label,
        "cagr": float(m["cagr"]),
        "totalReturn": float(m["totalReturn"]),
        "maxDD": float(m["maxDrawdown"]),
        "sharpe": float(m["sharpe"]),
        "trades": m["totalTrades"],
        "winRate": m["winRate"],
        "years": float(m["years"]),
        "endValue": float(m["endValue"]),
        "time": round(elapsed, 1),
        "params": {k: v for k, v in params.items() if v != BASELINE.get(k)},
    }


def print_table(title, results):
    print(f"\n{'='*100}")
    print(f"  {title}")
    print(f"{'='*100}")
    print(f"{'Label':<40} {'CAGR%':>7} {'TotRet%':>9} {'MaxDD%':>8} {'Sharpe':>7} {'Trades':>7} {'WinR%':>6} {'Time':>5}")
    print(f"{'-'*40} {'-'*7} {'-'*9} {'-'*8} {'-'*7} {'-'*7} {'-'*6} {'-'*5}")
    for r in results:
        print(f"{r['label']:<40} {r['cagr']:>7.1f} {r['totalReturn']:>9.1f} {r['maxDD']:>8.1f} {r['sharpe']:>7.2f} {r['trades']:>7} {r['winRate']:>6} {r['time']:>5.1f}")
    # Best by CAGR
    best = max(results, key=lambda r: r["cagr"])
    print(f"\n  >> Best by CAGR: {best['label']} ({best['cagr']:.1f}% CAGR, {best['maxDD']:.1f}% MaxDD, {best['sharpe']:.2f} Sharpe)")


def main():
    data = load_data()
    stock_data = data["stocks"]
    index_candles = data["indices"].get("NIFTY_50")
    all_results = {}

    # ─── 1. Volume Threshold (proxy for market cap universe) ───
    print("\n[1/6] Sweeping volume threshold (market cap proxy)...", flush=True)
    results = []
    for vol in [0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 7, 10]:
        p = deepcopy(BASELINE)
        p["volumeThresholdCr"] = vol
        r = run_single(stock_data, index_candles, p, f"Vol > {vol} Cr")
        results.append(r)
        print(f"  Vol > {vol}Cr: CAGR={r['cagr']:.1f}%, MaxDD={r['maxDD']:.1f}%, Sharpe={r['sharpe']:.2f} ({r['time']:.0f}s)", flush=True)
    print_table("VOLUME THRESHOLD (Market Cap Proxy)", results)
    all_results["volume"] = results

    # ─── 2. Portfolio Size × Exit Rank Multiplier ───
    print("\n[2/6] Sweeping portfolio size × exit rank...", flush=True)
    results = []
    for size, erm in product([25, 30], [2, 2.5, 3]):
        p = deepcopy(BASELINE)
        p["portfolioSize"] = size
        p["exitRankMultiplier"] = erm
        label = f"{size} stocks, {erm}x exit"
        r = run_single(stock_data, index_candles, p, label)
        results.append(r)
        print(f"  {label}: CAGR={r['cagr']:.1f}%, MaxDD={r['maxDD']:.1f}%, Sharpe={r['sharpe']:.2f} ({r['time']:.0f}s)", flush=True)
    print_table("PORTFOLIO SIZE × EXIT RANK MULTIPLIER", results)
    all_results["portfolio_exit"] = results

    # ─── 3. Ranking Methodology ───
    print("\n[3/6] Sweeping ranking methodology...", flush=True)
    results = []
    # Sharpe weight variations
    for sw in [0, 0.3, 0.5, 0.7, 1.0]:
        pw = round(1 - sw, 1)
        for skip in [0, 1]:
            p = deepcopy(BASELINE)
            p["sharpeWeight"] = sw
            p["proximityWeight"] = pw
            p["skipMonths"] = skip
            label = f"Sharpe={sw} Prox={pw} Skip={skip}m"
            r = run_single(stock_data, index_candles, p, label)
            results.append(r)
            print(f"  {label}: CAGR={r['cagr']:.1f}%, Sharpe={r['sharpe']:.2f} ({r['time']:.0f}s)", flush=True)
    print_table("RANKING: SHARPE WEIGHT × PROXIMITY × SKIP MONTH", results)
    all_results["ranking"] = results

    # ─── 4. ATH Recency ───
    print("\n[4/6] Sweeping ATH recency...", flush=True)
    results = []
    for months in [3, 4, 6, 9, 12]:
        p = deepcopy(BASELINE)
        p["athRecencyMonths"] = months
        label = f"ATH recency {months}m"
        r = run_single(stock_data, index_candles, p, label)
        results.append(r)
        print(f"  {label}: CAGR={r['cagr']:.1f}%, MaxDD={r['maxDD']:.1f}% ({r['time']:.0f}s)", flush=True)
    print_table("ATH RECENCY", results)
    all_results["ath_recency"] = results

    # ─── 5. Cash Call ───
    print("\n[5/6] Sweeping cash call...", flush=True)
    results = []
    # No cash call
    p = deepcopy(BASELINE)
    p["cashCallEnabled"] = False
    r = run_single(stock_data, index_candles, p, "No cash call")
    results.append(r)
    print(f"  No cash call: CAGR={r['cagr']:.1f}%, MaxDD={r['maxDD']:.1f}% ({r['time']:.0f}s)", flush=True)

    # Various MA periods
    for ma in [20, 50, 100, 150, 200]:
        p = deepcopy(BASELINE)
        p["cashCallEnabled"] = True
        p["cashCallMA"] = ma
        label = f"Cash call MA={ma}"
        r = run_single(stock_data, index_candles, p, label)
        results.append(r)
        print(f"  {label}: CAGR={r['cagr']:.1f}%, MaxDD={r['maxDD']:.1f}% ({r['time']:.0f}s)", flush=True)
    print_table("CASH CALL", results)
    all_results["cash_call"] = results

    # ─── 6. ATH Proximity % ───
    print("\n[6/6] Sweeping ATH proximity...", flush=True)
    results = []
    for pct in [10, 15, 20, 25, 30, 40]:
        p = deepcopy(BASELINE)
        p["athProximityPct"] = pct
        label = f"ATH prox {pct}%"
        r = run_single(stock_data, index_candles, p, label)
        results.append(r)
        print(f"  {label}: CAGR={r['cagr']:.1f}%, MaxDD={r['maxDD']:.1f}% ({r['time']:.0f}s)", flush=True)
    print_table("ATH PROXIMITY %", results)
    all_results["ath_proximity"] = results

    # ─── Summary ───
    print(f"\n{'='*100}")
    print("  BEST CONFIGS PER DIMENSION")
    print(f"{'='*100}")
    for dim, results in all_results.items():
        best = max(results, key=lambda r: r["cagr"])
        best_sharpe = max(results, key=lambda r: r["sharpe"])
        print(f"\n  {dim.upper()}:")
        print(f"    Best CAGR:   {best['label']:<35} CAGR={best['cagr']:.1f}% MaxDD={best['maxDD']:.1f}% Sharpe={best['sharpe']:.2f}")
        print(f"    Best Sharpe: {best_sharpe['label']:<35} CAGR={best_sharpe['cagr']:.1f}% MaxDD={best_sharpe['maxDD']:.1f}% Sharpe={best_sharpe['sharpe']:.2f}")

    # Save full results
    out_path = os.path.join(os.path.dirname(__file__), "..", "data", "sweep_results.json")
    with open(out_path, "w") as f:
        json.dump(all_results, f, indent=2)
    print(f"\nFull results saved to {out_path}")


if __name__ == "__main__":
    main()
