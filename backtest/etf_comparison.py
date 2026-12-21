"""
ETF Universe Comparison Backtest
=================================
Compares strategy performance with vs without GOLDBEES/SILVERBEES in the universe.

Periods:
  1. Full history  — from data start (~2003)
  2. Post-GFC      — from 2009-01-01 (after Lehman)

Runs 4 scenarios per period:
  A. Baseline       — no ETFs (original universe)
  B. + GOLDBEES     — GOLDBEES added (from 2007-03-19)
  C. + SILVERBEES   — SILVERBEES added (from 2022-02-07, too short — noted)
  D. + Both         — both ETFs added

Note on SILVERBEES: NSE data only available from 2022-02-07 (~4 years),
insufficient for pre/post 2008 comparison. Included only for the full-period
run as a footnote.
"""

import gzip
import json
import math
import sys

sys.path.insert(0, "backtest/backend")
from engine import run_backtest, DEFAULT_PARAMS  # noqa: E402


# ── Load data ─────────────────────────────────────────────────────────────────

print("Loading backtest data…", flush=True)
with gzip.open("backtest/data/backtest_data_compact.json.gz") as f:
    raw = json.load(f)

base_stocks  = raw["stocks"]          # 2256 NSE equity stocks
nifty50      = raw["indices"]["NIFTY_50"]
nifty500     = raw["indices"]["NIFTY_500"]

with open("backtest/data/goldbees_daily.json") as f:
    goldbees_candles = json.load(f)   # 3723 candles, 2007-03-19 → 2026-04-02

with open("backtest/data/silverbees_daily.json") as f:
    silverbees_candles = json.load(f) # 1030 candles, 2022-02-07 → 2026-04-02

print(f"  Stocks in universe : {len(base_stocks)}")
print(f"  GOLDBEES candles   : {len(goldbees_candles)}  ({goldbees_candles[0]['date']} → {goldbees_candles[-1]['date']})")
print(f"  SILVERBEES candles : {len(silverbees_candles)}  ({silverbees_candles[0]['date']} → {silverbees_candles[-1]['date']})")
print()


# ── Helper: filter stock_data by start_date ───────────────────────────────────

def trim_from(stock_data: dict, start_date: str) -> dict:
    """Keep only candles >= start_date for every stock."""
    return {
        sym: [c for c in candles if c["date"] >= start_date]
        for sym, candles in stock_data.items()
        if any(c["date"] >= start_date for c in candles)
    }


def trim_index(candles: list, start_date: str) -> list:
    return [c for c in candles if c["date"] >= start_date]


# ── Run one scenario ──────────────────────────────────────────────────────────

PARAMS = dict(DEFAULT_PARAMS)
PARAMS["cashCallEnabled"] = False   # keep consistent with live config

def run_scenario(stocks: dict, index: list, label: str) -> dict:
    result = run_backtest(stocks, index, PARAMS)
    m = result["metrics"]
    # Count how many times GOLDBEES / SILVERBEES appear in trades
    etf_trades = [t for t in result["trades"] if t["symbol"] in ("GOLDBEES", "SILVERBEES")]
    gb_trades  = sum(1 for t in result["trades"] if t["symbol"] == "GOLDBEES")
    sb_trades  = sum(1 for t in result["trades"] if t["symbol"] == "SILVERBEES")
    # Estimate % of time ETF was held
    return {
        "label":       label,
        "cagr":        float(m["cagr"]),
        "maxDD":       float(m["maxDrawdown"]),
        "sharpe":      float(m["sharpe"]),
        "winRate":     m["winRate"],
        "years":       float(m["years"]),
        "totalTrades": m["totalTrades"],
        "gb_buys":     gb_trades // 2 if gb_trades else 0,  # approx round-trips
        "sb_buys":     sb_trades // 2 if sb_trades else 0,
    }


# ── Table printer ─────────────────────────────────────────────────────────────

def print_table(title: str, scenarios: list):
    print(f"\n{'='*72}")
    print(f"  {title}")
    print(f"{'='*72}")
    hdr = f"{'Scenario':<28}  {'CAGR':>7}  {'MaxDD':>7}  {'Sharpe':>7}  {'WinRate':>8}  {'GB buys':>8}  {'SB buys':>8}"
    print(hdr)
    print("-" * 72)
    base_cagr = scenarios[0]["cagr"]
    for s in scenarios:
        delta = f"({'+'if s['cagr']>=base_cagr else ''}{s['cagr']-base_cagr:.1f}pp)" if s is not scenarios[0] else "       (base)"
        print(
            f"{s['label']:<28}  "
            f"{s['cagr']:>6.1f}%  "
            f"{s['maxDD']:>6.1f}%  "
            f"{s['sharpe']:>7.2f}  "
            f"{s['winRate']:>7}%  "
            f"{s['gb_buys']:>8}  "
            f"{s['sb_buys']:>8}  "
            f"{delta}"
        )
    print()


