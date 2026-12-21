# Alpha Momentum Backtest & Research

Self-contained research workspace containing the modular Python backtest engine, curated result datasets (2000–2026 survivorship-bias-free NSE Bhavcopy panel), and the interactive React/Vite visualization dashboard.

## Folder Structure

- `backend/` — Modular backtest engine (`engine.py`), NSE Bhavcopy panel builder (`nse_bhavcopy_builder.py`), sweep scripts (`churn_cagr_sweep.py`, `full_history_sweep.py`, `expanded_combinations_sweep.py`, `universe_volume_sweep.py`, `hygiene_top10_sweep.py`), `requirements.txt`, and `tests/test_engine.py`.
- `data/` — Lightweight JSON backtest results, sector map, and benchmark series. Heavy raw panel binaries (`nse_panel.sqlite`, `nse_panel.pkl.gz`, `backtest_data_compact.json.gz`) are gitignored; rebuild them locally with `backend/nse_bhavcopy_builder.py`.
- `frontend/` — Interactive Vite + React + Recharts dashboard with:
  - **Top 10 Slideshow** (default view): re-ranked strict-hygiene Top 10 strategies, **Strict Hygiene / Pre-Hygiene** toggle, **Configuration Blueprint**, **Best For** fit card, **BE/±5% exit timing** strip, W/BW/M cadence strip, head-to-head variant charts, 4-era durability chart, **Pros / Cons vs. ★ Hero** matrix, and 5×2 Overview Grid.
  - **Research & Pareto (2000–2026)**: Guided Summary (32 clean `≥25`-stock dual-verified strategies) and Technical Audit & Stress Tests (exit-rule isolation, 16-config 2× slippage stress, IC quartiles, Universe × Volume 8/24 check, and Strict Hygiene BE60/C2C/±5% audit).

## Quick Start

### View Dashboard
```bash
cd backtest/frontend
npm install
npm run dev
```

### Run Backend Tests
```bash
python3 -m venv backtest/.venv
backtest/.venv/bin/pip install -r backtest/backend/requirements.txt
backtest/.venv/bin/pytest backtest/backend/tests/ -v
```

### Key Sweeps (requires rebuilt `backtest/data/nse_panel.pkl.gz`)
```bash
backtest/.venv/bin/python backtest/backend/hygiene_top10_sweep.py --phase modern --workers 3
backtest/.venv/bin/python backtest/backend/hygiene_top10_sweep.py --phase full --workers 2
backtest/.venv/bin/python backtest/backend/universe_volume_sweep.py
```

## Key Research Summary (≥25 Stocks, Tax & Realistic Slippage)

- **Clean #1 Overall (`BE60 + C2C + ±5% proxy`, Keep Held):** `Hybrid(30Z+70RZ) | BW | R>50 | Caps(15%, 5s)` — `30.2%` 11y CAGR (`-35.5%` DD, `0.85` Calmar) and `23.5%` 26y Top-750 (`-54.5%` DD, `0.43` Calmar).
- **BE / ±5% Circuit Rule:** Apply `BE60 + C2C(≤1/60d, ≤4/252d) + ±5%` strictly on **new buys** (`beExitMode="none"`). Keeping existing winners beat forced BE exits on `9/11` (11y) and `6/8` (26y) strategies.
- **Universe & Liquidity Winner:** `Mcap ≥ ₹1,500 Cr` + `6m median daily turnover ≥ ₹1 Cr`.
- **Crash Shield (26y #1 Calmar):** `ResidZ | BW | Caps + NIFTY 150DMA` — `23.2%` 26y Top-750 (`-33.5%` DD, `0.69` Calmar).
