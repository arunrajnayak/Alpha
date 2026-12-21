"""Unit tests for upgraded modular backtest engine."""

import math
import os
import sys
from datetime import datetime, timedelta

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
from engine import (
    DEFAULT_PARAMS,
    _apply_cross_sectional_scoring,
    _compute_fy_tax,
    _trade_cost_rate,
    build_fast_cache,
    build_prefix_sums,
    compute_beta_and_residuals,
    frog_in_the_pan_id,
    run_backtest,
    score_stock,
)


def _make_candles(start_date="2023-01-02", n=320, drift=0.001, amp=0.005, series="EQ", mcap=5000.0, symbol="TEST"):
    d = datetime.strptime(start_date, "%Y-%m-%d")
    out = []
    p = 100.0
    for i in range(n):
        while d.weekday() >= 5:
            d += timedelta(days=1)
        # Deterministic alternating return
        r = drift + (amp if i % 2 == 0 else -amp * 0.5)
        p = p * (1 + r)
        out.append({
            "date": d.strftime("%Y-%m-%d"),
            "symbol": symbol,
            "series": series,
            "open": p * 0.998,
            "high": p * 1.005,
            "low": p * 0.995,
            "close": p,
            "rawClose": p,
            "volume": 500_000,
            "turnover": 50_000_000.0,  # 5 Cr
            "mcapCr": mcap,
        })
        d += timedelta(days=1)
    return out


def test_raw_sharpe_baseline_and_raw_close_guard():
    # Stock had a historical 5:1 split so adjusted price is 20, but rawClose on the day was 100 (>=50)
    candles = _make_candles(n=280, drift=0.002, amp=0.004)
    for c in candles:
        c["close"] = c["close"] * 0.2
        c["high"] = c["high"] * 0.2
        c["low"] = c["low"] * 0.2
        c["open"] = c["open"] * 0.2
        # rawClose remains >= 50
    ps = build_prefix_sums(candles)
    res = score_stock(candles, len(candles) - 1, DEFAULT_PARAMS, ps, symbol="SPLITOK")
    assert res is not None
    assert res["avgSharpe"] > 0

    # When rawClose < minPrice (₹50), entry must be rejected
    candles[-1]["rawClose"] = 45.0
    res_low = score_stock(candles, len(candles) - 1, DEFAULT_PARAMS, ps, symbol="PENNY")
    assert res_low is None


def test_fast_cache_exact_parity():
    candles = _make_candles(n=300, drift=0.0015, amp=0.007)
    idx = len(candles) - 1
    r_slow = score_stock(candles, idx, DEFAULT_PARAMS, build_prefix_sums(candles), symbol="FASTCHK")
    fc = build_fast_cache(candles)
    r_fast = score_stock(candles, idx, DEFAULT_PARAMS, fc["ps_close"], symbol="FASTCHK", fast_cache=fc)
    assert r_slow is not None and r_fast is not None
    assert abs(r_slow["sharpe12"] - r_fast["sharpe12"]) < 1e-8
    assert abs(r_slow["sharpe6"] - r_fast["sharpe6"]) < 1e-8
    assert abs(r_slow["sharpe3"] - r_fast["sharpe3"]) < 1e-8
    assert abs(r_slow["proximity"] - r_fast["proximity"]) < 1e-8


def test_fast_residual_cache_exact_parity():
    candles = _make_candles(n=300, drift=0.0018, amp=0.009)
    # Break exact collinearity so residuals have non-zero variance
    for i, c in enumerate(candles):
        adj = 1.0 + 0.004 * math.sin(i * 0.37)
        c["close"] *= adj
        c["rawClose"] *= adj
        c["high"] *= adj
        c["low"] *= adj
        c["open"] *= adj
    bench = _make_candles(n=300, drift=0.0006, amp=0.007, symbol="NIFTY50")
    bench_map = {c["date"]: i for i, c in enumerate(bench)}
    from engine import compute_returns
    bench_rets = [0.0] + compute_returns([c["close"] for c in bench])
    p_res = {**DEFAULT_PARAMS, "scoreMethod": "residual_sharpe"}
    idx = len(candles) - 1

    r_slow = score_stock(
        candles, idx, p_res, build_prefix_sums(candles),
        symbol="RESCHK", bench_date_map=bench_map, bench_returns_by_idx=bench_rets,
    )
    fc = build_fast_cache(candles, bench_map, bench_rets)
    r_fast = score_stock(
        candles, idx, p_res, fc["ps_close"],
        symbol="RESCHK", bench_date_map=bench_map, bench_returns_by_idx=bench_rets, fast_cache=fc,
    )
    assert r_slow is not None and r_fast is not None
    assert abs(r_slow["sharpe12"] - r_fast["sharpe12"]) < 1e-8
    assert abs(r_slow["sharpe6"] - r_fast["sharpe6"]) < 1e-8
    assert abs(r_slow["sharpe3"] - r_fast["sharpe3"]) < 1e-8


