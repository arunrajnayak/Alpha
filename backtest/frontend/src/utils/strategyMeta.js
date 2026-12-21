/**
 * Plain-English labels and structured rule breakdowns for every backtest strategy.
 */

export const CATEGORY_META = {
  baseline: { label: "Live / Baseline", color: "#ef4444" },
  cadence_matrix: { label: "Core Cadence", color: "#3b82f6" },
  scoring_horizon: { label: "Ranking & Lookback", color: "#a855f7" },
  portfolio_sizing: { label: "Stocks & Weighting", color: "#06b6d4" },
  regime_protection: { label: "Crash Filters", color: "#f472b6" },
  exit_tax_churn: { label: "Exit & Min Hold", color: "#10b981" },
  hybrid_combos: { label: "Hybrid Combos", color: "#f59e0b" },
  universe_tiers: { label: "Universe Size", color: "#94a3b8" },
};

export const TOP_25_LABELS = new Set([
  "Current Live (W | R>70 | 200D | 25%DD)",
  "Classic BT (W | R>50 | OR-Rescue)",
  "Z3 | W | R>60 | OR",
  "ResidZ | W | R>50 | Caps(15%,5s)",
  "ResidZ | BW | R>50 | Caps(15%,5s)",
  "ResidZ | M | R>50 | Caps(15%,5s)",
  "ResidZ | BW | R>60 | OR",
  "ResidZ | M | R>60 | OR",
  "ResidZ | M | R>75 | Caps",
  "ResidZ | M | R>100 | Caps",
  "ResidZ | BW | N=15 | Caps(15%,4s)",
  "ResidZ | M | N=15 | Caps(15%,4s)",
  "ResidZ | BW | N=20 | Caps(15%,4s)",
  "ResidZ | M | N=20 | Caps(15%,4s)",
  "ResidZ | BW | N=30 | Caps(12%,6s)",
  "ResidZ | BW | TightCaps(10%,4s)",
  "ResidZ | BW | InvVol | Caps",
  "ResidZ | BW | N=20 | InvVol | Caps",
  "ResidZ | BW | MinHold8w | Caps",
  "ResidZ | M | MinHold8w | Caps",
  "ResidZ | W | MinHold8w | Caps",
  "ResidZ | W | R>60 | Caps(15%,5s)",
  "ResidZ | W | TightCaps(10%,4s)",
  "ResidZ | W | Caps + NIFTY 150DMA",
  "ResidZ | M | MinHold12w | Caps",
  "ResidZ | BW | Caps + Breadth(25-55)",
  "ResidZ | BW | Caps + NIFTY 50DMA",
  "ResidZ | BW | Caps + NIFTY 150DMA",
  "ResidZ | BW | Caps + NIFTY 200DMA",
  "Hybrid(30Z+70RZ) | BW | R>50 | Caps",
  "Hybrid(50Z+50RZ) | BW | R>50 | Caps",
  "Hybrid(50Z+50RZ) | W | R>50 | Caps",
]);

const ALIAS_11Y_TO_26Y = {
  "Current Live (W | R>70 | 200D | 25%DD)": "Current Live (W|R>70|200D|25%DD)",
  "Classic BT (W | R>50 | OR-Rescue)": "Classic BT (W|R>50|OR)",
  "ResidZ | BW | Caps + NIFTY 200DMA": "ResidZ | BW | NIFTY 200DMA | Caps",
  "ResidZ | BW | Caps + Breadth(25-55)": "ResidZ | BW | Breadth(25-55) | Caps",
};

const ALIAS_26Y_TO_11Y = Object.fromEntries(
  Object.entries(ALIAS_11Y_TO_26Y).map(([k, v]) => [v, k])
);

export function to26yLabel(lbl) {
  return ALIAS_11Y_TO_26Y[lbl] || lbl;
}

export function to11yLabel(lbl) {
  return ALIAS_26Y_TO_11Y[lbl] || lbl;
}

