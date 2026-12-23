export default function Loading() {
  return (
    <div className="page-stack animate-pulse">
      {/* LiveHeader skeleton */}
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div className="h-10 w-48 bg-muted/50 rounded-xl"></div>
          <div className="flex items-center gap-2 bg-muted/40 border border-border-subtle rounded-2xl p-1.5 min-w-[120px]">
            <div className="h-8 w-24 bg-muted/50 rounded-lg hidden md:block mr-1"></div>
            <div className="flex gap-1.5">
              <div className="h-8 w-8 bg-muted/50 rounded-lg"></div>
              <div className="h-8 w-8 bg-muted/50 rounded-lg"></div>
              <div className="h-8 w-8 bg-muted/50 rounded-lg"></div>
            </div>
          </div>
        </div>
      </div>

      {/* Live stats */}
      <div className="live-metrics">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="bg-muted/50 rounded-xl border border-border-subtle"></div>
        ))}
      </div>

      {/* Intraday PnL Chart */}
      <div className="h-[430px] bg-muted/50 rounded-2xl border border-border-subtle"></div>

      {/* Portfolio Heatmap */}
      <div className="h-[385px] md:h-[459px] bg-muted/50 rounded-2xl border border-border-subtle"></div>

      {/* Bottom: Movers + Performance Rank */}
      <div className="grid gap-3 grid-cols-1 lg:grid-cols-3">
        {[...Array(3)].map((_, i) => (
          <div key={i} className="h-[410px] bg-muted/50 rounded-2xl border border-border-subtle"></div>
        ))}
      </div>
    </div>
  );
}
