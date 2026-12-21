"""
run_user_test.py
================
Run backtests for 4 specific variations requested:
  Case 1: 12m + 6m + 3m (no skip at all)
  Case 2: 12m + 6m + (3m - 1m) (skip last month from 3m only)
  Case 3: 12m + (6m - 1m) + (3m - 1m) (skip last month from 3m and 6m)
  Case 4: (12m - 1m) + (6m - 1m) + (3m - 1m) (skip last month from all)
"""

import gc, gzip, json, math, os, sys, time
from datetime import datetime

sys.path.insert(0, os.path.dirname(__file__))
from engine import run_backtest, mean

DATA_PATH = os.path.join(os.path.dirname(__file__), "../data/backtest_data_compact.json.gz")

BASE_PARAMS = {
    "portfolioSize": 25, "exitRankMultiplier": 2,
    "sharpeWeight": 1.0, "proximityWeight": 0.0,
    "skipMonths": 1, "athProximityPct": 30, "exitAthProximityPct": 25,
    "volumeThresholdCr": 1.0, "volumeLookbackDays": 126,
    "cashCallEnabled": False, "cashCallMA": 50,
    "rebalanceFreq": "weekly", "minHoldWeeks": 2,
    "initialCapital": 1_000_000, "txnCostPct": 0.2,
    "normalizeScores": False, "athWindow": "full", "minPrice": 50,
}

print("Loading backtest data...", flush=True)
t0 = time.time()
with gzip.open(DATA_PATH, "rb") as f:
    raw = json.loads(f.read().decode())
STOCK_DATA = raw.get("stocks", raw)
NIFTY      = raw.get("indices", {}).get("NIFTY_50", [])
del raw; gc.collect()
print(f"Loaded {len(STOCK_DATA)} stocks in {time.time()-t0:.1f}s\n", flush=True)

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

cases = [
    (
        "Case 1: No Skip",
        "12m + 6m + 3m",
        {"skipMonths": 0, "skip6m": False, "skipAllWindows": False}
    ),
    (
        "Case 2: Skip 3m only",
        "12m + 6m + (3m - 1m) [Current Baseline]",
        {"skipMonths": 1, "skip6m": False, "skipAllWindows": False}
    ),
    (
        "Case 3: Skip 3m & 6m",
        "12m + (6m - 1m) + (3m - 1m)",
        {"skipMonths": 1, "skip6m": True, "skipAllWindows": False}
    ),
    (
        "Case 4: Skip All",
        "(12m - 1m) + (6m - 1m) + (3m - 1m)",
        {"skipMonths": 1, "skip6m": False, "skipAllWindows": True}
    ),
]

results = []

for label, desc, overrides in cases:
    print(f"Running [{label}]: {desc}...", flush=True)
    t1 = time.time()
    params = {**BASE_PARAMS, **overrides}
    bt = run_backtest(STOCK_DATA, NIFTY, params)
    m  = bt["metrics"]
    ec = bt["equityCurve"]

    full = {
        "cagr":        float(m["cagr"]),
        "maxDrawdown": float(m["maxDrawdown"]),
        "sharpe":      float(m["sharpe"]),
        "sortino":     float(m.get("sortino", 0)),
        "calmar":      float(m.get("calmar", 0)),
        "trades":      int(m.get("totalTrades", 0)),
        "winRate":     float(m.get("winRate", 0)),
        "years":       float(m["years"]),
        "finalEquity": float(m.get("finalEquity", 0)),
    }
    p09 = subperiod_cagr(ec, "2009-01-01", "2099-12-31")
    p15 = subperiod_cagr(ec, "2015-01-01", "2099-12-31")
    p21 = subperiod_cagr(ec, "2021-01-01", "2099-12-31")

    secs = round(time.time() - t1, 1)
    print(f"  --> CAGR: {full['cagr']:.2f}% | MaxDD: {full['maxDrawdown']:.2f}% | Sharpe: {full['sharpe']:.2f} | Trades: {full['trades']} ({secs}s)\n", flush=True)

    results.append({
        "label": label, "desc": desc, "params": overrides,
        "full": full, "p09": p09, "p15": p15, "p21": p21
    })
    del bt, ec; gc.collect()

output_path = os.path.join(os.path.dirname(__file__), "../data/user_test_results.json")
with open(output_path, "w") as f:
    json.dump(results, f, indent=2)

print("\n" + "="*105)
print(f"{'Case':<25} | {'Full CAGR':<10} | {'MaxDD':<8} | {'Sharpe':<8} | {'Post-09':<10} | {'Post-15':<10} | {'Post-21':<10} | {'Trades':<7}")
print("="*105)
for r in results:
    f = r["full"]
    p09 = f"{r['p09']['cagr']}%" if r["p09"] else "N/A"
    p15 = f"{r['p15']['cagr']}%" if r["p15"] else "N/A"
    p21 = f"{r['p21']['cagr']}%" if r["p21"] else "N/A"
    print(f"{r['label']:<25} | {f['cagr']:>8.2f}% | {f['maxDrawdown']:>7.1f}% | {f['sharpe']:>7.2f} | {p09:>9} | {p15:>9} | {p21:>9} | {f['trades']:>6}")
print("="*105)
