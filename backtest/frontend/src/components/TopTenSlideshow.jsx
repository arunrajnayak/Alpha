import { useEffect, useMemo, useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ComposedChart,
  Line,
  Legend,
  Cell,
  ReferenceLine,
} from "recharts";
import churnData from "../data/churn_cagr_results.json";
import fullHistoryData from "../data/full_history_2000_2026_results.json";
import hygieneData from "../data/hygiene_clean_results.json";
import { TOP_10_PLAYBOOK } from "../data/topTenPlaybook";
import { describeStrategy, friendlyName, getCadence, to26yLabel } from "../utils/strategyMeta";
import { RichBarTooltip, StrategyInfoTrigger } from "./StrategyTooltip";

const LIVE_LABEL = "Current Live (W | R>70 | 200D | 25%DD)";

function formatDelta(val, unit = "pp", invertGood = false) {
  const sign = val > 0 ? "+" : "";
  const isGood = invertGood ? val < 0 : val > 0;
  const cls =
    Math.abs(val) < 0.05
      ? "text-slate-300 border-slate-500/30 bg-slate-500/10"
      : isGood
      ? "text-emerald-300 border-emerald-500/35 bg-emerald-500/10"
      : "text-rose-300 border-rose-500/35 bg-rose-500/10";
  return { text: `${sign}${val.toFixed(unit === "%" ? 0 : 1)}${unit}`, cls };
}

function getRebalanceRhythm(cadence) {
  if (cadence === "Weekly") return "52×/yr (every Mon)";
  if (cadence === "Biweekly") return "26×/yr (alt Mon)";
  return "12×/yr (1st Tue/mo)";
}

function getPainBadgeClass(level) {
  if (level === "Moderate") return "text-emerald-300 border-emerald-500/40 bg-emerald-500/15";
  if (level === "Moderate-High") return "text-sky-300 border-sky-500/40 bg-sky-500/15";
  if (level === "High") return "text-amber-300 border-amber-500/40 bg-amber-500/15";
  return "text-rose-300 border-rose-500/40 bg-rose-500/15";
}

function buildVariantProsCons(bundle, hero, tag, allBundles) {
  const r = bundle.r11;
  const h = hero.r11;
  const rt = bundle.rTop;
  const ht = hero.rTop;
  const pros = [];
  const cons = [];

  if (tag === "Hero") {
    const max11 = Math.max(...allBundles.map((b) => b.bundle.r11.cagr));
    const max26 = Math.max(...allBundles.map((b) => b.bundle.rTop?.cagr ?? 0));
    const minChurn = Math.min(...allBundles.map((b) => b.bundle.r11.annualTurnoverPct));
    const minDd11 = Math.min(...allBundles.map((b) => Math.abs(b.bundle.r11.maxDrawdown)));
    const maxCal11 = Math.max(...allBundles.map((b) => b.bundle.r11.calmar));
    if (bundle.isPareto) pros.push("Pareto optimal");
    if (r.cagr >= max11 - 0.05) pros.push("Top 11y CAGR");
    if (rt && rt.cagr >= max26 - 0.05) pros.push("Top 26y CAGR");
    if (r.calmar >= maxCal11 - 0.01) pros.push("Best 11y Calmar");
    if (Math.abs(r.maxDrawdown) <= minDd11 + 0.1) pros.push("Lowest 11y DD");
    if (r.annualTurnoverPct <= minChurn + 1) pros.push("Lowest churn");
    if (pros.length === 0) pros.push("Best overall blend");

    if (r.overrides?.regimeMode === "binary_ma") cons.push("Lags fast V-recoveries");
    else if (rt && Math.abs(rt.maxDrawdown) >= 62) cons.push(`${Math.abs(rt.maxDrawdown).toFixed(0)}% 26y GFC crash`);
    else if (rt && Math.abs(rt.maxDrawdown) >= 55) cons.push("Unhedged in bear crashes");
    if (r.stcgSharePct >= 90) cons.push(`${r.stcgSharePct.toFixed(0)}% STCG tax share`);
    else if (r.annualTurnoverPct >= 310) cons.push(`High churn (${r.annualTurnoverPct.toFixed(0)}%)`);
    if (cons.length === 0 && r.overrides?.minHoldWeeks >= 8) cons.push("Holds early losers longer");
    return { pros: pros.slice(0, 2), cons: cons.slice(0, 2) };
  }

  const d11 = r.cagr - h.cagr;
  const d26 = rt && ht ? rt.cagr - ht.cagr : 0;
  const dDd11 = Math.abs(r.maxDrawdown) - Math.abs(h.maxDrawdown); // negative = milder (good)
  const dDd26 = rt && ht ? Math.abs(rt.maxDrawdown) - Math.abs(ht.maxDrawdown) : 0;
  const dChurn = r.annualTurnoverPct - h.annualTurnoverPct; // negative = lower (good)
  const dStcg = r.stcgSharePct - h.stcgSharePct; // negative = lower (good)
  const dCal11 = r.calmar - h.calmar;

  // Quantitative Pros (strongest first)
  if (d11 >= 0.2) pros.push(`${d11.toFixed(1)}pp higher 11y CAGR`);
  if (d26 >= 0.3) pros.push(`${d26.toFixed(1)}pp higher 26y CAGR`);
  if (dDd26 <= -5.0) pros.push(`${Math.abs(dDd26).toFixed(0)}pp milder 26y DD`);
  else if (dDd11 <= -1.0) pros.push(`${Math.abs(dDd11).toFixed(1)}pp milder 11y DD`);
  if (dChurn <= -12) pros.push(`${Math.abs(dChurn).toFixed(0)}% less churn`);
  if (dStcg <= -3) pros.push(`${Math.abs(dStcg).toFixed(0)}% lower STCG`);
  if (dCal11 >= 0.03 && pros.length < 2) pros.push(`${dCal11.toFixed(2)} higher Calmar`);

  // Qualitative Pros
  if (bundle.cadence === "Monthly" && hero.cadence !== "Monthly" && pros.length < 2) pros.push("Only 12×/yr trading");
  if ((r.overrides?.scoreMethod === "zscore_sharpe" || r.overrides?.scoreMethod === "raw_sharpe") && hero.r11.overrides?.scoreMethod === "residual_sharpe" && pros.length < 2) {
    pros.push("No beta calc needed");
  }

  // Quantitative Cons (biggest catches first)
  if (d11 <= -0.3) cons.push(`${Math.abs(d11).toFixed(1)}pp lower 11y CAGR`);
  if (d26 <= -0.3) cons.push(`${Math.abs(d26).toFixed(1)}pp lower 26y CAGR`);
  if (dDd26 >= 3.0) cons.push(`${dDd26.toFixed(0)}pp deeper 26y DD`);
  else if (dDd11 >= 1.2) cons.push(`${dDd11.toFixed(1)}pp deeper 11y DD`);
  if (dChurn >= 12) cons.push(`${dChurn.toFixed(0)}% more churn`);
  if (dStcg >= 4 && cons.length < 2) cons.push(`${dStcg.toFixed(0)}% higher STCG`);

  // Qualitative Cons
  if (tag === "Baseline" && r.overrides?.trailingStopPct === 25) cons.unshift("25% stop whipsaws");
  else if (bundle.cadence === "Weekly" && hero.cadence !== "Weekly" && cons.length < 2) cons.push("52×/yr effort");
  else if (!r.overrides?.maxDriftWeightPct && h.overrides?.maxDriftWeightPct && cons.length < 2) cons.push("Uncapped sector risk");

  if (pros.length === 0) pros.push("Similar profile");
  if (cons.length === 0) cons.push("No major downside");

  return { pros: pros.slice(0, 2), cons: cons.slice(0, 2) };
}