def test_series_and_pit_mcap_filtering():
    be_candles = _make_candles(n=280, series="BE", mcap=5000.0)
    params = {**DEFAULT_PARAMS, "enforceSeriesFilter": True, "enforcePointInTimeMcap": True, "mcapMinCr": 1500}
    assert score_stock(be_candles, len(be_candles) - 1, params, build_prefix_sums(be_candles), symbol="BESTOCK") is None
    # Held stock is NOT blocked from scoring on BE check
    assert score_stock(be_candles, len(be_candles) - 1, params, build_prefix_sums(be_candles), symbol="BESTOCK", is_held=True) is not None

    small_candles = _make_candles(n=280, series="EQ", mcap=800.0)
    assert score_stock(small_candles, len(small_candles) - 1, params, build_prefix_sums(small_candles), symbol="MICRO") is None


def test_zscore_winsorization_tames_outliers():
    scores = [
        {"symbol": f"S{i}", "sharpe12": 1.0 + i * 0.1, "sharpe6": 1.0 + i * 0.1, "sharpe3": 1.0 + i * 0.1,
         "avgSharpe": 1.0 + i * 0.1, "proximity": 0.9, "fipId": -0.2, "composite": 0.0}
        for i in range(15)
    ]
    scores.append({
        "symbol": "OUTLIER", "sharpe12": 2.0, "sharpe6": 2.0, "sharpe3": 60.0,
        "avgSharpe": 21.33, "proximity": 0.95, "fipId": 0.1, "composite": 0.0,
    })
    params = {**DEFAULT_PARAMS, "scoreMethod": "zscore_sharpe", "zscoreClip": 3.0}
    _apply_cross_sectional_scoring(scores, params)
    outlier = next(s for s in scores if s["symbol"] == "OUTLIER")
    # Z-score per window is capped at +3.0 so composite cannot exceed 3.0
    assert outlier["composite"] <= 3.0001


def test_fip_smoothness_prefers_steady_trend_over_jump():
    # Steady upward returns vs one giant jump + flat/choppy days
    steady = [0.004] * 100 + [-0.001] * 20
    jumpy = [-0.001] * 118 + [0.22, 0.22]
    assert frog_in_the_pan_id(steady) < frog_in_the_pan_id(jumpy)


def test_residual_returns_strip_market_beta():
    bench = [0.01 if i % 2 == 0 else -0.008 for i in range(100)]
    # Pure 2x beta + zero alpha
    stock = [2.0 * r for r in bench]
    beta, resids = compute_beta_and_residuals(stock, bench)
    assert abs(beta - 2.0) < 1e-6
    assert all(abs(r) < 1e-9 for r in resids)


def test_indian_tax_loss_offsets_match_charges_ts():
    # STCL (-100) offsets STCG (+60) first, leaving -40 STCL which offsets LTCG (+100) -> 60 LTCG * 12.5% = 7.5
    tax1 = _compute_fy_tax({"stcg_gain": 60.0, "stcg_loss": 100.0, "ltcg_gain": 100.0, "ltcg_loss": 0.0})
    assert abs(tax1 - 7.5) < 1e-6

    # LTCL (-80) cannot offset STCG (+50): taxable STCG = 50 * 20% = 10.0
    tax2 = _compute_fy_tax({"stcg_gain": 50.0, "stcg_loss": 0.0, "ltcg_gain": 40.0, "ltcg_loss": 80.0})
    assert abs(tax2 - 10.0) < 1e-6


def test_realistic_slippage_scales_with_liquidity():
    r_liquid = _trade_cost_rate("BUY", 50e7, {"slippageModel": "indian_realistic", "slippageBaseBps": 5.0, "slippageImpactBps": 20.0})
    r_thin = _trade_cost_rate("BUY", 1e7, {"slippageModel": "indian_realistic", "slippageBaseBps": 5.0, "slippageImpactBps": 20.0})
    assert r_thin > r_liquid


def test_backtest_delisting_sector_cap_and_vol_target():
    # Build 6 stocks: 4 in TECH (1 delists early), 2 in PHARMA
    stock_data = {}
    isin_meta = {}
    for i in range(4):
        n = 360 if i == 0 else 450
        sym = f"TECH{i}"
        stock_data[sym] = _make_candles(n=n, drift=0.0022 - i * 0.0001, amp=0.004, symbol=sym)
        isin_meta[sym] = {"symbol": sym, "sector": "TECH"}
    for i in range(2):
        sym = f"PHARMA{i}"
        stock_data[sym] = _make_candles(n=450, drift=0.0015, amp=0.004, symbol=sym)
        isin_meta[sym] = {"symbol": sym, "sector": "PHARMA"}

    bench = _make_candles(n=450, drift=0.0005, amp=0.008, symbol="NIFTY50")
    params = {
        **DEFAULT_PARAMS,
        "portfolioSize": 4,
        "exitRankMultiplier": 2,
        "maxSectorSlots": 2,
        "regimeMode": "vol_target",
        "volTargetPct": 15.0,
        "sizingMode": "inv_vol",
        "taxEnabled": True,
        "slippageModel": "indian_realistic",
        "delistingHaircutPct": 10.0,
        "startIdxOverride": 260,
    }
    res = run_backtest(stock_data, bench, params, isin_meta=isin_meta)
    assert len(res["fullEquityCurve"]) >= len(res["equityCurve"])
    assert int(res["metrics"]["delistedExits"]) >= 1
    assert any(t["reason"] == "DELISTED" for t in res["allTrades"])
    # Ensure sector cap of max 2 TECH holdings held simultaneously
    tech_held = [h for h in res["holdings"] if h["symbol"].startswith("TECH")]
    assert len(tech_held) <= 2


