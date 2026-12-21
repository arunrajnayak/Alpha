"""
scoring_robustness.py
=====================
Scoring system robustness — memory-efficient design:
  • ONE full backtest → extract all sub-period metrics (walk-forward, rolling windows)
  • IC analysis via scoring only (no portfolio sim, ~5x faster)
  • Score component diagnostics
  • Delete the full backtest result after extracting metrics (free memory)

Usage:
  python3 scoring_robustness.py
"""

import gc
import gzip
import json
import math
import os
import sys
import time
from datetime import datetime

sys.path.insert(0, os.path.dirname(__file__))
from engine import (
    run_backtest, score_stock,
    mean, std, median,
    build_prefix_sums,
)

DATA_PATH = os.path.join(os.path.dirname(__file__), "../data/backtest_data_compact.json.gz")
OUT_PATH  = os.path.join(os.path.dirname(__file__), "../data/robustness_results.json")

BASE_PARAMS = {
    "portfolioSize": 25, "exitRankMultiplier": 2,
    "sharpeWeight": 0.5, "proximityWeight": 0.5,
    "skipMonths": 1, "athProximityPct": 30, "exitAthProximityPct": 25,
    "volumeThresholdCr": 1.0, "volumeLookbackDays": 126,
    "cashCallEnabled": False, "cashCallMA": 50,
    "rebalanceFreq": "weekly", "minHoldWeeks": 2,
    "initialCapital": 1_000_000, "txnCostPct": 0.2,
    "normalizeScores": False, "athWindow": "full", "minPrice": 50,
}

# ── Load ──────────────────────────────────────────────────────────────────────

print("Loading data…", flush=True)
t0 = time.time()
with gzip.open(DATA_PATH, "rb") as f:
    raw = json.loads(f.read().decode())
STOCK_DATA = raw.get("stocks", raw)
NIFTY      = raw.get("indices", {}).get("NIFTY_50", [])
del raw
gc.collect()
print(f"  {len(STOCK_DATA)} stocks, {len(NIFTY)} Nifty candles  ({time.time()-t0:.1f}s)", flush=True)

# ── Helpers ───────────────────────────────────────────────────────────────────

def pct(arr, p):
    s = sorted(arr); i = int(len(s) * p / 100)
    return round(s[min(i, len(s)-1)], 4)

def pearson(a, b):
    ma, mb = mean(a), mean(b)
    cov = mean([(x - ma) * (y - mb) for x, y in zip(a, b)])
    sa, sb = std(a), std(b)
    return cov / (sa * sb) if sa > 0 and sb > 0 else 0

def spearman(ranks, fwds):
    n = len(ranks)
    if n < 5:
        return None
    order = sorted(range(n), key=lambda i: fwds[i], reverse=True)
    rr = [0] * n
    for pos, idx in enumerate(order):
        rr[idx] = pos + 1
    d2 = sum((ranks[i] - rr[i]) ** 2 for i in range(n))
    return 1 - 6 * d2 / (n * (n ** 2 - 1))

def subperiod(ec, s, e, label):
    sub = [p for p in ec if s <= p["date"] <= e]
    if len(sub) < 20:
        return None
    sv, ev = sub[0]["value"], sub[-1]["value"]
    d0 = datetime.strptime(sub[0]["date"], "%Y-%m-%d")
    d1 = datetime.strptime(sub[-1]["date"], "%Y-%m-%d")
    yrs = (d1 - d0).days / 365.25
    cagr = (math.pow(ev / sv, 1 / yrs) - 1) * 100 if yrs > 0.5 and ev > 0 and sv > 0 else 0
    peak = maxdd = 0
    for p in sub:
        peak  = max(peak, p["value"])
        dd    = ((p["value"] - peak) / peak) * 100
        maxdd = min(maxdd, dd)
    return {"label": label, "cagr": round(cagr, 1),
            "maxDrawdown": round(maxdd, 1), "years": round(yrs, 1),
            "startDate": s, "endDate": e}

