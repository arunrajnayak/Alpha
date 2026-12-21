import { useState } from "react";

function ParamSlider({ label, value, onChange, min, max, step = 1, suffix = "" }) {
  return (
    <div className="mb-3">
      <div className="flex justify-between mb-1">
        <span className="text-text-muted text-xs">{label}</span>
        <span className="text-text-primary text-xs font-mono">{value}{suffix}</span>
      </div>
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={e => onChange(parseFloat(e.target.value))}
        className="w-full"
      />
    </div>
  );
}

export default function Sidebar({
  params, updateParam, dataInfo,
  onRun, onFetchFromServer, running,
  fetchingFromServer, fetchProgress,
}) {

  return (
    <div className="w-[280px] min-w-[280px] border-r border-border-subtle p-4 overflow-y-auto max-h-screen">
      {/* Title */}
      <div className="text-lg font-bold mb-1 text-accent font-mono">
        ▲ MOMENTUM
      </div>
      <div className="text-[10px] text-text-muted mb-5 tracking-widest">BACKTEST ENGINE v1.0</div>

      {/* Data Section */}
      <div className="bg-card border border-border-subtle rounded-lg p-3 mb-4">
        <div className="text-[11px] text-text-muted uppercase tracking-wider mb-2">Data</div>

        {/* Fetch from server */}
        <button
          onClick={() => onFetchFromServer({ years: 26, universe: "all_nse" })}
          disabled={fetchingFromServer}
          className="w-full py-2 mb-2 rounded-md border text-xs font-semibold cursor-pointer disabled:cursor-not-allowed transition-all"
          style={{
            background: fetchingFromServer ? "#1e293b" : "rgba(59,130,246,0.12)",
            borderColor: "rgba(59,130,246,0.25)",
            color: fetchingFromServer ? "#64748b" : "#3b82f6",
          }}
        >
          {fetchingFromServer ? "Fetching..." : "Fetch / Refresh Data"}
        </button>

        {/* Fetch progress */}
        {fetchingFromServer && fetchProgress && (
          <div className="mb-2">
            <div className="flex justify-between text-[10px] text-text-muted mb-1">
              <span className="capitalize">{fetchProgress.phase?.replace(/_/g, " ")}</span>
              <span>{fetchProgress.current}/{fetchProgress.total}</span>
            </div>
            <div className="bg-border-subtle rounded-full h-1 overflow-hidden">
              <div
                className="h-full bg-blue rounded-full transition-all duration-300"
                style={{ width: `${fetchProgress.total ? (fetchProgress.current / fetchProgress.total) * 100 : 0}%` }}
              />
            </div>
            <div className="text-[10px] text-text-muted mt-1 truncate">
              {fetchProgress.symbol} — {fetchProgress.status}
            </div>
          </div>
        )}

        {dataInfo && (
          <div className="text-[11px] text-text-muted mt-1">
            <span className="text-accent font-semibold">{dataInfo.stocks} stocks</span> · {dataInfo.from} → {dataInfo.to}
          </div>
        )}

      </div>

      {/* Portfolio Params */}
      <div className="bg-card border border-border-subtle rounded-lg p-3 mb-4">
        <div className="text-[11px] text-text-muted uppercase tracking-wider mb-3">Portfolio</div>
        <ParamSlider label="Stocks" value={params.portfolioSize} onChange={v => updateParam("portfolioSize", v)} min={10} max={50} />
        <ParamSlider label="Exit Rank ×" value={params.exitRankMultiplier} onChange={v => updateParam("exitRankMultiplier", v)} min={1.5} max={3} step={0.5} suffix="×" />
        <ParamSlider label="Capital" value={params.initialCapital} onChange={v => updateParam("initialCapital", v)} min={500000} max={5000000} step={100000} />
      </div>

      {/* Ranking Signal */}
      <div className="bg-card border border-border-subtle rounded-lg p-3 mb-4">
        <div className="text-[11px] text-text-muted uppercase tracking-wider mb-3">Ranking Signal</div>
        <ParamSlider label="Sharpe Weight" value={params.sharpeWeight}
          onChange={v => { updateParam("sharpeWeight", v); updateParam("proximityWeight", +(1 - v).toFixed(1)); }}
          min={0} max={1} step={0.1} />
        <ParamSlider label="52W Proximity Wt" value={params.proximityWeight}
          onChange={v => { updateParam("proximityWeight", v); updateParam("sharpeWeight", +(1 - v).toFixed(1)); }}
          min={0} max={1} step={0.1} />
        <ParamSlider label="Skip Months" value={params.skipMonths} onChange={v => updateParam("skipMonths", v)} min={0} max={3} />
      </div>

      {/* Filters */}
      <div className="bg-card border border-border-subtle rounded-lg p-3 mb-4">
        <div className="text-[11px] text-text-muted uppercase tracking-wider mb-3">Filters</div>
        <ParamSlider label="ATH Recency" value={params.athRecencyMonths} onChange={v => updateParam("athRecencyMonths", v)} min={3} max={12} suffix=" mo" />
        <ParamSlider label="ATH Proximity" value={params.athProximityPct} onChange={v => updateParam("athProximityPct", v)} min={10} max={40} suffix="%" />
        <ParamSlider label="Volume" value={params.volumeThresholdCr} onChange={v => updateParam("volumeThresholdCr", v)} min={0.5} max={10} step={0.5} suffix=" Cr" />
        <div className="mb-3">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={params.cashCallEnabled}
              onChange={e => updateParam("cashCallEnabled", e.target.checked)}
              className="accent-accent w-3.5 h-3.5"
            />
            <span className="text-text-muted text-xs">Cash Call (exit when index &lt; MA)</span>
          </label>
        </div>
        {params.cashCallEnabled && (
          <ParamSlider label="Cash Call MA" value={params.cashCallMA} onChange={v => updateParam("cashCallMA", v)} min={20} max={200} step={10} />
        )}
      </div>

      {/* Costs */}
      <div className="bg-card border border-border-subtle rounded-lg p-3 mb-4">
        <div className="text-[11px] text-text-muted uppercase tracking-wider mb-3">Costs</div>
        <ParamSlider label="Txn Cost" value={params.txnCostPct} onChange={v => updateParam("txnCostPct", v)} min={0} max={1} step={0.05} suffix="%" />
      </div>

      {/* Run Button */}
      <button
        onClick={onRun} disabled={!dataInfo || running}
        className="w-full py-3 rounded-lg border-none font-bold text-sm cursor-pointer transition-all disabled:cursor-not-allowed"
        style={{
          background: dataInfo && !running ? "#10b981" : "#1e293b",
          color: dataInfo && !running ? "#000" : "#64748b",
        }}
      >
        {running ? "Running..." : "Run Backtest"}
      </button>
    </div>
  );
}
