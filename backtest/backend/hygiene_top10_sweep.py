"""
hygiene_top10_sweep.py
======================
1. Isolates the exact CAGR/DD/Churn impact of:
     - BE 60-day cooldown + C2C (O=H=L=C <=1/60d, <=4/252d) ONLY
     - + ±5% circuit-band proxy (63d)
     - beExitMode: "none" (keep held until normal exit)
                   vs. "rebalance" (exit on next rebalance day)
                   vs. "immediate" (exit immediately same day BE/5% hits)
2. Re-runs Current Live + Top 10 strategies cleanly on BOTH:
     - --phase modern : 2015–2026 (11y, post-tax, realistic Indian slippage) + 2x slippage
     - --phase full   : 2000–2026 (26y Top-750, Static ₹1,500Cr, 2x slippage)
Saves -> backtest/data/hygiene_clean_results.json
"""

import argparse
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
OUT_PATH = os.path.join(DATA_DIR, "hygiene_clean_results.json")

_G = {}

CAP_OV = {"maxDriftWeightPct": 15.0, "maxSectorSlots": 5}
RZ = {"scoreMethod": "residual_sharpe", "zscoreNormalize": True}
Z3 = {"scoreMethod": "zscore_sharpe", "zscoreClip": 3.0}
HYB_30_70 = {"scoreMethod": "hybrid_z_resid", "residWeight": 0.70}
LIVE_OV = {"exitRankMultiplier": 2.8, "exitFilterMode": "dma200_only", "trailingStopPct": 25.0}

HYG_NO_5 = {"beCooldownDays": 60, "maxC2CDays60": 1, "maxC2CDays252": 4, "exclude5PctBandProxy": False, "beExitMode": "none"}
HYG_NONE = {"beCooldownDays": 60, "maxC2CDays60": 1, "maxC2CDays252": 4, "exclude5PctBandProxy": True, "beExitMode": "none"}
HYG_REB = {**HYG_NONE, "beExitMode": "rebalance"}
HYG_IMM = {**HYG_NONE, "beExitMode": "immediate"}

STRATEGIES = [
    ("Current Live (W | R>70 | 200D | 25%DD)", LIVE_OV),
    ("ResidZ | BW | R>50 | Caps(15%,5s)", {**RZ, "rebalanceFreq": "biweekly", **CAP_OV}),
    ("ResidZ | BW | MinHold8w | Caps", {**RZ, "rebalanceFreq": "biweekly", "minHoldWeeks": 8, **CAP_OV}),
    ("ResidZ | M | MinHold8w | Caps", {**RZ, "rebalanceFreq": "monthly", "minHoldWeeks": 8, **CAP_OV}),
    ("ResidZ | M | R>60 | OR", {**RZ, "rebalanceFreq": "monthly", "exitRankMultiplier": 2.4}),
    ("ResidZ | BW | Caps + NIFTY 150DMA", {**RZ, "rebalanceFreq": "biweekly", **CAP_OV, "regimeMode": "binary_ma", "cashCallMA": 150, "cashYieldPct": 6.0}),
    ("ResidZ | W | R>50 | Caps(15%,5s)", {**RZ, "rebalanceFreq": "weekly", **CAP_OV}),
    ("ResidZ | M | MinHold12w | Caps", {**RZ, "rebalanceFreq": "monthly", "minHoldWeeks": 12, **CAP_OV}),
    ("ResidZ | BW | InvVol | Caps", {**RZ, "rebalanceFreq": "biweekly", "sizingMode": "inv_vol", **CAP_OV}),
    ("Hybrid(30Z+70RZ) | BW | R>50 | Caps", {**HYB_30_70, "rebalanceFreq": "biweekly", **CAP_OV}),
    ("Z3 | W | R>50 | Caps(15%,5s)", {**Z3, "rebalanceFreq": "weekly", **CAP_OV}),
]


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


def _count_be_exits(trades):
    imm = sum(1 for t in trades if t.get("reason") == "BE_5PCT_IMM")
    reb = sum(1 for t in trades if t.get("reason") == "BE_5PCT_REB")
    return imm, reb


def _worker_modern(task):
    section, label, ov = task
    t0 = time.time()
    bt = run_backtest(_G["stocks_15"], _G["nifty_15"], {**_G["base"], **ov}, isin_meta=_G["isin_meta"])
    m = bt["metrics"]
    ec = bt["fullEquityCurve"]
    imm, reb = _count_be_exits(bt.get("allTrades", []))
    return section, {
        "label": label,
        "cagr": float(m["cagr"]),
        "maxDrawdown": float(m["maxDrawdown"]),
        "sharpe": float(m["sharpe"]),
        "calmar": float(m["calmar"]),
        "tradesPerYear": float(m["tradesPerYear"]),
        "avgHoldDays": float(m["avgHoldDays"]),
        "annualTurnoverPct": float(m["annualTurnoverPct"]),
        "stcgSharePct": float(m["stcgSharePct"]),
        "totalTxnCosts": float(m["totalTxnCosts"]),
        "totalTaxPaid": float(m["totalTaxPaid"]),
        "beExitsImm": imm,
        "beExitsReb": reb,
        "is_16_20": subperiod_stats(ec, "2015-01-01", "2020-12-31"),
        "oos_21_26": subperiod_stats(ec, "2021-01-01", "2026-12-31"),
        "secs": round(time.time() - t0, 1),
        "overrides": ov,
    }


