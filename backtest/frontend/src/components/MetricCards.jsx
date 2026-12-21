function MetricCard({ label, value, suffix = "", color, sub }) {
  return (
    <div className="bg-card border border-border-subtle rounded-lg p-4">
      <div className="text-text-muted text-[11px] uppercase tracking-wider mb-1">{label}</div>
      <div className="text-2xl font-mono font-bold" style={{ color }}>
        {value}<span className="text-sm text-text-muted">{suffix}</span>
      </div>
      {sub && <div className="text-[10px] text-text-muted mt-1">{sub}</div>}
    </div>
  );
}

export default function MetricCards({ metrics }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3 mb-5">
      <MetricCard
        label="Total Return"
        value={metrics.totalReturn}
        suffix="%"
        color={parseFloat(metrics.totalReturn) > 0 ? "#22c55e" : "#ef4444"}
        sub={`${metrics.years}Y period`}
      />
      <MetricCard
        label="CAGR"
        value={metrics.cagr}
        suffix="%"
        color={parseFloat(metrics.cagr) > 0 ? "#22c55e" : "#ef4444"}
      />
      <MetricCard label="Max Drawdown" value={metrics.maxDrawdown} suffix="%" color="#ef4444" />
      <MetricCard label="Sharpe" value={metrics.sharpe} color="#3b82f6" />
      <MetricCard
        label="Trades"
        value={metrics.totalTrades}
        color="#e2e8f0"
        sub={`${metrics.buyCount} buys · ${metrics.sellCount} sells`}
      />
      <MetricCard label="Win Rate" value={metrics.winRate} suffix="%" color="#f59e0b" />
      <MetricCard
        label="Final Value"
        value={"₹" + parseInt(metrics.endValue).toLocaleString("en-IN")}
        color="#10b981"
        sub={`from ₹${parseInt(metrics.startValue).toLocaleString("en-IN")}`}
      />
      <MetricCard
        label="Cash Calls"
        value={Math.round(metrics.cashCallCount)}
        color="#f59e0b"
        sub="market exits"
      />
    </div>
  );
}
