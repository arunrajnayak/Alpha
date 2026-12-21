export default function Holdings({ holdings }) {
  return (
    <div className="bg-card border border-border-subtle rounded-lg p-4">
      <div className="text-[11px] text-text-muted mb-3">
        {holdings.length} positions at end of backtest period
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
        {holdings.map((h, i) => (
          <div key={i} className="bg-app-bg border border-border-subtle rounded-md p-2.5">
            <div className="font-bold text-sm mb-1">{h.symbol}</div>
            <div className="text-[11px] text-text-muted">
              {h.shares} shares @ ₹{h.entryPrice.toFixed(0)} · {h.entryDate}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
