export default function StockDetailsLoading() {
  return (
    <div className="page-stack animate-pulse">
      {/* Hero + About skeleton */}
      <div className="space-y-2">
        <div className="h-12 w-64 rounded-xl bg-raised/60" />
        <div className="space-y-1.5">
          <div className="h-3.5 w-full rounded bg-raised/60" />
          <div className="h-3.5 w-[90%] rounded bg-raised/60" />
          <div className="h-3.5 w-[72%] rounded bg-raised/60" />
        </div>
      </div>
      {/* Range chart skeleton */}
      <div className="glass-card panel-body h-[420px] bg-card-alt/50" />
      {/* 50/50 cards skeleton */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card h-64 bg-card-alt/50" />
        <div className="glass-card h-64 bg-card-alt/50" />
      </div>
    </div>
  );
}
