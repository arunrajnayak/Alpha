import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import churnData from "../data/churn_cagr_results.json";
import fullHistoryData from "../data/full_history_2000_2026_results.json";
import { describeStrategy, friendlyName, to11yLabel, to26yLabel } from "../utils/strategyMeta";

const FULL_TOP750_BY_LABEL = Object.fromEntries(
  (fullHistoryData.results_topn || []).map((r) => [r.label, r])
);
const FULL_STATIC_BY_LABEL = Object.fromEntries(
  (fullHistoryData.results_1x || []).map((r) => [r.label, r])
);
const MODERN_BY_LABEL = Object.fromEntries(
  (churnData.results || []).map((r) => [r.label, r])
);

export function StrategyDetailContent({ strategy, activeSeries = [] }) {
  const info = describeStrategy(strategy);
  if (!info) return null;

  const is26y = strategy.years && strategy.years > 15;
  return (
    <div className="space-y-2.5 text-xs">
      <div>
        <div className="flex items-center justify-between gap-2 mb-1">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-text-muted">
            <span
              className="inline-block w-2 h-2 rounded-full"
              style={{ background: info.catMeta.color }}
              aria-hidden="true"
            />
            {info.catMeta.label} · {info.cadence}
          </span>
          {strategy.years && (
            <span className="text-[10px] font-mono text-text-muted">
              {strategy.years.toFixed(1)}y test
            </span>
          )}
        </div>
        <div className="font-semibold text-text-primary leading-snug">{info.title}</div>
        {info.title !== info.rawLabel && (
          <div className="text-[10px] font-mono text-text-muted">{info.rawLabel}</div>
        )}
      </div>

      {/* Plain-English takeaway */}
      <p className="text-[11px] text-slate-300 leading-relaxed bg-slate-900/80 border border-slate-700/60 rounded-md px-2.5 py-2">
        {info.takeaway}
      </p>

      {/* Active hovered series from Recharts (when applicable) */}
      {activeSeries.length > 0 && (
        <div className="space-y-1 border-t border-border-subtle/70 pt-2">
          {activeSeries.map((entry, idx) => {
            const isRatio = entry.name?.includes("Calmar");
            const val =
              typeof entry.value === "number"
                ? isRatio
                  ? entry.value.toFixed(2)
                  : `${entry.value.toFixed(1)}%`
                : entry.value;
            return (
              <div key={idx} className="flex items-center justify-between gap-3 font-mono text-[11px]">
                <span style={{ color: entry.color || "#e2e8f0" }}>{entry.name}</span>
                <span className="font-semibold text-text-primary">{val}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* Structured Rules Specs */}
      <dl className="space-y-1 border-t border-border-subtle/70 pt-2 text-[11px]">
        <div className="flex justify-between gap-3">
          <dt className="text-text-muted shrink-0">Ranking</dt>
          <dd className="text-text-primary text-right">{info.score}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-text-muted shrink-0">Portfolio</dt>
          <dd className="text-text-primary text-right">{info.portfolio} · {info.cadence}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-text-muted shrink-0">Exit Rules</dt>
          <dd className="text-text-primary text-right">{info.exitSummary}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-text-muted shrink-0">Caps / Shield</dt>
          <dd className="text-text-primary text-right">{info.caps} · {info.regime}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-text-muted shrink-0">Universe</dt>
          <dd className="text-text-primary text-right">{info.universe}</dd>
        </div>
      </dl>

      {/* Core Metrics Grid */}
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 border-t border-border-subtle/70 pt-2 font-mono text-[11px]">
        <span className="text-text-muted">Yearly Return</span>
        <span className="text-emerald-400 font-semibold text-right">{strategy.cagr.toFixed(1)}%</span>
        <span className="text-text-muted">Worst Drop</span>
        <span className="text-rose-400 text-right">{strategy.maxDrawdown.toFixed(1)}%</span>
        <span className="text-text-muted">Calmar / Sharpe</span>
        <span className="text-text-primary text-right">
          {strategy.calmar.toFixed(2)} / {strategy.sharpe.toFixed(2)}
        </span>
        <span className="text-text-muted">Yearly Churn</span>
        <span className="text-amber-300 text-right">{strategy.annualTurnoverPct.toFixed(0)}%</span>
        <span className="text-text-muted">Trades / Hold</span>
        <span className="text-text-primary text-right">
          {strategy.tradesPerYear.toFixed(0)}/yr · {strategy.avgHoldDays.toFixed(0)}d
        </span>
        <span className="text-text-muted">STCG Tax Share</span>
        <span className="text-text-primary text-right">{strategy.stcgSharePct.toFixed(0)}%</span>
        {is26y ? (
          <>
            <span className="text-text-muted">03–08 / 21–26</span>
            <span className="text-sky-300 text-right">
              {strategy.p_03_08 ? `${strategy.p_03_08.cagr.toFixed(1)}%` : "—"} /{" "}
              {strategy.p_21_26 ? `${strategy.p_21_26.cagr.toFixed(1)}%` : "—"}
            </span>
            {MODERN_BY_LABEL[to11yLabel(strategy.label)] && (
              <>
                <span className="text-text-muted">11y (2016–26)</span>
                <span className="text-emerald-300 text-right">
                  {MODERN_BY_LABEL[to11yLabel(strategy.label)].cagr.toFixed(1)}% (
                  {MODERN_BY_LABEL[to11yLabel(strategy.label)].maxDrawdown.toFixed(1)}%)
                </span>
              </>
            )}
          </>
        ) : (
          <>
            {strategy.is_16_20 && strategy.oos_21_26 && (
              <>
                <span className="text-text-muted">16–20 / 21–26</span>
                <span className="text-sky-300 text-right">
                  {strategy.is_16_20.cagr.toFixed(1)}% / {strategy.oos_21_26.cagr.toFixed(1)}%
                </span>
              </>
            )}
            {FULL_TOP750_BY_LABEL[to26yLabel(strategy.label)] && (
              <>
                <span className="text-text-muted">26y Top-750</span>
                <span className="text-pink-300 text-right">
                  {FULL_TOP750_BY_LABEL[to26yLabel(strategy.label)].cagr.toFixed(1)}% (
                  {FULL_TOP750_BY_LABEL[to26yLabel(strategy.label)].maxDrawdown.toFixed(1)}%)
                </span>
              </>
            )}
            {FULL_STATIC_BY_LABEL[to26yLabel(strategy.label)] && (
              <>
                <span className="text-text-muted">26y ₹1,500Cr</span>
                <span className="text-slate-300 text-right">
                  {FULL_STATIC_BY_LABEL[to26yLabel(strategy.label)].cagr.toFixed(1)}% (
                  {FULL_STATIC_BY_LABEL[to26yLabel(strategy.label)].maxDrawdown.toFixed(1)}%)
                </span>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Recharts Tooltip for Scatter Chart
 */
export function RichScatterTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const d = payload[0]?.payload;
  if (!d) return null;
  return (
    <div className="bg-[#0b1220]/96 border border-slate-600/80 rounded-xl px-3.5 py-3 shadow-2xl w-80 pointer-events-none">
      <StrategyDetailContent strategy={d} />
    </div>
  );
}

/**
 * Recharts Tooltip for Bar / Composed Charts (enriches with underlying strategy metadata if present)
 */
export function RichBarTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  const meta = row?.meta;
  if (meta) {
    return (
      <div className="bg-[#0b1220]/96 border border-slate-600/80 rounded-xl px-3.5 py-3 shadow-2xl w-80 pointer-events-none">
        <StrategyDetailContent strategy={meta} activeSeries={payload} />
      </div>
    );
  }
  return (
    <div className="bg-[#0b1220]/95 border border-slate-600/80 rounded-lg px-3 py-2 text-xs shadow-xl">
      <div className="text-text-muted font-medium mb-1">{label}</div>
      {payload.map((entry, idx) => (
        <div key={idx} className="flex items-center justify-between gap-4 font-mono text-[11px]">
          <span style={{ color: entry.color || "#e2e8f0" }}>{entry.name}</span>
          <span className="font-semibold text-text-primary">
            {typeof entry.value === "number" ? `${entry.value.toFixed(1)}%` : entry.value}
          </span>
        </div>
      ))}
    </div>
  );
}

/**
 * Accessible WCAG 1.4.13 Toggletip + Hover/Focus Strategy Info Button
 * Renders detail card in a body portal so overflow-auto tables never clip it.
 */
export function StrategyInfoTrigger({ strategy, align = "right", children }) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const triggerRef = useRef(null);
  const cardRef = useRef(null);
  const closeTimerRef = useRef(null);
  const tooltipId = useId();

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cardW = 340;
    const cardH = 390;
    const gap = 8;

    let left = align === "right" ? rect.left : rect.right - cardW;
    if (left + cardW > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - cardW - 12);
    }
    if (left < 12) left = 12;

    let top = rect.bottom + gap;
    if (top + cardH > window.innerHeight - 12) {
      top = Math.max(12, rect.top - cardH - gap);
    }
    setPos({ top, left });
  };

  const clearTimer = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const openTip = () => {
    if (!strategy) return;
    clearTimer();
    updatePosition();
    setOpen(true);
  };

  const scheduleClose = () => {
    if (pinned) return;
    clearTimer();
    closeTimerRef.current = setTimeout(() => {
      setOpen(false);
    }, 140);
  };

  useEffect(() => {
    if (!open || !strategy) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        setPinned(false);
        setOpen(false);
      }
    };
    const onClickOutside = (e) => {
      if (
        triggerRef.current &&
        !triggerRef.current.contains(e.target) &&
        cardRef.current &&
        !cardRef.current.contains(e.target)
      ) {
        setPinned(false);
        setOpen(false);
      }
    };
    const onReposition = () => updatePosition();
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onClickOutside);
    window.addEventListener("scroll", onReposition, true);
    window.addEventListener("resize", onReposition);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onClickOutside);
      window.removeEventListener("scroll", onReposition, true);
      window.removeEventListener("resize", onReposition);
    };
  }, [open, strategy]);

  if (!strategy) return children || null;

  const title = friendlyName(strategy.label);

  return (
    <>
      <span
        className="inline-flex items-center gap-1.5"
        onMouseEnter={openTip}
        onMouseLeave={scheduleClose}
      >
        {children}
        <button
          ref={triggerRef}
          type="button"
          aria-label={`Rule details for ${title}`}
          aria-expanded={open}
          aria-controls={open ? tooltipId : undefined}
          onFocus={openTip}
          onBlur={scheduleClose}
          onClick={(e) => {
            e.stopPropagation();
            if (open && pinned) {
              setPinned(false);
              setOpen(false);
            } else {
              updatePosition();
              setPinned(true);
              setOpen(true);
            }
          }}
          className={`inline-flex items-center justify-center w-4 h-4 rounded-full text-[10px] font-bold border transition-colors cursor-pointer shrink-0 ${
            open
              ? "bg-emerald-500/25 text-emerald-300 border-emerald-400"
              : "bg-slate-800/90 text-slate-300 border-slate-600/80 hover:text-emerald-300 hover:border-emerald-400"
          }`}
        >
          i
        </button>
      </span>
      {open &&
        createPortal(
          <div
            ref={cardRef}
            id={tooltipId}
            role="tooltip"
            onMouseEnter={clearTimer}
            onMouseLeave={scheduleClose}
            style={{ top: pos.top, left: pos.left, width: 340 }}
            className="fixed z-50 bg-[#0b1220]/98 border border-slate-600/90 rounded-xl px-4 py-3 shadow-2xl backdrop-blur"
          >
            <StrategyDetailContent strategy={strategy} />
          </div>,
          document.body
        )}
    </>
  );
}
