"""
experiment_runner.py
====================
Systematic, multi-stage backtest harness on the survivorship-bias-free NSE panel:
  --stage audit     : Survivorship bias, ETF leakage, tax/slippage, and live-parity audit
  --stage ablation  : Single-factor ablations (scoring, horizon, cadence, regime, sizing, caps)
  --stage combo     : Walk-forward IS/OOS + Top-25 IC validation of combined improvements
  --stage all       : Run all stages and save backtest/data/experiment_results.json
"""

import argparse
import gc
import gzip
import json
import math
import os
import pickle
import sys
import time
from datetime import datetime

sys.path.insert(0, os.path.dirname(__file__))
from engine import (
    DEFAULT_PARAMS,
    build_prefix_sums,
    mean,
    run_backtest,
    score_stock,
    _apply_cross_sectional_scoring,
)

DATA_DIR = os.path.join(os.path.dirname(__file__), "..", "data")
PANEL_PATH = os.path.join(DATA_DIR, "nse_panel.pkl.gz")
OLD_COMPACT_PATH = os.path.join(DATA_DIR, "backtest_data_compact.json.gz")
OUT_PATH = os.path.join(DATA_DIR, "experiment_results.json")


def load_clean_panel():
    with gzip.open(PANEL_PATH, "rb") as f:
        return pickle.load(f)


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
    return {
        "cagr": round(cagr, 1),
        "maxDrawdown": round(maxdd, 1),
        "years": round(yrs, 1),
        "startDate": sub[0]["date"],
        "endDate": sub[-1]["date"],
    }


def summarize_bt(label, bt, elapsed):
    m = bt["metrics"]
    ec = bt["fullEquityCurve"]
    return {
        "label": label,
        "cagr": float(m["cagr"]),
        "maxDrawdown": float(m["maxDrawdown"]),
        "sharpe": float(m["sharpe"]),
        "sortino": float(m["sortino"]),
        "calmar": float(m["calmar"]),
        "ulcerIndex": float(m["ulcerIndex"]),
        "winRate": m["winRate"],
        "totalTrades": int(m["totalTrades"]),
        "annualTurnoverPct": float(m["annualTurnoverPct"]),
        "stcgSharePct": float(m["stcgSharePct"]),
        "totalTaxPaid": float(m["totalTaxPaid"]),
        "delistedExits": int(m["delistedExits"]),
        "years": float(m["years"]),
        "is_2015_2020": subperiod_stats(ec, "2015-01-01", "2020-12-31"),
        "oos_2021_2026": subperiod_stats(ec, "2021-01-01", "2026-12-31"),
        "secs": round(elapsed, 1),
    }


def print_table(title, rows):
    print(f"\n{'='*118}")
    print(f"  {title}")
    print(f"{'='*118}")
    print(
        f"{'Config':<36} {'CAGR%':>6} {'MaxDD%':>7} {'Sharpe':>7} {'Sortino':>8} "
        f"{'Calmar':>7} {'Turn%':>6} {'STCG%':>6} {'OOS21+%':>8} {'Delist':>7} {'Time':>6}"
    )
    print("-" * 118)
    for r in rows:
        oos = f"{r['oos_2021_2026']['cagr']:.1f}%" if r.get("oos_2021_2026") else "N/A"
        print(
            f"{r['label']:<36} {r['cagr']:>6.1f} {r['maxDrawdown']:>7.1f} {r['sharpe']:>7.2f} "
            f"{r['sortino']:>8.2f} {r['calmar']:>7.2f} {r['annualTurnoverPct']:>6.0f} "
            f"{r['stcgSharePct']:>6.0f} {oos:>8} {r['delistedExits']:>7} {r['secs']:>5.1f}s"
        )


