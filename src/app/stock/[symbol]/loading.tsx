export default function StockDetailsLoading() {
  return (
    <div className="page-frame py-4 md:py-6">
      <div className="page-stack animate-pulse">
        {/* Hero skeleton */}
        <div className="glass-card panel-body h-40 bg-card-alt/50" />
        {/* Range chart skeleton */}
        <div className="glass-card panel-body h-[420px] bg-card-alt/50" />
        {/* Tab bar skeleton */}
        <div className="h-12 rounded-2xl bg-card/60 border border-border" />
        {/* Content grid skeleton */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 space-y-4">
            <div className="glass-card h-56 bg-card-alt/50" />
            <div className="glass-card h-48 bg-card-alt/50" />
          </div>
          <div className="lg:col-span-5 glass-card h-80 bg-card-alt/50" />
        </div>
      </div>
    </div>
  );
}
