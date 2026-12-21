"""
nse_bhavcopy_builder.py
=======================
Builds a survivorship-bias-free, point-in-time, ISIN-keyed NSE equity panel
from official NSE daily CM Bhavcopies + PR archives + NSE Corporate Actions,
cross-checked against Upstox adjusted candles and benchmarks.

Usage:
  python3 nse_bhavcopy_builder.py --start-date 2015-01-01
  python3 nse_bhavcopy_builder.py --start-date 2015-01-01 --end-date 2026-12-17
"""

import argparse
import asyncio
import csv
import gzip
import io
import json
import os
import pickle
import re
import sqlite3
import sys
import time
import zipfile
from datetime import datetime, timedelta
from urllib.parse import quote

import httpx
from dotenv import load_dotenv

load_dotenv(os.path.join(os.path.dirname(__file__), "..", ".env"))

DATA_DIR = os.path.join(os.path.dirname(__file__), "..", "data")
DB_PATH = os.path.join(DATA_DIR, "nse_panel.sqlite")
OUT_PATH = os.path.join(DATA_DIR, "nse_panel.pkl.gz")
COMPACT_UPSTOX_PATH = os.path.join(DATA_DIR, "backtest_data_compact.json.gz")

NSE_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": "https://www.nseindia.com/",
}

UDIFF_SHIFT_DATE = "2024-07-08"
ETF_WHITELIST = {"GOLDBEES", "SILVERBEES"}
ETF_FETCH_LIST = {"GOLDBEES", "SILVERBEES", "LIQUIDBEES"}
VALID_SERIES = {"EQ", "BE", "BZ"}

INDEX_KEYS = {
    "NIFTY_50": "NSE_INDEX|Nifty 50",
    "NIFTY_500": "NSE_INDEX|NIFTY 500",
    "NIFTY_500_MOMENTUM_50": "NSE_INDEX|Nifty500Momentm50",
    "NIFTY_MIDCAP_150": "NSE_INDEX|NIFTY MID SELECT",
}

ETF_KEYS = {
    "GOLDBEES": "NSE_EQ|INF204KB17I5",
    "SILVERBEES": "NSE_EQ|INF204KC1402",
    "LIQUIDBEES": "NSE_EQ|INF732E01037",
}


# ── SQLite Schema & Helpers ──────────────────────────────────────────────────