def compute_ic_diagnostics(panel, params, sample_every=20, fwd_days=20):
    """Compute Spearman Rank IC (all & top-25) and quartile forward returns."""
    stocks = panel["stocks"]
    indices = panel["indices"]
    nifty = indices.get("NIFTY_50", [])
    bench_map = {c["date"]: i for i, c in enumerate(nifty)}
    bench_rets = [0.0]
    for i in range(1, len(nifty)):
        p0, p1 = nifty[i - 1]["close"], nifty[i]["close"]
        bench_rets.append((p1 - p0) / p0 if p0 > 0 else 0.0)

    all_dates = sorted({c["date"] for cands in stocks.values() for c in cands})
    idx_map = {
        sym: {"candles": cands, "dm": {c["date"]: i for i, c in enumerate(cands)}, "ps": build_prefix_sums(cands)}
        for sym, cands in stocks.items()
        if len(cands) >= 250
    }

    def spearman(ranks, fwds):
        n = len(ranks)
        if n < 8:
            return None
        order = sorted(range(n), key=lambda i: fwds[i], reverse=True)
        rr = [0] * n
        for pos, idx in enumerate(order):
            rr[idx] = pos + 1
        d2 = sum((ranks[i] - rr[i]) ** 2 for i in range(n))
        return 1.0 - 6.0 * d2 / (n * (n * n - 1))

    ic_all, ic_top25 = [], []
    buckets = {"Q1 (1-12)": [], "Q2 (13-25)": [], "Q3 (26-50)": [], "Q4 (51-100)": []}

    for di in range(300, len(all_dates) - fwd_days, sample_every):
        d = all_dates[di]
        fd = all_dates[di + fwd_days]
        scores = []
        for sym, si in idx_map.items():
            ci = si["dm"].get(d)
            if ci is None:
                continue
            res = score_stock(si["candles"], ci, params, si["ps"], symbol=sym, bench_date_map=bench_map, bench_returns_by_idx=bench_rets)
            if res:
                scores.append({"symbol": sym, **res})
        if len(scores) < 25:
            continue
        _apply_cross_sectional_scoring(scores, params)
        scores.sort(key=lambda s: -s["composite"])
        for rank, s in enumerate(scores, 1):
            s["rank"] = rank

        pts = []
        for s in scores:
            si = idx_map[s["symbol"]]
            ci_n, ci_f = si["dm"].get(d), si["dm"].get(fd)
            if ci_n is None or ci_f is None:
                continue
            pn, pf = si["candles"][ci_n]["close"], si["candles"][ci_f]["close"]
            if pn <= 0:
                continue
            fr = (pf - pn) / pn
            pts.append((s["rank"], fr))
            if s["rank"] <= 12:
                buckets["Q1 (1-12)"].append(fr)
            elif s["rank"] <= 25:
                buckets["Q2 (13-25)"].append(fr)
            elif s["rank"] <= 50:
                buckets["Q3 (26-50)"].append(fr)
            elif s["rank"] <= 100:
                buckets["Q4 (51-100)"].append(fr)

        if len(pts) >= 15:
            ic = spearman([p[0] for p in pts], [p[1] for p in pts])
            if ic is not None:
                ic_all.append(ic)
            top25 = [p for p in pts if p[0] <= 25]
            ic25 = spearman([p[0] for p in top25], [p[1] for p in top25])
            if ic25 is not None:
                ic_top25.append(ic25)

    return {
        "avgIC_all": round(mean(ic_all), 4),
        "avgIC_top25": round(mean(ic_top25), 4),
        "icPositivePct": round(sum(1 for x in ic_all if x > 0) / max(len(ic_all), 1) * 100, 1),
        "periods": len(ic_all),
        "quartilesPct": {k: round(mean(v) * 100, 2) if v else None for k, v in buckets.items()},
    }


