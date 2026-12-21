"""
Momentum Strategy Backtest Engine — Modular, Survivorship-Aware, Tax- & Slippage-Realistic.
Maintains exact backward compatibility with DEFAULT_PARAMS / baseline_v1 while supporting
pluggable scoring, liquidity, regime/volatility scaling, sizing, sector caps, and Indian taxes.
"""

import math
from datetime import datetime


# ── Math Primitives ──────────────────────────────────────────────────────────

def compute_returns(closes):
    ret = []
    for i in range(1, len(closes)):
        if closes[i - 1] != 0:
            ret.append((closes[i] - closes[i - 1]) / closes[i - 1])
        else:
            ret.append(0.0)
    return ret


def mean(arr):
    return sum(arr) / len(arr) if arr else 0.0


def std(arr):
    if len(arr) < 2:
        return 0.0
    m = mean(arr)
    return math.sqrt(sum((x - m) ** 2 for x in arr) / (len(arr) - 1))


def median(arr):
    if not arr:
        return 0.0
    s = sorted(arr)
    mid = len(s) // 2
    return s[mid] if len(s) % 2 else (s[mid - 1] + s[mid]) / 2


def sharpe_ratio(returns):
    if len(returns) < 20:
        return float("-inf")
    m = mean(returns)
    s = std(returns)
    if s <= 1e-12:
        return 0.0
    return (m * 252) / (s * math.sqrt(252))


def build_prefix_sums(candles):
    ps = [0.0] * (len(candles) + 1)
    for i, c in enumerate(candles):
        ps[i + 1] = ps[i] + c["close"]
    return ps


def build_fast_cache(candles, bench_date_map=None, bench_returns_by_idx=None):
    """Precompute O(1) prefix sums for closes, running max highs, returns, return-squares, and aligned bench stats."""
    n = len(candles)
    ps_close = [0.0] * (n + 1)
    max_high = [0.0] * n
    ps_ret = [0.0] * (n + 1)
    ps_ret2 = [0.0] * (n + 1)
    ps_non_eq = [0] * (n + 1)
    ps_c2c = [0] * (n + 1)
    ps_touch5 = [0] * (n + 1)
    ps_gt5 = [0] * (n + 1)
    turnovers = [0.0] * n

    has_bench = bool(bench_date_map and bench_returns_by_idx)
    ps_n = [0] * (n + 1) if has_bench else None
    ps_rs = [0.0] * (n + 1) if has_bench else None
    ps_rb = [0.0] * (n + 1) if has_bench else None
    ps_rs2 = [0.0] * (n + 1) if has_bench else None
    ps_rb2 = [0.0] * (n + 1) if has_bench else None
    ps_rsb = [0.0] * (n + 1) if has_bench else None

    cur_max = 0.0
    prev_c = 0.0
    for i, c in enumerate(candles):
        cl = c["close"]
        hi = c["high"]
        ps_close[i + 1] = ps_close[i] + cl
        if hi > cur_max:
            cur_max = hi
        max_high[i] = cur_max
        tv = c.get("turnover")
        turnovers[i] = tv if tv else (cl * c["volume"])

        if i > 0 and prev_c != 0:
            r = (cl - prev_c) / prev_c
        else:
            r = 0.0
        ps_ret[i + 1] = ps_ret[i] + r
        ps_ret2[i + 1] = ps_ret2[i] + r * r

        ser = c.get("series")
        ps_non_eq[i + 1] = ps_non_eq[i] + (1 if (ser and ser != "EQ") else 0)
        is_flat = c["open"] == hi == c["low"] == cl
        ps_c2c[i + 1] = ps_c2c[i] + (1 if is_flat else 0)
        abs_pct = abs(r) * 100.0
        ps_touch5[i + 1] = ps_touch5[i] + (1 if (4.7 <= abs_pct <= 5.25) else 0)
        ps_gt5[i + 1] = ps_gt5[i] + (1 if (abs_pct > 5.25) else 0)

        if has_bench:
            bi = bench_date_map.get(c["date"])
            if i > 0 and prev_c > 0 and bi is not None and bi > 0:
                rb = bench_returns_by_idx[bi]
                ps_n[i + 1] = ps_n[i] + 1
                ps_rs[i + 1] = ps_rs[i] + r
                ps_rb[i + 1] = ps_rb[i] + rb
                ps_rs2[i + 1] = ps_rs2[i] + r * r
                ps_rb2[i + 1] = ps_rb2[i] + rb * rb
                ps_rsb[i + 1] = ps_rsb[i] + r * rb
            else:
                ps_n[i + 1] = ps_n[i]
                ps_rs[i + 1] = ps_rs[i]
                ps_rb[i + 1] = ps_rb[i]
                ps_rs2[i + 1] = ps_rs2[i]
                ps_rb2[i + 1] = ps_rb2[i]
                ps_rsb[i + 1] = ps_rsb[i]

        prev_c = cl

    return {
        "ps_close": ps_close,
        "max_high": max_high,
        "ps_ret": ps_ret,
        "ps_ret2": ps_ret2,
        "ps_non_eq": ps_non_eq,
        "ps_c2c": ps_c2c,
        "ps_touch5": ps_touch5,
        "ps_gt5": ps_gt5,
        "turnovers": turnovers,
        "ps_n": ps_n,
        "ps_rs": ps_rs,
        "ps_rb": ps_rb,
        "ps_rs2": ps_rs2,
        "ps_rb2": ps_rb2,
        "ps_rsb": ps_rsb,
    }


def residual_beta_and_sharpes_from_cache(fc, beta_start, date_idx, windows):
    """O(1) 1y beta + O(1) residual Sharpe per window using aligned prefix sums."""
    ps_n = fc["ps_n"]
    if ps_n is None:
        return None
    n_b = ps_n[date_idx + 1] - ps_n[beta_start + 1]
    beta = 1.0
    if n_b >= 20:
        srs = fc["ps_rs"][date_idx + 1] - fc["ps_rs"][beta_start + 1]
        srb = fc["ps_rb"][date_idx + 1] - fc["ps_rb"][beta_start + 1]
        srb2 = fc["ps_rb2"][date_idx + 1] - fc["ps_rb2"][beta_start + 1]
        srsb = fc["ps_rsb"][date_idx + 1] - fc["ps_rsb"][beta_start + 1]
        ms = srs / n_b
        mb = srb / n_b
        var_b = (srb2 - n_b * mb * mb) / (n_b - 1)
        if var_b > 1e-18:
            cov = (srsb - n_b * ms * mb) / (n_b - 1)
            beta = cov / var_b
        else:
            beta = 0.0

    out = []
    for ws, we in windows:
        n_w = ps_n[we + 1] - ps_n[ws + 1]
        if n_w < 20:
            out.append(float("-inf"))
            continue
        srs = fc["ps_rs"][we + 1] - fc["ps_rs"][ws + 1]
        srb = fc["ps_rb"][we + 1] - fc["ps_rb"][ws + 1]
        srs2 = fc["ps_rs2"][we + 1] - fc["ps_rs2"][ws + 1]
        srb2 = fc["ps_rb2"][we + 1] - fc["ps_rb2"][ws + 1]
        srsb = fc["ps_rsb"][we + 1] - fc["ps_rsb"][ws + 1]
        sum_e = srs - beta * srb
        sum_e2 = srs2 - 2.0 * beta * srsb + (beta * beta) * srb2
        m_e = sum_e / n_w
        var_e = max(0.0, (sum_e2 - n_w * m_e * m_e) / (n_w - 1))
        s_e = math.sqrt(var_e)
        out.append(0.0 if s_e <= 1e-12 else (m_e * 252.0) / (s_e * math.sqrt(252.0)))
    return out


