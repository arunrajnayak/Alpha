"""
Async Upstox data fetcher with incremental caching.
Yields progress events for SSE streaming.
"""

import asyncio
import csv
import gzip
import io
import json
import os
import re
from datetime import datetime, timedelta
from urllib.parse import quote

import httpx

BASE_URL = "https://api.upstox.com"
RATE_LIMIT_DELAY = 0.05  # 50ms between requests

DEFAULT_SYMBOLS = [
    "RELIANCE", "TCS", "HDFCBANK", "INFY", "ICICIBANK", "HINDUNILVR",
    "BHARTIARTL", "ITC", "SBIN", "LT", "BAJFINANCE", "KOTAKBANK",
    "MARUTI", "HCLTECH", "AXISBANK", "SUNPHARMA", "TITAN", "WIPRO",
    "ASIANPAINT", "ULTRACEMCO", "NTPC", "POWERGRID", "TATAMOTORS",
    "ONGC", "NESTLEIND", "JSWSTEEL", "TATASTEEL", "ADANIENT",
    "ADANIPORTS", "COALINDIA", "BAJAJFINSV", "BAJAJ-AUTO", "TECHM",
    "INDUSINDBK", "GRASIM", "HINDALCO", "CIPLA", "DRREDDY", "EICHERMOT",
    "DIVISLAB", "APOLLOHOSP", "BPCL", "TATACONSUM", "HEROMOTOCO",
    "BRITANNIA", "M&M", "SBILIFE", "HDFCLIFE", "DABUR", "PIDILITIND",
    "GODREJCP", "HAVELLS", "BIOCON", "TRENT", "PERSISTENT", "COFORGE",
    "LTIM", "MPHASIS", "VOLTAS", "PAGEIND", "ASTRAL", "ATUL",
    "PIIND", "DEEPAKNTR", "AARTI IND", "SRF", "POLYCAB", "KEI",
    "DIXON", "KAYNES", "AFFLE", "HAPPSTMNDS", "ZOMATO", "PAYTM",
    "DELHIVERY", "NYKAA", "LODHA", "IRCTC", "JIOFIN", "CAMS",
    "ANGELONE", "BSE", "CDSL", "MCX", "METROPOLIS", "LALPATHLAB",
    "MAXHEALTH", "FORTIS", "AUROPHARMA", "LUPIN", "IPCALAB",
    "LAURUSLABS", "ABCAPITAL", "MFSL", "CHOLAFIN", "MANAPPURAM",
    "FEDERALBNK", "IDFCFIRSTB", "BANDHANBNK", "PNB", "BANKBARODA",
    "CANBK", "RECLTD", "PFC", "IRFC", "NHPC", "SJVN", "TATAPOWER",
    "ADANIGREEN", "ADANIENSOL", "JSW ENERGY", "TORNTPOWER", "CESC",
    "HAL", "BEL", "BHEL", "BDL", "COCHINSHIP", "GRSE", "MAZAGON",
    "SOLARINDS", "ASTRAZEN", "GLAXO", "PFIZER", "SANOFI",
    "OBEROIRLTY", "GODREJPROP", "PRESTIGE", "BRIGADE", "DLF",
    "PHOENIXLTD", "SOBHA", "ABFRL", "MANYAVAR", "VBL", "MARICO",
    "COLPAL", "GILLETTE", "PGHH", "WHIRLPOOL", "CROMPTON", "BLUESTAR",
    "AMBER", "AIAENG", "CUMMINSIND", "THERMAX", "SIEMENS", "ABB",
    "HONAUT", "SCHNEIDER", "CARBORUNIV", "GRINDWELL", "TIMKEN",
    "SCHAEFFLER", "SKFINDIA", "NIACL", "GICRE", "STARHEALTH",
    "ICICIPRULI", "ICICIGI", "HDFCAMC", "NIPPONLIFE", "UTI",
    "INDHOTEL", "LEMON TREE", "CHALET", "JUBLFOOD", "DEVYANI",
    "SAPPHIRE", "WESTLIFE", "DMART", "TATAELXSI", "LTTS",
    "ROUTE", "CLEAN", "KPITTECH", "CYIENT", "SONATA", "ZENSAR",
    "MASTEK", "RATEGAIN", "INTELLECT", "NEWGEN", "TANLA",
    "MOTHERSON", "SAMVARDHNA", "BALKRISIND", "MRF", "APOLLOTYRE",
    "CEAT", "EXIDEIND", "AMARARAJA", "SUNDARMFIN", "LICHSGFIN",
    "CANFINHOME", "AAVAS", "HOMEFIRST", "APTUS", "POONAWALLA",
]

