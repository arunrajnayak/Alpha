"""
ETF Universe Comparison — focused (3 additional runs only).

Baseline (full period, no ETFs): CAGR=24.6%, MaxDD=-58.0%, Sharpe=0.98
  — already computed, reused here.

Additional runs:
  1. Full period + GOLDBEES
  2. Post-GFC (2009+) baseline
  3. Post-GFC + GOLDBEES

SILVERBEES excluded — only ~4 years of data (2022-02-07), not meaningful
for pre/post-2008 comparison.
"""

import gzip
import json
import sys
import time
from datetime import datetime

sys.path.insert(0, "backtest/backend")
from engine import run_backtest, DEFAULT_PARAMS, score_stock, build_prefix_sums  # noqa

# ── Load ──────────────────────────────────────────────────────────────────────

t0 = time.time()
print("Loading backtest data...", flush=True)
with gzip.open("backtest/data/backtest_data_compact.json.gz") as f:
    raw = json.load(f)

with open("backtest/data/goldbees_daily.json") as f:
    goldbees_candles = json.load(f)

print(f"  Loaded in {time.time()-t0:.1f}s — {len(raw['stocks'])} stocks", flush=True)
print(f"  GOLDBEES: {len(goldbees_candles)} candles ({goldbees_candles[0]['date']} → {goldbees_candles[-1]['date']})", flush=True)

base_stocks = raw["stocks"]
nifty50     = raw["indices"]["NIFTY_50"]

PARAMS = dict(DEFAULT_PARAMS)
PARAMS["cashCallEnabled"] = False

# ── Quick: check GOLDBEES typical turnover & how often it ranks ───────────────

print("\n── GOLDBEES Scoring Analysis ────────────────────────────────────────", flush=True)

# Sample rebalance Fridays from 2009+ to check ranking
rebal_sample_dates = []
all_dates = sorted({c["date"] for c in goldbees_candles})
prev_bucket = -1
for d in all_dates:
    dt = datetime.strptime(d, "%Y-%m-%d")
    ts = int(dt.timestamp())
    bucket = ts // (7 * 86400)
    if bucket != prev_bucket:
        rebal_sample_dates.append(d)
    prev_bucket = bucket

gb_dateMap = {c["date"]: i for i, c in enumerate(goldbees_candles)}
gb_prefixSums = build_prefix_sums(goldbees_candles)

scored_dates = []
for d in rebal_sample_dates:
    ci = gb_dateMap.get(d)
    if ci is None:
        continue
    result = score_stock(goldbees_candles, ci, PARAMS, gb_prefixSums, symbol="GOLDBEES")
    if result:
        scored_dates.append((d, result["composite"], result.get("medianTurnover", result.get("avgSharpe", 0))))

print(f"  GOLDBEES passes scoring filters on {len(scored_dates)}/{len(rebal_sample_dates)} rebalance weeks", flush=True)
if scored_dates:
    composites = [s[1] for s in scored_dates]
    print(f"  Composite score range: {min(composites):.3f} → {max(composites):.3f}  (avg {sum(composites)/len(composites):.3f})", flush=True)

# What is GOLDBEES rank in the full universe on those dates?
print("  Checking GOLDBEES rank in full equity universe on sample dates...", flush=True)

# Build index structures for all stocks once
stock_idx = {}
for sym, candles in base_stocks.items():
    stock_idx[sym] = {
        "candles": candles,
        "dateMap": {c["date"]: i for i, c in enumerate(candles)},
        "prefixSums": build_prefix_sums(candles),
    }
stock_idx["GOLDBEES"] = {
    "candles": goldbees_candles,
    "dateMap": gb_dateMap,
    "prefixSums": gb_prefixSums,
}

sample_points = rebal_sample_dates[::26]  # ~twice a year
rank_data = []  # (date, gb_rank, gb_composite, total_scored)
for d in sample_points:
    scores = []
    for sym, si in stock_idx.items():
        ci = si["dateMap"].get(d)
        if ci is None:
            continue
        r = score_stock(si["candles"], ci, PARAMS, si["prefixSums"], symbol=sym)
        if r:
            scores.append((sym, r["composite"]))
    scores.sort(key=lambda x: -x[1])
    rank_map = {sym: i + 1 for i, (sym, _) in enumerate(scores)}
    gb_rank = rank_map.get("GOLDBEES")
    gb_score = next((sc for sym, sc in scores if sym == "GOLDBEES"), None)
    rank_data.append((d, gb_rank, gb_score, len(scores)))

print(f"\n  GOLDBEES rank in universe on sample dates ({len(sample_points)} dates, ~2x/year):", flush=True)
print(f"  {'Date':<12}  {'Rank':>6}  {'/ Total':>8}  {'Composite':>10}  {'Top-25?':>8}", flush=True)
print(f"  {'-'*55}", flush=True)
top25_dates = 0
for d, rank, score, total in rank_data:
    if rank is None:
        print(f"  {d:<12}  {'—':>6}  {'—':>8}  {'—':>10}  (did not score)", flush=True)
        continue
    in_top25 = "✓" if rank <= 25 else ""
    if rank <= 25:
        top25_dates += 1
    print(f"  {d:<12}  {rank:>6}  /{total:>7}  {score:>10.4f}  {in_top25:>8}", flush=True)