def run_audit(panel):
    """Stage 0: Quantify survivorship bias, tax/slippage drag, and live-vs-backtest rule drift."""
    stocks = panel["stocks"]
    isin_meta = panel["isin_meta"]
    nifty = panel["indices"].get("NIFTY_50", [])
    start_panel = panel["meta"]["start_date"]

    rows = []

    # 1. Old survivor-only Upstox dataset trimmed to same window (if available)
    if os.path.exists(OLD_COMPACT_PATH):
        with gzip.open(OLD_COMPACT_PATH, "rb") as f:
            old_raw = json.load(f)
        old_stocks = {
            sym: [c for c in cands if c["date"] >= start_panel]
            for sym, cands in old_raw.get("stocks", {}).items()
            if any(c["date"] >= start_panel for c in cands)
        }
        old_nifty = [c for c in old_raw.get("indices", {}).get("NIFTY_50", []) if c["date"] >= start_panel]
        old_end = old_nifty[-1]["date"] if old_nifty else "2026-03-27"
        t0 = time.time()
        p_old = {**DEFAULT_PARAMS, "enforceSeriesFilter": False, "enforcePointInTimeMcap": False}
        bt_old = run_backtest(old_stocks, old_nifty, p_old)
        rows.append(summarize_bt("0. Old Upstox (Survivor, to Mar26)", bt_old, time.time() - t0))
        print(f"  [audit] {rows[-1]['label']}: {rows[-1]['cagr']}% ({rows[-1]['secs']}s)", flush=True)

        # Same-end-date Clean NSE comparison (matched to 2026-03-27)
        clean_to_mar26 = {
            isin: [c for c in cands if c["date"] <= old_end]
            for isin, cands in stocks.items()
            if cands and cands[0]["date"] <= old_end
        }
        t0 = time.time()
        p_clean_match = {
            **DEFAULT_PARAMS,
            "enforceSeriesFilter": True,
            "enforcePointInTimeMcap": True,
            "mcapMinCr": 1500,
        }
        bt_clean_m = run_backtest(clean_to_mar26, old_nifty, p_clean_match, isin_meta=isin_meta)
        rows.append(summarize_bt("1a. Clean NSE (Matched to Mar26)", bt_clean_m, time.time() - t0))
        print(f"  [audit] {rows[-1]['label']}: {rows[-1]['cagr']}% ({rows[-1]['secs']}s)", flush=True)
        del old_raw, old_stocks, clean_to_mar26
        gc.collect()

    # 2. Clean NSE panel — exact baseline rules (No Tax, Flat 0.2%, full Dec26)
    t0 = time.time()
    p_clean_notax = {
        **DEFAULT_PARAMS,
        "enforceSeriesFilter": True,
        "enforcePointInTimeMcap": True,
        "mcapMinCr": 1500,
    }
    bt_clean = run_backtest(stocks, nifty, p_clean_notax, isin_meta=isin_meta)
    rows.append(summarize_bt("1b. Clean NSE (Flat 0.2%, to Dec26)", bt_clean, time.time() - t0))
    print(f"  [audit] {rows[-1]['label']}: {rows[-1]['cagr']}% ({rows[-1]['secs']}s)", flush=True)

    # 3. Clean NSE panel + Realistic Indian Slippage + STCG/LTCG Tax
    t0 = time.time()
    p_real = {
        **p_clean_notax,
        "slippageModel": "indian_realistic",
        "taxEnabled": True,
        "circuitDelayEnabled": True,
    }
    bt_real = run_backtest(stocks, nifty, p_real, isin_meta=isin_meta)
    rows.append(summarize_bt("2. Clean NSE + Real Cost & Tax", bt_real, time.time() - t0))
    print(f"  [audit] {rows[-1]['label']}: {rows[-1]['cagr']}% ({rows[-1]['secs']}s)", flush=True)

    # 4. Live-Parity Rules (Rank > 70, <200DMA solo, 25% trailing stop) + Real Cost & Tax
    t0 = time.time()
    p_live = {
        **p_real,
        "exitRankMultiplier": 2.8,  # 25 * 2.8 = 70
        "exitFilterMode": "dma200_only",
        "trailingStopPct": 25.0,
    }
    bt_live = run_backtest(stocks, nifty, p_live, isin_meta=isin_meta)
    rows.append(summarize_bt("3. Live Rules (Rank>70, 200DMA, 25%DD)", bt_live, time.time() - t0))
    print(f"  [audit] {rows[-1]['label']}: {rows[-1]['cagr']}% ({rows[-1]['secs']}s)", flush=True)

    print_table("STAGE 0: SURVIVORSHIP BIAS, COST/TAX & LIVE-PARITY AUDIT", rows)
    return rows