INDEX_KEYS = {
    "NIFTY_50": "NSE_INDEX|Nifty 50",
    "NIFTY_500": "NSE_INDEX|Nifty 500",
    "NIFTY_MOMENTUM_50": "NSE_INDEX|NIFTY500 MOMENTUM 50",
    "NIFTY_MIDCAP_150": "NSE_INDEX|Nifty Midcap 150",
}


INSTRUMENT_CSV_URL = "https://assets.upstox.com/market-quote/instruments/exchange/NSE.csv.gz"


ETF_WHITELIST = {"GOLDBEES", "SILVERBEES"}


async def fetch_nse_equity_symbols(min_price=0):
    """
    Fetch all NSE equity symbols from Upstox instrument master CSV.
    Default min_price=0 avoids look-ahead exclusion of stocks that fell below ₹50 recently.
    Filters out ETFs/MFs (INF* ISINs outside ETF_WHITELIST), bonds, SGBs, rights issues.
    """
    async with httpx.AsyncClient() as client:
        resp = await client.get(INSTRUMENT_CSV_URL, timeout=60)
        resp.raise_for_status()

    data = gzip.decompress(resp.content).decode("utf-8")
    reader = csv.DictReader(io.StringIO(data))

    stocks = []
    for r in reader:
        if r.get("instrument_type") != "EQUITY" or r.get("exchange") != "NSE_EQ":
            continue
        sym = (r.get("tradingsymbol") or "").strip().upper()
        key = r.get("instrument_key") or ""
        isin = key.split("|")[1] if "|" in key else ""
        if isin.startswith("INF") and sym not in ETF_WHITELIST:
            continue
        price = float(r.get("last_price", 0) or 0)
        if price < min_price:
            continue
        # Skip bonds, SGBs, rights, preference shares, etc.
        if re.match(r"^\d", sym):
            continue
        if sym.startswith("SGB") or any(
            x in sym for x in ["-RE", "-PP", "-SM", "-BE", "-BL", "-IL", "-W"]
        ):
            continue
        stocks.append({
            "symbol": sym,
            "instrument_key": key,
            "last_price": price,
        })

    stocks.sort(key=lambda x: -x["last_price"])
    return stocks


def _load_json(path):
    if os.path.exists(path):
        with open(path) as f:
            return json.load(f)
    return None