function buildConfigChips(r11, cadence) {
  const ov = r11?.overrides || {};
  const n = ov.portfolioSize || 25;
  const ticket = (100 / n).toFixed(1);
  const sm = ov.scoreMethod;
  let scoreVal = "Raw Sharpe";
  let scoreSub = "12m/6m/3m total";
  if (sm === "residual_sharpe") {
    scoreVal = "Residual Z-Sharpe";
    scoreSub = "Alpha vs NIFTY beta";
  } else if (sm === "zscore_sharpe") {
    scoreVal = "Z-Score Sharpe";
    scoreSub = "Clipped ±3σ total";
  } else if (sm === "hybrid_z_resid") {
    const rw = Math.round((ov.residWeight ?? 0.5) * 100);
    scoreVal = `Hybrid ${100 - rw}Z + ${rw}RZ`;
    scoreSub = "Total + beta-neutral";
  }

  const exitRank = Math.round(n * (ov.exitRankMultiplier ?? 2.0));
  const exitSub = ov.exitFilterMode === "dma200_only" ? "Below 200DMA solo" : "OR-Rescue (200D/ATH)";
  const minHold = ov.minHoldWeeks ? `${ov.minHoldWeeks}w Min Hold` : "2w Default Floor";
  const capsVal = ov.maxDriftWeightPct ? `${ov.maxDriftWeightPct}% · ${ov.maxSectorSlots}/sector` : "Uncapped";
  const sizingVal = ov.sizingMode === "inv_vol" ? "Inverse-Vol (20d)" : `Equal Wt (~₹${ticket}L)`;
  const regimeVal =
    ov.regimeMode === "binary_ma"
      ? `NIFTY > ${ov.cashCallMA || 200}DMA`
      : "Always 100% Equity";
  const regimeSub =
    ov.regimeMode === "binary_ma" ? "Else 6% liquid ETF" : "No cash timing";

  return [
    { key: "RANKING", value: scoreVal, sub: scoreSub, tone: "text-sky-300" },
    { key: "CADENCE", value: cadence, sub: getRebalanceRhythm(cadence), tone: "text-emerald-300" },
    { key: "PORTFOLIO", value: `${n} Stocks`, sub: sizingVal, tone: "text-text-primary" },
    { key: "EXIT RULE", value: `Rank >${exitRank}`, sub: exitSub, tone: "text-amber-300" },
    { key: "HOLD & CAPS", value: minHold, sub: capsVal, tone: "text-purple-300" },
    {
      key: "BE / 5% / SHIELD",
      value: ov.regimeMode === "binary_ma" ? `NIFTY > ${ov.cashCallMA || 200}DMA` : "Keep Held (New Only)",
      sub: ov.regimeMode === "binary_ma" ? "6% ETF · Block new BE" : "BE60 + C2C + ±5% buys",
      tone: ov.regimeMode === "binary_ma" ? "text-pink-300" : "text-teal-300",
    },
  ];
}