def get_realistic_base():
    return {
        **DEFAULT_PARAMS,
        "enforceSeriesFilter": True,
        "enforcePointInTimeMcap": True,
        "mcapMinCr": 1500,
        "slippageModel": "indian_realistic",
        "taxEnabled": True,
        "circuitDelayEnabled": True,
    }


def run_ablation(panel):
    """Stage 1: Single-factor ablations against realistic bias-free baseline."""
    stocks = panel["stocks"]
    isin_meta = panel["isin_meta"]
    nifty = panel["indices"].get("NIFTY_50", [])
    base = get_realistic_base()

    experiments = [
        ("Baseline (Raw Sharpe, Weekly, Tax)", {}),
        # Scoring variants
        ("Score: Z-Score Sharpe (clip=3)", {"scoreMethod": "zscore_sharpe", "zscoreClip": 3.0}),
        ("Score: Residual Sharpe (vs NIFTY50)", {"scoreMethod": "residual_sharpe", "zscoreNormalize": True}),
        ("Score: FIP-Adjusted Sharpe", {"scoreMethod": "fip_sharpe", "fipPenalty": 0.5}),
        ("Score: Z-Score + FIP Blend", {"scoreMethod": "zscore_sharpe", "fipZWeight": 0.25}),
        ("Horizon: Balanced (Skip1m all)", {"horizonProfile": "balanced"}),
        ("Horizon: Intermediate (12-7 + 6-1)", {"horizonProfile": "intermediate", "scoreMethod": "zscore_sharpe"}),
        # Cadence & Exit Hysteresis
        ("Cadence: Biweekly Rebalance", {"rebalanceFreq": "biweekly"}),
        ("Cadence: Monthly Rebalance", {"rebalanceFreq": "monthly"}),
        ("Exit: Rank>50 Confirm x2 (Weekly)", {"exitRankConfirmChecks": 2}),
        ("Exit: Rank>50 Confirm x2 (Biweekly)", {"rebalanceFreq": "biweekly", "exitRankConfirmChecks": 2}),
        # Regime / Volatility Controls (6% liquid yield on parked cash)
        ("Regime: Vol Target 18% (Port Vol)", {"regimeMode": "vol_target", "volTargetPct": 18.0, "cashYieldPct": 6.0}),
        ("Regime: Vol Target 22% (Port Vol)", {"regimeMode": "vol_target", "volTargetPct": 22.0, "cashYieldPct": 6.0}),
        ("Regime: Breadth Throttle (25-55%)", {"regimeMode": "breadth_throttle", "cashYieldPct": 6.0}),
        # Sizing & Concentration
        ("Sizing: Inverse-Vol (20d ATR/Std)", {"sizingMode": "inv_vol"}),
        ("Cap: Max Drift 15% + Sector<=5", {"maxDriftWeightPct": 15.0, "maxSectorSlots": 5}),
        ("Universe: Top 750 Mcap + Vol>=2Cr", {"mcapTopN": 750, "volumeThresholdCr": 2.0}),
    ]

    rows = []
    for label, ov in experiments:
        t0 = time.time()
        bt = run_backtest(stocks, nifty, {**base, **ov}, isin_meta=isin_meta)
        r = summarize_bt(label, bt, time.time() - t0)
        rows.append(r)
        print(f"  [ablation] {r['label']}: CAGR={r['cagr']}% DD={r['maxDrawdown']}% Sharpe={r['sharpe']} ({r['secs']}s)", flush=True)

    print_table("STAGE 1: SINGLE-FACTOR ABLATIONS (BIAS-FREE + REAL COST + TAX)", rows)
    return rows


