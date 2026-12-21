"""
full_history_sweep.py
=====================
Validates Current Setup vs top Pareto Churn-vs-CAGR configurations across the full
27-year (2000-2026) survivorship-bias-free NSE Bhavcopy panel (5,170 ISINs, 2,523 delisted),
including 2003-2008 (GFC), 2009-2015, 2016-2020, 2021-2026 subperiods and 2x harsh slippage.
"""

import gzip
import json
import math
import os
import pickle
import sys
import time
from datetime import datetime

sys.path.insert(0, os.path.dirname(__file__))
from engine import DEFAULT_PARAMS, run_backtest

DATA_DIR = os.path.join(os.path.dirname(__file__), "..", "data")
PANEL_PATH = os.path.join(DATA_DIR, "nse_panel.pkl.gz")
OUT_PATH = os.path.join(DATA_DIR, "full_history_2000_2026_results.json")


def subperiod_stats(full_ec, start_date, end_date):
    sub = [p for p in full_ec if start_date <= p["date"] <= end_date]
    if len(sub) < 20:
        return None
    sv, ev = sub[0]["value"], sub[-1]["value"]
    d0 = datetime.strptime(sub[0]["date"], "%Y-%m-%d")
    d1 = datetime.strptime(sub[-1]["date"], "%Y-%m-%d")
    yrs = (d1 - d0).days / 365.25
    if yrs < 0.5 or sv <= 0 or ev <= 0:
        return None
    cagr = (math.pow(ev / sv, 1 / yrs) - 1) * 100
    peak = maxdd = 0.0
    for p in sub:
        peak = max(peak, p["value"])
        dd = ((p["value"] - peak) / peak) * 100 if peak > 0 else 0.0
        maxdd = min(maxdd, dd)
    return {"cagr": round(cagr, 1), "maxDrawdown": round(maxdd, 1)}


def summarize(label, bt, elapsed, overrides=None):
    m = bt["metrics"]
    ec = bt["fullEquityCurve"]
    return {
        "label": label,
        "cagr": float(m["cagr"]),
        "maxDrawdown": float(m["maxDrawdown"]),
        "sharpe": float(m["sharpe"]),
        "sortino": float(m["sortino"]),
        "calmar": float(m["calmar"]),
        "tradesPerYear": float(m["tradesPerYear"]),
        "avgHoldDays": float(m["avgHoldDays"]),
        "annualTurnoverPct": float(m["annualTurnoverPct"]),
        "stcgSharePct": float(m["stcgSharePct"]),
        "delistedExits": int(m["delistedExits"]),
        "years": float(m["years"]),
        "p_03_08": subperiod_stats(ec, "2003-01-01", "2008-12-31"),
        "p_09_15": subperiod_stats(ec, "2009-01-01", "2015-12-31"),
        "p_16_20": subperiod_stats(ec, "2016-01-01", "2020-12-31"),
        "p_21_26": subperiod_stats(ec, "2021-01-01", "2026-12-31"),
        "secs": round(elapsed, 1),
        "overrides": overrides or {},
    }


def print_table(title, rows):
    print(f"\n{'='*134}")
    print(f"  {title}")
    print(f"{'='*134}")
    print(
        f"{'Configuration':<38} {'CAGR%':>6} {'MaxDD%':>7} {'Sharpe':>6} {'Calmar':>6} "
        f"{'Tr/Yr':>6} {'Turn%':>6} {'STCG%':>6} {'Delist':>6} "
        f"{'03-08':>8} {'09-15':>8} {'16-20':>8} {'21-26':>8}"
    )
    print("-" * 134)
    for r in rows:
        p03 = f"{r['p_03_08']['cagr']:.1f}%" if r.get("p_03_08") else "N/A"
        p09 = f"{r['p_09_15']['cagr']:.1f}%" if r.get("p_09_15") else "N/A"
        p16 = f"{r['p_16_20']['cagr']:.1f}%" if r.get("p_16_20") else "N/A"
        p21 = f"{r['p_21_26']['cagr']:.1f}%" if r.get("p_21_26") else "N/A"
        print(
            f"{r['label']:<38} {r['cagr']:>6.1f} {r['maxDrawdown']:>7.1f} {r['sharpe']:>6.2f} "
            f"{r['calmar']:>6.2f} {r['tradesPerYear']:>6.0f} {r['annualTurnoverPct']:>6.0f} "
            f"{r['stcgSharePct']:>6.0f} {r['delistedExits']:>6} {p03:>8} {p09:>8} {p16:>8} {p21:>8}"
        )


