"""
weight_skip_sweep.py
====================
10 backtests: 5 weight combos × 2 skip settings (with / without last-month skip)

Configs:
  50/50, 60/40, 70/30, 80/20, 90/10  (Sharpe / ATH-Proximity weights)
  each with skipMonths=1 (skip last month in 3m window) and skipMonths=0

Output per config:
  • Full period  — CAGR, MaxDD, Sharpe (from data start ~2003)
  • Post-2009    — CAGR, MaxDD extracted from the same equity curve
"""

import gc, gzip, json, math, os, sys, time
from datetime import datetime

sys.path.insert(0, os.path.dirname(__file__))
from engine import run_backtest, mean

DATA_PATH = os.path.join(os.path.dirname(__file__), "../data/backtest_data_compact.json.gz")
OUT_PATH  = os.path.join(os.path.dirname(__file__), "../data/weight_skip_results.json")

BASE_PARAMS = {
    "portfolioSize": 25, "exitRankMultiplier": 2,
    "athProximityPct": 30, "exitAthProximityPct": 25,
    "volumeThresholdCr": 1.0, "volumeLookbackDays": 126,
    "cashCallEnabled": False, "cashCallMA": 50,
    "rebalanceFreq": "weekly", "minHoldWeeks": 2,
    "initialCapital": 1_000_000, "txnCostPct": 0.2,
    "normalizeScores": False, "athWindow": "full", "minPrice": 50,
}

# ── Load data once ─────────────────────────────────────────────────────────────
print("Loading data…", flush=True)
t0 = time.time()
with gzip.open(DATA_PATH, "rb") as f:
    raw = json.loads(f.read().decode())
STOCK_DATA = raw.get("stocks", raw)
NIFTY      = raw.get("indices", {}).get("NIFTY_50", [])
del raw; gc.collect()
print(f"  {len(STOCK_DATA)} stocks  ({time.time()-t0:.1f}s)\n", flush=True)

# ── Helpers ────────────────────────────────────────────────────────────────────

def date_to_dt(s): return datetime.strptime(s, "%Y-%m-%d")

def subperiod_cagr(ec, start, end):
    """CAGR + MaxDD for a date range. Uses actual date arithmetic (not point count)."""
    sub = [p for p in ec if start <= p["date"] <= end]
    if len(sub) < 20:
        return None
    sv, ev = sub[0]["value"], sub[-1]["value"]
    yrs = (date_to_dt(sub[-1]["date"]) - date_to_dt(sub[0]["date"])).days / 365.25
    if yrs < 0.5:
        return None
    cagr = (math.pow(ev / sv, 1 / yrs) - 1) * 100
    peak = maxdd = 0.0
    for p in sub:
        peak  = max(peak, p["value"])
        maxdd = min(maxdd, (p["value"] - peak) / peak * 100)
    return {"cagr": round(cagr, 1), "maxDrawdown": round(maxdd, 1), "years": round(yrs, 1)}

# ── Sweep configs ──────────────────────────────────────────────────────────────

configs = [
    (0.5, 0.5, 1), (0.5, 0.5, 0),
    (0.6, 0.4, 1), (0.6, 0.4, 0),
    (0.7, 0.3, 1), (0.7, 0.3, 0),
    (0.8, 0.2, 1), (0.8, 0.2, 0),
    (0.9, 0.1, 1), (0.9, 0.1, 0),
]

results = []
t_total = time.time()