results = {"generatedAt": datetime.now().isoformat()}

# ══════════════════════════════════════════════════════════════════════════════
# PART 1: Single baseline backtest → sub-period metrics
# ══════════════════════════════════════════════════════════════════════════════

print("\n[1/3] Running baseline backtest (current 50/50 scoring)…", flush=True)
t1 = time.time()
bt = run_backtest(STOCK_DATA, NIFTY, BASE_PARAMS)
m  = bt["metrics"]
ec = bt.get("fullEquityCurve") or bt["equityCurve"]

baseline = {
    "label":       "Current 50/50",
    "cagr":        float(m["cagr"]),
    "maxDrawdown": float(m["maxDrawdown"]),
    "sharpe":      float(m["sharpe"]),
    "winRate":     float(m["winRate"]) if m["winRate"] != "N/A" else None,
    "totalTrades": int(m["totalTrades"]),
    "years":       float(m["years"]),
    "secs":        round(time.time() - t1, 1),
}
print(f"  CAGR={baseline['cagr']:.1f}%  MaxDD={baseline['maxDrawdown']:.1f}%  "
      f"Sharpe={baseline['sharpe']:.2f}  ({baseline['secs']}s)", flush=True)

results["baseline"] = baseline

# Walk-forward sub-periods (free — extracted from single equity curve)
wf_splits = [
    ("In-sample   2003–2014", "2003-01-01", "2014-12-31"),
    ("Out-of-sample 2015–2026", "2015-01-01", "2026-12-31"),
    ("In-sample   2003–2018", "2003-01-01", "2018-12-31"),
    ("Out-of-sample 2019–2026", "2019-01-01", "2026-12-31"),
    ("Post-COVID  2021–2026",  "2021-01-01", "2026-12-31"),
    ("Rate-hike   2022–2024",  "2022-01-01", "2024-12-31"),
]
wf_results = []
print("\n  Walk-forward sub-periods:", flush=True)
for label, s, e in wf_splits:
    sp = subperiod(ec, s, e, label)
    if sp:
        wf_results.append(sp)
        print(f"    {label:32s}  CAGR={sp['cagr']:5.1f}%  MaxDD={sp['maxDrawdown']:6.1f}%  ({sp['years']:.1f}y)", flush=True)

# Rolling 5-year windows
roll_results = []
print("\n  Rolling 5-year CAGR:", flush=True)
for yr in range(2003, 2022):
    sp = subperiod(ec, f"{yr}-01-01", f"{yr+5}-12-31", f"{yr}–{yr+5}")
    if sp:
        roll_results.append(sp)
bar_step = 1
for sp in roll_results:
    bar = "█" * max(0, int(sp["cagr"] / 2))
    neg = "▼" if sp["cagr"] < 0 else " "
    print(f"    {sp['label']}  {neg}{sp['cagr']:5.1f}%  {bar}", flush=True)

results["walkForward"]   = wf_results
results["rollingWindows"] = roll_results

# Free memory: we don't need the full equity curve anymore
del bt, ec
gc.collect()

# ══════════════════════════════════════════════════════════════════════════════
# PART 2: IC Analysis — scoring only, no portfolio sim
# ══════════════════════════════════════════════════════════════════════════════

print("\n[2/3] IC Analysis (rank → 4-week forward returns)…", flush=True)
t2 = time.time()

all_dates = sorted({c["date"] for candles in STOCK_DATA.values() for c in candles})

# Pre-index (needed for scoring)
stock_idx = {}
for sym, candles in STOCK_DATA.items():
    dm = {c["date"]: i for i, c in enumerate(candles)}
    stock_idx[sym] = {"candles": candles, "dateMap": dm,
                       "prefixSums": build_prefix_sums(candles)}

# Sample every 15 trading days from 2005 onward (warm-up complete)
sample_dates = [d for i, d in enumerate(all_dates) if d >= "2005-01-01" and i % 15 == 0]
FWD_DAYS = 20  # ~4 trading weeks

