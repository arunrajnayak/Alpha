import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer,
  AreaChart, Area, CartesianGrid, ReferenceLine, BarChart, Bar, Cell,
} from "recharts";

function CustomTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-[#1a2332] border border-border-subtle rounded-md px-3 py-2 text-xs">
      <div className="text-text-muted mb-1">{label}</div>
      {payload.map((p, i) => (
        <div key={i} style={{ color: p.color || "#e2e8f0" }}>
          {p.name}:{" "}
          <strong className="font-mono">
            {typeof p.value === "number"
              ? p.name?.includes("rawdown")
                ? p.value.toFixed(1) + "%"
                : "₹" + p.value.toLocaleString("en-IN", { maximumFractionDigits: 0 })
              : p.value}
          </strong>
        </div>
      ))}
    </div>
  );
}

export function EquityCurveChart({ data }) {
  return (
    <div className="bg-card border border-border-subtle rounded-lg p-4 h-[400px]">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data}>
          <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
          <XAxis dataKey="date" tick={{ fill: "#64748b", fontSize: 10 }} interval={Math.floor(data.length / 6)} />
          <YAxis tick={{ fill: "#64748b", fontSize: 10 }} tickFormatter={v => "₹" + (v / 100000).toFixed(0) + "L"} />
          <Tooltip content={<CustomTooltip />} />
          <Line type="monotone" dataKey="Strategy" stroke="#10b981" dot={false} strokeWidth={2} />
          <Line type="monotone" dataKey="Benchmark" stroke="#64748b" dot={false} strokeWidth={1} strokeDasharray="4 4" />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function DrawdownChart({ data }) {
  return (
    <div className="bg-card border border-border-subtle rounded-lg p-4 h-[400px]">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data}>
          <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
          <XAxis dataKey="date" tick={{ fill: "#64748b", fontSize: 10 }} interval={Math.floor(data.length / 6)} />
          <YAxis tick={{ fill: "#64748b", fontSize: 10 }} tickFormatter={v => v.toFixed(0) + "%"} />
          <Tooltip content={<CustomTooltip />} />
          <ReferenceLine y={0} stroke="#1e293b" />
          <Area type="monotone" dataKey="drawdown" stroke="#ef4444" fill="rgba(239,68,68,0.2)" dot={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function MonthlyReturnsChart({ data }) {
  return (
    <div className="bg-card border border-border-subtle rounded-lg p-4 h-[400px]">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data}>
          <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
          <XAxis dataKey="month" tick={{ fill: "#64748b", fontSize: 9 }} interval={2} angle={-45} textAnchor="end" height={50} />
          <YAxis tick={{ fill: "#64748b", fontSize: 10 }} tickFormatter={v => v.toFixed(0) + "%"} />
          <Tooltip
            formatter={v => v.toFixed(2) + "%"}
            contentStyle={{ background: "#1a2332", border: "1px solid #1e293b", borderRadius: 6, fontSize: 12 }}
          />
          <ReferenceLine y={0} stroke="#1e293b" />
          <Bar dataKey="return">
            {data.map((entry, i) => (
              <Cell key={i} fill={entry.return >= 0 ? "rgba(34,197,94,0.8)" : "rgba(239,68,68,0.8)"} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