def _worker_full(task):
    mode, label, ov = task
    t0 = time.time()
    bt = run_backtest(_G["stocks_full"], _G["nifty_full"], {**_G["base"], **ov}, isin_meta=_G["isin_meta"])
    m = bt["metrics"]
    ec = bt["fullEquityCurve"]
    imm, reb = _count_be_exits(bt.get("allTrades", []))
    return mode, {
        "label": label,
        "cagr": float(m["cagr"]),
        "maxDrawdown": float(m["maxDrawdown"]),
        "sharpe": float(m["sharpe"]),
        "calmar": float(m["calmar"]),
        "tradesPerYear": float(m["tradesPerYear"]),
        "avgHoldDays": float(m["avgHoldDays"]),
        "annualTurnoverPct": float(m["annualTurnoverPct"]),
        "stcgSharePct": float(m["stcgSharePct"]),
        "delistedExits": int(m["delistedExits"]),
        "beExitsImm": imm,
        "beExitsReb": reb,
        "p_03_08": subperiod_stats(ec, "2003-01-01", "2008-12-31"),
        "p_09_15": subperiod_stats(ec, "2009-01-01", "2015-12-31"),
        "p_16_20": subperiod_stats(ec, "2016-01-01", "2020-12-31"),
        "p_21_26": subperiod_stats(ec, "2021-01-01", "2026-12-31"),
        "secs": round(time.time() - t0, 1),
        "overrides": ov,
    }


def load_existing():
    if os.path.exists(OUT_PATH):
        with open(OUT_PATH) as f:
            return json.load(f)
    return {"generatedAt": datetime.now().isoformat()}


def run_modern(base, workers=3):
    t0 = time.time()
    with gzip.open(PANEL_PATH, "rb") as f:
        panel = pickle.load(f)
    stocks_15 = {s: [c for c in cs if c["date"] >= "2015-01-01"] for s, cs in panel["stocks"].items()}
    stocks_15 = {s: cs for s, cs in stocks_15.items() if cs}
    nifty_15 = [c for c in panel["indices"]["NIFTY_50"] if c["date"] >= "2015-01-01"]
    _G["stocks_15"] = stocks_15
    _G["nifty_15"] = nifty_15
    _G["isin_meta"] = panel["isin_meta"]
    _G["base"] = base
    del panel
    gc.collect()

    tasks = []
    # 1. Isolation matrix on #1 (BW Caps) & #3 (Monthly MinHold8w)
    iso_targets = [
        ("BW Caps", {**RZ, "rebalanceFreq": "biweekly", **CAP_OV}),
        ("M MinHold8w", {**RZ, "rebalanceFreq": "monthly", "minHoldWeeks": 8, **CAP_OV}),
        ("BW MinHold8w", {**RZ, "rebalanceFreq": "biweekly", "minHoldWeeks": 8, **CAP_OV}),
    ]
    for short, ov in iso_targets:
        tasks.append(("iso", f"{short} | Base (No Hygiene)", ov))
        tasks.append(("iso", f"{short} | BE60+C2C only", {**ov, **HYG_NO_5}))
        tasks.append(("iso", f"{short} | +5% Proxy (Keep Held)", {**ov, **HYG_NONE}))
        tasks.append(("iso", f"{short} | +5% Proxy (Exit Next Reb)", {**ov, **HYG_REB}))
        tasks.append(("iso", f"{short} | +5% Proxy (Exit Immediate)", {**ov, **HYG_IMM}))

    # 2. Clean Top-10 + Live with strict hygiene (BE60+C2C+5%Proxy, beExitMode="rebalance" & "immediate" comparisons stored in iso, full 11 in clean_11y with "none", "rebalance", "immediate"!)
    for lbl, ov in STRATEGIES:
        tasks.append(("clean_none", lbl, {**ov, **HYG_NONE}))
        tasks.append(("clean_reb", lbl, {**ov, **HYG_REB}))
        tasks.append(("clean_imm", lbl, {**ov, **HYG_IMM}))

    print(f"[hyg-modern] Running {len(tasks)} backtests on {workers} workers...", flush=True)
    buckets = {"iso": [], "clean_none": [], "clean_reb": [], "clean_imm": []}
    ctx = mp.get_context("fork")
    with ctx.Pool(processes=workers) as pool:
        for i, (sec, res) in enumerate(pool.imap_unordered(_worker_modern, tasks), 1):
            buckets[sec].append(res)
            print(
                f"  [{i:2d}/{len(tasks)} {sec:<10}] {res['label']:<42} "
                f"CAGR={res['cagr']:>5.1f}% DD={res['maxDrawdown']:>6.1f}% Cal={res['calmar']:.2f} "
                f"Turn={res['annualTurnoverPct']:>3.0f}% BE(I/R)={res['beExitsImm']}/{res['beExitsReb']} ({res['secs']}s)",
                flush=True,
            )

    order = {lbl: idx for idx, (lbl, _) in enumerate(STRATEGIES)}
    for k in ("clean_none", "clean_reb", "clean_imm"):
        buckets[k].sort(key=lambda r: order[r["label"]])

    data = load_existing()
    data["generatedAt"] = datetime.now().isoformat()
    data["isolation_11y"] = sorted(buckets["iso"], key=lambda r: r["label"])
    data["modern_hyg_none"] = buckets["clean_none"]
    data["modern_hyg_rebalance"] = buckets["clean_reb"]
    data["modern_hyg_immediate"] = buckets["clean_imm"]
    with open(OUT_PATH, "w") as f:
        json.dump(data, f, indent=2)
    print(f"[hyg-modern] Saved in {time.time()-t0:.1f}s -> {OUT_PATH}", flush=True)