ic_all, ic_top25 = [], []
quartiles = {
    "Q1: rank 1–12":   [],
    "Q2: rank 13–25":  [],
    "Q3: rank 26–50":  [],
    "Q4: rank 51–100": [],
    "Q5: rank 101+":   [],
}

for di, date in enumerate(sample_dates):
    date_pos = all_dates.index(date)
    fwd_pos  = date_pos + FWD_DAYS
    if fwd_pos >= len(all_dates):
        continue
    fwd_date = all_dates[fwd_pos]

    # Score
    scores = []
    for sym, si in stock_idx.items():
        ci = si["dateMap"].get(date)
        if ci is None:
            continue
        res = score_stock(si["candles"], ci, BASE_PARAMS, si["prefixSums"], symbol=sym)
        if res:
            scores.append({"symbol": sym, **res})

    if len(scores) < 10:
        continue
    scores.sort(key=lambda s: -s["composite"])
    for i, s in enumerate(scores):
        s["rank"] = i + 1

    # Forward returns
    pts = []
    for s in scores:
        si = stock_idx[s["symbol"]]
        ci_n = si["dateMap"].get(date)
        ci_f = si["dateMap"].get(fwd_date)
        if ci_n is None or ci_f is None:
            continue
        pn = si["candles"][ci_n]["close"]
        pf = si["candles"][ci_f]["close"]
        if pn <= 0:
            continue
        fr = (pf - pn) / pn
        pts.append({"rank": s["rank"], "fwdRet": fr})
        r = s["rank"]
        if   r <= 12:  quartiles["Q1: rank 1–12"].append(fr)
        elif r <= 25:  quartiles["Q2: rank 13–25"].append(fr)
        elif r <= 50:  quartiles["Q3: rank 26–50"].append(fr)
        elif r <= 100: quartiles["Q4: rank 51–100"].append(fr)
        else:          quartiles["Q5: rank 101+"].append(fr)

    if len(pts) < 10:
        continue

    ic = spearman([x["rank"] for x in pts], [x["fwdRet"] for x in pts])
    if ic is not None:
        ic_all.append(ic)

    top25 = [x for x in pts if x["rank"] <= 25]
    if len(top25) >= 8:
        ic25 = spearman([x["rank"] for x in top25], [x["fwdRet"] for x in top25])
        if ic25 is not None:
            ic_top25.append(ic25)

avg_ic    = mean(ic_all)   if ic_all   else 0
avg_ic25  = mean(ic_top25) if ic_top25 else 0
pos_pct   = sum(1 for x in ic_all if x > 0) / len(ic_all) * 100 if ic_all else 0

qt_summary = {k: {"avgFwdRetPct": round(mean(v) * 100, 3) if v else None, "n": len(v)}
              for k, v in quartiles.items()}

print(f"  Avg IC (all stocks):  {avg_ic:.4f}  (positive {pos_pct:.0f}% of {len(ic_all)} periods)", flush=True)
print(f"  Avg IC (top-25 only): {avg_ic25:.4f}", flush=True)
print(f"  IC interpretation: >0.05 = weak signal  >0.10 = useful  >0.15 = strong", flush=True)
print(f"\n  Quartile 4-week avg returns (annualised alpha signal):", flush=True)
prev_ret = None
for k, v in qt_summary.items():
    r = v["avgFwdRetPct"] or 0
    bar = "█" * max(0, int(r * 25))
    diff = f" (Δ{r - prev_ret:+.3f}%)" if prev_ret is not None else ""
    print(f"    {k:20s}  {r:+.3f}%  {bar}{diff}", flush=True)
    prev_ret = r

print(f"  ({round(time.time()-t2)}s)", flush=True)

