export default function TradeLog({ trades, totalTrades }) {
  return (
    <div className="bg-card border border-border-subtle rounded-lg max-h-[500px] overflow-y-auto">
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="border-b border-border-subtle">
            {["Date", "Symbol", "Action", "Shares", "Price", "Reason"].map(h => (
              <th key={h} className="px-2 py-2 text-left text-text-muted font-semibold text-[10px] uppercase tracking-wide">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {trades.map((t, i) => (
            <tr key={i} className="border-b border-border-subtle/20">
              <td className="px-2 py-1.5 font-mono text-text-muted">{t.date}</td>
              <td className="px-2 py-1.5 font-semibold">{t.symbol}</td>
              <td className="px-2 py-1.5 font-bold" style={{ color: t.action === "BUY" ? "#22c55e" : "#ef4444" }}>
                {t.action}
              </td>
              <td className="px-2 py-1.5 font-mono">{t.shares}</td>
              <td className="px-2 py-1.5 font-mono">₹{t.price?.toFixed(2)}</td>
              <td className="px-2 py-1.5 text-text-muted text-[11px]">{t.reason}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {totalTrades > 100 && (
        <div className="p-2 text-text-muted text-[11px] text-center">
          Showing last 100 of {totalTrades} trades
        </div>
      )}
    </div>
  );
}