def test_hybrid_z_resid_scoring():
    # Pure market-beta clone vs idiosyncratic-drift stock
    bench = _make_candles(n=350, drift=0.001, amp=0.01, symbol="NIFTY50")
    s_high_beta = _make_candles(n=350, drift=0.0015, amp=0.012, symbol="BETA")
    s_alpha = _make_candles(n=350, drift=0.0018, amp=0.004, symbol="ALPHA")
    bm = {c["date"]: i for i, c in enumerate(bench)}
    br = [0.0] + [(bench[i]["close"] - bench[i - 1]["close"]) / bench[i - 1]["close"] for i in range(1, len(bench))]

    def score_list(method, resid_w=0.5):
        p = {**DEFAULT_PARAMS, "scoreMethod": method, "zscoreNormalize": True, "residWeight": resid_w, "mcapMinCr": 0, "volumeThresholdCr": 0}
        out = []
        for sym, cands in [("BETA", s_high_beta), ("ALPHA", s_alpha)]:
            r = score_stock(cands, 300, p, build_prefix_sums(cands), symbol=sym, bench_date_map=bm, bench_returns_by_idx=br, fast_cache=build_fast_cache(cands, bm, br))
            out.append({"symbol": sym, **r})
        _apply_cross_sectional_scoring(out, p)
        return {o["symbol"]: o["composite"] for o in out}

    z_only = score_list("zscore_sharpe")
    r_only = score_list("residual_sharpe")
    hyb = score_list("hybrid_z_resid", resid_w=0.5)
    # 50/50 blend must lie strictly between or equal to the pure Z and pure ResidZ extremes
    for sym in ("BETA", "ALPHA"):
        lo, hi = sorted([z_only[sym], r_only[sym]])
        assert lo - 1e-9 <= hyb[sym] <= hi + 1e-9


def test_be_exit_modes():
    # Build 4 stocks; flip STOCK0 to series="BE" partway through and compare none vs rebalance vs immediate
    bench = _make_candles(n=400, drift=0.0005, amp=0.006, symbol="NIFTY50")
    stock_data = {}
    for i in range(4):
        cands = _make_candles(n=400, drift=0.0020 - i * 0.0001, amp=0.004, symbol=f"S{i}")
        for c in cands:
            c["series"] = "EQ"
        stock_data[f"S{i}"] = cands

    # Mark S0 as BE starting on day 291 (mid-month!)
    for idx in range(291, 350):
        stock_data["S0"][idx]["series"] = "BE"
    be_start_date = stock_data["S0"][291]["date"]

    base = {
        **DEFAULT_PARAMS,
        "portfolioSize": 2,
        "rebalanceFreq": "monthly",
        "minHoldWeeks": 12,
        "startIdxOverride": 260,
        "mcapMinCr": 0,
        "volumeThresholdCr": 0,
    }
    res_none = run_backtest(stock_data, bench, {**base, "beExitMode": "none"})
    res_reb = run_backtest(stock_data, bench, {**base, "beExitMode": "rebalance"})
    res_imm = run_backtest(stock_data, bench, {**base, "beExitMode": "immediate"})

    assert not any(t.get("reason") in ("BE_5PCT_REB", "BE_5PCT_IMM") for t in res_none["allTrades"])
    reb_exits = [t for t in res_reb["allTrades"] if t.get("reason") == "BE_5PCT_REB"]
    imm_exits = [t for t in res_imm["allTrades"] if t.get("reason") == "BE_5PCT_IMM"]
    assert len(reb_exits) >= 1 and len(imm_exits) >= 1
    assert imm_exits[0]["date"] == be_start_date
    assert reb_exits[0]["date"] >= imm_exits[0]["date"]
    # Ensure a stock sold for BE_5PCT_REB is NOT re-bought on the exact same day
    for rx in reb_exits:
        same_day_buys = [t for t in res_reb["allTrades"] if t["date"] == rx["date"] and t["symbol"] == rx["symbol"] and t["action"] == "BUY"]
        assert len(same_day_buys) == 0
