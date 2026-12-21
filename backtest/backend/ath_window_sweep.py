"""
ath_window_sweep.py
===================
Compares ATH window definitions:
  - full : all-time high from earliest available data (~2000)
  - 10y  : rolling 10-year high (2520 trading days)
  - 5y   : rolling 5-year high  (1260 trading days)

All other params match production config:
  sharpeWeight=1.0, proximityWeight=0.0, skipMonths=1,
  athProximityPct=30, volumeThresholdCr=1.0
"""

import gc, gzip, json, math, os, sys, time
from datetime import datetime

sys.path.insert(0, os.path.dirname(__file__))
from engine import run_backtest

DATA_PATH = os.path.join(os.path.dirname(__file__), "../data/backtest_data_compact.json.gz")
OUT_PATH  = os.path.join(os.path.dirname(__file__), "../data/ath_window_results.json")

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
configs = [
    ("full  (ATH from ~2000)", "All-time high — baseline", {"athWindow": "full"}),
    ("10y   (rolling 10-year)", "Max high over last 10 years (2520d)", {"athWindow": "10y"}),
    ("5y    (rolling 5-year)",  "Max high over last 5 years (1260d)",  {"athWindow": "5y"}),
]

results = []
t_total = time.time()

for label, desc, overrides in configs:
    print(f"  [{label}]…", end=" ", flush=True)
    t1 = time.time()

    params = {**BASE_PARAMS, **overrides}
    bt = run_backtest(STOCK_DATA, NIFTY, params)
    m  = bt["metrics"]
    ec = bt["equityCurve"]

    full = {
        "cagr":        float(m["cagr"]),
        "maxDrawdown": float(m["maxDrawdown"]),
        "sharpe":      float(m["sharpe"]),
        "years":       float(m["years"]),
        "totalReturn": float(m["totalReturn"]),
        "winRate":     m["winRate"],
        "totalTrades": m["totalTrades"],
    }
    post2009 = subperiod_cagr(ec, "2009-01-01", "2099-12-31")
    post2015 = subperiod_cagr(ec, "2015-01-01", "2099-12-31")
    post2021 = subperiod_cagr(ec, "2021-01-01", "2099-12-31")

    secs = round(time.time() - t1, 1)
    print(
        f"CAGR={full['cagr']:.1f}%  MaxDD={full['maxDrawdown']:.1f}%  "
        f"Sharpe={full['sharpe']:.2f}  ({secs}s)",
        flush=True,
    )

    results.append({
        "label": label, "desc": desc, "params": overrides,
        "full": full,
        "post2009": post2009,
        "post2015": post2015,
        "post2021": post2021,
    })

    del bt, ec; gc.collect()

# ── Save ───────────────────────────────────────────────────────────────────────
with open(OUT_PATH, "w") as f:
    json.dump(results, f, indent=2)

elapsed = round(time.time() - t_total)
print(f"\nDone in {elapsed}s  →  {OUT_PATH}\n", flush=True)

# ── Pretty table ───────────────────────────────────────────────────────────────
COL = 22
HDR = (f"{'Config':{COL}s}  {'── Full period ──':>32s}  "
       f"{'── Post-2009 ──':>22s}  {'── Post-2015 ──':>22s}  {'── Post-2021 ──':>22s}")
SEP = "─" * len(HDR)

best_cagr   = max(r["full"]["cagr"]   for r in results)
best_sharpe = max(r["full"]["sharpe"] for r in results)
low_dd      = min(r["full"]["maxDrawdown"] for r in results)

print(SEP)
print(HDR)
print(f"{'':22s}  {'CAGR':>6s}  {'TotRet':>7s}  {'MaxDD':>7s}  {'Sharpe':>6s}  {'Yrs':>4s}  "
      f"{'CAGR':>6s}  {'MaxDD':>7s}  {'Yrs':>4s}  "
      f"{'CAGR':>6s}  {'MaxDD':>7s}  {'Yrs':>4s}  "
      f"{'CAGR':>6s}  {'MaxDD':>7s}  {'Yrs':>4s}")
print(SEP)

for r in results:
    f   = r["full"]
    p09 = r["post2009"] or {}
    p15 = r["post2015"] or {}
    p21 = r["post2021"] or {}
    markers = ""
    if abs(f["cagr"]        - best_cagr)   < 0.05: markers += " ◀CAGR"
    if abs(f["sharpe"]      - best_sharpe) < 0.005: markers += " ◀Sharpe"
    if abs(f["maxDrawdown"] - low_dd)      < 0.05:  markers += " ◀LowDD"
    print(
        f"{r['label']:{COL}s}  "
        f"{f['cagr']:>5.1f}%  {f['totalReturn']:>6.0f}%  {f['maxDrawdown']:>6.1f}%  {f['sharpe']:>6.2f}  {f['years']:>4.1f}  "
        f"{p09.get('cagr', 0):>5.1f}%  {p09.get('maxDrawdown', 0):>6.1f}%  {p09.get('years', 0):>4.1f}  "
        f"{p15.get('cagr', 0):>5.1f}%  {p15.get('maxDrawdown', 0):>6.1f}%  {p15.get('years', 0):>4.1f}  "
        f"{p21.get('cagr', 0):>5.1f}%  {p21.get('maxDrawdown', 0):>6.1f}%  {p21.get('years', 0):>4.1f}"
        f"{markers}"
    )

print(SEP)
print(f"\nNote: proximityWeight=0, sharpeWeight=1.0 (pure Sharpe scoring).")
print(f"      athProximityPct=30 (≥70% of ATH) applied with each window definition.")
print(f"      Post-2021 is short (~4y); treat with caution.", flush=True)
