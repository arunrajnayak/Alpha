export default function ScreenerLoading() {
  return (
    <div className="page-stack screener-page animate-pulse">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="h-9 w-64 bg-muted/60 rounded-lg" />
        <div className="flex gap-2">
          <div className="h-8 w-16 bg-muted/50 rounded-lg" />
          <div className="h-8 w-8  bg-muted/50 rounded-lg" />
        </div>
      </div>

      {/* Stats bar */}
      <div className="flex items-center justify-between gap-3 overflow-hidden shrink-0">
        <div className="flex gap-1 bg-muted/30 border border-border-subtle rounded-xl p-1">
          {[80, 96, 80].map((w, i) => (
            <div key={i} className="h-8 bg-muted/50 rounded-lg" style={{ width: w }} />
          ))}
        </div>
        <div className="flex gap-4">
          <div className="h-9 w-36 bg-muted/30 border border-border-subtle rounded-lg" />
          <div className="h-9 w-48 bg-muted/30 border border-border-subtle rounded-lg hidden md:block" />
        </div>
      </div>

      {/* Table */}
      <div className="min-h-0 rounded-lg border border-muted/60 overflow-hidden">
        {/* Header row */}
        <div className="flex items-center gap-4 px-5 py-4 border-b border-muted/60 bg-inset">
          {[28, 140, 80, 112, 56, 90, 90, 48].map((w, i) => (
            <div key={i} className="h-3 bg-muted/60 rounded" style={{ width: w }} />
          ))}
        </div>
        {/* Data rows */}
        {[...Array(14)].map((_, i) => (
          <div key={i} className="flex items-center gap-4 px-5 py-3 border-b border-muted/20">
            {/* Rank */}
            <div className="h-7 w-7 bg-muted/50 rounded" />
            {/* Stock */}
            <div className="flex flex-col gap-1.5 flex-1">
              <div className="h-4 w-24 bg-muted/50 rounded" />
              <div className="h-3 w-40 bg-muted/30 rounded" />
            </div>
            {/* Marketcap */}
            <div className="h-3.5 w-14 bg-muted/40 rounded" />
            {/* Trend */}
            <div className="hidden md:block h-[30px] w-28 bg-muted/30 rounded" />
            {/* Score */}
            <div className="h-3.5 w-10 bg-muted/40 rounded" />
            {/* DMA */}
            <div className="flex gap-0.5">
              {[...Array(5)].map((_, j) => <div key={j} className="w-3.5 h-3.5 bg-muted/40 rounded-sm" />)}
            </div>
            {/* ATH */}
            <div className="flex gap-0.5">
              {[...Array(5)].map((_, j) => <div key={j} className="w-3.5 h-3.5 bg-muted/40 rounded-sm" />)}
            </div>
            {/* DD */}
            <div className="h-3.5 w-12 bg-muted/40 rounded" />
          </div>
        ))}
      </div>
    </div>
  );
}
