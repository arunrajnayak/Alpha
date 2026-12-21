"""Data integrity tests for the survivorship-bias-free NSE panel."""

import gzip
import os
import pickle
import pytest

DATA_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "..", "data")
PANEL_PATH = os.path.join(DATA_DIR, "nse_panel.pkl.gz")


@pytest.fixture(scope="module")
def panel():
    if not os.path.exists(PANEL_PATH):
        pytest.skip("nse_panel.pkl.gz not built yet")
    with gzip.open(PANEL_PATH, "rb") as f:
        return pickle.load(f)


def test_panel_contains_delisted_stocks(panel):
    meta = panel["meta"]
    assert meta["survivorship_bias_free"] is True
    assert meta["delisted_or_inactive_isins"] > 100
    assert meta["total_isins"] > 2000


def test_no_non_whitelisted_etfs(panel):
    whitelist = {"GOLDBEES", "SILVERBEES"}
    seen_etfs = []
    for isin, meta in panel["isin_meta"].items():
        if meta.get("isETF") or meta["symbol"] in whitelist:
            assert meta["symbol"] in whitelist
            seen_etfs.append(meta["symbol"])
        else:
            assert isin.startswith(("INE", "SYM:")), f"Unexpected non-INE/SYM ISIN {isin} ({meta['symbol']})"
    assert len(seen_etfs) == len(set(seen_etfs)), f"Duplicate whitelisted ETFs: {seen_etfs}"


def test_known_split_bonus_continuity(panel):
    # Ensure no surviving large-cap stock has unadjusted >= 45% single-day crash due to a split/bonus
    by_sym = {m["symbol"]: isin for isin, m in panel["isin_meta"].items()}
    for sym in ("GARFIBRES", "NESTLEIND", "COCHINSHIP", "TRENT", "BAJFINANCE"):
        isin = by_sym.get(sym)
        if not isin:
            continue
        cands = panel["stocks"][isin]
        for i in range(1, len(cands)):
            p0, p1 = cands[i - 1]["close"], cands[i]["close"]
            if p0 > 0:
                ret = (p1 - p0) / p0
                assert ret > -0.45, f"Possible unadjusted split on {sym} ({isin}) at {cands[i]['date']}: {ret:.2%}"
