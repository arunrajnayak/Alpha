"""
FastAPI backend for momentum backtest app.
Provides data fetching from Upstox API with SSE progress streaming.
"""

import asyncio
import gzip
import json
import os
import pickle
import time
import logging

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sse_starlette.sse import EventSourceResponse

from fetcher import DEFAULT_SYMBOLS, run_full_fetch, fetch_nse_equity_symbols
from engine import run_backtest, DEFAULT_PARAMS

load_dotenv(os.path.join(os.path.dirname(__file__), "..", ".env"))

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("backtest")

app = FastAPI(title="Momentum Backtest API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

DATA_DIR = os.path.join(os.path.dirname(__file__), "..", "data")
DATA_PATH = os.path.join(DATA_DIR, "backtest_data.json")
PANEL_PATH = os.path.join(DATA_DIR, "nse_panel.pkl.gz")

# Fetch state
_fetch_queue: asyncio.Queue | None = None
_fetch_running = False
_fetch_started_at: float = 0
FETCH_TIMEOUT = 600  # 10 min max fetch time


class FetchRequest(BaseModel):
    symbols: list[str] | None = None
    universe: str = "default"  # "default", "all_nse", or "custom"
    years: int = 5
    force: bool = False


@app.get("/api/symbols")
def get_symbols():
    return DEFAULT_SYMBOLS


@app.get("/api/nse-instruments")
async def get_nse_instruments():
    """Fetch all NSE equity instruments from Upstox master CSV."""
    try:
        stocks = await fetch_nse_equity_symbols(min_price=50)
        return {"count": len(stocks), "instruments": stocks}
    except Exception as e:
        logger.exception("Failed to fetch NSE instruments")
        raise HTTPException(500, f"Failed to fetch instruments: {e}")


@app.get("/api/data")
def get_data():
    if not os.path.exists(DATA_PATH):
        raise HTTPException(404, "No cached data. Run a fetch first.")
    return FileResponse(DATA_PATH, media_type="application/json")


# Cache loaded data in memory to avoid re-reading 540MB file
_cached_data = {"data": None, "mtime": 0}


def _get_stock_data(prefer_clean_panel: bool = True):
    """Load stock data from disk (preferring survivorship-free nse_panel.pkl.gz), caching in memory."""
    target_path = PANEL_PATH if (prefer_clean_panel and os.path.exists(PANEL_PATH)) else DATA_PATH
    if not os.path.exists(target_path):
        return None
    mtime = os.path.getmtime(target_path)
    if _cached_data["data"] is None or _cached_data["mtime"] != mtime or _cached_data.get("path") != target_path:
        logger.info("Loading stock data from %s (%d MB)...", os.path.basename(target_path), os.path.getsize(target_path) // (1024 * 1024))
        if target_path.endswith(".pkl.gz"):
            with gzip.open(target_path, "rb") as f:
                _cached_data["data"] = pickle.load(f)
        else:
            with open(target_path) as f:
                _cached_data["data"] = json.load(f)
        _cached_data["mtime"] = mtime
        _cached_data["path"] = target_path
        logger.info("Loaded %d entities", len(_cached_data["data"].get("stocks", {})))
    return _cached_data["data"]


class BacktestRequest(BaseModel):
    portfolioSize: int = 25
    exitRankMultiplier: float = 2
    sharpeWeight: float = 1.0
    proximityWeight: float = 0.0
    skipMonths: int = 1
    athRecencyMonths: int = 6
    athProximityPct: int = 30
    exitAthProximityPct: int = 25
    volumeThresholdCr: float = 1.0
    volumeLookbackDays: int = 126
    cashCallEnabled: bool = False
    cashCallMA: int = 50
    rebalanceFreq: str = "weekly"
    minHoldWeeks: int = 2
    mcapMinCr: float = 1500
    initialCapital: int = 1000000
    txnCostPct: float = 0.2
    scoreMethod: str = "raw_sharpe"
    horizonProfile: str = "recent_heavy"
    zscoreNormalize: bool = False
    zscoreClip: float = 3.0
    fipZWeight: float = 0.0
    enforceSeriesFilter: bool = True
    enforcePointInTimeMcap: bool = True
    mcapTopN: int | None = None
    slippageModel: str = "indian_realistic"
    taxEnabled: bool = False
    delistingHaircutPct: float = 10.0
    circuitDelayEnabled: bool = False
    regimeMode: str = "none"
    volTargetPct: float = 18.0
    cashYieldPct: float = 0.0
    sizingMode: str = "equal_weight"
    maxDriftWeightPct: float | None = None
    maxSectorSlots: int | None = None
    exitFilterMode: str = "or_rescue"
    trailingStopPct: float | None = None
    exitRankConfirmChecks: int = 1


@app.post("/api/backtest")
async def run_backtest_endpoint(req: BacktestRequest):
    data = _get_stock_data()
    if not data:
        raise HTTPException(404, "No stock data. Fetch data or build NSE panel first.")

    params = {**DEFAULT_PARAMS, **req.model_dump()}
    stock_data = data.get("stocks", {})
    isin_meta = data.get("isin_meta")
    index_candles = data.get("indices", {}).get("NIFTY_50")

    logger.info("Running backtest: %d stocks, params=%s", len(stock_data), {k: v for k, v in req.model_dump().items() if k != "initialCapital"})

    result = await asyncio.to_thread(run_backtest, stock_data, index_candles, params, isin_meta=isin_meta)
    # Strip non-downsampled arrays from HTTP payload to keep response lightweight
    result.pop("fullEquityCurve", None)
    result.pop("allTrades", None)

    logger.info("Backtest complete: CAGR=%s%%, Trades=%d", result["metrics"]["cagr"], result["metrics"]["totalTrades"])
    return result


@app.get("/api/data-info")
def get_data_info():
    """Return metadata about cached data without loading the full file."""
    data = _get_stock_data()
    if not data:
        return {"available": False}
    meta = data.get("meta", {})
    return {
        "available": True,
        "stocks": len(data.get("stocks", {})),
        "indices": len(data.get("indices", {})),
        "from": meta.get("from_date"),
        "to": meta.get("to_date"),
        "lastFetched": meta.get("last_fetched_at"),
    }


@app.get("/api/cache-info")
def get_cache_info():
    if not os.path.exists(DATA_PATH):
        return {"cached": False}
    with open(DATA_PATH) as f:
        data = json.load(f)
    meta = data.get("meta", {})
    return {
        "cached": True,
        "last_fetched_at": meta.get("last_fetched_at"),
        "total_stocks": meta.get("total_stocks"),
        "from_date": meta.get("from_date"),
        "to_date": meta.get("to_date"),
        "symbols_failed": meta.get("symbols_failed", []),
    }


def _is_fetch_stale():
    """Check if a running fetch has exceeded the timeout."""
    global _fetch_running
    if _fetch_running and (time.time() - _fetch_started_at) > FETCH_TIMEOUT:
        logger.warning("Fetch timed out after %ds, resetting state", FETCH_TIMEOUT)
        _fetch_running = False
        return True
    return False


@app.post("/api/fetch-data")
async def start_fetch(req: FetchRequest):
    global _fetch_queue, _fetch_running, _fetch_started_at

    token = os.getenv("UPSTOX_TOKEN")
    if not token or token == "your_token_here":
        raise HTTPException(400, "UPSTOX_TOKEN not configured in .env")

    _is_fetch_stale()  # auto-reset if stuck

    if _fetch_running:
        raise HTTPException(409, "A fetch is already in progress")

    _fetch_queue = asyncio.Queue()
    _fetch_running = True
    _fetch_started_at = time.time()

    # Resolve universe
    pre_resolved = None
    if req.universe == "all_nse":
        try:
            nse_stocks = await fetch_nse_equity_symbols(min_price=50)
            symbols = [s["symbol"] for s in nse_stocks]
            pre_resolved = {s["symbol"]: s["instrument_key"] for s in nse_stocks}
            logger.info("All NSE universe: %d stocks (pre-resolved from CSV)", len(symbols))
        except Exception as e:
            _fetch_running = False
            raise HTTPException(500, f"Failed to fetch NSE instruments: {e}")
    else:
        symbols = req.symbols or DEFAULT_SYMBOLS

    logger.info("Starting fetch: %d symbols, %d years, force=%s", len(symbols), req.years, req.force)

    async def _run():
        global _fetch_running
        try:
            async for event in run_full_fetch(symbols, req.years, token, DATA_DIR, req.force, pre_resolved=pre_resolved):
                await _fetch_queue.put(event)
                logger.info("Fetch event: %s %s %s", event.get("phase"), event.get("symbol", ""), event.get("status", ""))
        except Exception as e:
            logger.exception("Fetch failed")
            await _fetch_queue.put({"phase": "error", "message": str(e), "fatal": True})
        finally:
            _fetch_running = False
            await _fetch_queue.put(None)  # sentinel
            logger.info("Fetch complete, running=False")

    asyncio.create_task(_run())
    return {"status": "started"}


@app.post("/api/fetch-reset")
async def reset_fetch():
    """Emergency reset if fetch gets stuck."""
    global _fetch_running, _fetch_queue
    _fetch_running = False
    _fetch_queue = None
    return {"status": "reset"}


@app.get("/api/fetch-status")
async def fetch_status():
    if _fetch_queue is None and not _fetch_running:
        raise HTTPException(404, "No fetch in progress. Start one first.")

    async def event_generator():
        queue = _fetch_queue
        if queue is None:
            return
        while True:
            try:
                event = await asyncio.wait_for(queue.get(), timeout=30)
            except asyncio.TimeoutError:
                # Send keepalive to prevent connection drop
                yield {"event": "ping", "data": "{}"}
                continue
            if event is None:
                break
            yield {"event": "message", "data": json.dumps(event)}

    return EventSourceResponse(event_generator())


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