def main():
    t0 = time.time()
    print(f"Loading 2000-2026 panel from {PANEL_PATH}...", flush=True)
    with gzip.open(PANEL_PATH, "rb") as f:
        panel = pickle.load(f)
    stocks = panel["stocks"]
    isin_meta = panel["isin_meta"]
    nifty = panel["indices"].get("NIFTY_50", [])
    print(
        f"Loaded {panel['meta']['total_isins']} ISINs ({panel['meta']['delisted_or_inactive_isins']} delisted) "
        f"across {panel['meta']['trading_days']} days ({panel['meta']['start_date']} → {panel['meta']['end_date']}) "
        f"in {time.time()-t0:.1f}s\n",
        flush=True,
    )

    base = {
        **DEFAULT_PARAMS,
        "enforceSeriesFilter": True,
        "enforcePointInTimeMcap": True,
        "mcapMinCr": 1500,
        "mcapMissingFallbackTurnover": True,
        "slippageModel": "indian_realistic",
        "slippageBaseBps": 5.0,
        "slippageImpactBps": 20.0,
        "taxEnabled": True,
        "circuitDelayEnabled": True,
    }

    cap_ov = {"maxDriftWeightPct": 15.0, "maxSectorSlots": 5}
    configs = [
        ("Current Live (W|R>70|200D|25%DD)", {"exitRankMultiplier": 2.8, "exitFilterMode": "dma200_only", "trailingStopPct": 25.0}),
        ("Classic BT (W|R>50|OR)", {}),
        ("Z3 | W | R>60 | OR", {"scoreMethod": "zscore_sharpe", "zscoreClip": 3.0, "exitRankMultiplier": 2.4}),
        ("ResidZ | W | R>50 | Caps(15%,5s)", {"scoreMethod": "residual_sharpe", "zscoreNormalize": True, "rebalanceFreq": "weekly", **cap_ov}),
        ("ResidZ | BW | R>50 | Caps(15%,5s)", {"scoreMethod": "residual_sharpe", "zscoreNormalize": True, "rebalanceFreq": "biweekly", **cap_ov}),
        ("ResidZ | M | R>60 | OR", {"scoreMethod": "residual_sharpe", "zscoreNormalize": True, "rebalanceFreq": "monthly", "exitRankMultiplier": 2.4}),
        ("ResidZ | M | R>50 | Caps(15%,5s)", {"scoreMethod": "residual_sharpe", "zscoreNormalize": True, "rebalanceFreq": "monthly", **cap_ov}),
    ]

    results_1x = []
    for i, (lbl, ov) in enumerate(configs, 1):
        t1 = time.time()
        bt = run_backtest(stocks, nifty, {**base, **ov}, isin_meta=isin_meta)
        r = summarize(lbl, bt, time.time() - t1, ov)
        results_1x.append(r)
        print(f"  [1x {i}/{len(configs)}] {lbl:<38} CAGR={r['cagr']:>5.1f}% DD={r['maxDrawdown']:>6.1f}% Sharpe={r['sharpe']:.2f} Turn={r['annualTurnoverPct']:>3.0f}% ({r['secs']}s)", flush=True)

    # Inflation-invariant universe check (Top 750 by mcap/turnover, Vol>=0.5Cr)
    topn_ov = {"mcapMinCr": 0, "mcapTopN": 750, "volumeThresholdCr": 0.5}
    results_topn = []
    for i, (lbl, ov) in enumerate(configs, 1):
        t1 = time.time()
        bt = run_backtest(stocks, nifty, {**base, **ov, **topn_ov}, isin_meta=isin_meta)
        r = summarize(lbl, bt, time.time() - t1, {**ov, **topn_ov})
        results_topn.append(r)
        print(f"  [Top750 {i}/{len(configs)}] {lbl:<38} CAGR={r['cagr']:>5.1f}% DD={r['maxDrawdown']:>6.1f}% Sharpe={r['sharpe']:.2f} ({r['secs']}s)", flush=True)

    # 2x Harsh Slippage Stress
    harsh_ov = {"slippageBaseBps": 10.0, "slippageImpactBps": 40.0}
    results_2x = []
    for i, (lbl, ov) in enumerate(configs, 1):
        t1 = time.time()
        bt = run_backtest(stocks, nifty, {**base, **ov, **harsh_ov}, isin_meta=isin_meta)
        r = summarize(lbl, bt, time.time() - t1, {**ov, **harsh_ov})
        r["deltaVs1x"] = round(r["cagr"] - results_1x[i - 1]["cagr"], 2)
        results_2x.append(r)
        print(f"  [2x {i}/{len(configs)}] {lbl:<38} 1x={results_1x[i-1]['cagr']:.1f}% → 2x={r['cagr']:.1f}% ({r['deltaVs1x']:+.2f}pp)", flush=True)

    print_table("FULL 26-YEAR (2001–2026) — REALISTIC COST & TAX (Mcap>=1500Cr + Vol>=1Cr)", results_1x)
    print_table("FULL 26-YEAR (2001–2026) — INFLATION-INVARIANT TOP-750 UNIVERSE (Vol>=0.5Cr)", results_topn)
    print_table("FULL 26-YEAR (2001–2026) — 2x HARSH SLIPPAGE STRESS TEST", results_2x)

    with open(OUT_PATH, "w") as f:
        json.dump(
            {
                "meta": panel["meta"],
                "results_1x": results_1x,
                "results_topn": results_topn,
                "results_2x": results_2x,
            },
            f,
            indent=2,
        )
    print(f"\nSaved → {OUT_PATH}")


if __name__ == "__main__":
    main()