for sw, pw, skip in configs:
    label = f"S{int(sw*10)}/P{int(pw*10)}  skip={'Y' if skip else 'N'}"
    print(f"  [{label}]…", end=" ", flush=True)
    t1 = time.time()

    params = {**BASE_PARAMS, "sharpeWeight": sw, "proximityWeight": pw, "skipMonths": skip}
    bt = run_backtest(STOCK_DATA, NIFTY, params)
    m  = bt["metrics"]
    ec = bt["equityCurve"]   # downsampled but dates are real

    full = {
        "cagr":        float(m["cagr"]),
        "maxDrawdown": float(m["maxDrawdown"]),
        "sharpe":      float(m["sharpe"]),
        "years":       float(m["years"]),
    }

    # Sub-periods extracted from the SAME equity curve (free)
    post2009 = subperiod_cagr(ec, "2009-01-01", "2099-12-31")
    pre2009  = subperiod_cagr(ec, "2000-01-01", "2008-12-31")

    secs = round(time.time() - t1, 1)
    print(
        f"Full CAGR={full['cagr']:.1f}%  MaxDD={full['maxDrawdown']:.1f}%  Sharpe={full['sharpe']:.2f} | "
        f"Post-2009 CAGR={post2009['cagr'] if post2009 else 'n/a':.1f}%  ({secs}s)",
        flush=True,
    )

    results.append({
        "label": label,
        "sharpeWeight": sw, "proximityWeight": pw, "skipMonths": skip,
        "full":    full,
        "post2009": post2009,
        "pre2009":  pre2009,
    })

    del bt, ec; gc.collect()

# ── Save ───────────────────────────────────────────────────────────────────────
with open(OUT_PATH, "w") as f:
    json.dump(results, f, indent=2)

elapsed = round(time.time() - t_total)
print(f"\nDone in {elapsed}s  →  {OUT_PATH}\n", flush=True)

# ── Pretty table ───────────────────────────────────────────────────────────────

HDR = f"{'Config':18s}  {'── Full period ──':>28s}  {'── Post-2009 ──':>24s}  {'── Pre-2009 ──':>22s}"
SEP = "─" * len(HDR)

print(SEP)
print(HDR)
print(f"{'':18s}  {'CAGR':>6s}  {'MaxDD':>7s}  {'Sharpe':>6s}  {'Yrs':>4s}  "
      f"{'CAGR':>6s}  {'MaxDD':>7s}  {'Yrs':>4s}  "
      f"{'CAGR':>6s}  {'MaxDD':>7s}  {'Yrs':>4s}")
print(SEP)

for r in results:
    f  = r["full"]
    p  = r["post2009"] or {}
    pr = r["pre2009"]  or {}

    # Highlight best full-period CAGR with marker
    best_cagr = max(x["full"]["cagr"] for x in results)
    marker = " ◀" if abs(f["cagr"] - best_cagr) < 0.05 else "  "

    print(
        f"{r['label']:18s}  "
        f"{f['cagr']:>5.1f}%  {f['maxDrawdown']:>6.1f}%  {f['sharpe']:>6.2f}  {f['years']:>4.1f}  "
        f"{p.get('cagr', 0):>5.1f}%  {p.get('maxDrawdown', 0):>6.1f}%  {p.get('years', 0):>4.1f}  "
        f"{pr.get('cagr', 0):>5.1f}%  {pr.get('maxDrawdown', 0):>6.1f}%  {pr.get('years', 0):>4.1f}"
        f"{marker}"
    )

print(SEP)
print(f"\nNote: Pre-2009 period uses available data (backtest data starts ~2003).", flush=True)
print(f"      Downsampled equity curve used for sub-period extraction.", flush=True)

# ── Winner summary ─────────────────────────────────────────────────────────────
best_full   = max(results, key=lambda r: r["full"]["sharpe"])
best_post09 = max(results, key=lambda r: (r["post2009"] or {}).get("cagr", 0))
low_dd      = min(results, key=lambda r: r["full"]["maxDrawdown"])

print(f"\n  Best Sharpe (full period):  {best_full['label']}  →  {best_full['full']['sharpe']:.2f}")
print(f"  Best CAGR  (post-2009):     {best_post09['label']}  →  {(best_post09['post2009'] or {}).get('cagr', 0):.1f}%")
print(f"  Lowest MaxDD:               {low_dd['label']}  →  {low_dd['full']['maxDrawdown']:.1f}%")
