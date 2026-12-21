"""
expanded_combinations_sweep.py
==============================
Runs 64 new modern (2016-2026) strategy combinations AND 11 new 26-year (2001-2026)
full-history archetypes across scoring blends, horizons, portfolio sizes (10..30),
inverse-vol sizing, regime filters (vol-target, breadth throttle, NIFTY DMA cash),
exit mechanics (min-hold, R>75/100, confirm x3, stops), and universe tiers.

Memory-lean two-phase execution (--phase modern | full) avoids CoW swapping on 16GB RAM:
  - Phase 'modern': keeps ONLY 2015-2026 candles, runs Pool(3), writes churn_cagr_results.json
  - Phase 'full':   runs Pool(2) on 2000-2026 panel, writes full_history_2000_2026_results.json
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
CHURN_PATH = os.path.join(DATA_DIR, "churn_cagr_results.json")
FULL_PATH = os.path.join(DATA_DIR, "full_history_2000_2026_results.json")

_G = {}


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


def _worker_modern(task):
    label, grp, category, ov, extra_meta = task
    t0 = time.time()
    params = {**_G["base_modern"], **ov}
    bt = run_backtest(_G["stocks_15"], _G["nifty_15"], params, isin_meta=_G["isin_meta"])
    elapsed = round(time.time() - t0, 1)
    m = bt["metrics"]
    ec = bt["fullEquityCurve"]
    res = {
        "label": label,
        "group": grp,
        "category": category,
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
        "secs": elapsed,
        "overrides": ov,
    }
    if extra_meta:
        res.update(extra_meta)
    return res


def _worker_full(task):
    mode, label, category, ov = task
    t0 = time.time()
    params = {**_G["base_full"], **ov}
    bt = run_backtest(_G["stocks_full"], _G["nifty_full"], params, isin_meta=_G["isin_meta"])
    elapsed = round(time.time() - t0, 1)
    m = bt["metrics"]
    ec = bt["fullEquityCurve"]
    res = {
        "label": label,
        "category": category,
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
        "secs": elapsed,
        "overrides": ov,
    }
    return mode, res


def build_modern_specs():
    cap_ov = {"maxDriftWeightPct": 15.0, "maxSectorSlots": 5}
    rz = {"scoreMethod": "residual_sharpe", "zscoreNormalize": True}
    z3 = {"scoreMethod": "zscore_sharpe", "zscoreClip": 3.0}
    live = {"exitRankMultiplier": 2.8, "exitFilterMode": "dma200_only", "trailingStopPct": 25.0}

    specs = []

    def add(label, grp, category, ov, extra=None):
        specs.append((label, grp, category, ov, extra or {}))

    # 1. Scoring Blends, FIP Smoothness & Horizon Profiles (14 cases)
    add("Z3+FIP.25 | W | R>50 | OR", "grid", "scoring_horizon", {**z3, "fipZWeight": 0.25, "rebalanceFreq": "weekly"})
    add("Z3+FIP.25 | BW | R>50 | Caps", "caps", "scoring_horizon", {**z3, "fipZWeight": 0.25, "rebalanceFreq": "biweekly", **cap_ov})
    add("Z3+FIP.25 | M | R>50 | Caps", "caps", "scoring_horizon", {**z3, "fipZWeight": 0.25, "rebalanceFreq": "monthly", **cap_ov})
    add("ResidZ+FIP.25 | W | R>50 | Caps", "caps", "scoring_horizon", {**rz, "fipZWeight": 0.25, "rebalanceFreq": "weekly", **cap_ov})
    add("ResidZ+FIP.25 | BW | R>50 | Caps", "caps", "scoring_horizon", {**rz, "fipZWeight": 0.25, "rebalanceFreq": "biweekly", **cap_ov})
    add("ResidZ+FIP.25 | M | R>50 | Caps", "caps", "scoring_horizon", {**rz, "fipZWeight": 0.25, "rebalanceFreq": "monthly", **cap_ov})
    add("FIP-Mult+Z | BW | R>50 | Caps", "caps", "scoring_horizon", {"scoreMethod": "fip_sharpe", "fipPenalty": 0.5, "zscoreNormalize": True, "rebalanceFreq": "biweekly", **cap_ov})
    add("ResidZ+ATH20% | BW | R>50 | Caps", "caps", "scoring_horizon", {**rz, "sharpeWeight": 0.80, "proximityWeight": 0.20, "rebalanceFreq": "biweekly", **cap_ov})
    add("ResidZ+ATH30% | M | R>50 | Caps", "caps", "scoring_horizon", {**rz, "sharpeWeight": 0.70, "proximityWeight": 0.30, "rebalanceFreq": "monthly", **cap_ov})
    add("ResidZ | Balanced | BW | Caps", "caps", "scoring_horizon", {**rz, "horizonProfile": "balanced", "rebalanceFreq": "biweekly", **cap_ov})
    add("ResidZ | Balanced | M | Caps", "caps", "scoring_horizon", {**rz, "horizonProfile": "balanced", "rebalanceFreq": "monthly", **cap_ov})
    add("ResidZ | Interm(12-7+6-1) | BW | Caps", "caps", "scoring_horizon", {**rz, "horizonProfile": "intermediate", "rebalanceFreq": "biweekly", **cap_ov})
    add("ResidZ | Interm(12-7+6-1) | M | Caps", "caps", "scoring_horizon", {**rz, "horizonProfile": "intermediate", "rebalanceFreq": "monthly", **cap_ov})
    add("ResidZ | Skip=0m | BW | Caps", "caps", "scoring_horizon", {**rz, "skipMonths": 0, "rebalanceFreq": "biweekly", **cap_ov})

    # 2. Portfolio Concentration (N=10..30) & Inverse-Vol Sizing (14 cases)
    add("ResidZ | BW | N=10 | Caps(18%,3s)", "caps", "portfolio_sizing", {**rz, "rebalanceFreq": "biweekly", "portfolioSize": 10, "maxDriftWeightPct": 18.0, "maxSectorSlots": 3})
    add("ResidZ | BW | N=15 | Caps(15%,4s)", "caps", "portfolio_sizing", {**rz, "rebalanceFreq": "biweekly", "portfolioSize": 15, "maxDriftWeightPct": 15.0, "maxSectorSlots": 4})
    add("ResidZ | BW | N=20 | Caps(15%,4s)", "caps", "portfolio_sizing", {**rz, "rebalanceFreq": "biweekly", "portfolioSize": 20, "maxDriftWeightPct": 15.0, "maxSectorSlots": 4})
    add("ResidZ | BW | N=30 | Caps(12%,6s)", "caps", "portfolio_sizing", {**rz, "rebalanceFreq": "biweekly", "portfolioSize": 30, "maxDriftWeightPct": 12.0, "maxSectorSlots": 6})
    add("ResidZ | M | N=15 | Caps(15%,4s)", "caps", "portfolio_sizing", {**rz, "rebalanceFreq": "monthly", "portfolioSize": 15, "maxDriftWeightPct": 15.0, "maxSectorSlots": 4})
    add("ResidZ | M | N=20 | Caps(15%,4s)", "caps", "portfolio_sizing", {**rz, "rebalanceFreq": "monthly", "portfolioSize": 20, "maxDriftWeightPct": 15.0, "maxSectorSlots": 4})
    add("ResidZ | M | N=30 | Caps(12%,6s)", "caps", "portfolio_sizing", {**rz, "rebalanceFreq": "monthly", "portfolioSize": 30, "maxDriftWeightPct": 12.0, "maxSectorSlots": 6})
    add("Raw | W | N=15 | OR", "grid", "portfolio_sizing", {"scoreMethod": "raw_sharpe", "rebalanceFreq": "weekly", "portfolioSize": 15})
    add("Raw | BW | N=20 | OR", "grid", "portfolio_sizing", {"scoreMethod": "raw_sharpe", "rebalanceFreq": "biweekly", "portfolioSize": 20})
    add("ResidZ | W | InvVol | Caps", "caps", "portfolio_sizing", {**rz, "rebalanceFreq": "weekly", "sizingMode": "inv_vol", **cap_ov})
    add("ResidZ | BW | InvVol | Caps", "caps", "portfolio_sizing", {**rz, "rebalanceFreq": "biweekly", "sizingMode": "inv_vol", **cap_ov})
    add("ResidZ | M | InvVol | Caps", "caps", "portfolio_sizing", {**rz, "rebalanceFreq": "monthly", "sizingMode": "inv_vol", **cap_ov})
    add("ResidZ | BW | N=20 | InvVol | Caps", "caps", "portfolio_sizing", {**rz, "rebalanceFreq": "biweekly", "portfolioSize": 20, "sizingMode": "inv_vol", "maxDriftWeightPct": 15.0, "maxSectorSlots": 4})
    add("ResidZ | BW | TightCaps(10%,4s)", "caps", "portfolio_sizing", {**rz, "rebalanceFreq": "biweekly", "maxDriftWeightPct": 10.0, "maxSectorSlots": 4})

    # 3. Regime Filters & Crash Protection (6% Liquid ETF Cash Yield) (10 cases)
    add("ResidZ | BW | Caps + VolTgt15%", "regime", "regime_protection", {**rz, "rebalanceFreq": "biweekly", **cap_ov, "regimeMode": "vol_target", "volTargetPct": 15.0, "minEquityExposure": 0.30, "cashYieldPct": 6.0})
    add("ResidZ | BW | Caps + VolTgt18%", "regime", "regime_protection", {**rz, "rebalanceFreq": "biweekly", **cap_ov, "regimeMode": "vol_target", "volTargetPct": 18.0, "minEquityExposure": 0.35, "cashYieldPct": 6.0})
    add("ResidZ | BW | Caps + VolTgt22%", "regime", "regime_protection", {**rz, "rebalanceFreq": "biweekly", **cap_ov, "regimeMode": "vol_target", "volTargetPct": 22.0, "minEquityExposure": 0.35, "cashYieldPct": 6.0})
    add("ResidZ | BW | Caps + IndexVol18%", "regime", "regime_protection", {**rz, "rebalanceFreq": "biweekly", **cap_ov, "regimeMode": "vol_target", "volTargetSource": "index", "volTargetPct": 18.0, "minEquityExposure": 0.35, "cashYieldPct": 6.0})
    add("ResidZ | BW | Caps + Breadth(25-55)", "regime", "regime_protection", {**rz, "rebalanceFreq": "biweekly", **cap_ov, "regimeMode": "breadth_throttle", "minEquityExposure": 0.35, "cashYieldPct": 6.0})
    add("ResidZ | M | Caps + Breadth(25-55)", "regime", "regime_protection", {**rz, "rebalanceFreq": "monthly", **cap_ov, "regimeMode": "breadth_throttle", "minEquityExposure": 0.35, "cashYieldPct": 6.0})
    add("ResidZ | BW | Caps + NIFTY 200DMA", "regime", "regime_protection", {**rz, "rebalanceFreq": "biweekly", **cap_ov, "regimeMode": "binary_ma", "cashCallMA": 200, "cashYieldPct": 6.0})
    add("ResidZ | BW | Caps + NIFTY 150DMA", "regime", "regime_protection", {**rz, "rebalanceFreq": "biweekly", **cap_ov, "regimeMode": "binary_ma", "cashCallMA": 150, "cashYieldPct": 6.0})
    add("ResidZ | BW | Caps + NIFTY 50DMA", "regime", "regime_protection", {**rz, "rebalanceFreq": "biweekly", **cap_ov, "regimeMode": "binary_ma", "cashCallMA": 50, "cashYieldPct": 6.0})
    add("Current Live + NIFTY 200DMA", "regime", "regime_protection", {**live, "regimeMode": "binary_ma", "cashCallMA": 200, "cashYieldPct": 6.0})

    # 4. Exit Mechanics, Min-Hold LTCG & Churn Control (12 cases)
    add("ResidZ | BW | MinHold4w | Caps", "exit_rule", "exit_tax_churn", {**rz, "rebalanceFreq": "biweekly", "minHoldWeeks": 4, **cap_ov})
    add("ResidZ | BW | MinHold8w | Caps", "exit_rule", "exit_tax_churn", {**rz, "rebalanceFreq": "biweekly", "minHoldWeeks": 8, **cap_ov})
    add("ResidZ | M | MinHold8w | Caps", "exit_rule", "exit_tax_churn", {**rz, "rebalanceFreq": "monthly", "minHoldWeeks": 8, **cap_ov})
    add("ResidZ | M | MinHold12w | Caps", "exit_rule", "exit_tax_churn", {**rz, "rebalanceFreq": "monthly", "minHoldWeeks": 12, **cap_ov})
    add("ResidZ | BW | R>75 | Caps", "exit_rule", "exit_tax_churn", {**rz, "rebalanceFreq": "biweekly", "exitRankMultiplier": 3.0, **cap_ov})
    add("ResidZ | M | R>75 | Caps", "exit_rule", "exit_tax_churn", {**rz, "rebalanceFreq": "monthly", "exitRankMultiplier": 3.0, **cap_ov})
    add("ResidZ | M | R>100 | Caps", "exit_rule", "exit_tax_churn", {**rz, "rebalanceFreq": "monthly", "exitRankMultiplier": 4.0, **cap_ov})
    add("ResidZ | BW | Confirm x3 | Caps", "exit_rule", "exit_tax_churn", {**rz, "rebalanceFreq": "biweekly", "exitRankConfirmChecks": 3, **cap_ov})
    add("ResidZ | BW | Caps + 30% Stop", "exit_rule", "exit_tax_churn", {**rz, "rebalanceFreq": "biweekly", "trailingStopPct": 30.0, **cap_ov})
    add("ResidZ | BW | Caps + 35% Stop", "exit_rule", "exit_tax_churn", {**rz, "rebalanceFreq": "biweekly", "trailingStopPct": 35.0, **cap_ov})
    add("Current Live | 35% DD Stop", "isolation", "exit_tax_churn", {**live, "trailingStopPct": 35.0})
    add("Current Live | MinHold 4w", "isolation", "exit_tax_churn", {**live, "minHoldWeeks": 4})

    # 5. Universe & Liquidity Tiers (on ResidZ | BW | R>50 | Caps) (8 cases)
    bw_caps = {**rz, "rebalanceFreq": "biweekly", **cap_ov}
    add("Univ: Mcap>=500Cr (Vol>=0.5Cr)", "universe", "universe_tiers", {**bw_caps, "mcapMinCr": 500, "volumeThresholdCr": 0.5})
    add("Univ: Mcap>=3000Cr (Vol>=2Cr)", "universe", "universe_tiers", {**bw_caps, "mcapMinCr": 3000, "volumeThresholdCr": 2.0})
    add("Univ: Mcap>=5000Cr (Vol>=3Cr)", "universe", "universe_tiers", {**bw_caps, "mcapMinCr": 5000, "volumeThresholdCr": 3.0})
    add("Univ: Top-500 (Vol>=1Cr)", "universe", "universe_tiers", {**bw_caps, "mcapMinCr": 0, "mcapTopN": 500, "volumeThresholdCr": 1.0})
    add("Univ: Top-750 (Vol>=0.5Cr)", "universe", "universe_tiers", {**bw_caps, "mcapMinCr": 0, "mcapTopN": 750, "volumeThresholdCr": 0.5})
    add("Univ: Top-1000 (Vol>=0.5Cr)", "universe", "universe_tiers", {**bw_caps, "mcapMinCr": 0, "mcapTopN": 1000, "volumeThresholdCr": 0.5})
    add("Univ: ATH 5y Lookback", "universe", "universe_tiers", {**bw_caps, "athWindow": "5y"})
    add("Univ: High Liq (Vol>=5Cr)", "universe", "universe_tiers", {**bw_caps, "volumeThresholdCr": 5.0})

    # 6. Multi-Factor Super Combos (6 cases)
    add("Combo: ResidZ+FIP.25 | BW | InvVol | Caps", "caps", "hybrid_combos", {**rz, "fipZWeight": 0.25, "rebalanceFreq": "biweekly", "sizingMode": "inv_vol", **cap_ov})
    add("Combo: ResidZ+FIP.25 | M | R>60 | InvVol | Caps", "caps", "hybrid_combos", {**rz, "fipZWeight": 0.25, "rebalanceFreq": "monthly", "exitRankMultiplier": 2.4, "sizingMode": "inv_vol", **cap_ov})
    add("Combo: ResidZ+FIP.25 | BW | N=20 | InvVol | Caps", "caps", "hybrid_combos", {**rz, "fipZWeight": 0.25, "rebalanceFreq": "biweekly", "portfolioSize": 20, "sizingMode": "inv_vol", "maxDriftWeightPct": 15.0, "maxSectorSlots": 4})
    add("Combo: ResidZ | BW | N=20 | VolTgt18% | Caps", "regime", "hybrid_combos", {**rz, "rebalanceFreq": "biweekly", "portfolioSize": 20, "regimeMode": "vol_target", "volTargetPct": 18.0, "minEquityExposure": 0.35, "cashYieldPct": 6.0, "maxDriftWeightPct": 15.0, "maxSectorSlots": 4})
    add("Combo: ResidZ | BW | N=15 | MinHold4w | Caps", "caps", "hybrid_combos", {**rz, "rebalanceFreq": "biweekly", "portfolioSize": 15, "minHoldWeeks": 4, "maxDriftWeightPct": 15.0, "maxSectorSlots": 4})
    add("Combo: ResidZ | M | MinHold8w | R>75 | Caps", "exit_rule", "hybrid_combos", {**rz, "rebalanceFreq": "monthly", "minHoldWeeks": 8, "exitRankMultiplier": 3.0, **cap_ov})

    return specs


def build_full_history_new_configs():
    cap_ov = {"maxDriftWeightPct": 15.0, "maxSectorSlots": 5}
    rz = {"scoreMethod": "residual_sharpe", "zscoreNormalize": True}
    return [
        ("ResidZ+FIP.25 | BW | R>50 | Caps", "scoring_horizon", {**rz, "fipZWeight": 0.25, "rebalanceFreq": "biweekly", **cap_ov}),
        ("ResidZ+FIP.25 | M | R>60 | Caps", "scoring_horizon", {**rz, "fipZWeight": 0.25, "rebalanceFreq": "monthly", "exitRankMultiplier": 2.4, **cap_ov}),
        ("ResidZ | BW | N=15 | Caps(15%,4s)", "portfolio_sizing", {**rz, "rebalanceFreq": "biweekly", "portfolioSize": 15, "maxDriftWeightPct": 15.0, "maxSectorSlots": 4}),
        ("ResidZ | BW | N=20 | Caps(15%,4s)", "portfolio_sizing", {**rz, "rebalanceFreq": "biweekly", "portfolioSize": 20, "maxDriftWeightPct": 15.0, "maxSectorSlots": 4}),
        ("ResidZ | BW | N=30 | Caps(12%,6s)", "portfolio_sizing", {**rz, "rebalanceFreq": "biweekly", "portfolioSize": 30, "maxDriftWeightPct": 12.0, "maxSectorSlots": 6}),
        ("ResidZ | BW | InvVol | Caps", "portfolio_sizing", {**rz, "rebalanceFreq": "biweekly", "sizingMode": "inv_vol", **cap_ov}),
        ("ResidZ | BW | VolTgt18% | Caps", "regime_protection", {**rz, "rebalanceFreq": "biweekly", "regimeMode": "vol_target", "volTargetPct": 18.0, "minEquityExposure": 0.35, "cashYieldPct": 6.0, **cap_ov}),
        ("ResidZ | BW | Breadth(25-55) | Caps", "regime_protection", {**rz, "rebalanceFreq": "biweekly", "regimeMode": "breadth_throttle", "minEquityExposure": 0.35, "cashYieldPct": 6.0, **cap_ov}),
        ("ResidZ | BW | NIFTY 200DMA | Caps", "regime_protection", {**rz, "rebalanceFreq": "biweekly", "regimeMode": "binary_ma", "cashCallMA": 200, "cashYieldPct": 6.0, **cap_ov}),
        ("ResidZ | M | R>75 | Caps", "exit_tax_churn", {**rz, "rebalanceFreq": "monthly", "exitRankMultiplier": 3.0, **cap_ov}),
        ("ResidZ | M | MinHold8w | Caps", "exit_tax_churn", {**rz, "rebalanceFreq": "monthly", "minHoldWeeks": 8, **cap_ov}),
    ]


def build_top25_missing_full_configs():
    cap_ov = {"maxDriftWeightPct": 15.0, "maxSectorSlots": 5}
    rz = {"scoreMethod": "residual_sharpe", "zscoreNormalize": True}
    return [
        ("ResidZ | M | N=15 | Caps(15%,4s)", "portfolio_sizing", {**rz, "rebalanceFreq": "monthly", "portfolioSize": 15, "maxDriftWeightPct": 15.0, "maxSectorSlots": 4}),
        ("ResidZ | M | N=20 | Caps(15%,4s)", "portfolio_sizing", {**rz, "rebalanceFreq": "monthly", "portfolioSize": 20, "maxDriftWeightPct": 15.0, "maxSectorSlots": 4}),
        ("ResidZ | BW | MinHold8w | Caps", "exit_tax_churn", {**rz, "rebalanceFreq": "biweekly", "minHoldWeeks": 8, **cap_ov}),
        ("ResidZ | M | MinHold12w | Caps", "exit_tax_churn", {**rz, "rebalanceFreq": "monthly", "minHoldWeeks": 12, **cap_ov}),
        ("ResidZ | BW | Caps + NIFTY 50DMA", "regime_protection", {**rz, "rebalanceFreq": "biweekly", **cap_ov, "regimeMode": "binary_ma", "cashCallMA": 50, "cashYieldPct": 6.0}),
        ("ResidZ | BW | Caps + NIFTY 150DMA", "regime_protection", {**rz, "rebalanceFreq": "biweekly", **cap_ov, "regimeMode": "binary_ma", "cashCallMA": 150, "cashYieldPct": 6.0}),
        ("ResidZ | BW | TightCaps(10%,4s)", "portfolio_sizing", {**rz, "rebalanceFreq": "biweekly", "maxDriftWeightPct": 10.0, "maxSectorSlots": 4}),
        ("ResidZ | BW | N=20 | InvVol | Caps", "portfolio_sizing", {**rz, "rebalanceFreq": "biweekly", "portfolioSize": 20, "sizingMode": "inv_vol", "maxDriftWeightPct": 15.0, "maxSectorSlots": 4}),
        ("ResidZ | BW | R>60 | OR", "cadence_matrix", {**rz, "rebalanceFreq": "biweekly", "exitRankMultiplier": 2.4}),
        ("ResidZ | M | R>100 | Caps", "exit_tax_churn", {**rz, "rebalanceFreq": "monthly", "exitRankMultiplier": 4.0, **cap_ov}),
    ]


def build_weekly_n25_configs():
    cap_ov = {"maxDriftWeightPct": 15.0, "maxSectorSlots": 5}
    rz = {"scoreMethod": "residual_sharpe", "zscoreNormalize": True, "rebalanceFreq": "weekly"}
    return [
        ("ResidZ | W | MinHold8w | Caps", "exit_rule", "exit_tax_churn", {**rz, "minHoldWeeks": 8, **cap_ov}),
        ("ResidZ | W | R>60 | Caps(15%,5s)", "caps", "cadence_matrix", {**rz, "exitRankMultiplier": 2.4, **cap_ov}),
        ("ResidZ | W | TightCaps(10%,4s)", "caps", "portfolio_sizing", {**rz, "maxDriftWeightPct": 10.0, "maxSectorSlots": 4}),
        ("ResidZ | W | Caps + NIFTY 150DMA", "regime", "regime_protection", {**rz, **cap_ov, "regimeMode": "binary_ma", "cashCallMA": 150, "cashYieldPct": 6.0}),
        ("ResidZ | W | Caps + NIFTY 200DMA", "regime", "regime_protection", {**rz, **cap_ov, "regimeMode": "binary_ma", "cashCallMA": 200, "cashYieldPct": 6.0}),
    ]


def build_weekly_full_configs():
    cfgs = [(lbl, cat, ov) for lbl, _, cat, ov in build_weekly_n25_configs()]
    cfgs.append(("ResidZ | W | R>60 | OR", "cadence_matrix", {"scoreMethod": "residual_sharpe", "zscoreNormalize": True, "rebalanceFreq": "weekly", "exitRankMultiplier": 2.4}))
    return cfgs


def build_hybrid_n25_configs():
    cap_ov = {"maxDriftWeightPct": 15.0, "maxSectorSlots": 5}
    hyb = lambda w: {"scoreMethod": "hybrid_z_resid", "residWeight": w}
    return [
        ("Hybrid(50Z+50RZ) | BW | R>50 | Caps", "caps", "hybrid_combos", {**hyb(0.50), "rebalanceFreq": "biweekly", **cap_ov}),
        ("Hybrid(30Z+70RZ) | BW | R>50 | Caps", "caps", "hybrid_combos", {**hyb(0.70), "rebalanceFreq": "biweekly", **cap_ov}),
        ("Hybrid(70Z+30RZ) | BW | R>50 | Caps", "caps", "hybrid_combos", {**hyb(0.30), "rebalanceFreq": "biweekly", **cap_ov}),
        ("Hybrid(50Z+50RZ) | W | R>50 | Caps", "caps", "hybrid_combos", {**hyb(0.50), "rebalanceFreq": "weekly", **cap_ov}),
        ("Hybrid(50Z+50RZ) | BW | MinHold8w | Caps", "exit_rule", "hybrid_combos", {**hyb(0.50), "rebalanceFreq": "biweekly", "minHoldWeeks": 8, **cap_ov}),
        ("Hybrid(50Z+50RZ) | M | R>60 | OR", "grid", "hybrid_combos", {**hyb(0.50), "rebalanceFreq": "monthly", "exitRankMultiplier": 2.4}),
        ("Hybrid(50Z+50RZ) | BW | NIFTY 150DMA", "regime", "hybrid_combos", {**hyb(0.50), "rebalanceFreq": "biweekly", **cap_ov, "regimeMode": "binary_ma", "cashCallMA": 150, "cashYieldPct": 6.0}),
    ]


def build_hybrid_full_configs():
    pick_labels = {
        "Hybrid(50Z+50RZ) | BW | R>50 | Caps",
        "Hybrid(30Z+70RZ) | BW | R>50 | Caps",
        "Hybrid(50Z+50RZ) | W | R>50 | Caps",
        "Hybrid(50Z+50RZ) | BW | MinHold8w | Caps",
        "Hybrid(50Z+50RZ) | BW | NIFTY 150DMA",
    }
    return [(lbl, cat, ov) for lbl, _, cat, ov in build_hybrid_n25_configs() if lbl in pick_labels]


def build_sharpe_n25_configs():
    cap_ov = {"maxDriftWeightPct": 15.0, "maxSectorSlots": 5}
    z3 = {"scoreMethod": "zscore_sharpe", "zscoreClip": 3.0}
    raw = {"scoreMethod": "raw_sharpe"}
    return [
        ("Z3 | W | R>50 | Caps(15%,5s)", "caps", "cadence_matrix", {**z3, "rebalanceFreq": "weekly", **cap_ov}),
        ("Z3 | BW | R>50 | Caps(15%,5s)", "caps", "cadence_matrix", {**z3, "rebalanceFreq": "biweekly", **cap_ov}),
        ("Z3 | M | R>50 | Caps(15%,5s)", "caps", "cadence_matrix", {**z3, "rebalanceFreq": "monthly", **cap_ov}),
        ("Z3 | BW | MinHold8w | Caps", "exit_rule", "exit_tax_churn", {**z3, "rebalanceFreq": "biweekly", "minHoldWeeks": 8, **cap_ov}),
        ("Z3 | M | MinHold8w | Caps", "exit_rule", "exit_tax_churn", {**z3, "rebalanceFreq": "monthly", "minHoldWeeks": 8, **cap_ov}),
        ("Z3 | BW | Caps + NIFTY 150DMA", "regime", "regime_protection", {**z3, "rebalanceFreq": "biweekly", **cap_ov, "regimeMode": "binary_ma", "cashCallMA": 150, "cashYieldPct": 6.0}),
        ("Raw | BW | R>50 | Caps(15%,5s)", "caps", "cadence_matrix", {**raw, "rebalanceFreq": "biweekly", **cap_ov}),
        ("Raw | BW | MinHold8w | Caps", "exit_rule", "exit_tax_churn", {**raw, "rebalanceFreq": "biweekly", "minHoldWeeks": 8, **cap_ov}),
    ]


def build_sharpe_full_configs():
    return [(lbl, cat, ov) for lbl, _, cat, ov in build_sharpe_n25_configs()]


def retrofit_category(r):
    if r.get("category"):
        return r["category"]
    grp = r.get("group", "")
    if grp == "baseline":
        return "baseline"
    if grp == "isolation":
        return "exit_tax_churn"
    if grp in ("grid", "caps"):
        return "cadence_matrix"
    return "other"


def run_modern_phase(base_common, workers=3, mode_name="modern"):
    t_start = time.time()
    print(f"[modern] Loading panel from {PANEL_PATH}...", flush=True)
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

    # Free full 2000-2014 data before forking so CoW RAM stays ~400MB!
    del panel, stocks_full, nifty_full
    gc.collect()

    _G["stocks_15"] = stocks_15
    _G["nifty_15"] = nifty_15
    _G["isin_meta"] = isin_meta
    _G["base_modern"] = base_common

    with open(CHURN_PATH) as f:
        churn_existing = json.load(f)

    if mode_name == "weekly_modern":
        new_modern_specs = [(lbl, grp, cat, ov, {}) for lbl, grp, cat, ov in build_weekly_n25_configs()]
    elif mode_name == "hybrid_modern":
        new_modern_specs = [(lbl, grp, cat, ov, {}) for lbl, grp, cat, ov in build_hybrid_n25_configs()]
    elif mode_name == "sharpe_modern":
        new_modern_specs = [(lbl, grp, cat, ov, {}) for lbl, grp, cat, ov in build_sharpe_n25_configs()]
    else:
        new_modern_specs = build_modern_specs()
    new_label_set = {s[0] for s in new_modern_specs}
    kept_modern = []
    seen = set()
    for r in churn_existing["results"]:
        if r["label"] not in new_label_set and r["label"] not in seen:
            r_copy = dict(r)
            r_copy["category"] = retrofit_category(r_copy)
            kept_modern.append(r_copy)
            seen.add(r["label"])

    print(f"[modern] Sliced {len(stocks_15)} ISINs in {time.time()-t_start:.1f}s. Running {len(new_modern_specs)} combinations on {workers} workers...", flush=True)

    ctx = mp.get_context("fork")
    new_modern_results = []
    with ctx.Pool(processes=workers) as pool:
        for i, res in enumerate(pool.imap_unordered(_worker_modern, new_modern_specs), 1):
            new_modern_results.append(res)
            print(
                f"  [modern {i:2d}/{len(new_modern_specs)}] {res['label']:<42} "
                f"CAGR={res['cagr']:>5.1f}% DD={res['maxDrawdown']:>6.1f}% "
                f"Sh={res['sharpe']:.2f} Cal={res['calmar']:.2f} Turn={res['annualTurnoverPct']:>3.0f}% ({res['secs']}s)",
                flush=True,
            )

        spec_order = {s[0]: idx for idx, s in enumerate(new_modern_specs)}
        new_modern_results.sort(key=lambda r: spec_order[r["label"]])
        all_modern = kept_modern + new_modern_results

        standard_runs = [r for r in all_modern if r.get("category") != "universe_tiers"]
        pareto = []
        for r in sorted(standard_runs, key=lambda x: x["annualTurnoverPct"]):
            if not pareto or r["cagr"] > pareto[-1]["cagr"]:
                pareto.append(r)

        dedup_stress = []
        seen_stress_lbl = set()
        for s in churn_existing.get("stress_2x", []):
            if s["label"] not in seen_stress_lbl:
                seen_stress_lbl.add(s["label"])
                dedup_stress.append(s)

        if mode_name == "weekly_modern":
            extra_stress_picks = ["ResidZ | W | MinHold8w | Caps", "ResidZ | W | Caps + NIFTY 150DMA"]
        elif mode_name == "hybrid_modern":
            extra_stress_picks = ["Hybrid(50Z+50RZ) | BW | R>50 | Caps", "Hybrid(50Z+50RZ) | BW | MinHold8w | Caps"]
        elif mode_name == "sharpe_modern":
            extra_stress_picks = ["Z3 | BW | R>50 | Caps(15%,5s)", "Z3 | BW | MinHold8w | Caps", "Raw | BW | R>50 | Caps(15%,5s)"]
        else:
            extra_stress_picks = [
                "ResidZ+FIP.25 | BW | R>50 | Caps",
                "ResidZ | BW | N=15 | Caps(15%,4s)",
                "ResidZ | BW | N=20 | Caps(15%,4s)",
                "ResidZ | BW | InvVol | Caps",
                "ResidZ | BW | Caps + VolTgt18%",
                "ResidZ | BW | Caps + Breadth(25-55)",
                "ResidZ | M | MinHold8w | Caps",
                "ResidZ | M | R>75 | Caps",
            ]
        harsh_ov = {"slippageBaseBps": 10.0, "slippageImpactBps": 40.0}
        stress_tasks = []
        for lbl in extra_stress_picks:
            match = next((r for r in all_modern if r["label"] == lbl), None)
            if match:
                s_lbl = f"2xSlip: {lbl[:36]}"
                if s_lbl not in seen_stress_lbl:
                    seen_stress_lbl.add(s_lbl)
                    stress_tasks.append((s_lbl, "stress_2x", "stress_2x", {**match["overrides"], **harsh_ov}, {"cagr1x": match["cagr"]}))

        if stress_tasks:
            print(f"[modern] Running {len(stress_tasks)} additional 2x slippage tests...", flush=True)
            for sr in pool.imap_unordered(_worker_modern, stress_tasks):
                sr["deltaCagrVs1x"] = round(sr["cagr"] - sr["cagr1x"], 2)
                dedup_stress.append(sr)
                print(f"  [2x] {sr['label']:<42} 1x={sr['cagr1x']:.1f}% → 2x={sr['cagr']:.1f}% (Δ{sr['deltaCagrVs1x']:+.2f}pp)", flush=True)

    churn_out = {
        "generatedAt": datetime.now().isoformat(),
        "slippage_1x": churn_existing["slippage_1x"],
        "slippage_2x": churn_existing["slippage_2x"],
        "results": all_modern,
        "pareto": pareto,
        "stress_2x": dedup_stress,
    }
    if "exit_isolation" in churn_existing:
        churn_out["exit_isolation"] = churn_existing["exit_isolation"]
    with open(CHURN_PATH, "w") as f:
        json.dump(churn_out, f, indent=2)
    print(f"[modern] Saved {len(all_modern)} combinations (Pareto {len(pareto)}, Stress {len(dedup_stress)}) in {time.time()-t_start:.1f}s -> {CHURN_PATH}")


def run_full_phase(base_common, workers=2, mode_name="full"):
    t_start = time.time()
    print(f"[full] Loading 2000-2026 panel from {PANEL_PATH}...", flush=True)
    with gzip.open(PANEL_PATH, "rb") as f:
        panel = pickle.load(f)

    _G["stocks_full"] = panel["stocks"]
    _G["nifty_full"] = panel["indices"].get("NIFTY_50", [])
    _G["isin_meta"] = panel["isin_meta"]
    _G["base_full"] = base_common
    meta = panel["meta"]
    del panel
    gc.collect()

    with open(FULL_PATH) as f:
        full_existing = json.load(f)

    if mode_name == "full_top25":
        new_full_cfgs = build_top25_missing_full_configs()
    elif mode_name == "weekly_full":
        new_full_cfgs = build_weekly_full_configs()
    elif mode_name == "hybrid_full":
        new_full_cfgs = build_hybrid_full_configs()
    elif mode_name == "sharpe_full":
        new_full_cfgs = build_sharpe_full_configs()
    else:
        new_full_cfgs = build_full_history_new_configs()
    new_full_names = {c[0] for c in new_full_cfgs}
    topn_ov = {"mcapMinCr": 0, "mcapTopN": 750, "volumeThresholdCr": 0.5}
    harsh_ov = {"slippageBaseBps": 10.0, "slippageImpactBps": 40.0}

    full_tasks = []
    for lbl, cat, ov in new_full_cfgs:
        full_tasks.append(("1x", lbl, cat, ov))
        full_tasks.append(("topn", lbl, cat, {**ov, **topn_ov}))
        full_tasks.append(("2x", lbl, cat, {**ov, **harsh_ov}))

    print(f"[full] Loaded {len(_G['stocks_full'])} ISINs in {time.time()-t_start:.1f}s. Running {len(full_tasks)} backtests on {workers} workers...", flush=True)

    ctx = mp.get_context("fork")
    new_1x, new_topn, new_2x = {}, {}, {}
    with ctx.Pool(processes=workers) as pool:
        for i, (mode, res) in enumerate(pool.imap_unordered(_worker_full, full_tasks), 1):
            if mode == "1x":
                new_1x[res["label"]] = res
            elif mode == "topn":
                new_topn[res["label"]] = res
            else:
                new_2x[res["label"]] = res
            print(
                f"  [26y {i:2d}/{len(full_tasks)} {mode:<4}] {res['label']:<36} "
                f"CAGR={res['cagr']:>5.1f}% DD={res['maxDrawdown']:>6.1f}% "
                f"03-08={res['p_03_08']['cagr'] if res['p_03_08'] else 'NA'}% ({res['secs']}s)",
                flush=True,
            )

    for lbl, r2 in new_2x.items():
        if lbl in new_1x:
            r2["deltaVs1x"] = round(r2["cagr"] - new_1x[lbl]["cagr"], 2)

    kept_1x = [dict(r, category=r.get("category", "baseline")) for r in full_existing["results_1x"] if r["label"] not in new_full_names]
    kept_topn = [dict(r, category=r.get("category", "baseline")) for r in full_existing["results_topn"] if r["label"] not in new_full_names]
    kept_2x = [dict(r, category=r.get("category", "baseline")) for r in full_existing["results_2x"] if r["label"] not in new_full_names]

    ordered_labels = [c[0] for c in new_full_cfgs]
    full_out = {
        "meta": meta,
        "results_1x": kept_1x + [new_1x[l] for l in ordered_labels if l in new_1x],
        "results_topn": kept_topn + [new_topn[l] for l in ordered_labels if l in new_topn],
        "results_2x": kept_2x + [new_2x[l] for l in ordered_labels if l in new_2x],
    }
    with open(FULL_PATH, "w") as f:
        json.dump(full_out, f, indent=2)
    print(f"[full] Saved {len(full_out['results_1x'])} 26-year archetypes in {time.time()-t_start:.1f}s -> {FULL_PATH}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--phase",
        choices=["modern", "full", "full_top25", "weekly_modern", "weekly_full", "hybrid_modern", "hybrid_full", "sharpe_modern", "sharpe_full"],
        required=True,
    )
    parser.add_argument("--workers", type=int, default=None)
    args = parser.parse_args()

    base_common = {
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
    if args.phase in ("modern", "weekly_modern", "hybrid_modern", "sharpe_modern"):
        run_modern_phase(base_common, workers=args.workers or 3, mode_name=args.phase)
    else:
        run_full_phase(base_common, workers=args.workers or 2, mode_name=args.phase)


if __name__ == "__main__":
    main()
