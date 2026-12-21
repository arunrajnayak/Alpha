"""
from_date_backtest.py
=====================
Run a backtest as if starting a fresh portfolio from a given date.

Usage:
  python3 from_date_backtest.py 2024-08-11
  python3 from_date_backtest.py 2024-08-11 --capital 2500000
"""

import gc, gzip, json, math, os, sys, time
from datetime import datetime

sys.path.insert(0, os.path.dirname(__file__))
from engine import run_backtest, DEFAULT_PARAMS, mean

DATA_PATH = os.path.join(os.path.dirname(__file__), "../data/backtest_data_compact.json.gz")

# ── Parse args ────────────────────────────────────────────────────────────────
start_date = sys.argv[1] if len(sys.argv) > 1 else "2024-08-11"
capital = int(sys.argv[2]) if len(sys.argv) > 3 and sys.argv[2] == "--capital" else None
if "--capital" in sys.argv:
    idx = sys.argv.index("--capital")
    capital = int(sys.argv[idx + 1])

params = {**DEFAULT_PARAMS}
if capital:
    params["initialCapital"] = capital

print(f"Backtest from {start_date}, capital = ₹{params['initialCapital']:,}", flush=True)

# ── Load data ─────────────────────────────────────────────────────────────────
print("Loading data…", flush=True)
t0 = time.time()
with gzip.open(DATA_PATH, "rb") as f:
    raw = json.loads(f.read().decode())
ALL_STOCK_DATA = raw.get("stocks", raw)
NIFTY = raw.get("indices", {}).get("NIFTY_50", [])
del raw
gc.collect()
print(f"  {len(ALL_STOCK_DATA)} stocks  ({time.time()-t0:.1f}s)", flush=True)

# ── Filter data: keep candles from ~18 months before start_date ───────────────
# Scoring needs 12 months (252 days) of lookback, so keep 18 months buffer.
from datetime import timedelta
warmup_start = (datetime.strptime(start_date, "%Y-%m-%d") - timedelta(days=550)).strftime("%Y-%m-%d")
print(f"  Warmup from {warmup_start} (18-month lookback for scoring)", flush=True)

# ETF whitelist matching the live screener — only these non-equity symbols are allowed
ETF_WHITELIST = {"GOLDBEES", "SILVERBEES"}

# Known ETF/index fund suffixes to exclude (unless whitelisted)
ETF_KEYWORDS = {"LIQUID", "GOLD", "SILVER", "NIFTY", "BEES", "ETF", "IETF",
                "GILT", "SENSEX", "BANK", "INFRA", "NEXT50", "SDL", "GSEC",
                "CONSUMI", "DIVOP", "NV20", "HEALTH", "MANUF", "SHARIA",
                "COMMO", "PSUBNK", "HNGSNB", "NIF100", "MID150", "JUNIOR"}

def is_etf_like(sym):
    """Heuristic: symbol contains ETF keywords and is NOT in the whitelist."""
    if sym in ETF_WHITELIST:
        return False
    upper = sym.upper()
    return any(kw in upper for kw in ETF_KEYWORDS)

STOCK_DATA = {}
excluded_etfs = 0
for sym, candles in ALL_STOCK_DATA.items():
    if is_etf_like(sym):
        excluded_etfs += 1
        continue
    filtered = [c for c in candles if c["date"] >= warmup_start]
    if filtered:
        STOCK_DATA[sym] = filtered
print(f"  Excluded {excluded_etfs} ETF/index fund symbols (whitelist: {', '.join(sorted(ETF_WHITELIST))})")

NIFTY_FILTERED = [c for c in NIFTY if c["date"] >= warmup_start]
del ALL_STOCK_DATA
gc.collect()
print(f"  Filtered to {len(STOCK_DATA)} stocks with data from {warmup_start}", flush=True)

# ── Run backtest ──────────────────────────────────────────────────────────────
print(f"\nRunning backtest…", flush=True)
t1 = time.time()
bt = run_backtest(STOCK_DATA, NIFTY_FILTERED, params)
secs = round(time.time() - t1, 1)
m = bt["metrics"]
ec = bt["equityCurve"]
print(f"  Done in {secs}s", flush=True)

# ── Extract sub-period from start_date onwards ────────────────────────────────
def date_to_dt(s): return datetime.strptime(s, "%Y-%m-%d")

# Full backtest period (includes warmup)
full_start = ec[0]["date"] if ec else "?"
full_end = ec[-1]["date"] if ec else "?"
print(f"\n  Full backtest period: {full_start} → {full_end}")
print(f"  Full CAGR={m['cagr']}%  MaxDD={m['maxDrawdown']}%  Sharpe={m['sharpe']}  Trades={m['totalTrades']}")