export const FRIENDLY_NAMES = {
  "Current Live (W | R>70 | 200D | 25%DD)": "Current Live Rules (Weekly · 25% Stop)",
  "Current Live (W|R>70|200D|25%DD)": "Current Live Rules (Weekly · 25% Stop)",
  "Current Live + Biweekly": "Current Live Rules (Biweekly)",
  "Current Live + Monthly": "Current Live Rules (Monthly)",
  "Current Live | 35% DD Stop": "Live Rules + Wider 35% Stop",
  "Current Live | MinHold 4w": "Live Rules + 4-Week Min Hold",
  "Classic BT (W | R>50 | OR-Rescue)": "Classic Backtest (Weekly · Raw Sharpe)",
  "Classic BT (W|R>50|OR)": "Classic Backtest (Weekly · Raw Sharpe)",
  "Z3 | W | R>50 | Caps(15%,5s)": "Weekly · Z-Score · 25 Stocks · Caps",
  "Z3 | BW | R>50 | Caps(15%,5s)": "Biweekly · Z-Score · 25 Stocks · Caps",
  "Z3 | M | R>50 | Caps(15%,5s)": "Monthly · Z-Score · 25 Stocks · Caps",
  "Z3 | BW | MinHold8w | Caps": "Biweekly · Z-Score · 8w Min Hold · Caps",
  "Z3 | M | MinHold8w | Caps": "Monthly · Z-Score · 8w Min Hold · Caps",
  "Z3 | BW | Caps + NIFTY 150DMA": "Biweekly · Z-Score + NIFTY 150DMA",
  "Z3 | W | R>60 | OR": "Weekly · Z-Score · Exit >60",
  "Raw | BW | R>50 | Caps(15%,5s)": "Biweekly · Raw Sharpe · 25 Stocks · Caps",
  "Raw | BW | MinHold8w | Caps": "Biweekly · Raw Sharpe · 8w Min Hold · Caps",
  "ResidZ | W | R>50 | Caps(15%,5s)": "Weekly · ResidZ · 25 Stocks · Caps",
  "ResidZ | W | R>60 | Caps(15%,5s)": "Weekly · ResidZ · Exit >60 · Caps",
  "ResidZ | W | R>60 | OR": "Weekly · ResidZ · Exit >60 · OR",
  "ResidZ | W | MinHold8w | Caps": "Weekly · 8-Week Min Hold · Caps",
  "ResidZ | W | TightCaps(10%,4s)": "Weekly · Tight Caps (10%, 4/sec)",
  "ResidZ | W | Caps + NIFTY 150DMA": "Weekly + NIFTY 150DMA Crash Shield",
  "ResidZ | W | Caps + NIFTY 200DMA": "Weekly + NIFTY 200DMA Crash Shield",
  "ResidZ | BW | R>50 | Caps(15%,5s)": "Biweekly · ResidZ · 25 Stocks · Caps",
  "ResidZ | M | R>50 | Caps(15%,5s)": "Monthly · ResidZ · 25 Stocks · Caps",
  "ResidZ | BW | MinHold8w | Caps": "Biweekly · 8-Week Min Hold · Caps",
  "ResidZ | M | MinHold8w | Caps": "Monthly · 8-Week Min Hold · Caps",
  "ResidZ | M | MinHold12w | Caps": "Monthly · 12-Week Min Hold · Caps",
  "ResidZ | BW | InvVol | Caps": "Biweekly · Inverse-Vol Weighting",
  "ResidZ | BW | N=15 | Caps(15%,4s)": "Biweekly · 15 Stocks · Caps",
  "ResidZ | M | N=15 | Caps(15%,4s)": "Monthly · 15 Stocks (Top 11y Return)",
  "ResidZ | BW | N=20 | Caps(15%,4s)": "Biweekly · 20 Stocks · Caps",
  "ResidZ | M | N=20 | Caps(15%,4s)": "Monthly · 20 Stocks (Balanced)",
  "ResidZ | BW | N=30 | Caps(12%,6s)": "Biweekly · 30 Stocks · Caps",
  "ResidZ | BW | N=20 | InvVol | Caps": "Biweekly · 20 Stocks + InvVol",
  "ResidZ | BW | TightCaps(10%,4s)": "Biweekly · Tight Caps (10%, 4/sec)",
  "ResidZ | BW | R>60 | OR": "Biweekly · Exit >60 · OR-Rescue",
  "ResidZ | BW | Caps + NIFTY 200DMA": "Biweekly + NIFTY 200DMA Crash Shield",
  "ResidZ | BW | NIFTY 200DMA | Caps": "Biweekly + NIFTY 200DMA Crash Shield",
  "ResidZ | BW | Caps + NIFTY 150DMA": "Biweekly + NIFTY 150DMA Crash Shield",
  "ResidZ | BW | Caps + NIFTY 50DMA": "Biweekly + NIFTY 50DMA Crash Shield",
  "ResidZ | BW | Caps + Breadth(25-55)": "Biweekly + Market Breadth Filter",
  "ResidZ | BW | Breadth(25-55) | Caps": "Biweekly + Market Breadth Filter",
  "ResidZ | BW | Caps + VolTgt18%": "Biweekly + 18% Volatility Target",
  "ResidZ | BW | VolTgt18% | Caps": "Biweekly + 18% Volatility Target",
  "ResidZ | M | R>60 | OR": "Monthly · Low Churn (Exit >60)",
  "ResidZ | M | R>75 | Caps": "Monthly · Very Low Churn (Exit >75)",
  "ResidZ | M | R>100 | Caps": "Monthly · Ultra-Low Churn (Exit >100)",
  "ResidZ+FIP.25 | BW | R>50 | Caps": "Biweekly · ResidZ + Smoothness (FIP)",
  "ResidZ+FIP.25 | M | R>60 | Caps": "Monthly · ResidZ + Smoothness (FIP)",
  "Hybrid(70Z+30RZ) | BW | R>50 | Caps": "Biweekly · Hybrid (70% Z + 30% ResidZ)",
  "Hybrid(50Z+50RZ) | BW | R>50 | Caps": "Biweekly · Hybrid (50% Z + 50% ResidZ)",
  "Hybrid(30Z+70RZ) | BW | R>50 | Caps": "Biweekly · Hybrid (30% Z + 70% ResidZ)",
  "Hybrid(50Z+50RZ) | W | R>50 | Caps": "Weekly · Hybrid (50% Z + 50% ResidZ)",
  "Hybrid(50Z+50RZ) | BW | MinHold8w | Caps": "Biweekly · Hybrid 50/50 + 8w Hold",
  "Hybrid(50Z+50RZ) | M | R>60 | OR": "Monthly · Hybrid 50/50 · Exit >60",
  "Hybrid(50Z+50RZ) | BW | NIFTY 150DMA": "Biweekly · Hybrid 50/50 + 150DMA",
};

