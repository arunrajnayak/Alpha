"""
churn_cagr_sweep.py
===================
Comprehensive backtest comparing the user's current live setup against combinations of:
  - Scoring: Raw Sharpe vs Z-Score Sharpe (clip=3) vs Residual Z-Sharpe (vs NIFTY50)
  - Rebalance Cadence: Weekly vs Biweekly vs Monthly
  - Exit Rules: Current Live (Rank>70, 200DMA solo, 25% DD), Classic (Rank>50, OR rescue),
                Rank>60 + OR, Rank>50 Confirm x2 + OR, etc.
  - Portfolio Caps: Uncapped vs Max Drift 15% + Max 5 Stocks/Sector (20% cap)
  - Slippage & Tax: Realistic Indian charges + liquidity-scaled slippage + 20% STCG / 12.5% LTCG,
                    plus a 2x Harsh Slippage Stress Test on the Pareto frontier.

Outputs backtest/data/churn_cagr_results.json and prints full comparative tables.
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
OUT_PATH = os.path.join(DATA_DIR, "churn_cagr_results.json")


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


def summarize(label, group, bt, elapsed, overrides=None):
    m = bt["metrics"]
    ec = bt["fullEquityCurve"]
    return {
        "label": label,
        "group": group,
        "cagr": float(m["cagr"]),
        "maxDrawdown": float(m["maxDrawdown"]),
        "sharpe": float(m["sharpe"]),
        "sortino": float(m["sortino"]),
        "calmar": float(m["calmar"]),
        "winRate": m["winRate"],
        "totalTrades": int(m["totalTrades"]),
        "tradesPerYear": float(m["tradesPerYear"]),
        "avgHoldDays": float(m["avgHoldDays"]),
        "annualTurnoverPct": float(m["annualTurnoverPct"]),
        "stcgSharePct": float(m["stcgSharePct"]),
        "totalTxnCosts": float(m["totalTxnCosts"]),
        "totalTaxPaid": float(m["totalTaxPaid"]),
        "is_16_20": subperiod_stats(ec, "2015-01-01", "2020-12-31"),
        "oos_21_26": subperiod_stats(ec, "2021-01-01", "2026-12-31"),
        "secs": round(elapsed, 1),
        "overrides": overrides or {},
    }


def print_table(title, rows):
    print(f"\n{'='*126}")
    print(f"  {title}")
    print(f"{'='*126}")
    print(
        f"{'Configuration':<40} {'CAGR%':>6} {'MaxDD%':>7} {'Sharpe':>6} {'Calmar':>6} "
        f"{'Tr/Yr':>6} {'HoldD':>6} {'Turn%':>6} {'STCG%':>6} {'Costs₹L':>8} {'IS16-20':>8} {'OOS21+':>8}"
    )
    print("-" * 126)
    for r in rows:
        is_s = f"{r['is_16_20']['cagr']:.1f}%" if r.get("is_16_20") else "N/A"
        oos_s = f"{r['oos_21_26']['cagr']:.1f}%" if r.get("oos_21_26") else "N/A"
        cost_l = r["totalTxnCosts"] / 1e5
        print(
            f"{r['label']:<40} {r['cagr']:>6.1f} {r['maxDrawdown']:>7.1f} {r['sharpe']:>6.2f} "
            f"{r['calmar']:>6.2f} {r['tradesPerYear']:>6.0f} {r['avgHoldDays']:>6.0f} "
            f"{r['annualTurnoverPct']:>6.0f} {r['stcgSharePct']:>6.0f} {cost_l:>8.2f} {is_s:>8} {oos_s:>8}"
        )


def main():
    t_load = time.time()
    print(f"Loading panel from {PANEL_PATH}...", flush=True)
    with gzip.open(PANEL_PATH, "rb") as f:
        panel = pickle.load(f)
    stocks = panel["stocks"]
    isin_meta = panel["isin_meta"]
    nifty = panel["indices"].get("NIFTY_50", [])
    print(f"Loaded {len(stocks)} ISINs in {time.time()-t_load:.1f}s\n", flush=True)

    # Common realistic execution base: PIT Mcap>=1500, EQ series, circuit delay, realistic Indian slippage & STCG/LTCG tax
    base = {
        **DEFAULT_PARAMS,
        "enforceSeriesFilter": True,
        "enforcePointInTimeMcap": True,
        "mcapMinCr": 1500,
        "slippageModel": "indian_realistic",
        "slippageBaseBps": 5.0,
        "slippageImpactBps": 20.0,
        "taxEnabled": True,
        "circuitDelayEnabled": True,
    }

    # ── 1. Current Setup & Exit-Rule Isolation ───────────────────────────────
    current_live_ov = {
        "exitRankMultiplier": 2.8,   # rank > 70
        "exitFilterMode": "dma200_only",
        "trailingStopPct": 25.0,
    }

    specs = [
        # Group A: Current Setup & Exit Rule Decomposition
        ("Current Live (W | R>70 | 200D | 25%DD)", "baseline", current_live_ov),
        ("Current Live + Biweekly", "baseline", {**current_live_ov, "rebalanceFreq": "biweekly"}),
        ("Current Live + Monthly", "baseline", {**current_live_ov, "rebalanceFreq": "monthly"}),
        ("Iso: Weekly | R>70 + OR-Rescue", "isolation", {"exitRankMultiplier": 2.8, "exitFilterMode": "or_rescue", "trailingStopPct": None}),
        ("Iso: Weekly | R>50 + 200DMA Solo", "isolation", {"exitRankMultiplier": 2.0, "exitFilterMode": "dma200_only", "trailingStopPct": None}),
        ("Iso: Weekly | R>50 + OR + 25%DD", "isolation", {"exitRankMultiplier": 2.0, "exitFilterMode": "or_rescue", "trailingStopPct": 25.0}),
        ("Classic BT (W | R>50 | OR-Rescue)", "baseline", {"exitRankMultiplier": 2.0, "exitFilterMode": "or_rescue", "trailingStopPct": None}),
    ]

    # Group B: Scoring × Cadence × Exit Buffer Matrix
    scoring_opts = [
        ("Raw", {"scoreMethod": "raw_sharpe"}),
        ("Z3", {"scoreMethod": "zscore_sharpe", "zscoreClip": 3.0}),
        ("ResidZ", {"scoreMethod": "residual_sharpe", "zscoreNormalize": True}),
    ]
    cadence_exit_opts = [
        ("W | R>50", {"rebalanceFreq": "weekly", "exitRankMultiplier": 2.0, "exitRankConfirmChecks": 1}),
        ("W | R>50x2", {"rebalanceFreq": "weekly", "exitRankMultiplier": 2.0, "exitRankConfirmChecks": 2}),
        ("W | R>60", {"rebalanceFreq": "weekly", "exitRankMultiplier": 2.4, "exitRankConfirmChecks": 1}),
        ("BW | R>50", {"rebalanceFreq": "biweekly", "exitRankMultiplier": 2.0, "exitRankConfirmChecks": 1}),
        ("BW | R>50x2", {"rebalanceFreq": "biweekly", "exitRankMultiplier": 2.0, "exitRankConfirmChecks": 2}),
        ("BW | R>60", {"rebalanceFreq": "biweekly", "exitRankMultiplier": 2.4, "exitRankConfirmChecks": 1}),
        ("M | R>50", {"rebalanceFreq": "monthly", "exitRankMultiplier": 2.0, "exitRankConfirmChecks": 1}),
        ("M | R>60", {"rebalanceFreq": "monthly", "exitRankMultiplier": 2.4, "exitRankConfirmChecks": 1}),
    ]

    for s_name, s_ov in scoring_opts:
        for ce_name, ce_ov in cadence_exit_opts:
            if s_name == "Raw" and ce_name == "W | R>50":
                continue  # already Classic BT above
            specs.append((f"{s_name} | {ce_name} | OR", "grid", {**s_ov, **ce_ov}))

    # Group C: Concentration & Drift Caps on Top Candidate Profiles
    cap_ov = {"maxDriftWeightPct": 15.0, "maxSectorSlots": 5}
    cap_candidates = [
        ("Z3 | W | R>50 | Caps(15%,5s)", {"scoreMethod": "zscore_sharpe", "zscoreClip": 3.0, "rebalanceFreq": "weekly", **cap_ov}),
        ("Z3 | BW | R>50 | Caps(15%,5s)", {"scoreMethod": "zscore_sharpe", "zscoreClip": 3.0, "rebalanceFreq": "biweekly", **cap_ov}),
        ("Z3 | M | R>50 | Caps(15%,5s)", {"scoreMethod": "zscore_sharpe", "zscoreClip": 3.0, "rebalanceFreq": "monthly", **cap_ov}),
        ("ResidZ | W | R>50 | Caps(15%,5s)", {"scoreMethod": "residual_sharpe", "zscoreNormalize": True, "rebalanceFreq": "weekly", **cap_ov}),
        ("ResidZ | BW | R>50 | Caps(15%,5s)", {"scoreMethod": "residual_sharpe", "zscoreNormalize": True, "rebalanceFreq": "biweekly", **cap_ov}),
        ("ResidZ | M | R>50 | Caps(15%,5s)", {"scoreMethod": "residual_sharpe", "zscoreNormalize": True, "rebalanceFreq": "monthly", **cap_ov}),
    ]
    for lbl, ov in cap_candidates:
        specs.append((lbl, "caps", ov))

    all_results = []
    for idx, (label, grp, ov) in enumerate(specs, 1):
        t0 = time.time()
        bt = run_backtest(stocks, nifty, {**base, **ov}, isin_meta=isin_meta)
        res = summarize(label, grp, bt, time.time() - t0, ov)
        all_results.append(res)
        print(
            f"  [{idx:2d}/{len(specs)}] {label:<40} CAGR={res['cagr']:>5.1f}% DD={res['maxDrawdown']:>6.1f}% "
            f"Sharpe={res['sharpe']:.2f} Turn={res['annualTurnoverPct']:>3.0f}% Tr/Yr={res['tradesPerYear']:>3.0f} ({res['secs']}s)",
            flush=True,
        )

    # ── Group D: 2x Harsh Slippage Stress Test on Current Setup + Top Pareto Picks ──
    harsh_ov = {"slippageBaseBps": 10.0, "slippageImpactBps": 40.0}
    # Pick top 6 non-baseline configs by Calmar/CAGR across Weekly, Biweekly, Monthly
    grid_caps = [r for r in all_results if r["group"] in ("grid", "caps")]
    best_by_cadence = []
    for prefix in ("W |", "BW |", "M |"):
        sub = [r for r in grid_caps if prefix in r["label"]]
        sub.sort(key=lambda x: (-x["cagr"], x["annualTurnoverPct"]))
        best_by_cadence.extend(sub[:2])

    stress_targets = [
        all_results[0],  # Current Live
        next(r for r in all_results if r["label"].startswith("Classic BT")),
        *best_by_cadence,
    ]
    stress_results = []
    print("\nRunning 2x Harsh Slippage Stress Test (base=10bps, impact=40bps/sqrt(Cr))...", flush=True)
    for r in stress_targets:
        t0 = time.time()
        bt = run_backtest(stocks, nifty, {**base, **r["overrides"], **harsh_ov}, isin_meta=isin_meta)
        sr = summarize(f"2xSlip: {r['label'][:32]}", "stress_2x", bt, time.time() - t0, r["overrides"])
        sr["deltaCagrVs1x"] = round(sr["cagr"] - r["cagr"], 2)
        sr["cagr1x"] = r["cagr"]
        stress_results.append(sr)
        print(
            f"  [stress] {r['label']:<40} 1x={r['cagr']:.1f}% → 2x={sr['cagr']:.1f}% (Δ{sr['deltaCagrVs1x']:+.2f}pp)",
            flush=True,
        )

    # Print formatted tables
    print_table("A. CURRENT LIVE SETUP & EXIT RULE ISOLATION", [r for r in all_results if r["group"] in ("baseline", "isolation")])
    print_table("B. CHURN vs CAGR MATRIX (SCORING × CADENCE × EXIT BUFFER)", [r for r in all_results if r["group"] == "grid"])
    print_table("C. CONCENTRATION CAPS CHECK (15% MAX DRIFT + MAX 5 STOCKS/SECTOR)", [r for r in all_results if r["group"] == "caps"])

    # Compute Pareto Frontier (non-dominated in CAGR↑ vs Turnover↓)
    pareto = []
    for r in sorted(all_results, key=lambda x: x["annualTurnoverPct"]):
        if not pareto or r["cagr"] > pareto[-1]["cagr"]:
            pareto.append(r)
    print_table("D. PARETO FRONTIER (OPTIMAL CAGR vs TURNOVER BALANCE)", pareto)

    out = {
        "generatedAt": datetime.now().isoformat(),
        "slippage_1x": {"baseBps": 5.0, "impactBps": 20.0, "note": "Plus Indian STT/stamp/exchange/SEBI/GST and 20% STCG / 12.5% LTCG"},
        "slippage_2x": {"baseBps": 10.0, "impactBps": 40.0},
        "results": all_results,
        "pareto": pareto,
        "stress_2x": stress_results,
    }
    with open(OUT_PATH, "w") as f:
        json.dump(out, f, indent=2)
    print(f"\nSaved full churn vs CAGR sweep → {OUT_PATH}")


if __name__ == "__main__":
    main()