print(f"\n  Would enter top-25 on {top25_dates}/{len([r for r in rank_data if r[1] is not None])} sample dates", flush=True)

# ── Run backtests ─────────────────────────────────────────────────────────────

def trim_from(stocks, start):
    return {
        sym: [c for c in cands if c["date"] >= start]
        for sym, cands in stocks.items()
        if any(c["date"] >= start for c in cands)
    }

def trim_idx(idx, start):
    return [c for c in idx if c["date"] >= start]

def run_one(label, stocks, idx):
    t = time.time()
    print(f"\n  Running: {label}...", flush=True)
    r = run_backtest(stocks, idx, PARAMS)
    elapsed = time.time() - t
    m = r["metrics"]
    gb_trades  = sum(1 for t_ in r["trades"] if t_["symbol"] == "GOLDBEES" and t_["action"] == "BUY")
    print(f"  Done in {elapsed:.0f}s — CAGR={m['cagr']}% MaxDD={m['maxDrawdown']}% Sharpe={m['sharpe']}", flush=True)
    return {
        "label":     label,
        "cagr":      float(m["cagr"]),
        "maxDD":     float(m["maxDrawdown"]),
        "sharpe":    float(m["sharpe"]),
        "winRate":   m["winRate"],
        "years":     float(m["years"]),
        "gb_buys":   gb_trades,
        "yearly":    {y["year"]: y["return"] for y in r["yearlyReturns"]},
    }

print("\n\n── Period 1: Full history (~2003–2026) ──────────────────────────────", flush=True)
print("  (Baseline pre-computed: CAGR=24.6% MaxDD=-58.0% Sharpe=0.98)\n", flush=True)

stocks_full_gold = {**base_stocks, "GOLDBEES": goldbees_candles}
r_full_base = {"label": "Baseline (no ETFs)", "cagr": 24.6, "maxDD": -58.0, "sharpe": 0.98,
               "winRate": "N/A", "years": 23.1, "gb_buys": 0, "yearly": {}}
r_full_gold = run_one("+ GOLDBEES", stocks_full_gold, nifty50)

print("\n── Period 2: Post-GFC (2009–2026) ───────────────────────────────────", flush=True)
start_pgfc = "2009-01-01"
gb_pgfc = [c for c in goldbees_candles if c["date"] >= start_pgfc]
stocks_pgfc_base = trim_from(base_stocks, start_pgfc)
stocks_pgfc_gold = {**stocks_pgfc_base, "GOLDBEES": gb_pgfc}
idx_pgfc         = trim_idx(nifty50, start_pgfc)

r_pgfc_base = run_one("Baseline (no ETFs)", stocks_pgfc_base, idx_pgfc)
r_pgfc_gold = run_one("+ GOLDBEES",         stocks_pgfc_gold, idx_pgfc)

# ── Tables ────────────────────────────────────────────────────────────────────

def print_table(title, rows, base_cagr):
    print(f"\n{'='*72}")
    print(f"  {title}")
    print(f"{'='*72}")
    print(f"  {'Scenario':<26}  {'CAGR':>7}  {'MaxDD':>7}  {'Sharpe':>7}  {'GB buys':>8}  {'Delta':>10}")
    print(f"  {'-'*68}")
    for r in rows:
        delta_str = f"({r['cagr']-base_cagr:+.1f}pp)" if r['cagr'] != base_cagr else "(base)"
        print(f"  {r['label']:<26}  {r['cagr']:>6.1f}%  {r['maxDD']:>6.1f}%  {r['sharpe']:>7.2f}  "
              f"{r['gb_buys']:>8}  {delta_str:>10}")

print_table("Period 1 — Full history (~2003–2026)",
            [r_full_base, r_full_gold], r_full_base["cagr"])
print_table("Period 2 — Post-GFC (2009–2026)",
            [r_pgfc_base, r_pgfc_gold], r_pgfc_base["cagr"])

# ── Yearly delta table ────────────────────────────────────────────────────────

print(f"\n{'='*72}")
print("  Yearly returns — Post-GFC: Baseline vs +GOLDBEES")
print(f"{'='*72}")
print(f"  {'Year':<6}  {'Baseline':>9}  {'+GOLDBEES':>10}  {'Delta':>9}  {'Note'}")
print(f"  {'-'*55}")

yb = r_pgfc_base["yearly"]
yg = r_pgfc_gold["yearly"]
for year in sorted(set(yb) | set(yg)):
    b = yb.get(year)
    g = yg.get(year)
    if b is None or g is None:
        continue
    delta = g - b
    note = " ← GOLDBEES helped" if delta > 1.0 else (" ← GOLDBEES hurt" if delta < -1.0 else "")
    print(f"  {year:<6}  {b:>8.1f}%  {g:>9.1f}%  {delta:>+8.1f}pp{note}", flush=True)

print()
print("Notes:")
print("  • SILVERBEES excluded — data only from 2022-02-07 (~4 yrs), insufficient for this analysis.")
print("  • GOLDBEES: NSE_EQ|INF204KB17I5, listed 2007-03-19, tracks ~0.1g gold.")
print("  • Strategy: top-25 by composite Sharpe+ATH-proximity, weekly rebal, 0.2% txn cost, no cash call.")