def sharpe_from_prefix(ps_ret, ps_ret2, start_candle_idx, end_candle_idx):
    """O(1) annualized Sharpe over returns from candle[start+1..end]."""
    n = end_candle_idx - start_candle_idx
    if n < 20:
        return float("-inf")
    s1 = ps_ret[end_candle_idx + 1] - ps_ret[start_candle_idx + 1]
    s2 = ps_ret2[end_candle_idx + 1] - ps_ret2[start_candle_idx + 1]
    m = s1 / n
    var = max(0.0, (s2 - n * m * m) / (n - 1))
    s = math.sqrt(var)
    if s <= 1e-12:
        return 0.0
    return (m * 252.0) / (s * math.sqrt(252.0))


def moving_average_prefix(ps, idx, period):
    if idx < period - 1:
        return None
    return (ps[idx + 1] - ps[idx - period + 1]) / period


def moving_average(candles, idx, period):
    if idx < period - 1:
        return None
    return sum(candles[i]["close"] for i in range(idx - period + 1, idx + 1)) / period


def compute_beta_and_residuals(stock_rets, bench_rets):
    """Return (beta, residual_returns) where eps_t = r_s,t - beta * r_b,t."""
    n = min(len(stock_rets), len(bench_rets))
    if n < 20:
        return None, stock_rets
    ms = mean(stock_rets[-n:])
    mb = mean(bench_rets[-n:])
    cov = 0.0
    var_b = 0.0
    for rs, rb in zip(stock_rets[-n:], bench_rets[-n:]):
        ds = rs - ms
        db = rb - mb
        cov += ds * db
        var_b += db * db
    if var_b <= 0:
        return 0.0, stock_rets
    beta = cov / var_b
    residuals = [rs - beta * rb for rs, rb in zip(stock_rets[-n:], bench_rets[-n:])]
    return beta, residuals


def frog_in_the_pan_id(returns):
    """
    Da, Gurun & Warachka (2014) Information Discreteness (ID):
      ID = sign(cum_return) * (%_neg_days - %_pos_days)
    Lower ID => smoother, more continuous momentum; higher ID => jumpy/lottery-like.
    """
    n = len(returns)
    if n < 20:
        return 0.0
    cum = 1.0
    pos = 0
    neg = 0
    for r in returns:
        cum *= (1.0 + r)
        if r > 0:
            pos += 1
        elif r < 0:
            neg += 1
    sgn = 1.0 if cum >= 1.0 else -1.0
    return sgn * ((neg - pos) / n)


ETF_WHITELIST = {"GOLDBEES", "SILVERBEES"}


# ── Stock Scoring ────────────────────────────────────────────────────────────