# ══════════════════════════════════════════════════════════════════════════════
# PERIOD 1: Full history (from data start, ~2003)
# ══════════════════════════════════════════════════════════════════════════════

print("── Period 1: Full history (~2003 → 2026) ──────────────────────────────")
full_start = "2003-01-01"

stocks_base  = trim_from(base_stocks, full_start)
stocks_gold  = {**stocks_base, "GOLDBEES": goldbees_candles}
stocks_silver= {**stocks_base, "SILVERBEES": silverbees_candles}
stocks_both  = {**stocks_base, "GOLDBEES": goldbees_candles, "SILVERBEES": silverbees_candles}
idx_full     = trim_index(nifty50, full_start)

print("  Running baseline…")
r_full_base   = run_scenario(stocks_base,   idx_full, "Baseline (no ETFs)")
print("  Running + GOLDBEES…")
r_full_gold   = run_scenario(stocks_gold,   idx_full, "+ GOLDBEES (from 2007)")
print("  Running + SILVERBEES…")
r_full_silver = run_scenario(stocks_silver, idx_full, "+ SILVERBEES (from 2022)")
print("  Running + Both…")
r_full_both   = run_scenario(stocks_both,   idx_full, "+ Both ETFs")

print_table("Period 1 — Full history (~2003–2026)", [r_full_base, r_full_gold, r_full_silver, r_full_both])


# ══════════════════════════════════════════════════════════════════════════════
# PERIOD 2: Post-GFC (2009-01-01 → 2026)
# ══════════════════════════════════════════════════════════════════════════════

print("── Period 2: Post-GFC (2009 → 2026) ───────────────────────────────────")
postgfc_start = "2009-01-01"

stocks_pgfc_base  = trim_from(base_stocks,      postgfc_start)
stocks_pgfc_gold  = {**stocks_pgfc_base, "GOLDBEES":   [c for c in goldbees_candles   if c["date"] >= postgfc_start]}
stocks_pgfc_both  = {**stocks_pgfc_base,
                     "GOLDBEES":   [c for c in goldbees_candles   if c["date"] >= postgfc_start],
                     "SILVERBEES": [c for c in silverbees_candles if c["date"] >= postgfc_start]}
idx_pgfc          = trim_index(nifty50, postgfc_start)

print("  Running baseline…")
r_pgfc_base  = run_scenario(stocks_pgfc_base,  idx_pgfc, "Baseline (no ETFs)")
print("  Running + GOLDBEES…")
r_pgfc_gold  = run_scenario(stocks_pgfc_gold,  idx_pgfc, "+ GOLDBEES (from 2009)")
print("  Running + Both…")
r_pgfc_both  = run_scenario(stocks_pgfc_both,  idx_pgfc, "+ Both (SILVERBEES from 2022)")
idx_pgfc = trim_index(nifty50, postgfc_start)

print_table("Period 2 — Post-GFC (2009–2026)", [r_pgfc_base, r_pgfc_gold, r_pgfc_both])


# ══════════════════════════════════════════════════════════════════════════════
# YEARLY RETURNS — GOLDBEES vs Baseline (full period)
# ══════════════════════════════════════════════════════════════════════════════

print("── Yearly returns: Baseline vs + GOLDBEES (full period) ───────────────")

def get_yearly(stocks, index, label):
    result = run_backtest(stocks, index, PARAMS)
    return {y["year"]: y["return"] for y in result["yearlyReturns"]}, label

print("  Fetching yearly (baseline)…")
ybase, _ = get_yearly(stocks_base, idx_full, "Baseline")
print("  Fetching yearly (+GOLDBEES)…")
ygold, _ = get_yearly(stocks_gold, idx_full, "+GOLDBEES")

years_all = sorted(set(ybase.keys()) | set(ygold.keys()))
print(f"\n{'Year':<6}  {'Baseline':>9}  {'+GOLDBEES':>10}  {'Delta':>8}")
print("-" * 40)
for y in years_all:
    b  = ybase.get(y)
    g  = ygold.get(y)
    if b is None or g is None:
        continue
    delta = g - b
    marker = " ▲" if delta > 0.5 else (" ▼" if delta < -0.5 else "")
    print(f"{y:<6}  {b:>8.1f}%  {g:>9.1f}%  {delta:>+7.1f}pp{marker}")

print()
print("Notes:")
print("  • SILVERBEES has only ~4 years of data (from 2022-02-07); insufficient for pre-2008 analysis.")
print("  • GB buys = approximate GOLDBEES round-trips (BUY+SELL pairs) in last 200 trades sample.")
print("  • Momentum strategy: top 25 stocks by composite Sharpe+ATH-proximity score, weekly rebalance.")
print("  • Transaction cost: 0.2% per leg. No cash call. Min hold: 2 weeks.")