def run_combo(panel):
    """Stage 2: Combined orthogonal upgrades + IC monotonicity validation."""
    stocks = panel["stocks"]
    isin_meta = panel["isin_meta"]
    nifty = panel["indices"].get("NIFTY_50", [])
    base = get_realistic_base()

    combos = [
        ("0. Realistic Baseline", {}),
        (
            "1. Residual Z-Sharpe (Winner #1)",
            {
                "scoreMethod": "residual_sharpe",
                "zscoreNormalize": True,
            },
        ),
        (
            "2. Residual Z-Sharpe + Monthly",
            {
                "scoreMethod": "residual_sharpe",
                "zscoreNormalize": True,
                "rebalanceFreq": "monthly",
            },
        ),
        (
            "3. Residual Z-Sharpe + Weekly Confirm x2",
            {
                "scoreMethod": "residual_sharpe",
                "zscoreNormalize": True,
                "exitRankConfirmChecks": 2,
            },
        ),
        (
            "4. Residual Z-Sharpe + Monthly + Caps",
            {
                "scoreMethod": "residual_sharpe",
                "zscoreNormalize": True,
                "rebalanceFreq": "monthly",
                "maxSectorSlots": 5,
                "maxDriftWeightPct": 15.0,
            },
        ),
        (
            "5. Z-Score Sharpe + Monthly + Caps",
            {
                "scoreMethod": "zscore_sharpe",
                "zscoreClip": 3.0,
                "rebalanceFreq": "monthly",
                "maxSectorSlots": 5,
                "maxDriftWeightPct": 15.0,
            },
        ),
        (
            "6. Z-Score + FIP(mult) + Monthly + Caps",
            {
                "scoreMethod": "fip_sharpe",
                "fipPenalty": 0.5,
                "zscoreNormalize": True,
                "rebalanceFreq": "monthly",
                "maxSectorSlots": 5,
                "maxDriftWeightPct": 15.0,
            },
        ),
    ]

    rows = []
    for label, ov in combos:
        t0 = time.time()
        bt = run_backtest(stocks, nifty, {**base, **ov}, isin_meta=isin_meta)
        r = summarize_bt(label, bt, time.time() - t0)
        rows.append(r)
        print(f"  [combo] {r['label']}: CAGR={r['cagr']}% DD={r['maxDrawdown']}% Sharpe={r['sharpe']} ({r['secs']}s)", flush=True)

    print_table("STAGE 2: COMBINED CANDIDATE PORTFOLIOS", rows)

    print("\nComputing Rank IC & Quartile Diagnostics (Baseline vs Z-Sharpe+FIP vs Residual)...")
    ic_summary = {
        "raw_sharpe": compute_ic_diagnostics(panel, base),
        "zscore_fip": compute_ic_diagnostics(panel, {**base, "scoreMethod": "zscore_sharpe", "fipZWeight": 0.25}),
        "residual_z": compute_ic_diagnostics(panel, {**base, "scoreMethod": "residual_sharpe", "zscoreNormalize": True}),
    }
    print(json.dumps(ic_summary, indent=2))
    return {"combos": rows, "ic": ic_summary}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--stage", choices=["audit", "ablation", "combo", "all"], default="all")
    args = parser.parse_args()

    print(f"Loading survivorship-bias-free panel from {PANEL_PATH}...", flush=True)
    t0 = time.time()
    panel = load_clean_panel()
    meta = panel["meta"]
    print(
        f"Loaded {meta['total_isins']} ISINs ({meta['delisted_or_inactive_isins']} delisted/inactive), "
        f"{meta['trading_days']} days ({meta['start_date']} → {meta['end_date']}) in {time.time()-t0:.1f}s",
        flush=True,
    )

    existing = {}
    if os.path.exists(OUT_PATH):
        with open(OUT_PATH, "r") as f:
            existing = json.load(f)
    existing["meta"] = meta
    if args.stage in ("audit", "all"):
        existing["audit"] = run_audit(panel)
    if args.stage in ("ablation", "all"):
        existing["ablation"] = run_ablation(panel)
    if args.stage in ("combo", "all"):
        existing["combo"] = run_combo(panel)

    with open(OUT_PATH, "w") as f:
        json.dump(existing, f, indent=2)
    print(f"\nSaved experiment results → {OUT_PATH}")


if __name__ == "__main__":
    main()
