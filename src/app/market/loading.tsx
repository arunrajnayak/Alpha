import MarketMoodSkeleton from '@/components/market/MarketMoodSkeleton';
export default function MarketLoading() {
  return (
    <div className="page-stack animate-pulse">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-3">
            <div className="h-7 md:h-9 w-44 bg-muted/60 rounded-lg" />
            <div className="h-5 w-12 bg-muted/40 rounded-full" />
          </div>
          <div className="h-3 w-36 bg-muted/40 rounded mt-1.5" />
        </div>
        <div className="h-8 w-20 bg-muted/50 rounded-lg" />
      </div>

      {/* Section 1: Market Breadth + Top Movers + Stock Moves */}
      <div className="flex flex-col gap-3 sm:gap-4 md:gap-5">
        <MarketMoodSkeleton />
        {/* Breadth chart card */}
        <div className="bg-card-alt/60 border border-border-subtle rounded-2xl p-3 sm:p-5 md:p-6">
          <div className="flex items-center justify-between pb-2.5 sm:pb-3 border-b border-border-subtle mb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 bg-muted/60 rounded-lg" />
              <div className="h-5 w-32 bg-muted/60 rounded" />
            </div>
            <div className="h-6 w-24 bg-muted/50 rounded-lg" />
          </div>
          <div className="grid grid-cols-3 gap-1.5 sm:gap-3.5 mb-3">
            <div className="h-12 sm:h-14 bg-success/[0.05] border border-success/10 rounded-xl" />
            <div className="h-12 sm:h-14 bg-muted/40 border border-border-subtle rounded-xl" />
            <div className="h-12 sm:h-14 bg-negative/[0.05] border border-negative/10 rounded-xl" />
          </div>
          <div className="h-[260px] sm:h-[340px] md:h-[460px] w-full bg-muted/20 rounded-xl" />
        </div>

        {/* Top Movers */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4 md:gap-5">
          {[{ color: 'bg-success/40', w: 28 }, { color: 'bg-negative/40', w: 24 }].map(({ color, w }, ci) => (
            <div key={ci} className="bg-card-alt/50 rounded-2xl border border-border-subtle p-3 sm:p-5 md:p-6">
              <div className="flex items-center gap-2 pb-2.5 border-b border-border-subtle mb-2.5">
                <div className={`w-2.5 h-2.5 rounded-full ${color}`} />
                <div className={`h-4 w-${w} bg-muted/60 rounded`} />
              </div>
              <div className="space-y-1 mt-2">
                {[...Array(10)].map((_, i) => (
                  <div key={i} className="flex items-center justify-between py-2 px-2">
                    <div className="flex items-center gap-2">
                      <div className="w-4 h-3 bg-muted/50 rounded" />
                      <div className="w-20 h-4 bg-muted/60 rounded" />
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="w-14 h-3 bg-muted/40 rounded" />
                      <div className="w-16 h-6 bg-muted/60 rounded-md" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Stock Moves Distribution */}
        <div className="bg-card-alt/60 border border-border-subtle rounded-2xl p-3 sm:p-5 md:p-6">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 bg-muted/60 rounded-lg" />
              <div className="h-5 w-44 bg-muted/60 rounded" />
            </div>
            <div className="h-9 w-20 bg-muted/40 rounded-lg" />
          </div>
          <div className="h-[270px] sm:h-[320px] md:h-[400px] w-full mt-3 bg-muted/20 rounded-xl" />
        </div>
      </div>

      {/* Section 2: Index Constituents & Heatmap Divider */}
      <div className="flex items-center gap-3 pt-2">
        <div className="h-px flex-1 bg-glass-fill" />
        <div className="h-4 w-48 bg-muted/40 rounded" />
        <div className="h-px flex-1 bg-glass-fill" />
      </div>

      {/* Index Sidebar + Heatmap */}
      <div className="flex flex-col md:flex-row gap-4 md:gap-5">
        <div className="hidden md:flex flex-col gap-2 w-[220px] shrink-0">
          {[...Array(7)].map((_, i) => (
            <div key={i} className="h-[76px] bg-muted/50 rounded-xl border border-border-subtle" />
          ))}
        </div>
        <div className="flex md:hidden gap-2 overflow-hidden">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-[52px] w-[110px] bg-muted/50 rounded-xl border border-border-subtle shrink-0" />
          ))}
        </div>
        <div className="flex-1 min-w-0">
          <div className="bg-card-alt/50 rounded-2xl border border-border-subtle p-1">
            <div className="px-4 pt-4 pb-3 flex items-center justify-between gap-4">
              <div className="flex flex-col gap-1.5">
                <div className="h-3 w-28 bg-muted/50 rounded" />
                <div className="flex items-baseline gap-2">
                  <div className="h-6 w-20 bg-muted/60 rounded" />
                  <div className="h-4 w-14 bg-muted/40 rounded" />
                </div>
              </div>
              <div className="flex-1 max-w-[340px] flex flex-col gap-1.5">
                <div className="flex justify-between">
                  <div className="h-4 w-8 bg-muted/50 rounded" />
                  <div className="h-4 w-8 bg-muted/40 rounded" />
                </div>
                <div className="h-2.5 w-full bg-muted/50 rounded-full" />
              </div>
            </div>
            <div className="h-[280px] sm:h-[380px] md:h-[500px] mx-4 mb-4 bg-muted/30 rounded-xl" />
          </div>
        </div>
      </div>

      {/* Sectoral Heatmap */}
      <div className="bg-card-alt/50 rounded-2xl border border-border-subtle p-1">
        <div className="px-5 pt-5 pb-2">
          <div className="h-3 w-36 bg-muted/50 rounded" />
        </div>
        <div className="h-[240px] sm:h-[310px] md:h-[400px] mx-4 mb-4 bg-muted/30 rounded-xl" />
      </div>

      {/* Section 3: ATH Distribution */}
      <div className="bg-card-alt/60 border border-border-subtle rounded-2xl p-3 sm:p-5 md:p-6">
        <div className="flex items-center gap-2 mb-2">
          <div className="w-7 h-7 bg-muted/60 rounded-lg" />
          <div className="h-5 w-48 bg-muted/60 rounded" />
        </div>
        <div className="h-[240px] sm:h-[320px] md:h-[400px] w-full mt-3 bg-muted/20 rounded-xl" />
      </div>

      {/* Section 4: Market Health */}
      <div className="bg-card-alt/50 rounded-2xl border border-border-subtle p-3 sm:p-5 md:p-6">
        <div className="page-toolbar mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 bg-muted/60 rounded-lg" />
            <div className="h-5 w-40 bg-muted/60 rounded" />
          </div>
          <div className="flex gap-1.5">
            {['6M', '1Y', 'ALL'].map((t) => (
              <div key={t} className="h-7 w-10 bg-muted/50 rounded-lg" />
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="bg-muted/30 rounded-xl p-3">
              <div className="h-3 w-20 bg-muted/60 rounded mb-2" />
              <div className="h-6 w-12 bg-muted/80 rounded" />
            </div>
          ))}
        </div>
        <div className="h-[240px] sm:h-[300px] w-full bg-muted/20 rounded-xl" />
      </div>
    </div>
  );
}