export function friendlyName(label) {
  return FRIENDLY_NAMES[label] || label;
}

export function getCategory(r) {
  return r?.category || "cadence_matrix";
}

export function getCadence(r) {
  const freq = r?.overrides?.rebalanceFreq;
  if (freq === "monthly") return "Monthly";
  if (freq === "biweekly") return "Biweekly";
  if (freq === "weekly") return "Weekly";
  const lbl = r?.label || "";
  if (lbl.includes("| M |") || lbl.includes("+ Monthly")) return "Monthly";
  if (lbl.includes("| BW |") || lbl.includes("+ Biweekly") || lbl.startsWith("Univ:")) return "Biweekly";
  return "Weekly";
}

export function describeStrategy(r) {
  if (!r) return null;
  const ov = r.overrides || {};
  const lbl = r.label || "";
  const isLive = lbl.startsWith("Current Live");

  // 1. Portfolio Size & Weighting
  const n = ov.portfolioSize || 25;
  const sizing = ov.sizingMode === "inv_vol" ? "Inverse-Vol (20d)" : "Equal Weight";

  // 2. Cadence
  const cadence = getCadence(r);

  // 3. Scoring & Lookback
  let score = "Raw Multi-Window Sharpe";
  const sm = ov.scoreMethod;
  if (sm === "hybrid_z_resid" || lbl.startsWith("Hybrid(")) {
    const rw = Math.round((ov.residWeight ?? 0.5) * 100);
    score = `Hybrid Blend (${100 - rw}% Z-Sharpe + ${rw}% ResidZ)`;
  } else if (sm === "residual_sharpe" || lbl.startsWith("ResidZ") || lbl.includes("ResidZ")) {
    score = "Residual Z-Sharpe (vs NIFTY50 beta)";
  } else if (sm === "zscore_sharpe" || lbl.startsWith("Z3")) {
    score = "Z-Score Sharpe (clipped ±3σ)";
  } else if (sm === "fip_sharpe" || lbl.startsWith("FIP-Mult")) {
    score = "FIP Smoothness × Sharpe";
  }
  if (ov.fipZWeight) score += ` + ${Math.round(ov.fipZWeight * 100)}% FIP`;
  if (ov.proximityWeight) score += ` + ${Math.round(ov.proximityWeight * 100)}% ATH Prox`;

  let horizon = "12m / 6m / 3m (skip 1m)";
  if (ov.horizonProfile === "intermediate") horizon = "Novy-Marx (12-7m + 6-1m)";
  else if (ov.horizonProfile === "balanced") horizon = "Balanced (1m skip on all)";
  else if (ov.skipMonths === 0) horizon = "No 1m Skip (includes reversal)";

  // 4. Exit & Hold Rules
  const mult = ov.exitRankMultiplier ?? 2.0;
  const exitRank = Math.round(n * mult);
  const rescue =
    ov.exitFilterMode === "dma200_only"
      ? ">200DMA Solo"
      : "OR-Rescue (>200DMA or ≤25% ATH)";
  const stopStr = ov.trailingStopPct ? `${ov.trailingStopPct}% Trailing Stop` : "No Trailing Stop";
  const minHold = ov.minHoldWeeks ? `${ov.minHoldWeeks}w` : "2w";
  const confirm = ov.exitRankConfirmChecks > 1 ? ` · ${ov.exitRankConfirmChecks}× confirm` : "";
  const exitSummary = `Rank >${exitRank}${confirm} · ${rescue} · ${stopStr} · Min Hold ${minHold}`;

  // 5. Caps & Crash Regime
  const caps = ov.maxDriftWeightPct
    ? `Max ${ov.maxDriftWeightPct}% Stock / ${ov.maxSectorSlots} Sector`
    : "Uncapped";

  let regime = "Always 100% Invested";
  if (ov.regimeMode === "binary_ma") {
    regime = `Cash when NIFTY < ${ov.cashCallMA || 200}DMA (6% liquid yield)`;
  } else if (ov.regimeMode === "vol_target") {
    const src = ov.volTargetSource === "index" ? "Index" : "Portfolio";
    regime = `${src} Vol Target ${ov.volTargetPct || 18}% (6% yield)`;
  } else if (ov.regimeMode === "breadth_throttle") {
    regime = "Breadth Throttle 25–55% > 200DMA";
  }

  // 6. Universe Filter
  let universe = "PIT Mcap ≥ ₹1,500 Cr · Vol ≥ ₹1 Cr";
  if (ov.mcapTopN) {
    universe = `Top-${ov.mcapTopN} Market Cap · Vol ≥ ₹${ov.volumeThresholdCr ?? 0.5} Cr`;
  } else if (ov.mcapMinCr || ov.volumeThresholdCr) {
    universe = `PIT Mcap ≥ ₹${ov.mcapMinCr ?? 1500} Cr · Vol ≥ ₹${ov.volumeThresholdCr ?? 1.0} Cr`;
  }
  if (ov.athWindow && ov.athWindow !== "full") {
    universe += ` · ${ov.athWindow.toUpperCase()} ATH`;
  }

  // 7. Concise plain-English explanation ("Why it behaves like this")
  let takeaway = "";
  if (isLive && ov.trailingStopPct === 25) {
    takeaway = "25% trailing stop + >200DMA solo triggers frequent whipsaws during normal momentum pullbacks, spiking churn (366%) and STCG tax (97%).";
  } else if (isLive && ov.trailingStopPct === 35) {
    takeaway = "Widening trailing stop to 35% cuts false exits immediately (+3.5 pp CAGR vs 25% stop).";
  } else if (ov.regimeMode === "binary_ma") {
    const ma = ov.cashCallMA || 200;
    takeaway =
      ma === 150
        ? "Top 26-year risk-adjusted winner (#1 Calmar 0.70): keeps 24.5% 26y Top-750 CAGR (22.9% Static) with only -34.9% / -32.4% MaxDD across 2008 GFC."
        : `Moves to liquid cash when NIFTY breaks ${ma}DMA — drags slightly in fast V-recoveries, but slashes 2008 crash losses to -34.9%..-37.3%.`;
  } else if (ov.regimeMode === "vol_target" || ov.regimeMode === "breadth_throttle") {
    takeaway = "Scales equity exposure down smoothly during turbulent or weak-breadth markets to stabilize drawdowns.";
  } else if (n === 15 && cadence === "Monthly") {
    takeaway = "Concentrates in top 15 beta-adjusted leaders with sector/drift caps and monthly rebalancing — highest 11y CAGR (38.6%) & Calmar (0.99).";
  } else if (n === 20 && cadence === "Monthly") {
    takeaway = "Strongest dual-horizon balance: 34.1% 11y CAGR with 126 trades/yr and top-tier 26-year compounding (23.8% Static / 22.8% Top-750).";
  } else if (ov.minHoldWeeks >= 8) {
    takeaway = `Mandatory ${ov.minHoldWeeks}-week holding window suppresses quick whipsaws, trimming turnover (~231–282%) while keeping 32.6–33.5% returns.`;
  } else if (mult >= 3.0) {
    takeaway = `Wider Rank >${exitRank} sell buffer holds existing winners much longer (~155–177 days avg) for ultra-low churn (${Math.round(r.annualTurnoverPct)}%) and lower STCG.`;
  } else if (ov.sizingMode === "inv_vol") {
    takeaway = "Down-weights high-volatility stocks at entry, reducing portfolio crash depth at the cost of a small bull-market return trim.";
  } else if (sm === "hybrid_z_resid" || lbl.startsWith("Hybrid(")) {
    takeaway = "Blends Total Sharpe (bull beta) with Residual Z-Sharpe (alpha); more Residual weight consistently lifts CAGR and lowers drawdowns (100% ResidZ wins overall).";
  } else if (ov.fipZWeight) {
    takeaway = "Rewards smooth, steady uptrends over spiky jumps, reducing churn in choppy periods.";
  } else if (caps !== "Uncapped") {
    takeaway =
      sm === "residual_sharpe"
        ? "Combines beta-neutral momentum with 15% single-stock drift trim and sector caps to prevent over-concentration."
        : "Uses total-return Sharpe momentum with 15% single-stock drift trim and sector caps to compare cleanly against beta-adjusted ResidZ.";
  } else {
    takeaway = "Uncapped OR-Rescue exit retains winners while above 200DMA or within 25% of ATH, outperforming tight trailing stops.";
  }

  return {
    title: friendlyName(lbl),
    rawLabel: lbl,
    catMeta: CATEGORY_META[getCategory(r)] || CATEGORY_META.cadence_matrix,
    cadence,
    portfolio: `${n} Stocks · ${sizing}`,
    score,
    horizon,
    exitSummary,
    caps,
    regime,
    universe,
    takeaway,
  };
}
