export default function DashboardLoading() {
  return (
    <div className="page-stack animate-pulse" aria-hidden="true">
      <div className="h-8 w-48 rounded-xl bg-slate-800/50" />
      <div className="panel-grid grid-cols-1 md:grid-cols-3">
        {[0, 1, 2].map(i => <div key={i} className="glass-card h-60" />)}
      </div>
      <div className="panel-grid grid-cols-1 lg:grid-cols-5 lg:grid-rows-2 lg:h-[390px]">
        <div className="glass-card h-60 lg:col-span-2 lg:row-span-2 lg:h-auto" />
        <div className="glass-card h-[280px] lg:col-span-2 lg:row-span-2 lg:h-auto" />
        <div className="glass-card h-[150px] lg:h-auto" />
        <div className="glass-card h-[150px] lg:h-auto" />
      </div>
      <div className="panel-grid grid-cols-1 lg:grid-cols-8">
        <div className="glass-card h-[200px] lg:col-span-3" />
        <div className="glass-card h-[200px] lg:col-span-3" />
        <div className="glass-card h-[200px] lg:col-span-2" />
      </div>
      <div className="glass-card h-[500px]" />
    </div>
  );
}
