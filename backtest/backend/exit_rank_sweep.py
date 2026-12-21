"""
exit_rank_sweep.py
==================
Compare exit rank thresholds 50 vs 60 with S10/P0 (pure Sharpe) + skip=Y.

portfolioSize = 25 in both cases.
  WRH50: exitRankMultiplier = 2.0  → exit when rank > 50
  WRH60: exitRankMultiplier = 2.4  → exit when rank > 60

Output per config:
  • Full period  — CAGR, MaxDD, Sharpe
  • Post-2009    — CAGR, MaxDD
  • Pre-2009     — CAGR, MaxDD
"""

import gc, gzip, json, math, os, sys, time
from datetime import datetime

sys.path.insert(0, os.path.dirname(__file__))
from engine import run_backtest, mean

DATA_PATH = os.path.join(os.path.dirname(__file__), "../data/backtest_data_compact.json.gz")
OUT_PATH  = os.path.join(os.path.dirname(__file__), "../data/exit_rank_results.json")

BASE_PARAMS = {
    "portfolioSize": 25,
    "athProximityPct": 30, "exitAthProximityPct": 25,
    "volumeThresholdCr": 1.0, "volumeLookbackDays": 126,
    "cashCallEnabled": False, "cashCallMA": 50,
    "rebalanceFreq": "weekly", "minHoldWeeks": 2,
    "initialCapital": 1_000_000, "txnCostPct": 0.2,
    "normalizeScores": False, "athWindow": "full", "minPrice": 50,
    # Fixed: pure Sharpe, skip last month
    "sharpeWeight": 1.0, "proximityWeight": 0.0, "skipMonths": 1,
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

# ── Configs ────────────────────────────────────────────────────────────────────
# (exitRankMultiplier, label)
configs = [
    (2.0, "WRH50  S10/P0 skip=Y"),   # exit at rank > 50
    (2.4, "WRH60  S10/P0 skip=Y"),   # exit at rank > 60
]

results = []
t_total = time.time()

for multiplier, label in configs:
    exit_rank = int(BASE_PARAMS["portfolioSize"] * multiplier)
    print(f"  [{label}]  exitRank={exit_rank}…", end=" ", flush=True)
    t1 = time.time()

    params = {**BASE_PARAMS, "exitRankMultiplier": multiplier}
    bt = run_backtest(STOCK_DATA, NIFTY, params)
    m  = bt["metrics"]
    ec = bt["equityCurve"]

    full = {
        "cagr":        float(m["cagr"]),
        "maxDrawdown": float(m["maxDrawdown"]),
        "sharpe":      float(m["sharpe"]),
        "years":       float(m["years"]),
    }

    post2009 = subperiod_cagr(ec, "2009-01-01", "2099-12-31")
    pre2009  = subperiod_cagr(ec, "2000-01-01", "2008-12-31")

    secs = round(time.time() - t1, 1)
    print(
        f"Full CAGR={full['cagr']:.1f}%  MaxDD={full['maxDrawdown']:.1f}%  "
        f"Sharpe={full['sharpe']:.2f} | "
        f"Post-2009 CAGR={(post2009['cagr'] if post2009 else 0):.1f}%  ({secs}s)",
        flush=True,
    )

    results.append({
        "label": label,
        "exitRank": exit_rank,
        "exitRankMultiplier": multiplier,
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

HDR = f"{'Config':26s}  {'─── Full period ───':>30s}  {'── Post-2009 ──':>24s}  {'── Pre-2009 ──':>22s}"
SEP = "─" * len(HDR)

print(SEP)
print(HDR)
print(f"{'':26s}  {'CAGR':>6s}  {'MaxDD':>7s}  {'Sharpe':>6s}  {'Yrs':>4s}  "
      f"{'CAGR':>6s}  {'MaxDD':>7s}  {'Yrs':>4s}  "
      f"{'CAGR':>6s}  {'MaxDD':>7s}  {'Yrs':>4s}")
print(SEP)

for r in results:
    f  = r["full"]
    p  = r["post2009"] or {}
    pr = r["pre2009"]  or {}

    best_cagr = max(x["full"]["cagr"] for x in results)
    marker = " ◀" if abs(f["cagr"] - best_cagr) < 0.05 else "  "

    print(
        f"{r['label']:26s}  "
        f"{f['cagr']:>5.1f}%  {f['maxDrawdown']:>6.1f}%  {f['sharpe']:>6.2f}  {f['years']:>4.1f}  "
        f"{p.get('cagr', 0):>5.1f}%  {p.get('maxDrawdown', 0):>6.1f}%  {p.get('years', 0):>4.1f}  "
        f"{pr.get('cagr', 0):>5.1f}%  {pr.get('maxDrawdown', 0):>6.1f}%  {pr.get('years', 0):>4.1f}"
        f"{marker}"
    )

print(SEP)

best_sharpe = max(results, key=lambda r: r["full"]["sharpe"])
best_cagr   = max(results, key=lambda r: r["full"]["cagr"])
low_dd      = min(results, key=lambda r: r["full"]["maxDrawdown"])

print(f"\n  Best Sharpe:  {best_sharpe['label']}  →  {best_sharpe['full']['sharpe']:.2f}")
print(f"  Best CAGR:    {best_cagr['label']}  →  {best_cagr['full']['cagr']:.1f}%")
print(f"  Lowest MaxDD: {low_dd['label']}  →  {low_dd['full']['maxDrawdown']:.1f}%")
print(f"\nNote: exitRankMultiplier 2.0 → exit at rank>50, 2.4 → exit at rank>60. portfolioSize=25.")