def score_stock(
    candles,
    date_idx,
    params,
    prefix_sums=None,
    symbol=None,
    bench_date_map=None,
    bench_returns_by_idx=None,
    is_held=False,
    fast_cache=None,
):
    skip_days = params["skipMonths"] * 21
    effective_idx = date_idx - skip_days
    if date_idx < 247:
        return None

    c_bar = candles[date_idx]
    current_close = c_bar["close"]
    sym_name = (symbol or c_bar.get("symbol") or "").upper()
    is_whitelisted_etf = sym_name in ETF_WHITELIST

    # Point-in-time series filter (live parity: exclude BE/BZ for new entries)
    if params.get("enforceSeriesFilter", True) and not is_whitelisted_etf and not is_held:
        series = c_bar.get("series")
        if series and series != "EQ":
            return None

        be_cd = params.get("beCooldownDays", 0)
        if be_cd and be_cd > 0:
            st = max(0, date_idx - be_cd + 1)
            if fast_cache and "ps_non_eq" in fast_cache:
                if fast_cache["ps_non_eq"][date_idx + 1] - fast_cache["ps_non_eq"][st] > 0:
                    return None
            else:
                if any(candles[k].get("series") not in (None, "EQ") for k in range(st, date_idx + 1)):
                    return None

    # Optional C2C (O=H=L=C) and ±5% circuit band proxy filters for new entries
    if not is_whitelisted_etf and not is_held:
        max_c2c_60 = params.get("maxC2CDays60")
        max_c2c_252 = params.get("maxC2CDays252")
        if max_c2c_60 is not None:
            st60 = max(0, date_idx - 59)
            cnt60 = (
                fast_cache["ps_c2c"][date_idx + 1] - fast_cache["ps_c2c"][st60]
                if fast_cache and "ps_c2c" in fast_cache
                else sum(1 for k in range(st60, date_idx + 1) if candles[k]["open"] == candles[k]["high"] == candles[k]["low"] == candles[k]["close"])
            )
            if cnt60 > max_c2c_60:
                return None
        if max_c2c_252 is not None:
            st252 = max(0, date_idx - 251)
            cnt252 = (
                fast_cache["ps_c2c"][date_idx + 1] - fast_cache["ps_c2c"][st252]
                if fast_cache and "ps_c2c" in fast_cache
                else sum(1 for k in range(st252, date_idx + 1) if candles[k]["open"] == candles[k]["high"] == candles[k]["low"] == candles[k]["close"])
            )
            if cnt252 > max_c2c_252:
                return None
        if params.get("exclude5PctBandProxy", False):
            st63 = max(1, date_idx - 62)
            if fast_cache and "ps_gt5" in fast_cache:
                gt5 = fast_cache["ps_gt5"][date_idx + 1] - fast_cache["ps_gt5"][st63]
                t5 = fast_cache["ps_touch5"][date_idx + 1] - fast_cache["ps_touch5"][st63]
            else:
                gt5 = t5 = 0
                for k in range(st63, date_idx + 1):
                    pc = candles[k - 1]["close"]
                    if pc > 0:
                        ap = abs((candles[k]["close"] - pc) / pc) * 100.0
                        if ap > 5.25:
                            gt5 += 1
                        elif ap >= 4.7:
                            t5 += 1
            if gt5 == 0 and t5 >= 3:
                return None

    # Point-in-time market cap filter (when mcapCr is present on panel bars)
    mcap_min_cr = params.get("mcapMinCr", 0)
    mcap_cr = c_bar.get("mcapCr")
    if (
        params.get("enforcePointInTimeMcap", False)
        and mcap_min_cr > 0
        and not is_whitelisted_etf
        and not is_held
    ):
        if mcap_cr is not None:
            if mcap_cr < mcap_min_cr:
                return None
        elif not params.get("mcapMissingFallbackTurnover", True):
            return None

    # 200 DMA
    ps_c = fast_cache["ps_close"] if fast_cache else prefix_sums
    if ps_c:
        dma200 = moving_average_prefix(ps_c, date_idx, 200)
    else:
        dma200 = moving_average(candles, date_idx, 200)
    above_dma = dma200 is not None and current_close >= dma200

    # Price filter: prefer unadjusted rawClose when available to avoid split look-ahead bias
    raw_price = c_bar.get("rawClose", current_close)
    if raw_price < params.get("minPrice", 50) and not is_whitelisted_etf:
        return None

    # ATH window: "full" (default), "10y", "5y"
    ath_window = params.get("athWindow", "full")
    if ath_window == "full" and fast_cache:
        ath = fast_cache["max_high"][date_idx]
    else:
        if ath_window == "5y":
            ath_start = max(0, date_idx - 252 * 5)
        elif ath_window == "10y":
            ath_start = max(0, date_idx - 252 * 10)
        else:
            ath_start = 0
        ath = max((candles[i]["high"] for i in range(ath_start, date_idx + 1)), default=0)

    proximity = current_close / ath if ath > 0 else 0.0
    ath_pct = params["athProximityPct"]
    within_ath = ath_pct >= 100 or proximity >= (1 - ath_pct / 100)

    filter_mode = params.get("athFilterMode", "and")
    ath_entry_only = params.get("athEntryOnly", False)
    if ath_entry_only:
        if not above_dma:
            return None
    elif filter_mode == "or":
        if not above_dma and not within_ath:
            return None
    else:
        if not above_dma or not within_ath:
            return None

    # Liquidity filter
    vol_lookback = params.get("volumeLookbackDays", 126)
    if fast_cache:
        tvs = fast_cache["turnovers"]
        vol_window = tvs[max(0, date_idx - vol_lookback + 1) : date_idx + 1]
    else:
        vol_window = [
            candles[i].get("turnover") if candles[i].get("turnover") else (candles[i]["close"] * candles[i]["volume"])
            for i in range(max(0, date_idx - vol_lookback + 1), date_idx + 1)
        ]
    median_turnover = median(vol_window)
    vol_thresh_rs = params["volumeThresholdCr"] * 1e7
    if median_turnover < vol_thresh_rs:
        return None

    if params.get("volumeMinMode"):
        if fast_cache:
            tvs = fast_cache["turnovers"]
            vol3m = tvs[max(0, date_idx - 62) : date_idx + 1]
            vol12m = tvs[max(0, date_idx - 251) : date_idx + 1]
        else:
            vol3m = [
                candles[i].get("turnover") if candles[i].get("turnover") else (candles[i]["close"] * candles[i]["volume"])
                for i in range(max(0, date_idx - 62), date_idx + 1)
            ]
            vol12m = [
                candles[i].get("turnover") if candles[i].get("turnover") else (candles[i]["close"] * candles[i]["volume"])
                for i in range(max(0, date_idx - 251), date_idx + 1)
            ]
        if median(vol3m) < vol_thresh_rs or median(vol12m) < vol_thresh_rs:
            return None

    # Lookback return series helper
    def get_closes(start, end):
        return [candles[i]["close"] for i in range(start, end + 1)]

    def get_aligned_bench_rets(start, end):
        if not bench_date_map or not bench_returns_by_idx:
            return None
        b_rets = []
        s_rets = []
        for i in range(start + 1, end + 1):
            c_prev = candles[i - 1]["close"]
            c_curr = candles[i]["close"]
            bi = bench_date_map.get(candles[i]["date"])
            if c_prev > 0 and bi is not None and bi > 0:
                s_rets.append((c_curr - c_prev) / c_prev)
                b_rets.append(bench_returns_by_idx[bi])
        return s_rets, b_rets

    horizon_profile = params.get("horizonProfile", "recent_heavy")
    score_method = params.get("scoreMethod", "raw_sharpe")
    m3_lookback = params.get("m3WindowDays", 63) - 1

    if horizon_profile == "intermediate":
        # Novy-Marx (2012): intermediate 12-7m + 6-1m (no overlap in recent month)
        w1_start, w1_end = max(0, date_idx - 251), max(0, date_idx - 126)
        w2_start, w2_end = max(0, date_idx - 125), effective_idx
        w3_start, w3_end = max(0, effective_idx - m3_lookback), effective_idx
    elif horizon_profile == "balanced":
        # Apply skipMonths to all windows equally
        w1_start, w1_end = max(0, effective_idx - 251), effective_idx
        w2_start, w2_end = max(0, effective_idx - 125), effective_idx
        w3_start, w3_end = max(0, effective_idx - m3_lookback), effective_idx
    else:
        # Current default ("recent_heavy"): 12m + 6m + (3m skipped 1m)
        skip_all = params.get("skipAllWindows", False)
        skip_6m = params.get("skip6m", False)
        anchor_12m = effective_idx if skip_all else date_idx
        anchor_6m = effective_idx if (skip_all or skip_6m) else date_idx
        w1_start, w1_end = max(0, anchor_12m - 251), anchor_12m
        w2_start, w2_end = max(0, anchor_6m - 125), anchor_6m
        w3_start, w3_end = max(0, effective_idx - m3_lookback), effective_idx

    want_resid = score_method in ("residual_sharpe", "hybrid_z_resid")
    want_raw = score_method != "residual_sharpe"

    res12 = res6 = res3 = float("-inf")
    if want_resid:
        if fast_cache and fast_cache.get("ps_n") is not None:
            res12, res6, res3 = residual_beta_and_sharpes_from_cache(
                fast_cache, max(0, date_idx - 251), date_idx,
                [(w1_start, w1_end), (w2_start, w2_end), (w3_start, w3_end)],
            )
        elif bench_date_map and bench_returns_by_idx:
            aligned_1y = get_aligned_bench_rets(max(0, date_idx - 251), date_idx)
            beta = 1.0
            if aligned_1y and len(aligned_1y[0]) >= 20:
                b_est, _ = compute_beta_and_residuals(aligned_1y[0], aligned_1y[1])
                if b_est is not None:
                    beta = b_est

            def window_residual_sharpe(ws, we):
                al = get_aligned_bench_rets(ws, we)
                if not al or len(al[0]) < 20:
                    return float("-inf")
                resids = [rs - beta * rb for rs, rb in zip(al[0], al[1])]
                return sharpe_ratio(resids)

            res12 = window_residual_sharpe(w1_start, w1_end)
            res6 = window_residual_sharpe(w2_start, w2_end)
            res3 = window_residual_sharpe(w3_start, w3_end)

    raw12 = raw6 = raw3 = float("-inf")
    rets12 = []
    if want_raw:
        need_rets12 = score_method == "fip_sharpe" or params.get("fipZWeight", 0.0) != 0
        if fast_cache:
            raw12 = sharpe_from_prefix(fast_cache["ps_ret"], fast_cache["ps_ret2"], w1_start, w1_end)
            raw6 = sharpe_from_prefix(fast_cache["ps_ret"], fast_cache["ps_ret2"], w2_start, w2_end)
            raw3 = sharpe_from_prefix(fast_cache["ps_ret"], fast_cache["ps_ret2"], w3_start, w3_end)
            if need_rets12:
                rets12 = compute_returns(get_closes(w1_start, w1_end))
        else:
            rets12 = compute_returns(get_closes(w1_start, w1_end))
            rets6 = compute_returns(get_closes(w2_start, w2_end))
            rets3 = compute_returns(get_closes(w3_start, w3_end))
            raw12 = sharpe_ratio(rets12)
            raw6 = sharpe_ratio(rets6)
            raw3 = sharpe_ratio(rets3)
    elif params.get("fipZWeight", 0.0) != 0:
        rets12 = compute_returns(get_closes(w1_start, w1_end))

    if score_method == "residual_sharpe":
        sharpe12, sharpe6, sharpe3 = res12, res6, res3
    elif score_method == "hybrid_z_resid":
        if not all(math.isfinite(s) for s in (raw12, raw6, raw3, res12, res6, res3)):
            return None
        rw = params.get("residWeight", 0.5)
        sharpe12 = (1.0 - rw) * raw12 + rw * res12
        sharpe6 = (1.0 - rw) * raw6 + rw * res6
        sharpe3 = (1.0 - rw) * raw3 + rw * res3
    else:
        sharpe12, sharpe6, sharpe3 = raw12, raw6, raw3

    if not all(math.isfinite(s) for s in (sharpe12, sharpe6, sharpe3)):
        return None

    # Trailing 20d volatility (for inverse-vol sizing)
    if params.get("sizingMode") == "inv_vol":
        rets20 = compute_returns(get_closes(max(0, date_idx - 20), date_idx))
        vol20_ann = std(rets20) * math.sqrt(252) if len(rets20) >= 10 else 0.30
    else:
        vol20_ann = 0.30

    # Frog-in-the-Pan Information Discreteness (12m smoothness)
    fip_id = frog_in_the_pan_id(rets12) if rets12 else 0.0

    avg_sharpe = (sharpe12 + sharpe6 + sharpe3) / 3.0
    if score_method == "fip_sharpe":
        fip_penalty = params.get("fipPenalty", 0.5)
        fip_mult = max(0.25, min(1.75, 1.0 - fip_penalty * fip_id))
        composite = params["sharpeWeight"] * (avg_sharpe * fip_mult) + params["proximityWeight"] * proximity
    else:
        composite = params["sharpeWeight"] * avg_sharpe + params["proximityWeight"] * proximity

    return {
        "sharpe12": sharpe12,
        "sharpe6": sharpe6,
        "sharpe3": sharpe3,
        "rawSharpe12": raw12,
        "rawSharpe6": raw6,
        "rawSharpe3": raw3,
        "residSharpe12": res12,
        "residSharpe6": res6,
        "residSharpe3": res3,
        "avgSharpe": avg_sharpe,
        "proximity": proximity,
        "composite": composite,
        "medianTurnover": median_turnover,
        "mcapCr": mcap_cr,
        "vol20Ann": vol20_ann,
        "fipId": fip_id,
        "aboveDma200": above_dma,
    }


