function Bar({ className = '' }: { className?: string }) {
  return <div className={`rounded bg-raised/70 animate-pulse ${className}`} aria-hidden="true" />;
}

export default function StockDetailsLoading() {
  return (
    <div className="page-stack" aria-busy="true" aria-label="Loading stock details">
      {/* 1. Hero Header */}
      <header className="min-w-0 space-y-2">
        <div className="flex items-center gap-2.5">
          <Bar className="h-8 w-44 rounded-lg" />
          <Bar className="h-4 w-12 rounded-full" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Bar className="h-3.5 w-48" />
          <Bar className="h-3.5 w-24" />
          <Bar className="h-5 w-14 rounded-full" />
          <Bar className="h-5 w-28 rounded-full" />
        </div>
      </header>

      {/* 2. Primary Interactive Range Chart */}
      <div className="glass-card panel-body space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex items-baseline gap-2.5">
              <Bar className="h-8 w-36 rounded-lg" />
              <Bar className="h-5 w-24 rounded-full" />
            </div>
            <Bar className="h-3 w-40" />
          </div>
          <Bar className="h-8 w-32 rounded-lg shrink-0" />
        </div>

        {/* Chart area */}
        <div className="h-[260px] sm:h-[300px] w-full flex flex-col justify-between py-4 px-2">
          <div className="border-t border-border-subtle/60 w-full" />
          <div className="border-t border-border-subtle/60 w-full" />
          <div className="h-24 w-full rounded-xl bg-raised/25 animate-pulse" />
          <div className="border-t border-border-subtle/60 w-full" />
          <div className="border-t border-border-subtle/60 w-full" />
        </div>

        {/* Timeframe + overlay toggles */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-2 border-t border-border-subtle">
          <div className="flex items-center gap-1.5">
            {Array.from({ length: 7 }).map((_, i) => (
              <Bar key={i} className="h-6 w-10 rounded-lg" />
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <Bar className="h-6 w-16 rounded-lg" />
            <Bar className="h-6 w-16 rounded-lg" />
            <Bar className="h-6 w-20 rounded-lg" />
          </div>
        </div>
      </div>

      {/* 3. About (50%) & Key Statistics (50%) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        {/* About */}
        <div className="glass-card panel-body !py-3 flex flex-col justify-center h-full">
          <div className="space-y-1.5">
            <Bar className="h-3 w-full" />
            <Bar className="h-3 w-[95%]" />
            <Bar className="h-3 w-[88%]" />
            <Bar className="h-3 w-[92%]" />
            <Bar className="h-3 w-[90%]" />
            <Bar className="h-3 w-[94%]" />
            <Bar className="h-3 w-[86%]" />
            <Bar className="h-3 w-[82%]" />
            <Bar className="h-3 w-[64%]" />
          </div>
        </div>

        {/* Key Statistics 3x3 grid */}
        <div className="glass-card panel-body flex flex-col h-full">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-4 flex-1 content-between">
            {Array.from({ length: 9 }).map((_, i) => (
              <div key={i} className="space-y-1.5">
                <Bar className="h-2.5 w-16" />
                <Bar className="h-4 w-20" />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 4. Momentum Scorecard (50%) & Rank History (50%) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        {/* Momentum Scorecard */}
        <div className="glass-card panel-body flex flex-col gap-4 h-full">
          <div className="flex items-center justify-between gap-2">
            <Bar className="h-4 w-40" />
            <Bar className="h-6 w-14" />
          </div>
          <div className="flex-1 flex flex-col justify-between gap-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Bar className="h-3 w-36" />
                  <Bar className="h-3 w-10" />
                </div>
                <Bar className="h-1.5 w-full rounded-full" />
              </div>
            ))}
          </div>
        </div>

        {/* Rank History */}
        <div className="glass-card panel-body flex flex-col gap-3 h-full">
          <div className="flex items-center justify-between gap-2">
            <Bar className="h-4 w-44" />
            <Bar className="h-5 w-20 rounded-full" />
          </div>
          <div className="flex-1 min-h-[180px] rounded-xl bg-raised/25 animate-pulse" />
          <div className="grid grid-cols-4 divide-x divide-border-subtle pt-2 border-t border-border-subtle">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="px-2 first:pl-0 last:pr-0 space-y-1">
                <Bar className="h-2.5 w-10" />
                <Bar className="h-4 w-12" />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 5. Sector Peers (full width) */}
      <div className="glass-card panel-body space-y-3">
        <div className="flex items-center justify-between gap-2">
          <Bar className="h-4 w-48" />
          <Bar className="h-3 w-16" />
        </div>
        <div className="space-y-2.5">
          <div className="grid grid-cols-5 gap-3 pb-2 border-b border-border">
            <Bar className="h-2.5 w-16" />
            <Bar className="h-2.5 w-10 ml-auto" />
            <Bar className="h-2.5 w-16 ml-auto" />
            <Bar className="h-2.5 w-10 ml-auto" />
            <Bar className="h-2.5 w-12 ml-auto" />
          </div>
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="grid grid-cols-5 gap-3 items-center py-1">
              <div className="space-y-1">
                <Bar className="h-3 w-20" />
                <Bar className="h-2.5 w-32" />
              </div>
              <Bar className="h-3 w-8 ml-auto" />
              <Bar className="h-3 w-16 ml-auto" />
              <Bar className="h-3 w-10 ml-auto" />
              <Bar className="h-3 w-12 ml-auto" />
            </div>
          ))}
        </div>
      </div>

      {/* 6. Fundamentals (Statements + Shareholding) */}
      <div className="space-y-4">
        <div className="glass-card panel-body space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Bar className="h-4 w-40" />
            <div className="flex items-center gap-2">
              <Bar className="h-7 w-44 rounded-lg" />
              <Bar className="h-7 w-32 rounded-lg" />
            </div>
          </div>
          <div className="h-[240px] w-full rounded-xl bg-raised/25 animate-pulse" />
        </div>

        <div className="glass-card panel-body space-y-3">
          <Bar className="h-4 w-40" />
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="grid grid-cols-6 gap-3 items-center py-1">
                <div className="space-y-1.5">
                  <Bar className="h-3 w-20" />
                  <Bar className="h-1.5 w-24 rounded-full" />
                </div>
                {Array.from({ length: 5 }).map((__, j) => (
                  <Bar key={j} className="h-3.5 w-12 ml-auto" />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 7. Events & Trades (50/50 row) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        <div className="glass-card panel-body space-y-3">
          <Bar className="h-4 w-44" />
          <div className="space-y-2.5">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between gap-3 py-1">
                <div className="space-y-1">
                  <Bar className="h-3 w-36" />
                  <Bar className="h-2.5 w-24" />
                </div>
                <Bar className="h-3 w-16" />
              </div>
            ))}
          </div>
        </div>

        <div className="glass-card panel-body space-y-3">
          <Bar className="h-4 w-24" />
          <div className="space-y-2.5">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="grid grid-cols-4 gap-3 items-center py-1">
                <Bar className="h-3 w-20" />
                <Bar className="h-4 w-12 rounded-full" />
                <Bar className="h-3 w-10 ml-auto" />
                <Bar className="h-3 w-16 ml-auto" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
