export function ProfilePlaceholder() {
  return (
    <div className="space-y-1.5 max-sm:[&>:nth-child(n+6)]:hidden" aria-hidden="true">
      {[100, 95, 88, 92, 90, 94, 86, 82, 64].map(width => (
        <div key={width} className="h-3 rounded bg-highlight/10" style={{ width: `${width}%` }} />
      ))}
    </div>
  );
}

export function ChartPlaceholder() {
  return (
    <div aria-hidden="true" className="flex h-full flex-col justify-between px-2 py-4">
      {[0, 1, 2, 3, 4].map(row => (
        <div key={row} className="flex items-center gap-3">
          <div className="grow border-t border-dashed border-highlight/10" />
          <div className="h-2.5 w-10 rounded bg-highlight/10" />
        </div>
      ))}
      <div className="flex justify-between pr-12">
        {[0, 1, 2, 3, 4].map(i => <div key={i} className="h-2.5 w-9 rounded bg-highlight/10" />)}
      </div>
    </div>
  );
}