def _apply_cross_sectional_scoring(scores, params):
    """Apply cross-sectional Z-score winsorization or min-max normalization if enabled."""
    if len(scores) <= 1:
        return
    score_method = params.get("scoreMethod", "raw_sharpe")
    use_zscore = (
        score_method in ("zscore_sharpe", "hybrid_z_resid")
        or params.get("zscoreNormalize", False)
    )

    if use_zscore:
        clip = params.get("zscoreClip", 3.0)

        def z_vec(vals):
            m = mean(vals)
            s = std(vals)
            if s <= 1e-12:
                return [0.0] * len(vals)
            return [max(-clip, min(clip, (v - m) / s)) for v in vals]

        z_fip = z_vec([-s["fipId"] for s in scores])  # higher = smoother
        fip_w = params.get("fipZWeight", 0.0)
        w_s, w_p = params["sharpeWeight"], params["proximityWeight"]
        z_prox = z_vec([s["proximity"] for s in scores])

        if score_method == "hybrid_z_resid":
            rw = params.get("residWeight", 0.5)
            zr12 = z_vec([s["rawSharpe12"] for s in scores])
            zr6 = z_vec([s["rawSharpe6"] for s in scores])
            zr3 = z_vec([s["rawSharpe3"] for s in scores])
            zd12 = z_vec([s["residSharpe12"] for s in scores])
            zd6 = z_vec([s["residSharpe6"] for s in scores])
            zd3 = z_vec([s["residSharpe3"] for s in scores])
            for i, s in enumerate(scores):
                z_raw_avg = (zr12[i] + zr6[i] + zr3[i]) / 3.0
                z_res_avg = (zd12[i] + zd6[i] + zd3[i]) / 3.0
                z_avg = (1.0 - rw) * z_raw_avg + rw * z_res_avg
                s["composite"] = w_s * z_avg + w_p * z_prox[i] + fip_w * z_fip[i]
            return

        z12 = z_vec([s["sharpe12"] for s in scores])
        z6 = z_vec([s["sharpe6"] for s in scores])
        z3 = z_vec([s["sharpe3"] for s in scores])

        for i, s in enumerate(scores):
            z_avg = (z12[i] + z6[i] + z3[i]) / 3.0
            s["composite"] = w_s * z_avg + w_p * z_prox[i] + fip_w * z_fip[i]
        return

    if params.get("normalizeScores", False):
        sharpes = [s["avgSharpe"] for s in scores]
        proxes = [s["proximity"] for s in scores]
        s_min, s_max = min(sharpes), max(sharpes)
        p_min, p_max = min(proxes), max(proxes)
        s_rng = s_max - s_min if s_max != s_min else 1.0
        p_rng = p_max - p_min if p_max != p_min else 1.0
        w_s, w_p = params["sharpeWeight"], params["proximityWeight"]
        for s in scores:
            s["composite"] = (
                w_s * (s["avgSharpe"] - s_min) / s_rng
                + w_p * (s["proximity"] - p_min) / p_rng
            )


# ── Cost & Indian Tax Helpers ────────────────────────────────────────────────

def _trade_cost_rate(side, median_turnover_rs, params):
    """Return fractional one-way execution cost rate (statutory charges + slippage)."""
    if params.get("slippageModel", "flat") == "flat":
        return params["txnCostPct"] / 100.0

    # Indian delivery statutory charges (mirrors src/lib/charges.ts)
    stt = 0.001
    exch = 0.0000308
    sebi = 0.000001
    gst = (exch + sebi) * 0.18
    stamp = 0.00015 if side == "BUY" else 0.0
    statutory = stt + exch + sebi + gst + stamp

    turnover_cr = max((median_turnover_rs or 1e7) / 1e7, 0.25)
    base_bps = params.get("slippageBaseBps", 5.0)
    impact_bps = params.get("slippageImpactBps", 20.0)
    slippage = (base_bps + impact_bps / math.sqrt(turnover_cr)) / 10_000.0
    return statutory + slippage


def _indian_fy(date_str):
    """Indian FY ending year, e.g. '2024-05-10' -> 2025, '2025-02-15' -> 2025."""
    y = int(date_str[:4])
    m = int(date_str[5:7])
    return y + 1 if m >= 4 else y


def _compute_fy_tax(fy_bucket):
    """Exact match to calculateNetCapitalGainsTax in src/lib/charges.ts."""
    net_stcg = fy_bucket["stcg_gain"] - fy_bucket["stcg_loss"]
    leftover_stcl = -net_stcg if net_stcg < 0 else 0.0
    taxable_stcg = max(0.0, net_stcg)

    net_ltcg = (fy_bucket["ltcg_gain"] - fy_bucket["ltcg_loss"]) - leftover_stcl
    taxable_ltcg = max(0.0, net_ltcg)

    return taxable_stcg * 0.20 + taxable_ltcg * 0.125


# ── Main Simulation Loop ─────────────────────────────────────────────────────