def _save_json(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        json.dump(data, f)


async def _api_get(client, url, token):
    """Authenticated GET with retry on 429."""
    headers = {"Authorization": f"Bearer {token}", "Accept": "application/json"}
    try:
        resp = await client.get(url, headers=headers, timeout=30)
        if resp.status_code == 429:
            await asyncio.sleep(30)
            resp = await client.get(url, headers=headers, timeout=30)
        if resp.status_code == 401:
            return {"error": "token_expired", "status_code": 401}
        resp.raise_for_status()
        return resp.json()
    except httpx.HTTPStatusError as e:
        return {"error": str(e), "status_code": e.response.status_code}
    except Exception as e:
        return {"error": str(e)}


async def search_instrument(client, symbol, token):
    """Resolve trading symbol to instrument_key."""
    encoded = quote(symbol)
    url = f"{BASE_URL}/v2/instruments/search?query={encoded}&exchanges=NSE"
    data = await _api_get(client, url, token)
    if "error" in data:
        return None
    if data.get("status") != "success":
        return None
    results = data.get("data", [])
    for r in results:
        if r.get("trading_symbol", "").upper() == symbol.upper():
            return r.get("instrument_key")
    for r in results:
        if r.get("instrument_type") == "EQ":
            return r.get("instrument_key")
    return None


async def _fetch_candles_chunk(client, instrument_key, token, from_date, to_date):
    """Fetch daily OHLCV candles for a single chunk (max ~8 years)."""
    encoded_key = quote(instrument_key, safe="")
    url = f"{BASE_URL}/v3/historical-candle/{encoded_key}/days/1/{to_date}/{from_date}"
    data = await _api_get(client, url, token)
    if "error" in data or data.get("status") != "success":
        return []
    candles_raw = data.get("data", {}).get("candles", [])
    candles = []
    for c in candles_raw:
        candles.append({
            "date": c[0][:10],
            "open": c[1],
            "high": c[2],
            "low": c[3],
            "close": c[4],
            "volume": c[5],
        })
    return candles


async def fetch_daily_candles(client, instrument_key, token, from_date, to_date):
    """Fetch daily OHLCV candles, chunking into 8-year windows if needed."""
    from_dt = datetime.strptime(from_date, "%Y-%m-%d")
    to_dt = datetime.strptime(to_date, "%Y-%m-%d")
    chunk_days = 8 * 365  # ~8 years per chunk (API limit is ~10 years)

    if (to_dt - from_dt).days <= chunk_days:
        candles = await _fetch_candles_chunk(client, instrument_key, token, from_date, to_date)
        candles.sort(key=lambda x: x["date"])
        return candles

    # Split into chunks
    all_candles = []
    chunk_start = from_dt
    while chunk_start < to_dt:
        chunk_end = min(chunk_start + timedelta(days=chunk_days), to_dt)
        chunk = await _fetch_candles_chunk(
            client, instrument_key, token,
            chunk_start.strftime("%Y-%m-%d"),
            chunk_end.strftime("%Y-%m-%d"),
        )
        all_candles.extend(chunk)
        chunk_start = chunk_end + timedelta(days=1)
        if chunk_start < to_dt:
            await asyncio.sleep(RATE_LIMIT_DELAY)

    # Deduplicate and sort
    seen = set()
    unique = []
    for c in all_candles:
        if c["date"] not in seen:
            unique.append(c)
            seen.add(c["date"])
    unique.sort(key=lambda x: x["date"])
    return unique


def _merge_candles(existing, new_candles):
    """Merge new candles into existing, deduplicating by date."""
    date_set = {c["date"] for c in existing}
    merged = list(existing)
    for c in new_candles:
        if c["date"] not in date_set:
            merged.append(c)
            date_set.add(c["date"])
    merged.sort(key=lambda x: x["date"])
    return merged


async def run_full_fetch(symbols, years, token, data_dir, force=False, pre_resolved=None):
    """
    Orchestrates full data fetch with incremental caching.
    Yields progress dicts for SSE streaming.

    pre_resolved: optional dict {symbol: instrument_key} to skip search API calls.
    """
    instrument_cache_path = os.path.join(data_dir, "instrument_cache.json")
    data_path = os.path.join(data_dir, "backtest_data.json")

    # Load caches
    instrument_cache = {} if force else (_load_json(instrument_cache_path) or {})
    existing_data = {} if force else (_load_json(data_path) or {})
    existing_stocks = existing_data.get("stocks", {})

    to_date = datetime.now().strftime("%Y-%m-%d")
    from_date = (datetime.now() - timedelta(days=years * 365 + 30)).strftime("%Y-%m-%d")

    async with httpx.AsyncClient() as client:
        # Phase 1: Resolve symbols
        instrument_map = {}
        symbols_to_resolve = []
        for sym in symbols:
            # Use pre-resolved keys first, then cache, then search API
            if pre_resolved and sym in pre_resolved:
                instrument_map[sym] = pre_resolved[sym]
                instrument_cache[sym] = pre_resolved[sym]
            elif sym in instrument_cache and not force:
                instrument_map[sym] = instrument_cache[sym]
            else:
                symbols_to_resolve.append(sym)

        total_resolve = len(symbols_to_resolve)
        cached_count = len(instrument_map)
        if cached_count > 0:
            yield {"phase": "resolving", "current": 0, "total": total_resolve,
                   "symbol": "", "status": f"{cached_count} pre-resolved/cached"}

        failed_symbols = []
        for i, sym in enumerate(symbols_to_resolve):
            key = await search_instrument(client, sym, token)
            if key:
                instrument_map[sym] = key
                instrument_cache[sym] = key
                status = "found"
            else:
                failed_symbols.append(sym)
                status = "not_found"
            yield {"phase": "resolving", "current": i + 1, "total": total_resolve,
                   "symbol": sym, "status": status}
            await asyncio.sleep(RATE_LIMIT_DELAY)

        # Save instrument cache
        _save_json(instrument_cache_path, instrument_cache)

        # Phase 2: Fetch stock candles (incremental)
        stock_data = {}
        total_stocks = len(instrument_map)
        for i, (sym, key) in enumerate(instrument_map.items()):
            # Determine fetch range (incremental if possible)
            cached_candles = existing_stocks.get(sym, [])
            if cached_candles and not force:
                last_date = cached_candles[-1]["date"]
                fetch_from = last_date  # will overlap by 1 day, deduped in merge
                candles = await fetch_daily_candles(client, key, token, fetch_from, to_date)
                merged = _merge_candles(cached_candles, candles)
                stock_data[sym] = merged
                status = f"+{len(candles)} new, {len(merged)} total"
            else:
                candles = await fetch_daily_candles(client, key, token, from_date, to_date)
                if candles:
                    stock_data[sym] = candles
                    status = f"{len(candles)} candles"
                else:
                    status = "no_data"

            yield {"phase": "fetching_stocks", "current": i + 1, "total": total_stocks,
                   "symbol": sym, "status": status}
            await asyncio.sleep(RATE_LIMIT_DELAY)

        # Phase 3: Fetch index candles
        existing_indices = existing_data.get("indices", {})
        index_data = {}
        total_indices = len(INDEX_KEYS)
        for i, (name, key) in enumerate(INDEX_KEYS.items()):
            cached_idx_candles = existing_indices.get(name, [])
            if cached_idx_candles and not force:
                last_date = cached_idx_candles[-1]["date"]
                candles = await fetch_daily_candles(client, key, token, last_date, to_date)
                merged = _merge_candles(cached_idx_candles, candles)
                index_data[name] = merged
                status = f"+{len(candles)} new, {len(merged)} total"
            else:
                candles = await fetch_daily_candles(client, key, token, from_date, to_date)
                if candles:
                    index_data[name] = candles
                    status = f"{len(candles)} candles"
                else:
                    status = "not_found"
            yield {"phase": "fetching_indices", "current": i + 1, "total": total_indices,
                   "symbol": name, "status": status}
            await asyncio.sleep(RATE_LIMIT_DELAY)

    # Write output
    output = {
        "meta": {
            "generated_at": datetime.now().isoformat(),
            "last_fetched_at": datetime.now().isoformat(),
            "from_date": from_date,
            "to_date": to_date,
            "total_stocks": len(stock_data),
            "symbols_failed": failed_symbols,
        },
        "stocks": stock_data,
        "indices": index_data,
    }
    _save_json(data_path, output)

    yield {"phase": "complete",
           "message": f"Fetched {len(stock_data)} stocks, {len(index_data)} indices"}