export default function TopTenSlideshow({ onOpenResearch }) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [showGrid, setShowGrid] = useState(false);
  const [autoPlay, setAutoPlay] = useState(false);
  const [hygieneMode, setHygieneMode] = useState("clean"); // "clean" | "prehyg"
  const [variantMode, setVariantMode] = useState("returns11"); // "returns11" | "returns26" | "churnTax"
  const [eraUniverse, setEraUniverse] = useState("top750"); // "top750" | "static1500"

  const maps = useMemo(() => {
    const m11Base = Object.fromEntries((churnData.results || []).map((r) => [r.label, r]));
    const m11Clean = Object.fromEntries((hygieneData.modern_hyg_none || []).map((r) => [r.label, r]));
    const m11Reb = Object.fromEntries((hygieneData.modern_hyg_rebalance || []).map((r) => [r.label, r]));
    const m11Imm = Object.fromEntries((hygieneData.modern_hyg_immediate || []).map((r) => [r.label, r]));
    const mTopBase = Object.fromEntries((fullHistoryData.results_topn || []).map((r) => [r.label, r]));
    const mTopClean = Object.fromEntries((hygieneData.full_top750_hyg_none || []).map((r) => [r.label, r]));
    const mTopReb = Object.fromEntries((hygieneData.full_top750_hyg_rebalance || []).map((r) => [r.label, r]));
    const mStat = Object.fromEntries((fullHistoryData.results_1x || []).map((r) => [r.label, r]));
    const m26x2 = Object.fromEntries((fullHistoryData.results_2x || []).map((r) => [r.label, r]));
    const paretoSet = new Set((churnData.pareto || []).map((p) => p.label));
    const stress11List = (churnData.stress_2x || []).map((s) => ({
      ...s,
      cleanKey: s.label.replace("2xSlip: ", ""),
    }));

    const getBundle = (lbl) => {
      const base11 = m11Base[lbl] || null;
      const clean11 = m11Clean[lbl] || null;
      const r11 = hygieneMode === "clean" && clean11 ? clean11 : base11;
      const lbl26 = to26yLabel(lbl);
      const baseTop = mTopBase[lbl26] || null;
      const cleanTop = mTopClean[lbl] || null;
      const rTop = hygieneMode === "clean" && cleanTop ? cleanTop : baseTop;
      const rStat = mStat[lbl26] || null;
      const r26x2 = m26x2[lbl26] || null;
      const s11 =
        stress11List.find((s) => s.cleanKey === lbl || lbl.startsWith(s.cleanKey)) || null;
      return {
        label: lbl,
        r11,
        rTop,
        rStat,
        r26x2,
        s11,
        isClean11: hygieneMode === "clean" && Boolean(clean11),
        isClean26: hygieneMode === "clean" && Boolean(cleanTop),
        reb11: m11Reb[lbl] || null,
        imm11: m11Imm[lbl] || null,
        reb26: mTopReb[lbl] || null,
        isPareto: paretoSet.has(lbl),
        cadence: r11 ? getCadence(r11) : "Weekly",
      };
    };

    return { getBundle, live: getBundle(LIVE_LABEL) };
  }, [hygieneMode]);

  const totalSlides = TOP_10_PLAYBOOK.length;
  const slide = TOP_10_PLAYBOOK[activeIdx];
  const hero = maps.getBundle(slide.label);
  const heroMeta = useMemo(() => describeStrategy(hero.r11), [hero.r11]);
  const live = maps.live;

  // Keyboard navigation (Left / Right arrows)
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        setShowGrid(false);
        setActiveIdx((i) => (i + 1) % totalSlides);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setShowGrid(false);
        setActiveIdx((i) => (i - 1 + totalSlides) % totalSlides);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [totalSlides]);

  // Auto-play timer (respects reduced motion)
  useEffect(() => {
    if (!autoPlay || showGrid) return;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const timer = setInterval(() => {
      setActiveIdx((i) => (i + 1) % totalSlides);
    }, 6000);
    return () => clearInterval(timer);
  }, [autoPlay, showGrid, totalSlides]);

  const goPrev = () => {
    setShowGrid(false);
    setActiveIdx((i) => (i - 1 + totalSlides) % totalSlides);
  };
  const goNext = () => {
    setShowGrid(false);
    setActiveIdx((i) => (i + 1) % totalSlides);
  };

  // Slide Variant Rows
  const variantBundles = useMemo(() => {
    return slide.variants
      .map((v) => ({
        ...v,
        bundle: maps.getBundle(v.label),
      }))
      .filter((v) => v.bundle.r11);
  }, [slide, maps]);

  // Variant Comparison Chart Data
  const variantChartData = useMemo(() => {
    return variantBundles.map(({ short, tag, bundle }) => {
      const r11 = bundle.r11;
      const rTop = bundle.rTop;
      if (variantMode === "returns26") {
        return {
          name: short,
          isHero: tag === "Hero",
          "26y Top-750 %": rTop?.cagr ?? 0,
          "26y Worst Drop %": Math.abs(rTop?.maxDrawdown ?? 0),
          "03–08 GFC %": rTop?.p_03_08?.cagr ?? 0,
          meta: rTop || r11,
        };
      }
      if (variantMode === "churnTax") {
        return {
          name: short,
          isHero: tag === "Hero",
          "Yearly Churn %": r11.annualTurnoverPct,
          "STCG Share %": r11.stcgSharePct,
          "Avg Hold (Days)": r11.avgHoldDays,
          meta: r11,
        };
      }
      return {
        name: short,
        isHero: tag === "Hero",
        "11y Return %": r11.cagr,
        "11y Worst Drop %": Math.abs(r11.maxDrawdown),
        "Calmar Score": r11.calmar,
        meta: r11,
      };
    });
  }, [variantBundles, variantMode]);

  // 4-Era Durability Chart (Hero vs Peer vs Current Live)
  const eraChartData = useMemo(() => {
    const heroEra = eraUniverse === "top750" ? hero.rTop : hero.rStat;
    const peerBundle = maps.getBundle(slide.eraPeerLabel);
    const peerEra = eraUniverse === "top750" ? peerBundle.rTop : peerBundle.rStat;
    const liveEra = eraUniverse === "top750" ? live.rTop : live.rStat;
    const periods = [
      { id: "p_03_08", label: "2003–08 (GFC)" },
      { id: "p_09_15", label: "2009–15 (Chop)" },
      { id: "p_16_20", label: "2016–20 (COVID)" },
      { id: "p_21_26", label: "2021–26 (Recent)" },
    ];
    return periods.map((p) => ({
      era: p.label,
      [`#${slide.rank} ${slide.shortNav}`]: heroEra?.[p.id]?.cagr ?? 0,
      [slide.eraPeerName]: peerEra?.[p.id]?.cagr ?? 0,
      "Current Live": liveEra?.[p.id]?.cagr ?? 0,
    }));
  }, [slide, hero, live, maps, eraUniverse]);

  // Live Deltas vs Current Live
  const dCagr11 = formatDelta(hero.r11.cagr - live.r11.cagr, "pp", false);
  const dDd11 = formatDelta(Math.abs(hero.r11.maxDrawdown) - Math.abs(live.r11.maxDrawdown), "pp", true);
  const dChurn = formatDelta(hero.r11.annualTurnoverPct - live.r11.annualTurnoverPct, "%", true);

  const heroKey = `#${slide.rank} ${slide.shortNav}`;
  const portfolioSize = hero.r11.overrides?.portfolioSize || 25;
  const ticketLakhs = (100 / portfolioSize).toFixed(1);
  const configChips = useMemo(() => buildConfigChips(hero.r11, hero.cadence), [hero.r11, hero.cadence]);
  const profile = slide.profile;

  return (
    <section
      role="region"
      aria-roledescription="carousel"
      aria-label="Top 10 Real-Market Strategies Slideshow"
      className="space-y-4 pb-12"
    >
      {/* Screen-reader live slide announcement */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        Slide {activeIdx + 1} of {totalSlides}: {slide.headline}
      </div>

      {/* Top Slideshow Control Bar */}
      <div className="sticky top-[61px] z-20 bg-card/95 backdrop-blur border border-border-subtle rounded-xl overflow-hidden shadow-lg shadow-black/25">
        <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={goPrev}
              aria-label="Previous strategy slide"
              className="px-2.5 py-1.5 rounded-lg border border-border-subtle bg-app-bg hover:bg-card-elevated text-xs font-semibold text-text-primary cursor-pointer transition-colors"
            >
              ← Prev
            </button>
            <div className="text-xs font-mono font-semibold text-text-primary px-2">
              {showGrid ? "ALL 10" : `${activeIdx + 1} / ${totalSlides}`}
            </div>
            <button
              type="button"
              onClick={goNext}
              aria-label="Next strategy slide"
              className="px-2.5 py-1.5 rounded-lg border border-border-subtle bg-app-bg hover:bg-card-elevated text-xs font-semibold text-text-primary cursor-pointer transition-colors"
            >
              Next →
            </button>
            <span className="hidden xl:inline text-[10px] text-text-muted ml-1">
              Use ← / → keys
            </span>
          </div>

          {/* 1–10 Slide Jump Strip */}
          <nav aria-label="Jump to strategy slide" className="flex flex-wrap items-center gap-1">
            {TOP_10_PLAYBOOK.map((item, idx) => {
              const isCurrent = !showGrid && idx === activeIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setShowGrid(false);
                    setActiveIdx(idx);
                  }}
                  aria-current={isCurrent ? "true" : undefined}
                  title={`#${item.rank}: ${item.shortNav} — ${item.badge}`}
                  className={`h-7 min-w-[28px] px-2 rounded-md text-[11px] font-mono font-semibold cursor-pointer transition-all border ${
                    isCurrent
                      ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/50 scale-105"
                      : "bg-app-bg/70 text-text-muted border-border-subtle hover:text-text-primary hover:border-slate-600"
                  }`}
                >
                  {item.rank}
                </button>
              );
            })}
          </nav>

          {/* Actions: Hygiene Mode, Auto-Play, Grid Overview */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="flex items-center gap-0.5 bg-app-bg border border-border-subtle rounded-lg p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setHygieneMode("clean")}
                className={`px-2 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                  hygieneMode === "clean"
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "text-text-muted hover:text-text-primary"
                }`}
              >
                Strict Hygiene
              </button>
              <button
                type="button"
                onClick={() => setHygieneMode("prehyg")}
                className={`px-2 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                  hygieneMode === "prehyg"
                    ? "bg-amber-500/20 text-amber-300"
                    : "text-text-muted hover:text-text-primary"
                }`}
              >
                Pre-Hygiene
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowGrid(false);
                setAutoPlay((p) => !p);
              }}
              aria-pressed={autoPlay && !showGrid}
              className={`px-2.5 py-1.5 rounded-lg border font-medium cursor-pointer transition-colors ${
                autoPlay && !showGrid
                  ? "bg-amber-500/15 text-amber-300 border-amber-500/40"
                  : "bg-app-bg text-text-muted border-border-subtle hover:text-text-primary"
              }`}
            >
              {autoPlay && !showGrid ? "⏸ Pause" : "▶ Auto-Play"}
            </button>
            <button
              type="button"
              onClick={() => setShowGrid((g) => !g)}
              aria-pressed={showGrid}
              className={`px-2.5 py-1.5 rounded-lg border font-medium cursor-pointer transition-colors ${
                showGrid
                  ? "bg-sky-500/20 text-sky-300 border-sky-500/40"
                  : "bg-app-bg text-text-muted border-border-subtle hover:text-text-primary"
              }`}
            >
              {showGrid ? "Back to Slide" : "⊞ Overview Grid"}
            </button>
          </div>
        </div>

        {/* Auto-play subtle progress bar */}
        {autoPlay && !showGrid && (
          <div className="h-[2px] w-full bg-border-subtle/50 overflow-hidden">
            <div key={activeIdx} className="h-full bg-emerald-400 slide-progress-fill" />
          </div>
        )}
      </div>

      {showGrid ? (
        /* ── Grid Overview: All 10 Shortlisted Strategies ── */
        <div className="slide-reveal space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 px-1">
            <div>
              <h2 className="text-base font-bold text-text-primary">
                Top 10 Real-Market Playbook (All ≥25 Stocks · ₹1 Cr+ Ready)
              </h2>
              <p className="text-xs text-text-muted">
                Click any card to open its full slide with Weekly / Biweekly / Monthly &amp; rule variant comparisons.
              </p>
            </div>
            {onOpenResearch && (
              <button
                type="button"
                onClick={onOpenResearch}
                className="text-xs text-emerald-300 hover:text-emerald-200 underline underline-offset-4 cursor-pointer"
              >
                Explore all 32 strategies →
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3.5">
            {TOP_10_PLAYBOOK.map((item, idx) => {
              const b = maps.getBundle(item.label);
              const r11 = b.r11;
              const rTop = b.rTop;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveIdx(idx);
                    setShowGrid(false);
                  }}
                  className="text-left bg-card hover:bg-card-elevated border border-border-subtle hover:border-emerald-500/40 rounded-xl p-4 flex flex-col justify-between gap-3 cursor-pointer transition-all group"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="text-xs font-mono font-bold px-2 py-0.5 rounded border"
                        style={{
                          color: item.accentHex,
                          borderColor: `${item.accentHex}55`,
                          backgroundColor: `${item.accentHex}18`,
                        }}
                      >
                        #{item.rank}
                      </span>
                      {b.isPareto && (
                        <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                          Pareto
                        </span>
                      )}
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-text-primary group-hover:text-emerald-300 transition-colors leading-snug">
                        {item.shortNav}
                      </div>
                      <div className="text-[10px] text-text-muted mt-0.5">{item.badge}</div>
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-border-subtle/70 font-mono text-[11px]">
                    <div className="flex justify-between">
                      <span className="text-text-muted font-sans">11y Return</span>
                      <span className="font-bold text-emerald-400">{r11.cagr.toFixed(1)}%</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-text-muted font-sans">26y Top-750</span>
                      <span className="font-semibold text-pink-300">{rTop?.cagr.toFixed(1)}%</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-text-muted font-sans">11y / 26y DD</span>
                      <span className="text-rose-300">
                        {r11.maxDrawdown.toFixed(0)}% / {rTop?.maxDrawdown.toFixed(0)}%
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-text-muted font-sans">Churn / STCG</span>
                      <span className="text-amber-300">
                        {r11.annualTurnoverPct.toFixed(0)}% · {r11.stcgSharePct.toFixed(0)}%
                      </span>
                    </div>
                    {/* Mini CAGR bar vs 35% */}
                    <div className="h-1.5 rounded-full bg-app-bg overflow-hidden mt-1.5">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(100, (r11.cagr / 36) * 100)}%`,
                          background: item.accentHex,
                        }}
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        /* ── Active Slide View ── */
        <article
          key={slide.id}
          aria-roledescription="slide"
          aria-label={`Strategy ${slide.rank} of ${totalSlides}: ${slide.shortNav}`}
          className="slide-reveal space-y-4"
        >
          {/* 1. Hero Header Banner */}
          <div
            className="bg-card border border-border-subtle rounded-2xl p-5 relative overflow-hidden"
            style={{
              backgroundImage: `radial-gradient(640px circle at 100% 0%, ${slide.accentHex}16, transparent 58%)`,
            }}
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-2 max-w-3xl">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-md border"
                    style={{
                      color: slide.accentHex,
                      borderColor: `${slide.accentHex}66`,
                      backgroundColor: `${slide.accentHex}1a`,
                    }}
                  >
                    #{slide.rank} OF {totalSlides}
                  </span>
                  <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${slide.badgeClass}`}>
                    {slide.badge}
                  </span>
                  {hero.isPareto && (
                    <span className="text-[10px] font-mono font-semibold uppercase px-2 py-0.5 rounded border border-emerald-500/40 bg-emerald-500/15 text-emerald-300">
                      ★ Pareto Optimal
                    </span>
                  )}
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded border border-border-subtle bg-app-bg/80 text-text-muted">
                    {portfolioSize} Stocks · {hero.cadence}
                  </span>
                </div>

                <div className="leading-tight">
                  <h2 className="inline text-xl sm:text-2xl font-bold tracking-tight text-text-primary mr-2">
                    {slide.headline}
                  </h2>
                  <span className="inline-flex align-middle">
                    <StrategyInfoTrigger strategy={hero.r11} align="left" />
                  </span>
                </div>

                <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-app-bg/75 border border-border-subtle/80 text-[10px] font-mono text-text-muted">
                  <span className="uppercase tracking-wider text-slate-400">ID</span>
                  <span className="text-slate-200">{slide.label}</span>
                </div>
              </div>

              {/* Delta Chips vs Current Live */}
              <div className="flex flex-col items-start sm:items-end gap-1.5 shrink-0">
                <div className="text-[10px] uppercase tracking-wider font-semibold text-text-muted">
                  vs. Your Current Live (25% Stop)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <span className={`text-xs font-mono font-semibold px-2.5 py-1 rounded-lg border ${dCagr11.cls}`}>
                    11y CAGR {dCagr11.text}
                  </span>
                  <span className={`text-xs font-mono font-semibold px-2.5 py-1 rounded-lg border ${dDd11.cls}`}>
                    MaxDD {dDd11.text}
                  </span>
                  <span className={`text-xs font-mono font-semibold px-2.5 py-1 rounded-lg border ${dChurn.cls}`}>
                    Churn {dChurn.text}
                  </span>
                </div>
                <div className="text-[11px] font-mono text-text-muted">
                  26y Top-750: <span className="text-pink-300 font-semibold">{hero.rTop?.cagr.toFixed(1)}%</span> vs Live{" "}
                  <span>{live.rTop?.cagr.toFixed(1)}%</span> (
                  <span className={hero.rTop.cagr >= live.rTop.cagr ? "text-emerald-400" : "text-rose-400"}>
                    {hero.rTop.cagr >= live.rTop.cagr ? "+" : ""}
                    {(hero.rTop.cagr - live.rTop.cagr).toFixed(1)} pp
                  </span>
                  )
                </div>
              </div>
            </div>

            {/* Structured Config Blueprint + Best For Investor Fit */}
            <div className="mt-4 pt-4 border-t border-border-subtle/70 grid grid-cols-1 lg:grid-cols-12 gap-3.5">
              {/* Left: Configuration Blueprint (6 visual spec pills) */}
              <div className="lg:col-span-7 bg-app-bg/55 border border-border-subtle/80 rounded-xl p-3">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
                    Configuration Blueprint
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {friendlyName(slide.label)}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {configChips.map((chip) => (
                    <div
                      key={chip.key}
                      className="rounded-lg bg-card/90 border border-border-subtle/70 px-2.5 py-2"
                    >
                      <div className="text-[9px] font-semibold uppercase tracking-wider text-text-muted">
                        {chip.key}
                      </div>
                      <div className={`text-xs font-semibold leading-snug mt-0.5 ${chip.tone}`}>
                        {chip.value}
                      </div>
                      <div className="text-[10px] text-slate-400 leading-tight mt-0.5">
                        {chip.sub}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Right: Best For Investor Profile Card */}
              {profile && (
                <div
                  className="lg:col-span-5 rounded-xl border border-border-subtle/80 p-3 flex flex-col justify-between gap-2.5"
                  style={{
                    backgroundColor: `${slide.accentHex}0d`,
                    borderColor: `${slide.accentHex}38`,
                  }}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
                        Best For
                      </span>
                      <span
                        className="text-[10px] font-semibold px-2 py-0.5 rounded-full border"
                        style={{
                          color: slide.accentHex,
                          borderColor: `${slide.accentHex}55`,
                          backgroundColor: `${slide.accentHex}18`,
                        }}
                      >
                        {profile.archetype}
                      </span>
                    </div>
                    <p className="text-xs text-slate-200 leading-relaxed">
                      {slide.bestFor}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                    <div className="rounded-md bg-app-bg/70 border border-border-subtle/60 px-2 py-1.5">
                      <div className="uppercase tracking-wider text-text-muted text-[9px]">Time Needed</div>
                      <div className="font-semibold text-text-primary mt-0.5">{profile.timeNeeded}</div>
                    </div>
                    <div className="rounded-md bg-app-bg/70 border border-border-subtle/60 px-2 py-1.5">
                      <div className="uppercase tracking-wider text-text-muted text-[9px]">Capital Fit</div>
                      <div className="font-semibold text-text-primary mt-0.5">{profile.capitalRange}</div>
                    </div>
                    <div className="rounded-md bg-app-bg/70 border border-border-subtle/60 px-2 py-1.5">
                      <div className="uppercase tracking-wider text-text-muted text-[9px]">Drawdown Comfort</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1">
                        <span className={`px-1.5 py-0.2 rounded border text-[9px] font-semibold ${getPainBadgeClass(profile.painLevel)}`}>
                          {profile.painLevel}
                        </span>
                        <span className="font-mono text-[9px] text-slate-400">{profile.painNote}</span>
                      </div>
                    </div>
                    <div className="rounded-md bg-app-bg/70 border border-border-subtle/60 px-2 py-1.5">
                      <div className="uppercase tracking-wider text-text-muted text-[9px]">Suggested Role</div>
                      <div className="font-semibold text-text-primary mt-0.5">{profile.role}</div>
                    </div>
                  </div>

                  <div className="text-[10.5px] leading-snug text-amber-200/90 bg-amber-500/10 border border-amber-500/25 rounded-md px-2.5 py-1.5">
                    <span className="font-semibold text-amber-300">Skip if:</span> {profile.skipIf}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 2. 6-Card KPI Strip */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            {[
              {
                label: "11y Post-Tax CAGR",
                value: `${hero.r11.cagr.toFixed(1)}%`,
                sub: `Sharpe ${hero.r11.sharpe.toFixed(2)}`,
                cls: "text-emerald-400",
              },
              {
                label: "11y Worst Drop",
                value: `${hero.r11.maxDrawdown.toFixed(1)}%`,
                sub: `Calmar ${hero.r11.calmar.toFixed(2)}`,
                cls: "text-rose-400",
              },
              {
                label: hygieneMode === "clean" && !hero.isClean26 ? "26y Top-750 (Pre-Hyg*)" : "26y Top-750 CAGR",
                value: `${hero.rTop?.cagr.toFixed(1)}%`,
                sub: `Static ₹1.5kCr: ${hero.rStat?.cagr.toFixed(1)}%`,
                cls: "text-pink-300",
              },
              {
                label: "26y Worst Drop",
                value: `${hero.rTop?.maxDrawdown.toFixed(1)}%`,
                sub: `26y Calmar ${hero.rTop?.calmar.toFixed(2)}`,
                cls: "text-rose-300",
              },
              {
                label: "Yearly Churn",
                value: `${hero.r11.annualTurnoverPct.toFixed(0)}%`,
                sub: `${hero.r11.tradesPerYear.toFixed(0)} trades/yr`,
                cls: "text-amber-300",
              },
              {
                label: "Hold & Tax Drag",
                value: `${hero.r11.avgHoldDays.toFixed(0)}d`,
                sub: hero.s11
                  ? `${hero.r11.stcgSharePct.toFixed(0)}% STCG · 2×: ${hero.s11.deltaCagrVs1x.toFixed(2)}pp`
                  : `${hero.r11.stcgSharePct.toFixed(0)}% STCG · 26y 2×: ${(hero.r26x2.cagr - hero.rStat.cagr).toFixed(2)}pp`,
                cls: "text-sky-300",
              },
            ].map((k) => (
              <div key={k.label} className="bg-card border border-border-subtle rounded-xl px-3.5 py-3">
                <div className="text-[10px] uppercase tracking-wider text-text-muted font-medium">{k.label}</div>
                <div className={`text-xl font-bold font-mono mt-0.5 ${k.cls}`}>{k.value}</div>
                <div className="text-[10px] font-mono text-text-muted mt-0.5 truncate" title={k.sub}>
                  {k.sub}
                </div>
              </div>
            ))}
          </div>

          {/* 2b. Live BE / 5%-Band Exit Timing Comparison */}
          {hero.reb11 && hero.imm11 && (
            <div className="bg-app-bg/65 border border-border-subtle rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-[11px]">
              <div className="font-semibold text-text-muted uppercase tracking-wider text-[10px]">
                BE / ±5% Circuit Exit Timing (Strict Hygiene):
              </div>
              <div className="flex flex-wrap items-center gap-3 font-mono">
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-semibold">
                  ✓ Keep Held: {hero.r11.cagr.toFixed(1)}% · {hero.r11.annualTurnoverPct.toFixed(0)}% turn
                  {hero.isClean26 && hero.rTop && ` · 26y ${hero.rTop.cagr.toFixed(1)}%`}
                </span>
                <span className="text-sky-300">
                  Exit Next Reb: {hero.reb11.cagr.toFixed(1)}% · {hero.reb11.annualTurnoverPct.toFixed(0)}% turn
                  {hero.reb26 && ` · 26y ${hero.reb26.cagr.toFixed(1)}%`}
                </span>
                <span className="text-amber-300">
                  Exit Immediate: {hero.imm11.cagr.toFixed(1)}% · {hero.imm11.annualTurnoverPct.toFixed(0)}% turn
                </span>
              </div>
            </div>
          )}

          {/* 3. Cadence Strip (W / BW / M Head-to-Head) */}
          {slide.cadenceStrip && slide.cadenceStrip.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {slide.cadenceStrip.map((c) => {
                const cb = maps.getBundle(c.label);
                if (!cb.r11) return null;
                const isSelected = c.label === slide.label;
                return (
                  <div
                    key={c.cadence}
                    className={`rounded-xl px-4 py-3 border flex items-center justify-between gap-3 ${
                      isSelected
                        ? "bg-card-elevated border-emerald-500/50"
                        : "bg-card/70 border-border-subtle"
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-text-primary">{c.cadence}</span>
                        {isSelected && (
                          <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                            Featured
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] font-mono text-text-muted mt-0.5 truncate max-w-[180px]" title={c.label}>
                        {cb.r11.tradesPerYear.toFixed(0)} tr/yr · {cb.r11.avgHoldDays.toFixed(0)}d hold
                      </div>
                    </div>
                    <div className="text-right font-mono text-[11px] shrink-0">
                      <div>
                        <span className="text-emerald-400 font-bold">{cb.r11.cagr.toFixed(1)}%</span>
                        <span className="text-text-muted"> 11y</span>
                        <span className="text-rose-300 ml-1.5">{cb.r11.maxDrawdown.toFixed(1)}%</span>
                      </div>
                      <div className="text-[10px] text-text-muted">
                        26y <span className="text-pink-300">{cb.rTop?.cagr.toFixed(1)}%</span> · Churn{" "}
                        <span className="text-amber-300">{cb.r11.annualTurnoverPct.toFixed(0)}%</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 4. Rich 2-Column Charts: Variant Comparison + 4-Era Durability */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            {/* Left: Variant Comparison */}
            <div className="xl:col-span-7 bg-card border border-border-subtle rounded-xl p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-sm font-semibold text-text-primary">
                    Head-to-Head Variants: Weekly / Biweekly / Monthly &amp; Rules
                  </h3>
                  <p className="text-[11px] text-text-muted">
                    Highlighted bar (★) is this slide&apos;s pick vs. its closest cadence, exit, cap &amp; scoring variants.
                  </p>
                </div>
                <div className="flex items-center gap-1 bg-app-bg border border-border-subtle rounded-lg p-1 text-[11px]">
                  {[
                    ["returns11", "11y Return/DD"],
                    ["returns26", "26y & GFC"],
                    ["churnTax", "Churn & STCG"],
                  ].map(([id, lbl]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setVariantMode(id)}
                      className={`px-2 py-1 rounded font-medium cursor-pointer transition-colors ${
                        variantMode === id ? "bg-emerald-500/20 text-emerald-300" : "text-text-muted hover:text-text-primary"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="h-[300px]">
                <ResponsiveContainer width="100%" height="100%">
                  {variantMode === "returns11" ? (
                    <ComposedChart key={`${slide.id}-r11`} data={variantChartData} margin={{ top: 8, right: 16, left: 6, bottom: 18 }}>
                      <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                      <XAxis dataKey="name" height={58} tick={{ fill: "#94a3b8", fontSize: 10 }} interval={0} angle={-16} textAnchor="end" />
                      <YAxis yAxisId="left" domain={[0, 50]} tick={{ fill: "#94a3b8", fontSize: 10 }} tickFormatter={(v) => `${v}%`} />
                      <YAxis yAxisId="right" orientation="right" domain={[0.4, 1.1]} tick={{ fill: "#38bdf8", fontSize: 10 }} tickFormatter={(v) => v.toFixed(2)} />
                      <Tooltip content={<RichBarTooltip />} />
                      <Legend verticalAlign="top" height={28} wrapperStyle={{ fontSize: 11 }} />
                      <Bar yAxisId="left" dataKey="11y Return %" fill={slide.accentHex} radius={[3, 3, 0, 0]}>
                        {variantChartData.map((entry, idx) => (
                          <Cell
                            key={idx}
                            fill={entry.isHero ? slide.accentHex : "#10b98166"}
                            stroke={entry.isHero ? "#e2e8f0" : "none"}
                            strokeWidth={entry.isHero ? 1.5 : 0}
                          />
                        ))}
                      </Bar>
                      <Bar yAxisId="left" dataKey="11y Worst Drop %" fill="#ef444499" radius={[3, 3, 0, 0]} />
                      <Line yAxisId="right" type="monotone" dataKey="Calmar Score" stroke="#38bdf8" strokeWidth={2.2} dot={{ r: 3.5 }} />
                    </ComposedChart>
                  ) : variantMode === "returns26" ? (
                    <ComposedChart key={`${slide.id}-r26`} data={variantChartData} margin={{ top: 8, right: 16, left: 6, bottom: 18 }}>
                      <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                      <XAxis dataKey="name" height={58} tick={{ fill: "#94a3b8", fontSize: 10 }} interval={0} angle={-16} textAnchor="end" />
                      <YAxis yAxisId="left" domain={[0, 75]} tick={{ fill: "#94a3b8", fontSize: 10 }} tickFormatter={(v) => `${v}%`} />
                      <YAxis yAxisId="right" orientation="right" domain={[15, 45]} tick={{ fill: "#38bdf8", fontSize: 10 }} tickFormatter={(v) => `${v}%`} />
                      <Tooltip content={<RichBarTooltip />} />
                      <Legend verticalAlign="top" height={28} wrapperStyle={{ fontSize: 11 }} />
                      <Bar yAxisId="left" dataKey="26y Top-750 %" fill={slide.accentHex} radius={[3, 3, 0, 0]}>
                        {variantChartData.map((entry, idx) => (
                          <Cell
                            key={idx}
                            fill={entry.isHero ? slide.accentHex : "#f472b666"}
                            stroke={entry.isHero ? "#e2e8f0" : "none"}
                            strokeWidth={entry.isHero ? 1.5 : 0}
                          />
                        ))}
                      </Bar>
                      <Bar yAxisId="left" dataKey="26y Worst Drop %" fill="#ef444499" radius={[3, 3, 0, 0]} />
                      <Line yAxisId="right" type="monotone" dataKey="03–08 GFC %" stroke="#38bdf8" strokeWidth={2.2} dot={{ r: 3.5 }} />
                    </ComposedChart>
                  ) : (
                    <ComposedChart key={`${slide.id}-ct`} data={variantChartData} margin={{ top: 8, right: 16, left: 6, bottom: 18 }}>
                      <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                      <XAxis dataKey="name" height={58} tick={{ fill: "#94a3b8", fontSize: 10 }} interval={0} angle={-16} textAnchor="end" />
                      <YAxis yAxisId="left" domain={[0, 520]} tick={{ fill: "#94a3b8", fontSize: 10 }} tickFormatter={(v) => `${v}%`} />
                      <YAxis yAxisId="right" orientation="right" domain={[40, 170]} tick={{ fill: "#38bdf8", fontSize: 10 }} tickFormatter={(v) => `${v}d`} />
                      <Tooltip content={<RichBarTooltip />} />
                      <Legend verticalAlign="top" height={28} wrapperStyle={{ fontSize: 11 }} />
                      <Bar yAxisId="left" dataKey="Yearly Churn %" fill="#f59e0b" radius={[3, 3, 0, 0]}>
                        {variantChartData.map((entry, idx) => (
                          <Cell
                            key={idx}
                            fill={entry.isHero ? "#f59e0b" : "#f59e0b66"}
                            stroke={entry.isHero ? "#e2e8f0" : "none"}
                            strokeWidth={entry.isHero ? 1.5 : 0}
                          />
                        ))}
                      </Bar>
                      <Bar yAxisId="left" dataKey="STCG Share %" fill="#a855f788" radius={[3, 3, 0, 0]} />
                      <Line yAxisId="right" type="monotone" dataKey="Avg Hold (Days)" stroke="#38bdf8" strokeWidth={2.2} dot={{ r: 3.5 }} />
                    </ComposedChart>
                  )}
                </ResponsiveContainer>
              </div>
            </div>

            {/* Right: 4 Market Eras Durability */}
            <div className="xl:col-span-5 bg-card border border-border-subtle rounded-xl p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-sm font-semibold text-text-primary">
                    4 Market Eras (2003–2026 CAGR)
                  </h3>
                  <p className="text-[11px] text-text-muted">
                    vs. {slide.eraPeerName} &amp; Current Live baseline.
                  </p>
                </div>
                <div className="flex items-center gap-1 bg-app-bg border border-border-subtle rounded-lg p-1 text-[11px]">
                  {[
                    ["top750", "Top-750"],
                    ["static1500", "₹1,500Cr"],
                  ].map(([id, lbl]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setEraUniverse(id)}
                      className={`px-2 py-1 rounded font-medium cursor-pointer transition-colors ${
                        eraUniverse === id ? "bg-sky-500/20 text-sky-300" : "text-text-muted hover:text-text-primary"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="h-[300px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart key={`${slide.id}-era-${eraUniverse}`} data={eraChartData} margin={{ top: 8, right: 12, left: 0, bottom: 12 }}>
                    <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                    <XAxis dataKey="era" tick={{ fill: "#94a3b8", fontSize: 10 }} />
                    <YAxis tick={{ fill: "#94a3b8", fontSize: 10 }} tickFormatter={(v) => `${v}%`} />
                    <ReferenceLine y={0} stroke="#475569" />
                    <Tooltip content={<RichBarTooltip />} />
                    <Legend verticalAlign="top" height={28} wrapperStyle={{ fontSize: 10.5 }} />
                    <Bar dataKey={heroKey} fill={slide.accentHex} radius={[3, 3, 0, 0]} />
                    <Bar dataKey={slide.eraPeerName} fill="#38bdf8" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="Current Live" fill="#ef4444aa" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* 5. Variant Matrix Table with Pros / Cons vs Hero */}
          <div className="bg-card border border-border-subtle rounded-xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <h3 className="text-sm font-semibold text-text-primary">
                Complete Variant Matrix — Slide #{slide.rank} ({variantBundles.length} Configs)
              </h3>
              <span className="text-[11px] text-text-muted">
                Pros/Cons computed live vs. <span className="text-emerald-300 font-semibold">★ Hero</span> · Click (i) for full rules
              </span>
            </div>
            <div className="overflow-x-auto rounded-lg border border-border-subtle">
              <table className="w-full min-w-[1120px] text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-[#0b111c] text-text-muted text-[10px] uppercase tracking-wider border-b border-border-subtle">
                    <th className="px-2.5 py-2 font-semibold">Variant</th>
                    <th className="px-1.5 py-2 font-semibold">Type</th>
                    <th className="px-2 py-2 text-right font-semibold">11y</th>
                    <th className="px-2 py-2 text-right font-semibold">11y DD</th>
                    <th className="px-2 py-2 text-right font-semibold">Cal</th>
                    <th className="px-2 py-2 text-right font-semibold">26y</th>
                    <th className="px-2 py-2 text-right font-semibold">26y DD</th>
                    <th className="px-2 py-2 text-right font-semibold">GFC</th>
                    <th className="px-2 py-2 text-right font-semibold">Churn</th>
                    <th className="px-2 py-2 text-right font-semibold">Tr/Hold</th>
                    <th className="px-2 py-2 text-right font-semibold">STCG</th>
                    <th className="px-2 py-2 text-right font-semibold">2× Slip</th>
                    <th className="px-2.5 py-2 font-semibold min-w-[270px]">Pros / Cons vs. ★ Hero</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle/50 font-mono">
                  {variantBundles.map(({ short, tag, bundle }) => {
                    const isHero = tag === "Hero";
                    const slipLabel = bundle.s11
                      ? `${bundle.s11.cagr.toFixed(1)}% (${bundle.s11.deltaCagrVs1x.toFixed(1)})`
                      : bundle.r26x2 && bundle.rStat
                      ? `26y ${(bundle.r26x2.cagr - bundle.rStat.cagr).toFixed(1)}`
                      : "—";
                    const { pros, cons } = buildVariantProsCons(bundle, hero, tag, variantBundles);
                    return (
                      <tr
                        key={`${slide.id}-${bundle.label}`}
                        className={isHero ? "bg-emerald-500/10" : "hover:bg-card-elevated/60"}
                      >
                        <th scope="row" className="px-2.5 py-2 font-sans font-medium text-text-primary whitespace-nowrap">
                          <StrategyInfoTrigger strategy={bundle.r11} align="right">
                            <span className={isHero ? "font-bold text-emerald-300" : ""}>{short}</span>
                          </StrategyInfoTrigger>
                          <div className="text-[10px] font-mono text-text-muted">{bundle.label}</div>
                        </th>
                        <td className="px-1.5 py-2 font-sans">
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                              isHero
                                ? "text-emerald-300 border-emerald-500/40 bg-emerald-500/15"
                                : tag === "Baseline"
                                ? "text-rose-300 border-rose-500/30 bg-rose-500/10"
                                : "text-slate-300 border-border-subtle bg-app-bg/70"
                            }`}
                          >
                            {tag}
                          </span>
                        </td>
                        <td className="px-2 py-2 text-right font-semibold text-emerald-400">
                          {bundle.r11.cagr.toFixed(1)}%
                        </td>
                        <td className="px-2 py-2 text-right text-rose-400">
                          {bundle.r11.maxDrawdown.toFixed(1)}%
                        </td>
                        <td className="px-2 py-2 text-right">{bundle.r11.calmar.toFixed(2)}</td>
                        <td className="px-2 py-2 text-right font-semibold text-pink-300">
                          {bundle.rTop?.cagr.toFixed(1)}%
                        </td>
                        <td className="px-2 py-2 text-right text-rose-300">
                          {bundle.rTop?.maxDrawdown.toFixed(1)}%
                        </td>
                        <td className="px-2 py-2 text-right text-sky-300">
                          {bundle.rTop?.p_03_08?.cagr.toFixed(1)}%
                        </td>
                        <td className="px-2 py-2 text-right text-amber-300">
                          {bundle.r11.annualTurnoverPct.toFixed(0)}%
                        </td>
                        <td className="px-2 py-2 text-right text-[10.5px] whitespace-nowrap">
                          {bundle.r11.tradesPerYear.toFixed(0)} <span className="text-text-muted">/ {bundle.r11.avgHoldDays.toFixed(0)}d</span>
                        </td>
                        <td className="px-2 py-2 text-right">{bundle.r11.stcgSharePct.toFixed(0)}%</td>
                        <td className="px-2 py-2 text-right text-[10.5px] text-slate-300 whitespace-nowrap">{slipLabel}</td>
                        <td className="px-2.5 py-2 font-sans">
                          <div className="flex flex-wrap gap-1">
                            {pros.map((p, i) => (
                              <span
                                key={`p-${i}`}
                                className="inline-flex items-center gap-0.5 text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-500/12 text-emerald-300 border border-emerald-500/30 whitespace-nowrap"
                              >
                                <span aria-hidden="true">+</span> {p}
                              </span>
                            ))}
                            {cons.map((c, i) => (
                              <span
                                key={`c-${i}`}
                                className="inline-flex items-center gap-0.5 text-[10px] font-medium px-1.5 py-0.5 rounded bg-rose-500/12 text-rose-300 border border-rose-500/30 whitespace-nowrap"
                              >
                                <span aria-hidden="true">−</span> {c}
                              </span>
                            ))}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* 6. Real-Market Execution Playbook (3 Cards) */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
            {/* Exact Screener Rules */}
            <div className="bg-card border border-border-subtle rounded-xl p-4 space-y-2.5">
              <div className="text-xs font-bold uppercase tracking-wider text-sky-300">
                1. Exact Screener &amp; Exit Rules
              </div>
              {heroMeta && (
                <dl className="space-y-1.5 text-[11px]">
                  <div className="flex justify-between gap-2 border-b border-border-subtle/50 pb-1">
                    <dt className="text-text-muted">Ranking Score</dt>
                    <dd className="text-text-primary font-medium text-right">{heroMeta.score}</dd>
                  </div>
                  <div className="flex justify-between gap-2 border-b border-border-subtle/50 pb-1">
                    <dt className="text-text-muted">Lookback Window</dt>
                    <dd className="text-text-primary font-medium text-right">{heroMeta.horizon}</dd>
                  </div>
                  <div className="flex justify-between gap-2 border-b border-border-subtle/50 pb-1">
                    <dt className="text-text-muted">Exit Trigger</dt>
                    <dd className="text-text-primary font-medium text-right">{heroMeta.exitSummary}</dd>
                  </div>
                  <div className="flex justify-between gap-2 border-b border-border-subtle/50 pb-1">
                    <dt className="text-text-muted">Caps &amp; Weighting</dt>
                    <dd className="text-text-primary font-medium text-right">
                      {heroMeta.sizing} · {heroMeta.caps}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2 border-b border-border-subtle/50 pb-1">
                    <dt className="text-text-muted">Crash Regime</dt>
                    <dd className="text-text-primary font-medium text-right">{heroMeta.regime}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-text-muted">Rebalance Rhythm</dt>
                    <dd className="text-emerald-300 font-mono font-semibold text-right">
                      {getRebalanceRhythm(hero.cadence)}
                    </dd>
                  </div>
                </dl>
              )}
            </div>

            {/* Real-Market ₹1 Cr+ Execution Steps */}
            <div className="bg-card border border-border-subtle rounded-xl p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                  2. Real-Market Execution (₹1 Cr+)
                </div>
                <span className="text-[10px] font-mono text-text-muted">
                  ~₹{ticketLakhs} L / stock
                </span>
              </div>
              <ol className="space-y-1.5 list-decimal list-inside text-[11px] text-slate-300 leading-relaxed">
                {slide.execution.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </div>

            {/* Pros & Honest Watch-Outs */}
            <div className="bg-card border border-border-subtle rounded-xl p-4 space-y-3">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-emerald-300 mb-1.5">
                  3. Why Pick It
                </div>
                <ul className="space-y-1 text-[11px] text-slate-300 leading-relaxed">
                  {slide.whyPick.map((p, i) => (
                    <li key={i} className="flex gap-1.5">
                      <span className="text-emerald-400 shrink-0">✓</span>
                      <span>{p}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="pt-2 border-t border-border-subtle/70">
                <div className="text-xs font-bold uppercase tracking-wider text-amber-300 mb-1.5">
                  Watch Out For
                </div>
                <ul className="space-y-1 text-[11px] text-slate-300 leading-relaxed">
                  {slide.watchOut.map((w, i) => (
                    <li key={i} className="flex gap-1.5">
                      <span className="text-amber-400 shrink-0">!</span>
                      <span>{w}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </article>
      )}
    </section>
  );
}