def run_backtest(stock_data, index_candles, params, isin_meta=None, on_progress=None):
    portfolio_size = params["portfolioSize"]
    exit_rank = portfolio_size * params["exitRankMultiplier"]
    initial_capital = params["initialCapital"]
    cash_call_ma = params.get("cashCallMA", 50)
    cash_call_enabled = params.get("cashCallEnabled", False)
    regime_mode = params.get("regimeMode", "binary_ma" if cash_call_enabled else "none")
    tax_enabled = params.get("taxEnabled", False)
    delisting_haircut = params.get("delistingHaircutPct", 10.0) / 100.0
    circuit_delay = params.get("circuitDelayEnabled", False)
    trailing_stop_pct = params.get("trailingStopPct")
    exit_filter_mode = params.get("exitFilterMode", "or_rescue")
    rank_confirm_req = params.get("exitRankConfirmChecks", 1)
    max_drift_wt = params.get("maxDriftWeightPct")
    max_sector_slots = params.get("maxSectorSlots")
    sizing_mode = params.get("sizingMode", "equal_weight")

    # Build date union
    all_dates_set = set()
    for candles in stock_data.values():
        for c in candles:
            all_dates_set.add(c["date"])
    all_dates = sorted(all_dates_set)

    # Rebalance dates
    rebalance_freq = params.get("rebalanceFreq", "weekly")
    rebalance_dates = set()
    prev_bucket = -1
    for i, d in enumerate(all_dates):
        dt = datetime.strptime(d, "%Y-%m-%d")
        ts = int(dt.timestamp())
        if rebalance_freq == "monthly":
            bucket = dt.year * 12 + dt.month
        elif rebalance_freq == "biweekly":
            bucket = ts // (14 * 86400)
        else:
            bucket = ts // (7 * 86400)
        if bucket != prev_bucket and i > 0:
            rebalance_dates.add(all_dates[i - 1])
        prev_bucket = bucket
    if all_dates:
        rebalance_dates.add(all_dates[-1])

    # Pre-index benchmark (NIFTY_50) BEFORE stock caches so aligned residual prefix sums can be built
    index_date_map = {}
    bench_returns_by_idx = []
    if index_candles:
        index_date_map = {c["date"]: i for i, c in enumerate(index_candles)}
        bench_returns_by_idx = [0.0] + compute_returns([c["close"] for c in index_candles])

    # Pre-index stocks + fast prefix caches + sector
    stock_idx = {}
    for sym, candles in stock_data.items():
        if not candles:
            continue
        date_map = {c["date"]: i for i, c in enumerate(candles)}
        meta = (isin_meta or {}).get(sym, {})
        sector = meta.get("sector") or "UNKNOWN"
        fc = build_fast_cache(candles, index_date_map, bench_returns_by_idx)
        stock_idx[sym] = {
            "candles": candles,
            "dateMap": date_map,
            "prefixSums": fc["ps_close"],
            "fastCache": fc,
            "lastDate": candles[-1]["date"],
            "sector": sector,
        }

    cash = float(initial_capital)
    holdings = {}  # key -> {shares, entryPrice, entryDate, peakClose, lots, failRankStreak, medianTurnover}
    in_cash = False
    equity_curve = []
    trades = []
    period_returns = []
    daily_returns = []
    prev_rebal_val = float(initial_capital)
    prev_daily_val = None
    rebal_count = 0
    total_rebals = max(len(rebalance_dates), 1)
    total_txn_costs = 0.0
    total_tax_paid = 0.0
    delisted_exits = 0
    total_sell_gains_stcg = 0.0
    total_sell_gains_ltcg = 0.0
    fy_bucket = {"stcg_gain": 0.0, "stcg_loss": 0.0, "ltcg_gain": 0.0, "ltcg_loss": 0.0}
    cur_fy = None

    start_idx = params.get("startIdxOverride")
    if start_idx is None:
        start_idx = min(300, int(len(all_dates) * 0.15))

    def mark_to_market(date):
        val = cash
        for sym, h in holdings.items():
            si = stock_idx.get(sym)
            ci = si["dateMap"].get(date) if si else None
            if ci is not None:
                p = si["candles"][ci]["close"]
                h["lastPrice"] = p
                h["peakClose"] = max(h["peakClose"], p)
            else:
                p = h.get("lastPrice", h["entryPrice"])
            val += h["shares"] * p
        return val

    def is_circuit_locked(si, ci):
        if not circuit_delay or ci is None or ci <= 0:
            return False
        bar = si["candles"][ci]
        prev_c = si["candles"][ci - 1]["close"]
        if prev_c <= 0:
            return False
        ret = abs((bar["close"] - prev_c) / prev_c)
        return bar["high"] == bar["low"] and ret >= 0.048

    def execute_sell(sym, date, price, shares_to_sell, reason, turnover_rs=1e7, haircut=0.0):
        nonlocal cash, total_txn_costs, total_sell_gains_stcg, total_sell_gains_ltcg
        h = holdings[sym]
        shares_sold = min(shares_to_sell, h["shares"])
        if shares_sold <= 0:
            return
        eff_price = price * (1.0 - haircut)
        rate = _trade_cost_rate("SELL", turnover_rs, params)
        gross = shares_sold * eff_price
        cost = gross * rate
        total_txn_costs += cost
        cash += gross - cost

        # FIFO lot consumption for tax tracking
        rem = shares_sold
        sell_dt = datetime.strptime(date, "%Y-%m-%d")
        new_lots = []
        for lot in h["lots"]:
            if rem <= 0:
                new_lots.append(lot)
                continue
            take = min(rem, lot["shares"])
            rem -= take
            if lot["shares"] - take > 1e-6:
                new_lots.append({"date": lot["date"], "shares": lot["shares"] - take, "price": lot["price"]})
            lot_dt = datetime.strptime(lot["date"], "%Y-%m-%d")
            hold_days = (sell_dt - lot_dt).days
            pnl = (eff_price * (1.0 - rate) - lot["price"]) * take
            if hold_days > 365:
                if pnl >= 0:
                    fy_bucket["ltcg_gain"] += pnl
                    total_sell_gains_ltcg += pnl
                else:
                    fy_bucket["ltcg_loss"] += -pnl
            else:
                if pnl >= 0:
                    fy_bucket["stcg_gain"] += pnl
                    total_sell_gains_stcg += pnl
                else:
                    fy_bucket["stcg_loss"] += -pnl
        h["lots"] = new_lots
        h["shares"] -= shares_sold
        trades.append({
            "date": date, "symbol": sym, "action": "SELL",
            "shares": shares_sold, "price": round(eff_price, 2), "reason": reason,
        })
        if h["shares"] <= 1e-6:
            del holdings[sym]

    be_exit_mode = params.get("beExitMode", "none")  # "none" | "rebalance" | "immediate"
    excl_5pct_proxy = params.get("exclude5PctBandProxy", False)

    def is_be_or_5pct_now(si, ci, sym):
        if sym in ETF_WHITELIST or ci is None:
            return False
        ser = si["candles"][ci].get("series")
        if ser and ser != "EQ":
            return True
        if excl_5pct_proxy:
            fc = si.get("fastCache")
            st63 = max(1, ci - 62)
            if fc and "ps_gt5" in fc:
                gt5 = fc["ps_gt5"][ci + 1] - fc["ps_gt5"][st63]
                t5 = fc["ps_touch5"][ci + 1] - fc["ps_touch5"][st63]
                if gt5 == 0 and t5 >= 3:
                    return True
        return False

    cash_yield_daily = params.get("cashYieldPct", 0.0) / 100.0 / 252.0

    for di in range(start_idx, len(all_dates)):
        date = all_dates[di]

        # Financial Year tax settlement (when crossing April 1)
        fy = _indian_fy(date)
        if cur_fy is None:
            cur_fy = fy
        elif fy != cur_fy:
            if tax_enabled:
                tax_due = _compute_fy_tax(fy_bucket)
                if tax_due > 0:
                    deduct = min(cash, tax_due)
                    cash -= deduct
                    total_tax_paid += deduct
            fy_bucket = {"stcg_gain": 0.0, "stcg_loss": 0.0, "ltcg_gain": 0.0, "ltcg_loss": 0.0}
            cur_fy = fy

        # Daily cash yield (e.g., if parked in LIQUIDBEES)
        if cash_yield_daily > 0 and cash > 0:
            cash *= (1.0 + cash_yield_daily)

        # Force-liquidate any held stock that has reached its final date (delisted/suspended)
        for sym in list(holdings.keys()):
            si = stock_idx.get(sym)
            if si and date > si["lastDate"]:
                h = holdings[sym]
                delisted_exits += 1
                execute_sell(
                    sym, date, h.get("lastPrice", h["entryPrice"]),
                    h["shares"], "DELISTED", h.get("medianTurnover", 1e7), haircut=delisting_haircut,
                )

        # Optional IMMEDIATE exit when a held stock enters BE/BZ or ±5% circuit band
        if be_exit_mode == "immediate" and holdings:
            for sym in list(holdings.keys()):
                si = stock_idx.get(sym)
                ci = si["dateMap"].get(date) if si else None
                if ci is None or is_circuit_locked(si, ci):
                    continue
                if is_be_or_5pct_now(si, ci, sym):
                    h = holdings[sym]
                    execute_sell(
                        sym, date, si["candles"][ci]["close"],
                        h["shares"], "BE_5PCT_IMM", h.get("medianTurnover", 1e7),
                    )

        portfolio_value = mark_to_market(date)
        equity_curve.append({"date": date, "value": portfolio_value})
        if prev_daily_val is not None and prev_daily_val > 0:
            daily_returns.append((portfolio_value - prev_daily_val) / prev_daily_val)
        prev_daily_val = portfolio_value

        if date not in rebalance_dates:
            continue

        rebal_count += 1
        if on_progress and rebal_count % 20 == 0:
            on_progress(round(rebal_count / total_rebals * 100))

        # ── Regime & Exposure Multiplier ─────────────────────────────────
        exposure_mult = 1.0
        if regime_mode == "binary_ma" and index_candles:
            idx_i = index_date_map.get(date)
            if idx_i is not None and idx_i >= cash_call_ma:
                idx_ma = moving_average(index_candles, idx_i, cash_call_ma)
                idx_close = index_candles[idx_i]["close"]
                should_be_cash = idx_close < idx_ma
                if should_be_cash and not in_cash:
                    for sym in list(holdings.keys()):
                        h = holdings[sym]
                        si = stock_idx.get(sym)
                        ci = si["dateMap"].get(date) if si else None
                        p = si["candles"][ci]["close"] if ci is not None else h.get("lastPrice", h["entryPrice"])
                        execute_sell(sym, date, p, h["shares"], "CASH_CALL", h.get("medianTurnover", 1e7))
                    in_cash = True
                    period_returns.append((portfolio_value - prev_rebal_val) / prev_rebal_val)
                    prev_rebal_val = portfolio_value
                    continue
                if not should_be_cash and in_cash:
                    in_cash = False
                if in_cash:
                    period_returns.append((portfolio_value - prev_rebal_val) / prev_rebal_val)
                    prev_rebal_val = portfolio_value
                    continue

        elif regime_mode == "vol_target":
            vol_lb = params.get("volTargetLookbackDays", 42)
            vol_target = params.get("volTargetPct", 18.0) / 100.0
            min_exp = params.get("minEquityExposure", 0.35)
            vol_src = params.get("volTargetSource", "portfolio")
            if vol_src == "index" and index_candles:
                idx_i = index_date_map.get(date)
                if idx_i is not None and idx_i >= vol_lb:
                    r_win = bench_returns_by_idx[idx_i - vol_lb + 1 : idx_i + 1]
                    realized_vol = std(r_win) * math.sqrt(252)
                    if realized_vol > 0:
                        exposure_mult = max(min_exp, min(1.0, vol_target / realized_vol))
            elif len(daily_returns) >= vol_lb:
                realized_vol = std(daily_returns[-vol_lb:]) * math.sqrt(252)
                if realized_vol > 0:
                    exposure_mult = max(min_exp, min(1.0, vol_target / realized_vol))

        # ── Score & Rank Eligible Universe ───────────────────────────────
        scores = []
        eligible_above_200 = 0
        eligible_total = 0

        for sym, si in stock_idx.items():
            ci = si["dateMap"].get(date)
            if ci is None:
                continue
            is_held = sym in holdings
            # Track market breadth for breadth_throttle regime
            if regime_mode == "breadth_throttle" and ci >= 200:
                dma = moving_average_prefix(si["prefixSums"], ci, 200)
                if dma is not None:
                    eligible_total += 1
                    if si["candles"][ci]["close"] >= dma:
                        eligible_above_200 += 1

            res = score_stock(
                si["candles"], ci, params, si["prefixSums"],
                symbol=sym, bench_date_map=index_date_map,
                bench_returns_by_idx=bench_returns_by_idx, is_held=is_held,
                fast_cache=si["fastCache"],
            )
            if res:
                scores.append({"symbol": sym, "sector": si["sector"], **res})

        if regime_mode == "breadth_throttle" and eligible_total > 50:
            breadth_pct = (eligible_above_200 / eligible_total) * 100.0
            b_low = params.get("breadthLowPct", 25.0)
            b_high = params.get("breadthHighPct", 55.0)
            min_exp = params.get("minEquityExposure", 0.40)
            if breadth_pct <= b_low:
                exposure_mult = min_exp
            elif breadth_pct >= b_high:
                exposure_mult = 1.0
            else:
                exposure_mult = min_exp + (1.0 - min_exp) * ((breadth_pct - b_low) / (b_high - b_low))

        # Optional point-in-time top-N Mcap filter (inflation-invariant universe)
        mcap_top_n = params.get("mcapTopN")
        if mcap_top_n and len(scores) > mcap_top_n:
            scores_with_mc = sorted(
                scores,
                key=lambda s: -(s["mcapCr"] if s["mcapCr"] is not None else s["medianTurnover"] / 1e7),
            )
            top_syms = {s["symbol"] for s in scores_with_mc[:mcap_top_n]}
            scores = [s for s in scores if s["symbol"] in top_syms or s["symbol"] in holdings]

        _apply_cross_sectional_scoring(scores, params)
        scores.sort(key=lambda s: -s["composite"])
        for i, s in enumerate(scores):
            s["rank"] = i + 1

        score_map = {s["symbol"]: s for s in scores}

        # ── Exit Evaluation ──────────────────────────────────────────────
        exit_ath_pct = params.get("exitAthProximityPct", params["athProximityPct"])
        exit_score_map = dict(score_map)

        for sym in holdings:
            if sym not in score_map:
                si = stock_idx.get(sym)
                ci = si["dateMap"].get(date) if si else None
                if ci is None:
                    continue
                candles_s = si["candles"]
                ps = si["prefixSums"]
                price = candles_s[ci]["close"]
                dma200 = moving_average_prefix(ps, ci, 200) if ps else moving_average(candles_s, ci, 200)
                above_dma = dma200 is not None and price >= dma200

                if exit_filter_mode == "dma200_only":
                    if above_dma:
                        exit_score_map[sym] = {"rank": exit_rank, "composite": 0}
                else:
                    ath_window = params.get("athWindow", "full")
                    ath_exit_start = (
                        max(0, ci - 252 * 5) if ath_window == "5y"
                        else max(0, ci - 252 * 10) if ath_window == "10y" else 0
                    )
                    ath_exit = max((candles_s[j]["high"] for j in range(ath_exit_start, ci + 1)), default=0)
                    within_exit_ath = ath_exit > 0 and (price / ath_exit) >= (1 - exit_ath_pct / 100)
                    if above_dma or within_exit_ath:
                        exit_score_map[sym] = {"rank": exit_rank, "composite": 0}

        min_hold_weeks = params.get("minHoldWeeks", 2)
        to_sell = []
        for sym, h in holdings.items():
            si = stock_idx.get(sym)
            ci = si["dateMap"].get(date) if si else None
            if ci is None or is_circuit_locked(si, ci):
                continue

            entry_dt = datetime.strptime(h["entryDate"], "%Y-%m-%d")
            curr_dt = datetime.strptime(date, "%Y-%m-%d")
            in_min_hold = min_hold_weeks > 0 and (curr_dt - entry_dt).days < min_hold_weeks * 7

            # Trailing stop check
            curr_p = si["candles"][ci]["close"]
            dd_stop_hit = False
            if trailing_stop_pct and h["peakClose"] > 0:
                dd_pct = ((h["peakClose"] - curr_p) / h["peakClose"]) * 100.0
                if dd_pct > trailing_stop_pct:
                    dd_stop_hit = True

            filter_failed = sym not in exit_score_map
            rank_failed = sym in exit_score_map and exit_score_map[sym]["rank"] > exit_rank
            if rank_failed:
                h["failRankStreak"] = h.get("failRankStreak", 0) + 1
            else:
                h["failRankStreak"] = 0

            rank_exit_triggered = h["failRankStreak"] >= rank_confirm_req

            if be_exit_mode == "rebalance" and is_be_or_5pct_now(si, ci, sym):
                to_sell.append((sym, curr_p, "BE_5PCT_REB", h.get("medianTurnover", 1e7)))
                continue

            if not in_min_hold and (filter_failed or rank_exit_triggered or dd_stop_hit):
                reason = (
                    "TRAIL_STOP" if dd_stop_hit
                    else f"RANK_{score_map[sym]['rank']}" if sym in score_map
                    else "DROPPED"
                )
                to_sell.append((sym, curr_p, reason, h.get("medianTurnover", 1e7)))

        sold_today = {sym for sym, _, _, _ in to_sell}
        for sym, price, reason, turn_rs in to_sell:
            execute_sell(sym, date, price, holdings[sym]["shares"], reason, turn_rs)

        # ── Trim Overweight Winners & Exposure De-Leveraging ─────────────
        cur_port_val = mark_to_market(date)
        if max_drift_wt and cur_port_val > 0:
            cap_frac = max_drift_wt / 100.0
            trim_to_frac = params.get("trimToWeightPct", max_drift_wt) / 100.0
            for sym in list(holdings.keys()):
                h = holdings[sym]
                si = stock_idx.get(sym)
                ci = si["dateMap"].get(date) if si else None
                if ci is None or is_circuit_locked(si, ci):
                    continue
                p = si["candles"][ci]["close"]
                wt = (h["shares"] * p) / cur_port_val
                if wt > cap_frac:
                    target_shares = int((cur_port_val * trim_to_frac) / p)
                    trim_shares = h["shares"] - target_shares
                    if trim_shares > 0:
                        execute_sell(sym, date, p, trim_shares, "TRIM_CAP", h.get("medianTurnover", 1e7))

        # If volatility/breadth regime scales exposure down significantly, trim overweight positions proportionally
        if exposure_mult < 0.99 and holdings and cur_port_val > 0:
            invested_val = cur_port_val - cash
            target_invested = cur_port_val * exposure_mult
            if invested_val > target_invested * 1.05:
                scale_down = target_invested / invested_val
                for sym in list(holdings.keys()):
                    h = holdings[sym]
                    si = stock_idx.get(sym)
                    ci = si["dateMap"].get(date) if si else None
                    if ci is None or is_circuit_locked(si, ci):
                        continue
                    p = si["candles"][ci]["close"]
                    keep_shares = int(h["shares"] * scale_down)
                    sell_sh = h["shares"] - keep_shares
                    if sell_sh > 0:
                        execute_sell(sym, date, p, sell_sh, "REGIME_SCALE", h.get("medianTurnover", 1e7))

        # ── Buy New Entries ──────────────────────────────────────────────
        slots_available = portfolio_size - len(holdings)
        if slots_available > 0:
            cur_port_val = mark_to_market(date)
            invested_now = cur_port_val - cash
            target_total_equity = cur_port_val * exposure_mult
            budget_available = max(0.0, min(cash, target_total_equity - invested_now))

            if budget_available > 0:
                sector_counts = {}
                for sym in holdings:
                    sec = stock_idx[sym]["sector"]
                    sector_counts[sec] = sector_counts.get(sec, 0) + 1

                # Pre-select candidates to fill slots (respecting sector cap & circuit lock)
                candidates = []
                for s in scores:
                    if len(candidates) >= slots_available:
                        break
                    sym = s["symbol"]
                    if sym in holdings or sym in sold_today:
                        continue
                    si = stock_idx[sym]
                    ci = si["dateMap"].get(date)
                    if ci is None or is_circuit_locked(si, ci):
                        continue
                    sec = si["sector"]
                    if max_sector_slots and sec != "UNKNOWN":
                        if sector_counts.get(sec, 0) >= max_sector_slots:
                            continue
                    candidates.append(s)
                    sector_counts[sec] = sector_counts.get(sec, 0) + 1

                if candidates:
                    # Compute per-candidate allocation weights
                    if sizing_mode == "inv_vol":
                        raw_w = [1.0 / max(c["vol20Ann"], 0.10) for c in candidates]
                        sum_w = sum(raw_w)
                        norm_w = [w / sum_w for w in raw_w]
                        # Clamp per-slot share of available slots' budget
                        min_f = params.get("minSlotMultiplier", 0.5) / len(candidates)
                        max_f = params.get("maxSlotMultiplier", 1.75) / len(candidates)
                        clamped = [max(min_f, min(max_f, w)) for w in norm_w]
                        sc = sum(clamped)
                        alloc_fracs = [w / sc for w in clamped]
                    else:
                        alloc_fracs = [1.0 / len(candidates)] * len(candidates)

                    # Cap each new buy at target_per_stock adjusted for exposure_mult
                    max_slot_rs = (cur_port_val * exposure_mult) / portfolio_size
                    deploy_pool = min(budget_available, max_slot_rs * len(candidates))

                    for s, frac in zip(candidates, alloc_fracs):
                        sym = s["symbol"]
                        si = stock_idx[sym]
                        ci = si["dateMap"].get(date)
                        price = si["candles"][ci]["close"]
                        if price <= 0:
                            continue
                        target_rs = deploy_pool * frac
                        rate = _trade_cost_rate("BUY", s["medianTurnover"], params)
                        shares = int(target_rs / (price * (1.0 + rate)))
                        if shares <= 0:
                            continue
                        cost = shares * price * (1.0 + rate)
                        if cost > cash:
                            shares = int(cash / (price * (1.0 + rate)))
                            if shares <= 0:
                                continue
                            cost = shares * price * (1.0 + rate)
                        total_txn_costs += shares * price * rate
                        cash -= cost
                        eff_entry_price = price * (1.0 + rate)
                        holdings[sym] = {
                            "shares": shares,
                            "entryPrice": price,
                            "lastPrice": price,
                            "peakClose": price,
                            "entryDate": date,
                            "failRankStreak": 0,
                            "medianTurnover": s["medianTurnover"],
                            "lots": [{"date": date, "shares": shares, "price": eff_entry_price}],
                        }
                        trades.append({
                            "date": date, "symbol": sym, "action": "BUY",
                            "shares": shares, "price": round(price, 2), "reason": f"RANK_{s['rank']}",
                        })

        if prev_rebal_val > 0:
            period_returns.append((portfolio_value - prev_rebal_val) / prev_rebal_val)
        prev_rebal_val = portfolio_value

    # Settle final FY tax if tax_enabled
    if tax_enabled:
        tax_due = _compute_fy_tax(fy_bucket)
        if tax_due > 0:
            deduct = min(cash, tax_due)
            cash -= deduct
            total_tax_paid += deduct
            if equity_curve:
                equity_curve[-1]["value"] = max(0.0, equity_curve[-1]["value"] - deduct)

    # Trim warm-up flat period
    active_start = 0
    for i, p in enumerate(equity_curve):
        if abs(p["value"] - initial_capital) > initial_capital * 0.001:
            active_start = max(0, i - 1)
            break
    active_ec = equity_curve[active_start:]

    start_value = active_ec[0]["value"] if active_ec else float(initial_capital)
    end_value = active_ec[-1]["value"] if active_ec else float(initial_capital)
    if len(active_ec) >= 2:
        d0 = datetime.strptime(active_ec[0]["date"], "%Y-%m-%d")
        d1 = datetime.strptime(active_ec[-1]["date"], "%Y-%m-%d")
        years = max((d1 - d0).days / 365.25, len(active_ec) / 252.0)
    else:
        years = 0.0

    cagr = (math.pow(end_value / start_value, 1 / years) - 1) * 100 if years > 0 and end_value > 0 and start_value > 0 else 0.0
    total_return = ((end_value - start_value) / start_value) * 100 if start_value > 0 else 0.0

    # MaxDD & Ulcer Index
    max_dd = 0.0
    peak = 0.0
    sq_dd_sum = 0.0
    drawdown_curve = []
    for p in active_ec:
        peak = max(peak, p["value"])
        dd = ((p["value"] - peak) / peak) * 100 if peak > 0 else 0.0
        max_dd = min(max_dd, dd)
        sq_dd_sum += dd * dd
        drawdown_curve.append({"date": p["date"], "drawdown": round(dd, 2)})
    ulcer_index = math.sqrt(sq_dd_sum / len(active_ec)) if active_ec else 0.0

    periods_per_year = {"weekly": 52, "biweekly": 26, "monthly": 12}.get(rebalance_freq, 52)
    avg_pr = mean(period_returns)
    std_pr = std(period_returns)
    ann_sharpe = (avg_pr * periods_per_year) / (std_pr * math.sqrt(periods_per_year)) if std_pr > 0 else 0.0

    downside = [r for r in period_returns if r < 0]
    down_dev = math.sqrt(sum(r * r for r in downside) / max(len(period_returns), 1)) if downside else 0.0
    ann_sortino = (avg_pr * periods_per_year) / (down_dev * math.sqrt(periods_per_year)) if down_dev > 0 else 0.0
    calmar = cagr / abs(max_dd) if max_dd < 0 else 0.0

    buy_trades = [t for t in trades if t["action"] == "BUY"]
    sell_trades = [t for t in trades if t["action"] == "SELL"]
    wins = 0
    hold_days_list = []
    last_buy_by_sym = {}
    for t in trades:
        if t["action"] == "BUY":
            if t["symbol"] not in last_buy_by_sym:
                last_buy_by_sym[t["symbol"]] = (t["date"], t["price"])
        elif t["action"] == "SELL":
            binfo = last_buy_by_sym.get(t["symbol"])
            if binfo:
                if t["price"] > binfo[1]:
                    wins += 1
                if not any(h_sym == t["symbol"] for h_sym in holdings) or t["reason"] != "TRIM_CAP":
                    d_b = datetime.strptime(binfo[0], "%Y-%m-%d")
                    d_s = datetime.strptime(t["date"], "%Y-%m-%d")
                    hold_days_list.append((d_s - d_b).days)
                    if t["reason"] not in ("TRIM_CAP", "REGIME_SCALE"):
                        last_buy_by_sym.pop(t["symbol"], None)
    avg_hold_days = mean(hold_days_list) if hold_days_list else 0.0
    trades_per_year = len(trades) / max(years, 0.1)

    # Estimate annual turnover %: avg annual sell turnover / avg portfolio equity
    total_sell_val = sum(t["shares"] * t["price"] for t in sell_trades)
    avg_equity = mean([p["value"] for p in active_ec]) if active_ec else float(initial_capital)
    annual_turnover_pct = (total_sell_val / max(years, 0.1) / max(avg_equity, 1.0)) * 100.0

    total_gains_pos = total_sell_gains_stcg + total_sell_gains_ltcg
    stcg_share_pct = (total_sell_gains_stcg / total_gains_pos * 100.0) if total_gains_pos > 0 else 0.0

    # Monthly & Yearly returns
    monthly_returns = []
    prev_month_val = start_value
    prev_month = ""
    for p in active_ec:
        m = p["date"][:7]
        if m != prev_month and prev_month:
            ret = ((p["value"] - prev_month_val) / prev_month_val) * 100
            monthly_returns.append({"month": prev_month, "return": round(ret, 2)})
            prev_month_val = p["value"]
        prev_month = m

    yearly_returns = []
    prev_year_val = start_value
    prev_year = ""
    for p in active_ec:
        y = p["date"][:4]
        if y != prev_year and prev_year:
            ret = ((p["value"] - prev_year_val) / prev_year_val) * 100
            yearly_returns.append({"year": prev_year, "return": round(ret, 1), "startValue": round(prev_year_val), "endValue": round(p["value"])})
            prev_year_val = p["value"]
        prev_year = y
    if prev_year and active_ec:
        last_val = active_ec[-1]["value"]
        ret = ((last_val - prev_year_val) / prev_year_val) * 100
        yearly_returns.append({"year": prev_year, "return": round(ret, 1), "startValue": round(prev_year_val), "endValue": round(last_val)})

    benchmark_curve = []
    if index_candles and active_ec:
        s_dt = active_ec[0]["date"]
        b_start = next((i for i, c in enumerate(index_candles) if c["date"] >= s_dt), -1)
        if b_start >= 0:
            b0 = index_candles[b_start]["close"]
            benchmark_curve = [
                {"date": c["date"], "value": round((c["close"] / b0) * initial_capital)}
                for c in index_candles[b_start:]
            ]

    def downsample(curve, max_points=500):
        if len(curve) <= max_points:
            return curve
        step = max(1, len(curve) // max_points)
        return [curve[i] for i in range(0, len(curve), step)]

    cash_call_count = sum(1 for t in trades if t["reason"] == "CASH_CALL") // max(len(stock_data), 1)

    return {
        "equityCurve": downsample(active_ec),
        "fullEquityCurve": active_ec,
        "drawdownCurve": downsample(drawdown_curve),
        "benchmarkCurve": downsample(benchmark_curve),
        "monthlyReturns": monthly_returns[-60:],
        "yearlyReturns": yearly_returns,
        "trades": trades[-200:],
        "allTrades": trades,
        "totalTradeCount": len(trades),
        "metrics": {
            "totalReturn": f"{total_return:.1f}",
            "cagr": f"{cagr:.1f}",
            "maxDrawdown": f"{max_dd:.1f}",
            "sharpe": f"{ann_sharpe:.2f}",
            "sortino": f"{ann_sortino:.2f}",
            "calmar": f"{calmar:.2f}",
            "ulcerIndex": f"{ulcer_index:.2f}",
            "totalTrades": len(trades),
            "buyCount": len(buy_trades),
            "sellCount": len(sell_trades),
            "winRate": f"{(wins / len(sell_trades) * 100):.0f}" if sell_trades else "N/A",
            "avgHoldDays": f"{avg_hold_days:.0f}",
            "tradesPerYear": f"{trades_per_year:.0f}",
            "annualTurnoverPct": f"{annual_turnover_pct:.0f}",
            "totalTxnCosts": f"{total_txn_costs:.0f}",
            "totalTaxPaid": f"{total_tax_paid:.0f}",
            "stcgSharePct": f"{stcg_share_pct:.0f}",
            "delistedExits": delisted_exits,
            "startValue": f"{start_value:.0f}",
            "endValue": f"{end_value:.0f}",
            "years": f"{years:.1f}",
            "cashCallCount": cash_call_count,
        },
        "holdings": [
            {"symbol": sym, "shares": h["shares"], "entryPrice": h["entryPrice"], "entryDate": h["entryDate"]}
            for sym, h in holdings.items()
        ],
    }


DEFAULT_PARAMS = {
    "portfolioSize": 25,
    "exitRankMultiplier": 2,
    "sharpeWeight": 1.0,
    "proximityWeight": 0.0,
    "skipMonths": 1,
    "athRecencyMonths": 6,
    "athProximityPct": 30,
    "exitAthProximityPct": 25,
    "volumeThresholdCr": 1.0,
    "volumeLookbackDays": 126,
    "cashCallEnabled": False,
    "cashCallMA": 50,
    "cashCallReentryMA": 50,
    "cashCallBuffer": 0,
    "rebalanceFreq": "weekly",
    "minHoldWeeks": 2,
    "mcapMinCr": 1000,
    "excludeCircuit": True,
    "excludeBECategory": True,
    "initialCapital": 1000000,
    "txnCostPct": 0.2,
    "normalizeScores": False,
    "athWindow": "full",
    # New modular dimensions (defaults preserve baseline_v1 behavior)
    "scoreMethod": "raw_sharpe",
    "residWeight": 0.5,
    "horizonProfile": "recent_heavy",
    "zscoreNormalize": False,
    "zscoreClip": 3.0,
    "fipPenalty": 0.5,
    "fipZWeight": 0.0,
    "enforceSeriesFilter": True,
    "beCooldownDays": 0,
    "maxC2CDays60": None,
    "maxC2CDays252": None,
    "exclude5PctBandProxy": False,
    "beExitMode": "none",
    "enforcePointInTimeMcap": False,
    "mcapMissingFallbackTurnover": True,
    "mcapTopN": None,
    "slippageModel": "flat",
    "slippageBaseBps": 5.0,
    "slippageImpactBps": 20.0,
    "taxEnabled": False,
    "delistingHaircutPct": 10.0,
    "circuitDelayEnabled": False,
    "regimeMode": "none",
    "volTargetPct": 18.0,
    "volTargetLookbackDays": 42,
    "volTargetSource": "portfolio",
    "minEquityExposure": 0.35,
    "breadthLowPct": 25.0,
    "breadthHighPct": 55.0,
    "cashYieldPct": 0.0,
    "sizingMode": "equal_weight",
    "maxDriftWeightPct": None,
    "maxSectorSlots": None,
    "exitFilterMode": "or_rescue",
    "trailingStopPct": None,
    "exitRankConfirmChecks": 1,
}