def run_full(base, workers=2):
    t0 = time.time()
    with gzip.open(PANEL_PATH, "rb") as f:
        panel = pickle.load(f)
    _G["stocks_full"] = panel["stocks"]
    _G["nifty_full"] = panel["indices"]["NIFTY_50"]
    _G["isin_meta"] = panel["isin_meta"]
    _G["base"] = base
    del panel
    gc.collect()

    topn_ov = {"mcapMinCr": 0, "mcapTopN": 750, "volumeThresholdCr": 0.5}
    tasks = []
    # Top contenders + Live on 26y Top-750 (BE60+C2C+5%Proxy): compare keep/rebalance/immediate on #1, #2, #3, #5!
    key_labels = {
        "Current Live (W | R>70 | 200D | 25%DD)",
        "ResidZ | BW | R>50 | Caps(15%,5s)",
        "ResidZ | BW | MinHold8w | Caps",
        "ResidZ | M | MinHold8w | Caps",
        "ResidZ | M | R>60 | OR",
        "ResidZ | BW | Caps + NIFTY 150DMA",
        "Z3 | W | R>50 | Caps(15%,5s)",
    }
    for lbl, ov in STRATEGIES:
        if lbl not in key_labels:
            continue
        tasks.append(("top750_none", lbl, {**ov, **topn_ov, **HYG_NONE}))
        tasks.append(("top750_reb", lbl, {**ov, **topn_ov, **HYG_REB}))
        tasks.append(("top750_imm", lbl, {**ov, **topn_ov, **HYG_IMM}))

    print(f"[hyg-full] Running {len(tasks)} 26-year backtests on {workers} workers...", flush=True)
    buckets = {"top750_none": [], "top750_reb": [], "top750_imm": []}
    ctx = mp.get_context("fork")
    with ctx.Pool(processes=workers) as pool:
        for i, (mode, res) in enumerate(pool.imap_unordered(_worker_full, tasks), 1):
            buckets[mode].append(res)
            print(
                f"  [26y {i:2d}/{len(tasks)} {mode:<11}] {res['label']:<38} "
                f"CAGR={res['cagr']:>5.1f}% DD={res['maxDrawdown']:>6.1f}% Cal={res['calmar']:.2f} "
                f"BE(I/R)={res['beExitsImm']}/{res['beExitsReb']} ({res['secs']}s)",
                flush=True,
            )

    order = {lbl: idx for idx, (lbl, _) in enumerate(STRATEGIES)}
    for k in buckets:
        buckets[k].sort(key=lambda r: order[r["label"]])

    data = load_existing()
    data["full_top750_hyg_none"] = buckets["top750_none"]
    data["full_top750_hyg_rebalance"] = buckets["top750_reb"]
    data["full_top750_hyg_immediate"] = buckets["top750_imm"]
    with open(OUT_PATH, "w") as f:
        json.dump(data, f, indent=2)
    print(f"[hyg-full] Saved in {time.time()-t0:.1f}s -> {OUT_PATH}", flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--phase", choices=["modern", "full"], required=True)
    parser.add_argument("--workers", type=int, default=None)
    args = parser.parse_args()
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
    if args.phase == "modern":
        run_modern(base, workers=args.workers or 3)
    else:
        run_full(base, workers=args.workers or 2)


if __name__ == "__main__":
    main()