results["icAnalysis"] = {
    "avgIC_all":        round(avg_ic, 4),
    "avgIC_top25":      round(avg_ic25, 4),
    "icPositivePct":    round(pos_pct, 1),
    "samplePeriods":    len(ic_all),
    "fwdWindowDays":    FWD_DAYS,
    "quartileReturns":  qt_summary,
    "icSeries":         [round(x, 4) for x in ic_all[-150:]],
}

del stock_idx
gc.collect()

# ══════════════════════════════════════════════════════════════════════════════
# PART 3: Score component diagnostics
# ══════════════════════════════════════════════════════════════════════════════

print("\n[3/3] Score diagnostics (latest date)…", flush=True)

all_dates2 = sorted({c["date"] for candles in STOCK_DATA.values() for c in candles})
latest = all_dates2[-1]

stock_idx2 = {}
for sym, candles in STOCK_DATA.items():
    dm = {c["date"]: i for i, c in enumerate(candles)}
    stock_idx2[sym] = {"candles": candles, "dateMap": dm,
                        "prefixSums": build_prefix_sums(candles)}

scores_diag = []
for sym, si in stock_idx2.items():
    ci = si["dateMap"].get(latest)
    if ci is None:
        continue
    res = score_stock(si["candles"], ci, BASE_PARAMS, si["prefixSums"], symbol=sym)
    if res:
        scores_diag.append({**res, "symbol": sym})

del stock_idx2
gc.collect()

if scores_diag:
    sharpes  = [s["avgSharpe"]  for s in scores_diag]
    proxes   = [s["proximity"]  for s in scores_diag]
    comps    = [s["composite"]  for s in scores_diag]
    sp_corr  = pearson(sharpes, proxes)

    print(f"  Scoreable stocks on {latest}: {len(scores_diag)}", flush=True)
    print(f"  avgSharpe    min={min(sharpes):.2f}  p25={pct(sharpes,25):.2f}  "
          f"p50={pct(sharpes,50):.2f}  p75={pct(sharpes,75):.2f}  max={max(sharpes):.2f}  "
          f"std={std(sharpes):.3f}", flush=True)
    print(f"  athProximity min={min(proxes):.3f}  p25={pct(proxes,25):.3f}  "
          f"p50={pct(proxes,50):.3f}  p75={pct(proxes,75):.3f}  max={max(proxes):.3f}  "
          f"std={std(proxes):.3f}", flush=True)
    print(f"\n  Pearson corr(avgSharpe, athProximity) = {sp_corr:.4f}", flush=True)
    if abs(sp_corr) < 0.3:
        verdict = "✓  ORTHOGONAL — each component adds independent signal"
    elif abs(sp_corr) < 0.6:
        verdict = "~  MODERATE overlap — partial redundancy, still useful combination"
    else:
        verdict = "⚠  HIGH overlap — components are largely redundant"
    print(f"  {verdict}", flush=True)

    # Contribution: how much rank order changes when we remove one component
    scores_sharpe_only = sorted(scores_diag, key=lambda s: -s["avgSharpe"])
    scores_prox_only   = sorted(scores_diag, key=lambda s: -s["proximity"])
    scores_composite   = sorted(scores_diag, key=lambda s: -s["composite"])

    sym_order_full   = {s["symbol"]: i+1 for i, s in enumerate(scores_composite)}
    sym_order_sharpe = {s["symbol"]: i+1 for i, s in enumerate(scores_sharpe_only)}
    sym_order_prox   = {s["symbol"]: i+1 for i, s in enumerate(scores_prox_only)}

    n = len(scores_diag)
    corr_sf = spearman(
        [sym_order_full[s["symbol"]] for s in scores_diag],
        [sym_order_sharpe[s["symbol"]] for s in scores_diag]  # higher = lower rank in full, so we need fwdRet equiv
    ) if n >= 5 else 0

    # Top-10 rank agreement
    top10_full   = {s["symbol"] for s in scores_composite[:10]}
    top10_sharpe = {s["symbol"] for s in scores_sharpe_only[:10]}
    top10_prox   = {s["symbol"] for s in scores_prox_only[:10]}
    agree_sharpe = len(top10_full & top10_sharpe)
    agree_prox   = len(top10_full & top10_prox)

    print(f"\n  Top-10 agreement:", flush=True)
    print(f"    Composite vs Sharpe-only:   {agree_sharpe}/10 stocks overlap", flush=True)
    print(f"    Composite vs Proximity-only: {agree_prox}/10 stocks overlap", flush=True)

    results["scoreDiagnostics"] = {
        "date":              latest,
        "scoreableStocks":   len(scores_diag),
        "avgSharpe":         {"min": round(min(sharpes),3), "p25": pct(sharpes,25),
                               "p50": pct(sharpes,50), "p75": pct(sharpes,75),
                               "max": round(max(sharpes),3), "std": round(std(sharpes),4)},
        "athProximity":      {"min": round(min(proxes),3), "p25": pct(proxes,25),
                               "p50": pct(proxes,50), "p75": pct(proxes,75),
                               "max": round(max(proxes),3), "std": round(std(proxes),4)},
        "composite":         {"min": round(min(comps),3), "p25": pct(comps,25),
                               "p50": pct(comps,50), "p75": pct(comps,75), "max": round(max(comps),3)},
        "sharpeProxCorrelation": round(sp_corr, 4),
        "top10Overlap":      {"sharpeOnly": agree_sharpe, "proximityOnly": agree_prox},
    }