# From start_date onwards
sub = [p for p in ec if p["date"] >= start_date]
if len(sub) < 5:
    print(f"\n  ERROR: Not enough data points from {start_date} onwards ({len(sub)} points)")
    sys.exit(1)

sv, ev = sub[0]["value"], sub[-1]["value"]
yrs = (date_to_dt(sub[-1]["date"]) - date_to_dt(sub[0]["date"])).days / 365.25
cagr = (math.pow(ev / sv, 1 / yrs) - 1) * 100 if yrs > 0.5 else 0
peak = maxdd = 0.0
for p in sub:
    peak = max(peak, p["value"])
    maxdd = min(maxdd, (p["value"] - peak) / peak * 100)

# Sharpe from daily returns
daily_rets = []
for i in range(1, len(sub)):
    if sub[i-1]["value"] > 0:
        daily_rets.append((sub[i]["value"] - sub[i-1]["value"]) / sub[i-1]["value"])
avg_ret = mean(daily_rets) if daily_rets else 0
from engine import std
std_ret = std(daily_rets) if len(daily_rets) > 1 else 0
sharpe = (avg_ret * 252) / (std_ret * math.sqrt(252)) if std_ret > 0 else 0

# Nifty benchmark for same period
nifty_sub = [c for c in NIFTY_FILTERED if c["date"] >= start_date]
nifty_cagr = 0
nifty_dd = 0
if len(nifty_sub) >= 5:
    nsv, nev = nifty_sub[0]["close"], nifty_sub[-1]["close"]
    nyrs = (date_to_dt(nifty_sub[-1]["date"]) - date_to_dt(nifty_sub[0]["date"])).days / 365.25
    nifty_cagr = (math.pow(nev / nsv, 1 / nyrs) - 1) * 100 if nyrs > 0.5 else 0
    npeak = ndd = 0
    for c in nifty_sub:
        npeak = max(npeak, c["close"])
        ndd = min(ndd, (c["close"] - npeak) / npeak * 100)
    nifty_dd = ndd

# Trades from start_date
trades_in_period = [t for t in bt.get("trades", []) if t.get("date", "") >= start_date]
buy_trades = [t for t in trades_in_period if t.get("type") == "BUY"]
sell_trades = [t for t in trades_in_period if t.get("type") == "SELL"]

# Current holdings
holdings = bt.get("holdings", [])

# Monthly returns from start_date
monthly = bt.get("monthlyReturns", [])
monthly_from = [m for m in monthly if m.get("month", "") >= start_date[:7]]

print(f"\n{'='*70}")
print(f"  BACKTEST FROM {start_date}")
print(f"  Capital: ₹{params['initialCapital']:,}")
print(f"{'='*70}")
print(f"\n  Period:        {sub[0]['date']} → {sub[-1]['date']} ({yrs:.1f} years)")
print(f"  Start Value:   ₹{sv:,.0f}")
print(f"  End Value:     ₹{ev:,.0f}")
print(f"  Total Return:  {((ev/sv) - 1) * 100:.1f}%")
print(f"\n  CAGR:          {cagr:.1f}%")
print(f"  Max Drawdown:  {maxdd:.1f}%")
print(f"  Sharpe:        {sharpe:.2f}")
print(f"\n  Nifty 50 CAGR: {nifty_cagr:.1f}%")
print(f"  Nifty 50 MaxDD:{nifty_dd:.1f}%")
print(f"  Alpha:         {cagr - nifty_cagr:+.1f}% CAGR over Nifty")
print(f"\n  Trades:        {len(trades_in_period)} ({len(buy_trades)} buys, {len(sell_trades)} sells)")
if sell_trades:
    wins = sum(1 for t in sell_trades if t.get("pnl", 0) > 0)
    print(f"  Win Rate:      {wins/len(sell_trades)*100:.0f}%")
print(f"  Holdings:      {len(holdings)} stocks")

# Print current holdings
if holdings:
    print(f"\n  Current Holdings:")
    for h in sorted(holdings, key=lambda x: x["symbol"]):
        print(f"    {h['symbol']:20s}  {h['shares']:>6.0f} shares  entry ₹{h['entryPrice']:>8.1f}  ({h['entryDate']})")

# Monthly returns table
if monthly_from:
    print(f"\n  Monthly Returns (from {start_date[:7]}):")
    for mr in monthly_from:
        bar = "█" * max(0, int(abs(mr["return"]) * 10))
        sign = "▼" if mr["return"] < 0 else " "
        print(f"    {mr['month']}  {sign}{mr['return']:>6.1f}%  {bar}")

print(f"\n{'='*70}")
