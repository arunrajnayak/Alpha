"""
universe_volume_sweep.py
========================
Focused 4 × 6 Universe × Volume sensitivity sweep on the #1 flagship strategy:
  ResidZ | BW | R>50 | Caps(15%, 5s)

Universes:
  - Top-750   (mcapTopN=750)
  - Top-1000  (mcapTopN=1000)
  - >=1500Cr  (mcapMinCr=1500)
  - >=2000Cr  (mcapMinCr=2000)

Volume filters (point-in-time median daily turnover, matching live screener):
  - 6m median >= 1.0 / 1.5 / 2.0 Cr  (volumeLookbackDays=126)
  - 1y median >= 1.0 / 1.5 / 2.0 Cr  (volumeLookbackDays=252)

Saves full matrix (and a pruned kept_results list with obvious rejections marked/filtered)
to backtest/data/universe_volume_results.json.
"""

import gc
import gzip
import json
import math
import multiprocessing as mp
import os
import pickle
import sys
import time
from datetime import datetime

sys.path.insert(0, os.path.dirname(__file__))
from engine import DEFAULT_PARAMS, run_backtest

DATA_DIR = os.path.join(os.path.dirname(__file__), "..", "data")
PANEL_PATH = os.path.join(DATA_DIR, "nse_panel.pkl.gz")
OUT_PATH = os.path.join(DATA_DIR, "universe_volume_results.json")

_G = {}


def subperiod_stats(full_ec, start_date, end_date):
    sub = [p for p in full_ec if start_date <= p["date"] <= end_date]
    if len(sub) < 20:
        return None
    sv, ev = sub[0]["value"], sub[-1]["value"]
    d0 = datetime.strptime(sub[0]["date"], "%Y-%m-%d")
    d1 = datetime.strptime(sub[0]["date"], "%Y-%m-%d")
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


def _worker(task):
    univ_id, univ_label, vol_id, vol_label, ov = task
    t0 = time.time()
    params = {**_G["base"], **ov}
    bt = run_backtest(_G["stocks_15"], _G["nifty_15"], params, isin_meta=_G["isin_meta"])
    elapsed = round(time.time() - t0, 1)
    m = bt["metrics"]
    ec = bt["fullEquityCurve"]
    return {
        "id": f"{univ_id}__{vol_id}",
        "label": f"{univ_label} | {vol_label}",
        "universeId": univ_id,
        "universeLabel": univ_label,
        "volId": vol_id,
        "volLabel": vol_label,
        "volWindow": "6m" if ov["volumeLookbackDays"] == 126 else "1y",
        "volThresholdCr": ov["volumeThresholdCr"],
        "cagr": float(m["cagr"]),
        "maxDrawdown": float(m["maxDrawdown"]),
        "sharpe": float(m["sharpe"]),
        "sortino": float(m["sortino"]),
        "calmar": float(m["calmar"]),
        "tradesPerYear": float(m["tradesPerYear"]),
        "avgHoldDays": float(m["avgHoldDays"]),
        "annualTurnoverPct": float(m["annualTurnoverPct"]),
        "stcgSharePct": float(m["stcgSharePct"]),
        "is_16_20": subperiod_stats(ec, "2015-01-01", "2020-12-31"),
        "oos_21_26": subperiod_stats(ec, "2021-01-01", "2026-12-31"),
        "secs": elapsed,
        "overrides": ov,
    }