# ── Save & Summary ────────────────────────────────────────────────────────────

with open(OUT_PATH, "w") as f:
    json.dump(results, f, indent=2)

print(f"\n{'='*65}", flush=True)
print(f"Results saved → {OUT_PATH}", flush=True)

print("""
━━━━━━━━━━━━━━━━━━━━ ROBUSTNESS SUMMARY ━━━━━━━━━━━━━━━━━━━━
""", flush=True)

# Baseline
b = results["baseline"]
print(f"Baseline (50/50 scoring, full period):  CAGR={b['cagr']:.1f}%  "
      f"MaxDD={b['maxDrawdown']:.1f}%  Sharpe={b['sharpe']:.2f}", flush=True)

# Walk-forward
print(f"\nWalk-forward splits:", flush=True)
for r in results["walkForward"]:
    print(f"  {r['label']:35s}  CAGR={r['cagr']:5.1f}%  MaxDD={r['maxDrawdown']:6.1f}%", flush=True)

# Rolling
rw = results["rollingWindows"]
cagrs = [r["cagr"] for r in rw]
if cagrs:
    print(f"\nRolling 5-year windows ({len(rw)} windows):", flush=True)
    print(f"  CAGR range: {min(cagrs):.1f}% – {max(cagrs):.1f}%  avg {mean(cagrs):.1f}%", flush=True)
    print(f"  Positive CAGR: {sum(1 for c in cagrs if c > 0)}/{len(rw)}  "
          f"(> 15%: {sum(1 for c in cagrs if c > 15)}/{len(rw)})", flush=True)

# IC
ic = results["icAnalysis"]
print(f"\nInformation Coefficient:", flush=True)
print(f"  avg IC (all stocks) = {ic['avgIC_all']:.4f}  "
      f"(positive {ic['icPositivePct']:.0f}% of {ic['samplePeriods']} periods)", flush=True)
print(f"  avg IC (top-25)     = {ic['avgIC_top25']:.4f}", flush=True)

# Diagnostics
d = results.get("scoreDiagnostics", {})
if d:
    corr_val = d.get("sharpeProxCorrelation", 0)
    print(f"\nComponent correlation (Sharpe ↔ ATH Proximity): {corr_val:.4f}", flush=True)
    top10 = d.get("top10Overlap", {})
    print(f"Top-10 overlap: Sharpe-only={top10.get('sharpeOnly')}/10  "
          f"Proximity-only={top10.get('proximityOnly')}/10", flush=True)