def init_db(db_path: str) -> sqlite3.Connection:
    os.makedirs(os.path.dirname(db_path), exist_ok=True)
    conn = sqlite3.connect(db_path)
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA synchronous=NORMAL;")
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS fetched_dates (
            date TEXT PRIMARY KEY,
            status TEXT NOT NULL,
            row_count INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS daily_bars (
            isin TEXT NOT NULL,
            date TEXT NOT NULL,
            symbol TEXT NOT NULL,
            series TEXT NOT NULL,
            open REAL NOT NULL,
            high REAL NOT NULL,
            low REAL NOT NULL,
            close REAL NOT NULL,
            prev_close REAL NOT NULL,
            volume REAL NOT NULL,
            turnover REAL NOT NULL,
            PRIMARY KEY (isin, date)
        );
        CREATE INDEX IF NOT EXISTS idx_daily_bars_date ON daily_bars(date);
        CREATE INDEX IF NOT EXISTS idx_daily_bars_sym ON daily_bars(symbol, date);

        CREATE TABLE IF NOT EXISTS corp_actions (
            isin TEXT NOT NULL,
            symbol TEXT NOT NULL,
            ex_date TEXT NOT NULL,
            action_type TEXT NOT NULL,
            ratio REAL NOT NULL,
            source TEXT NOT NULL,
            raw_subject TEXT,
            PRIMARY KEY (isin, ex_date, action_type)
        );

        CREATE TABLE IF NOT EXISTS mcap_snapshots (
            symbol TEXT NOT NULL,
            date TEXT NOT NULL,
            series TEXT,
            issue_size REAL,
            mcap_cr REAL NOT NULL,
            PRIMARY KEY (symbol, date)
        );

        CREATE TABLE IF NOT EXISTS known_etfs (
            symbol TEXT PRIMARY KEY,
            isin TEXT
        );
        """
    )
    conn.commit()
    return conn


# ── Corporate Action Parsing (mirrors src/lib/corporate-actions.ts) ──────────

def parse_nse_date(raw: str) -> str | None:
    if not raw or raw.strip() in ("-", ""):
        return None
    s = raw.strip()
    if re.match(r"^\d{4}-\d{2}-\d{2}", s):
        return s[:10]
    m = re.match(r"^(\d{1,2})[-/\s]([A-Za-z]{3,9})[-/\s](\d{4})", s)
    if m:
        day = m.group(1).zfill(2)
        mon_map = {
            "jan": "01", "feb": "02", "mar": "03", "apr": "04",
            "may": "05", "jun": "06", "jul": "07", "aug": "08",
            "sep": "09", "oct": "10", "nov": "11", "dec": "12",
        }
        mon = mon_map.get(m.group(2).lower()[:3])
        if mon:
            return f"{m.group(3)}-{mon}-{day}"
    m2 = re.match(r"^(\d{2})/(\d{2})/(\d{4})$", s)
    if m2:
        return f"{m2.group(3)}-{m2.group(2)}-{m2.group(1)}"
    return None


def parse_split_bonus_subject(subject: str) -> tuple[str | None, float]:
    """
    Parse NSE corporate action subject string into (action_type, ratio).
    ratio > 1 means share count multiplied by `ratio` (prices before ex_date divide by `ratio`).
    """
    low = (subject or "").lower()
    if any(k in low for k in ("ncrps", "preference", "debenture", "warrant")):
        return (None, 1.0)

    if "demerger" in low or "scheme of arrangement" in low or "spin off" in low or "spinoff" in low:
        return ("DEMERGER", 1.0)

    # Face Value Split: "From Rs 10/- ... To Rs 2/-"
    m = re.search(
        r"(?:face value split|stock\s*split|sub-division).*?"
        r"(?:from\s*)?(?:rs\.?|re\.?)\s*(\d+(?:\.\d+)?)\s*\/?-?\s*"
        r"(?:per share)?\s*to\s*(?:rs\.?|re\.?)\s*(\d+(?:\.\d+)?)",
        low,
    )
    if m:
        old_fv = float(m.group(1))
        new_fv = float(m.group(2))
        if old_fv > 0 and new_fv > 0 and old_fv != new_fv:
            return ("SPLIT", old_fv / new_fv)

    # "Split X:Y"
    m2 = re.search(r"(?:stock\s+)?split.*?(\d+)\s*:\s*(\d+)", low)
    if m2:
        a, b = int(m2.group(1)), int(m2.group(2))
        if a > 0 and b > 0 and a != b:
            return ("SPLIT", max(a, b) / min(a, b))

    # "Bonus X:Y" -> X additional shares for Y held -> multiplier (X/Y) + 1
    m3 = re.search(r"bonus.*?(\d+)\s*:\s*(\d+)", low)
    if m3:
        new_s, old_s = int(m3.group(1)), int(m3.group(2))
        if new_s > 0 and old_s > 0:
            return ("BONUS", (new_s / old_s) + 1.0)

    return (None, 1.0)


# ── Step 1: Fetch Daily CM Bhavcopies ────────────────────────────────────────

def _bhavcopy_url(date_str: str) -> str:
    dt = datetime.strptime(date_str, "%Y-%m-%d")
    if date_str < UDIFF_SHIFT_DATE:
        yyyy = dt.strftime("%Y")
        mon = dt.strftime("%b").upper()
        ddmonyyyy = dt.strftime("%d%b%Y").upper()
        return f"https://nsearchives.nseindia.com/content/historical/EQUITIES/{yyyy}/{mon}/cm{ddmonyyyy}bhav.csv.zip"
    yyyymmdd = dt.strftime("%Y%m%d")
    return f"https://nsearchives.nseindia.com/content/cm/BhavCopy_NSE_CM_0_0_0_{yyyymmdd}_F_0000.csv.zip"


def _parse_bhavcopy_csv(raw_bytes: bytes, date_str: str, sym_to_isin: dict[str, str] | None = None) -> list[tuple]:
    with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
        csv_name = zf.namelist()[0]
        text = zf.read(csv_name).decode("utf-8", errors="replace")

    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        return []

    # Normalize column headers
    cols = {c.strip().upper(): c for c in reader.fieldnames if c}

    is_udiff = "TCKRSYMB" in cols
    has_isin = "ISIN" in cols
    best_by_isin: dict[str, tuple] = {}

    for row in reader:
        if is_udiff:
            series = (row.get(cols.get("SCTYSRS", ""), "") or "").strip().upper()
            symbol = (row.get(cols.get("TCKRSYMB", ""), "") or "").strip().upper()
            isin = (row.get(cols.get("ISIN", ""), "") or "").strip().upper()
            op = row.get(cols.get("OPNPRIC", ""), "")
            hi = row.get(cols.get("HGHPRIC", ""), "")
            lo = row.get(cols.get("LWPRIC", ""), "")
            cl = row.get(cols.get("CLSPRIC", ""), "")
            pr = row.get(cols.get("PRVSCLSGPRIC", ""), "")
            vol = row.get(cols.get("TTLTRADGVOL", ""), "")
            val = row.get(cols.get("TTLTRFVAL", ""), "")
        else:
            series = (row.get(cols.get("SERIES", ""), "") or "").strip().upper()
            symbol = (row.get(cols.get("SYMBOL", ""), "") or "").strip().upper()
            isin = (row.get(cols.get("ISIN", ""), "") or "").strip().upper() if has_isin else ""
            op = row.get(cols.get("OPEN", ""), "")
            hi = row.get(cols.get("HIGH", ""), "")
            lo = row.get(cols.get("LOW", ""), "")
            cl = row.get(cols.get("CLOSE", ""), "")
            pr = row.get(cols.get("PREVCLOSE", ""), "")
            vol = row.get(cols.get("TOTTRDQTY", ""), "")
            val = row.get(cols.get("TOTTRDVAL", ""), "")

        if series not in VALID_SERIES or not symbol:
            continue

        if not isin:
            # 2000-mid-2011 CM Bhavcopies omit ISIN; resolve via known map or deterministic symbol key
            isin = (sym_to_isin or {}).get(symbol) or f"SYM:{symbol}"
        elif not isin.startswith("INE") and symbol not in ETF_WHITELIST:
            continue

        try:
            o = float(op or 0)
            h = float(hi or 0)
            l = float(lo or 0)
            c = float(cl or 0)
            p = float(pr or 0)
            v = float(vol or 0)
            tv = float(val or 0)
        except ValueError:
            continue

        if c <= 0:
            continue
        if h <= 0:
            h = c
        if l <= 0:
            l = c
        if o <= 0:
            o = c
        if tv <= 0 and v > 0:
            tv = c * v

        rec = (isin, date_str, symbol, series, o, h, l, c, p, v, tv)
        existing = best_by_isin.get(isin)
        # Prefer EQ over BE/BZ if both exist on the same day
        if existing is None or (existing[3] != "EQ" and series == "EQ"):
            best_by_isin[isin] = rec

    return list(best_by_isin.values())


async def fetch_cm_bhavcopies(conn: sqlite3.Connection, start_date: str, end_date: str, concurrency: int = 8):
    cur = conn.execute("SELECT date FROM fetched_dates")
    done_dates = {r[0] for r in cur.fetchall()}

    d = datetime.strptime(start_date, "%Y-%m-%d")
    end_dt = datetime.strptime(end_date, "%Y-%m-%d")
    todo_dates: list[str] = []
    while d <= end_dt:
        ds = d.strftime("%Y-%m-%d")
        if ds not in done_dates and (d.weekday() < 5 or ds in ("2024-11-01", "2025-10-21")):
            todo_dates.append(ds)
        d += timedelta(days=1)

    if not todo_dates:
        print(f"[CM Bhavcopy] All dates in {start_date}..{end_date} already cached.")
        return

    # Build symbol -> ISIN map from already-cached 2011+ bars so 2000-2011 rows unify under ISIN
    sym_to_isin: dict[str, str] = {}
    for sym, isin_val in conn.execute(
        "SELECT symbol, isin FROM daily_bars WHERE isin LIKE 'INE%' ORDER BY date ASC"
    ).fetchall():
        sym_to_isin[sym] = isin_val

    print(f"[CM Bhavcopy] Fetching {len(todo_dates)} dates ({todo_dates[0]} → {todo_dates[-1]})...")
    sem = asyncio.Semaphore(concurrency)
    ok_count = 0
    holiday_count = 0
    err_count = 0
    t0 = time.time()

    async with httpx.AsyncClient(headers=NSE_HEADERS, timeout=20, follow_redirects=True) as client:
        async def fetch_one(ds: str):
            url = _bhavcopy_url(ds)
            async with sem:
                for attempt in range(3):
                    try:
                        resp = await client.get(url)
                        if resp.status_code == 404:
                            return (ds, "HOLIDAY", [])
                        if resp.status_code == 200 and len(resp.content) > 100:
                            rows = _parse_bhavcopy_csv(resp.content, ds, sym_to_isin=sym_to_isin)
                            return (ds, "OK", rows)
                        if resp.status_code in (403, 429, 503):
                            await asyncio.sleep(1.5 * (attempt + 1))
                            continue
                        return (ds, f"HTTP_{resp.status_code}", [])
                    except Exception:
                        await asyncio.sleep(0.8 * (attempt + 1))
                return (ds, "ERROR", [])

        # Process in chunks of 100 dates so SQLite commits stay small and resumable
        for i in range(0, len(todo_dates), 100):
            chunk = todo_dates[i : i + 100]
            results = await asyncio.gather(*(fetch_one(ds) for ds in chunk))
            bar_rows = []
            date_rows = []
            for ds, status, rows in results:
                if status == "OK":
                    ok_count += 1
                    bar_rows.extend(rows)
                    date_rows.append((ds, "OK", len(rows)))
                elif status == "HOLIDAY":
                    holiday_count += 1
                    date_rows.append((ds, "HOLIDAY", 0))
                else:
                    err_count += 1
                    # Don't cache ERROR so reruns retry it
            if bar_rows:
                conn.executemany(
                    "INSERT OR REPLACE INTO daily_bars VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                    bar_rows,
                )
            if date_rows:
                conn.executemany(
                    "INSERT OR REPLACE INTO fetched_dates VALUES (?,?,?)",
                    date_rows,
                )
            conn.commit()
            done = min(i + 100, len(todo_dates))
            print(
                f"  [{done}/{len(todo_dates)}] trading={ok_count} holidays={holiday_count} errors={err_count} "
                f"({time.time()-t0:.1f}s)",
                flush=True,
            )


# ── Step 2: Fetch Weekly PR*.zip (MCAP + ETFs + Backup Corp Actions) ─────────

async def fetch_pr_archives(conn: sqlite3.Connection, start_date: str, end_date: str, concurrency: int = 6):
    """Fetch weekly PR{DDMMYY}.zip (last trading day of each week) for MCAP & ETF lists."""
    existing_mcap_dates = {
        r[0] for r in conn.execute("SELECT DISTINCT date FROM mcap_snapshots").fetchall()
    }
    trading_dates = [
        r[0]
        for r in conn.execute(
            "SELECT date FROM fetched_dates WHERE status='OK' AND date>=? AND date<=? ORDER BY date",
            (start_date, end_date),
        ).fetchall()
    ]
    if not trading_dates:
        return

    # Pick last trading day of each ISO week; MCAP*.csv only exists from UDiFF era (2024-07+)
    # Also sample monthly PR zips earlier for known_etfs list
    weekly_dates: list[str] = []
    seen_buckets: set[tuple[int, int]] = set()
    for ds in reversed(trading_dates):
        dt = datetime.strptime(ds, "%Y-%m-%d")
        iso = dt.isocalendar()
        key = (iso.year, iso.week) if ds >= UDIFF_SHIFT_DATE else (dt.year, dt.month)
        if key not in seen_buckets:
            seen_buckets.add(key)
            if ds not in existing_mcap_dates:
                weekly_dates.append(ds)
    weekly_dates.reverse()

    # Only fetch MCAP snapshots from UDiFF era + periodic earlier PR zips for etf*.csv discovery
    target_dates = [d for d in weekly_dates if d >= "2024-08-01"]
    early_samples = [d for d in weekly_dates if d < "2024-08-01"][::4]
    target_dates = early_samples + target_dates

    if not target_dates:
        print("[PR Archives] All MCAP snapshots up to date.")
        return

    print(f"[PR Archives] Fetching {len(target_dates)} weekly PR zips for MCAP & ETF discovery...")
    sem = asyncio.Semaphore(concurrency)

    async with httpx.AsyncClient(headers=NSE_HEADERS, timeout=25, follow_redirects=True) as client:
        async def fetch_pr(ds: str):
            dt = datetime.strptime(ds, "%Y-%m-%d")
            ddmmyy = dt.strftime("%d%m%y")
            url = f"https://nsearchives.nseindia.com/archives/equities/bhavcopy/pr/PR{ddmmyy}.zip"
            async with sem:
                for attempt in range(2):
                    try:
                        r = await client.get(url)
                        if r.status_code != 200:
                            return (ds, [], [])
                        mcap_rows = []
                        etf_rows = []
                        with zipfile.ZipFile(io.BytesIO(r.content)) as zf:
                            for name in zf.namelist():
                                low = name.lower()
                                if low.startswith("mcap") and low.endswith(".csv"):
                                    txt = zf.read(name).decode("utf-8", errors="replace")
                                    lines = [l.strip() for l in txt.splitlines() if l.strip()]
                                    if len(lines) > 1:
                                        rdr = csv.DictReader(io.StringIO("\n".join(lines)))
                                        cols = {c.strip().lower(): c for c in (rdr.fieldnames or [])}
                                        sym_c = cols.get("symbol")
                                        ser_c = cols.get("series")
                                        iss_c = cols.get("issue size")
                                        mc_c = next((v for k, v in cols.items() if "market cap" in k or "mkt cap" in k), None)
                                        if sym_c and mc_c:
                                            for row in rdr:
                                                sym = (row.get(sym_c) or "").strip().upper()
                                                ser = (row.get(ser_c) or "").strip().upper() if ser_c else ""
                                                try:
                                                    mc = float((row.get(mc_c) or "0").replace(",", ""))
                                                    iss = float((row.get(iss_c) or "0").replace(",", "")) if iss_c else 0.0
                                                except ValueError:
                                                    continue
                                                if sym and mc > 0:
                                                    mcap_rows.append((sym, ds, ser, iss, mc / 1e7))
                                elif low.startswith("etf") and low.endswith(".csv"):
                                    txt = zf.read(name).decode("utf-8", errors="replace")
                                    rdr = csv.DictReader(io.StringIO(txt))
                                    cols = {c.strip().upper(): c for c in (rdr.fieldnames or [])}
                                    sym_c = cols.get("SYMBOL")
                                    if sym_c:
                                        for row in rdr:
                                            sym = (row.get(sym_c) or "").strip().upper()
                                            if sym:
                                                etf_rows.append((sym, None))
                        return (ds, mcap_rows, etf_rows)
                    except Exception:
                        await asyncio.sleep(0.8)
                return (ds, [], [])

        for i in range(0, len(target_dates), 25):
            chunk = target_dates[i : i + 25]
            res = await asyncio.gather(*(fetch_pr(ds) for ds in chunk))
            mcap_all = []
            etf_all = []
            for _, mc, et in res:
                mcap_all.extend(mc)
                etf_all.extend(et)
            if mcap_all:
                conn.executemany("INSERT OR REPLACE INTO mcap_snapshots VALUES (?,?,?,?,?)", mcap_all)
            if etf_all:
                conn.executemany("INSERT OR IGNORE INTO known_etfs VALUES (?,?)", etf_all)
            conn.commit()


# ── Step 3: Fetch NSE Historical Corporate Actions ─────────────────────────────

def fetch_nse_corporate_actions(conn: sqlite3.Connection, start_date: str, end_date: str):
    """Fetch splits, bonuses, and demergers from NSE corporate actions API in yearly chunks."""
    start_yr = int(start_date[:4])
    end_yr = int(end_date[:4])
    existing_years = {
        int(r[0])
        for r in conn.execute("SELECT DISTINCT substr(ex_date, 1, 4) FROM corp_actions WHERE source='nse_api'").fetchall()
        if r[0] and r[0].isdigit()
    }
    todo_years = [yr for yr in range(start_yr, end_yr + 1) if yr not in existing_years or yr >= end_yr - 1]
    if not todo_years:
        print("[Corp Actions] All years already cached.")
        return

    print(f"[Corp Actions] Fetching NSE corporate actions for years: {todo_years[0]} → {todo_years[-1]} ({len(todo_years)} yrs)...")
    with httpx.Client(headers={**NSE_HEADERS, "Accept": "application/json"}, timeout=20, follow_redirects=True) as c:
        c.get("https://www.nseindia.com")
        for yr in todo_years:
            f_str = f"01-01-{yr}"
            t_str = f"31-12-{yr}"
            url = f"https://www.nseindia.com/api/corporates-corporateActions?index=equities&from_date={f_str}&to_date={t_str}"
            try:
                r = c.get(url)
                if r.status_code != 200:
                    print(f"  {yr}: HTTP {r.status_code}")
                    continue
                items = r.json()
                rows = []
                for item in items:
                    ser = (item.get("series") or "").strip().upper()
                    if ser not in VALID_SERIES and ser != "":
                        continue
                    sym = (item.get("symbol") or "").strip().upper()
                    isin = (item.get("isin") or "").strip().upper()
                    ex_dt = parse_nse_date(item.get("exDate") or "")
                    subj = (item.get("subject") or "").strip()
                    if not sym or not ex_dt:
                        continue
                    atype, ratio = parse_split_bonus_subject(subj)
                    if not atype:
                        continue
                    if atype in ("SPLIT", "BONUS") and (ratio <= 0 or abs(ratio - 1.0) < 1e-4):
                        continue
                    if not isin:
                        # Look up ISIN from daily_bars by symbol near ex_date
                        r_isin = conn.execute(
                            "SELECT isin FROM daily_bars WHERE symbol=? AND date<=? ORDER BY date DESC LIMIT 1",
                            (sym, ex_dt),
                        ).fetchone()
                        if r_isin:
                            isin = r_isin[0]
                    if isin:
                        rows.append((isin, sym, ex_dt, atype, ratio, "nse_api", subj))
                if rows:
                    conn.executemany("INSERT OR REPLACE INTO corp_actions VALUES (?,?,?,?,?,?,?)", rows)
                    conn.commit()
                print(f"  {yr}: {len(rows)} split/bonus/demerger events")
            except Exception as e:
                print(f"  {yr}: error {e}")


# ── Step 4: Fetch Upstox Benchmarks & Whitelisted ETFs ───────────────────────

def fetch_upstox_benchmarks_and_etfs(start_date: str, end_date: str) -> tuple[dict, dict, set]:
    """Fetch indices + GOLDBEES/SILVERBEES/LIQUIDBEES + full INF* ETF ISIN set from Upstox."""
    token = os.getenv("UPSTOX_TOKEN")
    etf_symbols_upstox: set[str] = set()

    # Fetch NSE.csv.gz for authoritative INF* ETF exclusion
    try:
        r = httpx.get("https://assets.upstox.com/market-quote/instruments/exchange/NSE.csv.gz", timeout=30)
        if r.status_code == 200:
            txt = gzip.decompress(r.content).decode("utf-8", errors="replace")
            for row in csv.DictReader(io.StringIO(txt)):
                if row.get("exchange") == "NSE_EQ":
                    sym = (row.get("tradingsymbol") or "").strip().upper()
                    key = row.get("instrument_key") or ""
                    isin = key.split("|")[1] if "|" in key else ""
                    if isin.startswith("INF") and sym not in ETF_FETCH_LIST:
                        etf_symbols_upstox.add(sym)
    except Exception as e:
        print(f"[Upstox Master] Warning: {e}")

    indices: dict[str, list] = {}
    etfs: dict[str, list] = {}

    # Seed from existing compact data if available, then extend via Upstox API
    existing_indices = {}
    if os.path.exists(COMPACT_UPSTOX_PATH):
        with gzip.open(COMPACT_UPSTOX_PATH, "rb") as f:
            raw = json.loads(f.read().decode())
            existing_indices = raw.get("indices", {})

    def fetch_upstox_chunks(instrument_key: str) -> list[dict]:
        if not token:
            return []
        headers = {"Authorization": f"Bearer {token}", "Accept": "application/json"}
        from_dt = datetime.strptime(start_date, "%Y-%m-%d") - timedelta(days=400)
        to_dt = datetime.strptime(end_date, "%Y-%m-%d")
        all_c = []
        with httpx.Client(headers=headers, timeout=20) as client:
            cur_s = from_dt
            while cur_s < to_dt:
                cur_e = min(cur_s + timedelta(days=365 * 8), to_dt)
                enc_key = quote(instrument_key, safe="")
                url = (
                    f"https://api.upstox.com/v2/historical-candle/"
                    f"{enc_key}/day/{cur_e.strftime('%Y-%m-%d')}/{cur_s.strftime('%Y-%m-%d')}"
                )
                resp = client.get(url)
                if resp.status_code == 200:
                    for c in resp.json().get("data", {}).get("candles", []):
                        all_c.append({
                            "date": c[0][:10],
                            "open": float(c[1]),
                            "high": float(c[2]),
                            "low": float(c[3]),
                            "close": float(c[4]),
                            "volume": float(c[5]),
                        })
                cur_s = cur_e + timedelta(days=1)
        by_d = {c["date"]: c for c in all_c}
        return [by_d[d] for d in sorted(by_d)]

    # Merge Upstox fresh fetch with existing_indices so 2000-2026 is continuous even if Upstox truncates old years
    for name, key in INDEX_KEYS.items():
        merged_map = {c["date"]: c for c in existing_indices.get(name, [])}
        for c in fetch_upstox_chunks(key):
            merged_map[c["date"]] = c
        if merged_map:
            cands = [merged_map[d] for d in sorted(merged_map)]
            indices[name] = cands
            print(f"  [Index] {name}: {len(cands)} candles ({cands[0]['date']} → {cands[-1]['date']})")

    for sym, key in ETF_KEYS.items():
        cands = fetch_upstox_chunks(key)
        if cands:
            etfs[sym] = cands
            print(f"  [ETF]   {sym}: {len(cands)} candles ({cands[0]['date']} → {cands[-1]['date']})")

    return indices, etfs, etf_symbols_upstox


# ── Step 5: Corporate-Action Adjustment + Point-in-Time Mcap Panel Export ────

def build_adjusted_panel(conn: sqlite3.Connection, indices: dict, etfs: dict, etf_symbols_upstox: set, start_date: str, end_date: str):
    print("[Build Panel] Loading SQLite bars and applying corporate action adjustments...")

    known_etf_syms = {r[0] for r in conn.execute("SELECT symbol FROM known_etfs").fetchall()}
    exclude_etf_syms = (known_etf_syms | etf_symbols_upstox | {"LIQUIDBEES"}) - ETF_WHITELIST
    etf_suffix_re = re.compile(r"(BEES|ETF|IETF|GILT|LIQUID)$|^(NIFTY|SENSEX|GOLD|SILVER)")

    # Load sector map if available
    sector_map_path = os.path.join(DATA_DIR, "sector_map.json")
    sector_map: dict[str, str] = {}
    if os.path.exists(sector_map_path):
        with open(sector_map_path) as f:
            sector_map = json.load(f)

    # Load Upstox surviving stock closes for empirical cross-validation
    upstox_survivor_closes: dict[str, dict[str, float]] = {}
    if os.path.exists(COMPACT_UPSTOX_PATH):
        with gzip.open(COMPACT_UPSTOX_PATH, "rb") as f:
            raw = json.loads(f.read().decode())
            for sym, cands in raw.get("stocks", {}).items():
                upstox_survivor_closes[sym] = {c["date"]: c["close"] for c in cands}

    # Load corporate actions grouped by ISIN
    ca_rows = conn.execute(
        "SELECT isin, ex_date, action_type, ratio FROM corp_actions ORDER BY ex_date ASC"
    ).fetchall()
    ca_by_isin: dict[str, list[tuple[str, str, float]]] = {}
    for isin, ex_dt, atype, ratio in ca_rows:
        ca_by_isin.setdefault(isin, []).append((ex_dt, atype, ratio))

    # Load latest issue_size & mcap snapshots per symbol
    mcap_rows = conn.execute(
        "SELECT symbol, date, issue_size, mcap_cr FROM mcap_snapshots ORDER BY date ASC"
    ).fetchall()
    mcap_by_sym: dict[str, list[tuple[str, float, float, int]]] = {}
    latest_issue_by_sym: dict[str, float] = {}
    date_ord_cache: dict[str, int] = {}

    def date_ord(d_str: str) -> int:
        v = date_ord_cache.get(d_str)
        if v is None:
            v = datetime.strptime(d_str, "%Y-%m-%d").toordinal()
            date_ord_cache[d_str] = v
        return v

    for sym, dt, iss, mc in mcap_rows:
        mcap_by_sym.setdefault(sym, []).append((dt, iss or 0.0, mc, date_ord(dt)))
        if iss and iss > 0:
            latest_issue_by_sym[sym] = iss

    # Load all bars ordered by (isin, date)
    cur = conn.execute(
        "SELECT isin, date, symbol, series, open, high, low, close, volume, turnover "
        "FROM daily_bars WHERE date>=? AND date<=? ORDER BY isin ASC, date ASC",
        (start_date, end_date),
    )

    stocks: dict[str, list[dict]] = {}
    isin_meta: dict[str, dict] = {}
    ca_adjusted_count = 0
    empirical_fix_count = 0

    def process_isin_bars(isin: str, bars: list[tuple]):
        nonlocal ca_adjusted_count, empirical_fix_count
        if not bars:
            return
        latest_sym = bars[-1][2]
        if latest_sym in exclude_etf_syms:
            return
        if isin.startswith("SYM:") and etf_suffix_re.search(latest_sym) and latest_sym not in ETF_WHITELIST:
            return
        # Whitelisted ETFs (GOLDBEES, SILVERBEES) are added cleanly from Upstox continuous series below
        if latest_sym in ETF_WHITELIST and latest_sym in etfs:
            return

        # Compute backward adjustment multiplier for each bar index
        n = len(bars)
        dates = [b[1] for b in bars]
        adj_mult = [1.0] * n

        # 1. Apply NSE corporate actions (SPLIT / BONUS / DEMERGER)
        events = ca_by_isin.get(isin, [])
        for ex_dt, atype, ratio in events:
            # Find first bar index >= ex_dt
            ex_idx = None
            for i, d in enumerate(dates):
                if d >= ex_dt:
                    ex_idx = i
                    break
            if ex_idx is None or ex_idx == 0:
                continue

            if atype in ("SPLIT", "BONUS") and ratio > 0 and abs(ratio - 1.0) > 1e-4:
                factor = 1.0 / ratio
                ca_adjusted_count += 1
            elif atype == "DEMERGER":
                prev_c = bars[ex_idx - 1][7]
                ex_o = bars[ex_idx][4]
                if prev_c > 0 and 0.30 <= (ex_o / prev_c) <= 0.99:
                    factor = ex_o / prev_c
                    ca_adjusted_count += 1
                else:
                    continue
            else:
                continue

            for j in range(ex_idx):
                adj_mult[j] *= factor

        # 2. Cross-validate against Upstox adjusted closes (catches any missed split/bonus for survivors)
        u_closes = upstox_survivor_closes.get(latest_sym)
        if u_closes:
            # Find newest overlapping dates between NSE bars and Upstox cache (Upstox ends 2026-03-27)
            tail_ratios = []
            last_overlap_idx = None
            for i in range(n - 1, -1, -1):
                uc = u_closes.get(dates[i])
                nc = bars[i][7] * adj_mult[i]
                if uc and nc > 0:
                    if last_overlap_idx is None:
                        last_overlap_idx = i
                    tail_ratios.append(uc / nc)
                    if len(tail_ratios) >= 5:
                        break
            tail_aligned = len(tail_ratios) >= 3 and all(0.92 <= r <= 1.08 for r in tail_ratios)
            if tail_aligned and last_overlap_idx is not None:
                prev_ratio = sum(tail_ratios) / len(tail_ratios)
                for i in range(last_overlap_idx, -1, -1):
                    uc = u_closes.get(dates[i])
                    nc = bars[i][7] * adj_mult[i]
                    if uc and nc > 0:
                        r_val = uc / nc
                        step = r_val / prev_ratio
                        # Catch missed corporate actions (> 15% sudden ratio step)
                        if step < 0.85 or step > 1.15:
                            for j in range(i + 1):
                                adj_mult[j] *= step
                            empirical_fix_count += 1
                        else:
                            prev_ratio = r_val

        # 3. Map point-in-time market cap
        sym_mcap_list = mcap_by_sym.get(latest_sym)
        issue_size = latest_issue_by_sym.get(latest_sym, 0.0)
        # Build quick pointer for exact MCAP snapshots
        mc_idx = 0
        mc_len = len(sym_mcap_list) if sym_mcap_list else 0

        out_candles = []
        for i, (_, ds, sym, ser, o, h, l, c, v, tv) in enumerate(bars):
            m = adj_mult[i]
            adj_c = round(c * m, 4)
            adj_o = round(o * m, 4)
            adj_h = round(h * m, 4)
            adj_l = round(l * m, 4)
            adj_v = round(v / m, 2) if m > 0 else v

            # Point-in-time mcap: use exact snapshot if within 14 days, else adj_c * latest_issue_size
            mcap_cr = None
            if sym_mcap_list:
                while mc_idx + 1 < mc_len and sym_mcap_list[mc_idx + 1][0] <= ds:
                    mc_idx += 1
                if sym_mcap_list[mc_idx][0] <= ds:
                    snap_dt, snap_iss, snap_mc, snap_ord = sym_mcap_list[mc_idx]
                    if (date_ord(ds) - snap_ord) <= 14:
                        mcap_cr = snap_mc
            if mcap_cr is None and issue_size > 0:
                mcap_cr = round((adj_c * issue_size) / 1e7, 2)

            out_candles.append({
                "date": ds,
                "symbol": sym,
                "series": ser,
                "open": adj_o,
                "high": adj_h,
                "low": adj_l,
                "close": adj_c,
                "rawClose": c,
                "volume": adj_v,
                "turnover": tv,
                "mcapCr": mcap_cr,
            })

        stocks[isin] = out_candles
        isin_meta[isin] = {
            "symbol": latest_sym,
            "sector": sector_map.get(latest_sym) or next((sector_map[b[2]] for b in reversed(bars) if b[2] in sector_map), "UNKNOWN"),
            "firstDate": out_candles[0]["date"],
            "lastDate": out_candles[-1]["date"],
            "candles": len(out_candles),
            "symbolsSeen": sorted({b[2] for b in bars}),
        }

    cur_isin = None
    cur_bars: list[tuple] = []
    for row in cur:
        if row[0] != cur_isin:
            if cur_isin is not None:
                process_isin_bars(cur_isin, cur_bars)
            cur_isin = row[0]
            cur_bars = [row]
        else:
            cur_bars.append(row)
    if cur_isin is not None:
        process_isin_bars(cur_isin, cur_bars)

    # Add whitelisted ETFs (GOLDBEES / SILVERBEES) from Upstox if present
    for sym, cands in etfs.items():
        if sym in ("GOLDBEES", "SILVERBEES"):
            isin_key = ETF_KEYS[sym].split("|")[1]
            stocks[isin_key] = [
                {
                    "date": c["date"],
                    "symbol": sym,
                    "series": "EQ",
                    "open": c["open"],
                    "high": c["high"],
                    "low": c["low"],
                    "close": c["close"],
                    "rawClose": c["close"],
                    "volume": c["volume"],
                    "turnover": c["close"] * c["volume"],
                    "mcapCr": 10000.0,  # Exempt in scoring
                }
                for c in cands
                if start_date <= c["date"] <= end_date
            ]
            isin_meta[isin_key] = {
                "symbol": sym,
                "firstDate": stocks[isin_key][0]["date"] if stocks[isin_key] else None,
                "lastDate": stocks[isin_key][-1]["date"] if stocks[isin_key] else None,
                "candles": len(stocks[isin_key]),
                "symbolsSeen": [sym],
                "isETF": True,
            }

    all_dates = sorted({c["date"] for cands in stocks.values() for c in cands})
    latest_date = all_dates[-1] if all_dates else end_date
    delisted_count = sum(1 for m in isin_meta.values() if m.get("lastDate") and m["lastDate"] < latest_date and not m.get("isETF"))

    payload = {
        "meta": {
            "generated_at": datetime.now().isoformat(),
            "start_date": all_dates[0] if all_dates else start_date,
            "end_date": latest_date,
            "trading_days": len(all_dates),
            "total_isins": len(stocks),
            "delisted_or_inactive_isins": delisted_count,
            "ca_adjustments_applied": ca_adjusted_count,
            "empirical_upstox_fixes": empirical_fix_count,
            "survivorship_bias_free": True,
        },
        "isin_meta": isin_meta,
        "stocks": stocks,
        "indices": indices,
        "etfs": etfs,
        "sectors": sector_map,
    }

    with gzip.open(OUT_PATH, "wb", compresslevel=1) as f:
        pickle.dump(payload, f, protocol=pickle.HIGHEST_PROTOCOL)

    size_mb = os.path.getsize(OUT_PATH) / (1024 * 1024)
    print(
        f"[Build Panel] Saved {OUT_PATH} ({size_mb:.1f} MB): "
        f"{len(stocks)} ISINs ({delisted_count} delisted/inactive), "
        f"{len(all_dates)} trading days ({payload['meta']['start_date']} → {latest_date}), "
        f"CA={ca_adjusted_count}, UpstoxFixes={empirical_fix_count}"
    )


async def main_async(start_date: str, end_date: str):
    conn = init_db(DB_PATH)
    try:
        await fetch_cm_bhavcopies(conn, start_date, end_date, concurrency=8)
        await fetch_pr_archives(conn, start_date, end_date, concurrency=6)
        fetch_nse_corporate_actions(conn, start_date, end_date)
        indices, etfs, etf_syms_upstox = fetch_upstox_benchmarks_and_etfs(start_date, end_date)
        build_adjusted_panel(conn, indices, etfs, etf_syms_upstox, start_date, end_date)
    finally:
        conn.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Build survivorship-bias-free NSE equity panel")
    parser.add_argument("--start-date", default="2015-01-01")
    parser.add_argument("--end-date", default="2026-12-17")
    args = parser.parse_args()
    asyncio.run(main_async(args.start_date, args.end_date))
