import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, ReferenceLine, Cell } from "recharts";

function ReturnBadge({ value }) {
  const v = parseFloat(value);
  const color = v >= 0 ? "#22c55e" : "#ef4444";
  const bg = v >= 0 ? "rgba(34,197,94,0.12)" : "rgba(239,68,68,0.12)";
  return (
    <span className="font-mono font-bold text-sm px-2 py-0.5 rounded" style={{ color, background: bg }}>
      {v >= 0 ? "+" : ""}{value}%
    </span>
  );
}

export default function YearlyReturns({ yearlyReturns }) {
  return (
    <div className="space-y-4">
      {/* Chart */}
      <div className="bg-card border border-border-subtle rounded-lg p-4 h-[280px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={yearlyReturns} barGap={4}>
            <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
            <XAxis dataKey="year" tick={{ fill: "#64748b", fontSize: 11 }} />
            <YAxis tick={{ fill: "#64748b", fontSize: 10 }} tickFormatter={v => v.toFixed(0) + "%"} />
            <Tooltip
              contentStyle={{ background: "#1a2332", border: "1px solid #1e293b", borderRadius: 6, fontSize: 12 }}
              formatter={(v, name) => [v.toFixed(1) + "%", name === "return" ? "Strategy" : "Benchmark"]}
              labelFormatter={v => `Year ${v}`}
            />
            <ReferenceLine y={0} stroke="#1e293b" />
            <Bar dataKey="return" name="Strategy" radius={[3, 3, 0, 0]}>
              {yearlyReturns.map((entry, i) => (
                <Cell key={i} fill={entry.return >= 0 ? "rgba(34,197,94,0.8)" : "rgba(239,68,68,0.8)"} />
              ))}
            </Bar>
            {yearlyReturns.some(y => y.benchmarkReturn != null) && (
              <Bar dataKey="benchmarkReturn" name="Benchmark" radius={[3, 3, 0, 0]} fill="rgba(100,116,139,0.5)" />
            )}
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Table */}
      <div className="bg-card border border-border-subtle rounded-lg overflow-hidden">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="border-b border-border-subtle">
              <th className="px-4 py-2.5 text-left text-text-muted font-semibold text-[10px] uppercase tracking-wide">Year</th>
              <th className="px-4 py-2.5 text-right text-text-muted font-semibold text-[10px] uppercase tracking-wide">Strategy</th>
              {yearlyReturns.some(y => y.benchmarkReturn != null) && (
                <th className="px-4 py-2.5 text-right text-text-muted font-semibold text-[10px] uppercase tracking-wide">Benchmark</th>
              )}
              {yearlyReturns.some(y => y.benchmarkReturn != null) && (
                <th className="px-4 py-2.5 text-right text-text-muted font-semibold text-[10px] uppercase tracking-wide">Alpha</th>
              )}
              <th className="px-4 py-2.5 text-right text-text-muted font-semibold text-[10px] uppercase tracking-wide">Start Value</th>
              <th className="px-4 py-2.5 text-right text-text-muted font-semibold text-[10px] uppercase tracking-wide">End Value</th>
            </tr>
          </thead>
          <tbody>
            {yearlyReturns.map((yr, i) => {
              const alpha = yr.benchmarkReturn != null ? yr.return - yr.benchmarkReturn : null;
              return (
                <tr key={i} className="border-b border-border-subtle/20 hover:bg-border-subtle/10">
                  <td className="px-4 py-2 font-mono font-semibold">{yr.year}</td>
                  <td className="px-4 py-2 text-right"><ReturnBadge value={yr.return.toFixed(1)} /></td>
                  {yr.benchmarkReturn != null && (
                    <td className="px-4 py-2 text-right">
                      <span className="font-mono text-text-muted text-sm">
                        {yr.benchmarkReturn >= 0 ? "+" : ""}{yr.benchmarkReturn.toFixed(1)}%
                      </span>
                    </td>
                  )}
                  {yr.benchmarkReturn != null && alpha != null && (
                    <td className="px-4 py-2 text-right">
                      <span className="font-mono text-sm" style={{ color: alpha >= 0 ? "#22c55e" : "#ef4444" }}>
                        {alpha >= 0 ? "+" : ""}{alpha.toFixed(1)}%
                      </span>
                    </td>
                  )}
                  <td className="px-4 py-2 text-right font-mono text-text-muted">
                    ₹{Math.round(yr.startValue).toLocaleString("en-IN")}
                  </td>
                  <td className="px-4 py-2 text-right font-mono text-text-primary">
                    ₹{Math.round(yr.endValue).toLocaleString("en-IN")}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