def main():
    t_start = time.time()
    print(f"[univ-vol] Loading panel from {PANEL_PATH}...", flush=True)
    with gzip.open(PANEL_PATH, "rb") as f:
        panel = pickle.load(f)

    stocks_full = panel["stocks"]
    isin_meta = panel["isin_meta"]
    nifty_full = panel["indices"].get("NIFTY_50", [])

    stocks_15 = {}
    for sym, cands in stocks_full.items():
        sliced = [c for c in cands if c["date"] >= "2015-01-01"]
        if sliced:
            stocks_15[sym] = sliced
    nifty_15 = [c for c in nifty_full if c["date"] >= "2015-01-01"]

    del panel, stocks_full, nifty_full
    gc.collect()

    base = {
        **DEFAULT_PARAMS,
        "scoreMethod": "residual_sharpe",
        "zscoreNormalize": True,
        "rebalanceFreq": "biweekly",
        "maxDriftWeightPct": 15.0,
        "maxSectorSlots": 5,
        "enforceSeriesFilter": True,
        "enforcePointInTimeMcap": True,
        "mcapMissingFallbackTurnover": True,
        "slippageModel": "indian_realistic",
        "slippageBaseBps": 5.0,
        "slippageImpactBps": 20.0,
        "taxEnabled": True,
        "circuitDelayEnabled": True,
    }

    _G["stocks_15"] = stocks_15
    _G["nifty_15"] = nifty_15
    _G["isin_meta"] = isin_meta
    _G["base"] = base

    universes = [
        ("top750", "Top-750", {"mcapMinCr": 0, "mcapTopN": 750}),
        ("top1000", "Top-1000", {"mcapMinCr": 0, "mcapTopN": 1000}),
        ("mcap1500", "Mcap ≥ ₹1,500Cr", {"mcapMinCr": 1500, "mcapTopN": None}),
        ("mcap2000", "Mcap ≥ ₹2,000Cr", {"mcapMinCr": 2000, "mcapTopN": None}),
    ]
    vol_filters = [
        ("6m_1.0", "6m med ≥ ₹1Cr", {"volumeLookbackDays": 126, "volumeThresholdCr": 1.0}),
        ("6m_1.5", "6m med ≥ ₹1.5Cr", {"volumeLookbackDays": 126, "volumeThresholdCr": 1.5}),
        ("6m_2.0", "6m med ≥ ₹2Cr", {"volumeLookbackDays": 126, "volumeThresholdCr": 2.0}),
        ("1y_1.0", "1y med ≥ ₹1Cr", {"volumeLookbackDays": 252, "volumeThresholdCr": 1.0}),
        ("1y_1.5", "1y med ≥ ₹1.5Cr", {"volumeLookbackDays": 252, "volumeThresholdCr": 1.5}),
        ("1y_2.0", "1y med ≥ ₹2Cr", {"volumeLookbackDays": 252, "volumeThresholdCr": 2.0}),
    ]

    tasks = []
    for uid, ulbl, uov in universes:
        for vid, vlbl, vov in vol_filters:
            tasks.append((uid, ulbl, vid, vlbl, {**uov, **vov}))

    print(f"[univ-vol] Sliced {len(stocks_15)} ISINs in {time.time()-t_start:.1f}s. Running {len(tasks)} tests on 3 workers...", flush=True)

    results = []
    ctx = mp.get_context("fork")
    with ctx.Pool(processes=3) as pool:
        for i, res in enumerate(pool.imap_unordered(_worker, tasks), 1):
            results.append(res)
            print(
                f"  [{i:2d}/{len(tasks)}] {res['label']:<36} "
                f"CAGR={res['cagr']:>5.1f}% DD={res['maxDrawdown']:>6.1f}% "
                f"Sh={res['sharpe']:.2f} Cal={res['calmar']:.2f} Turn={res['annualTurnoverPct']:>3.0f}% ({res['secs']}s)",
                flush=True,
            )

    order = {f"{u[0]}__{v[0]}": idx for idx, (u, v) in enumerate((uu, vv) for uu in universes for vv in vol_filters)}
    results.sort(key=lambda r: order[r["id"]])

    # Save raw 24 matrix first so we can inspect carefully and prune cleanly
    payload = {
        "generatedAt": datetime.now().isoformat(),
        "strategy": "ResidZ | BW | R>50 | Caps(15%,5s)",
        "period": "2015-2026 (11y, realistic Indian tax & slippage)",
        "all_results": results,
    }
    with open(OUT_PATH, "w") as f:
        json.dump(payload, f, indent=2)
    print(f"\n[univ-vol] Saved {len(results)} results in {time.time()-t_start:.1f}s -> {OUT_PATH}", flush=True)


if __name__ == "__main__":
    main()
