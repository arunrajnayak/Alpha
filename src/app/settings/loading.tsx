import Skeleton from '@/components/ui/Skeleton';

export default function Loading() {
  return (
    <div className="page-stack">
        {/* Header */}
        <div>
            <Skeleton variant="text" className="w-32 h-10 mb-2" />
        </div>

        {/* System Preferences Section (Always Expanded) */}
        <div>
            <div className="glass-card panel-body">
                <div className="flex flex-col gap-6">
                    {/* Section Header */}
                    <div>
                        <Skeleton variant="text" className="w-48 h-8 rounded" />
                    </div>


                    {/* Row 1: Data Lock */}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between bg-card-alt/40 p-4 rounded-xl border border-border-subtle gap-4">
                        <div className="space-y-1">
                            <Skeleton variant="text" className="w-32 h-5" />
                            <Skeleton variant="text" className="w-56 h-3" />
                        </div>
                        <div className="flex gap-3">
                            <Skeleton className="w-full sm:w-40 h-10 rounded" />
                            <Skeleton className="w-16 h-10 rounded" />
                        </div>
                    </div>


                    {/* Row 2: Recompute */}
                    <div className="flex flex-col sm:flex-row items-center justify-between bg-card-alt/40 p-4 rounded-xl border border-border-subtle gap-4">
                        <div className="space-y-1 w-full sm:w-auto">
                            <Skeleton variant="text" className="w-40 h-5" />
                            <Skeleton variant="text" className="w-72 h-3" />
                        </div>
                        <Skeleton className="w-full sm:w-36 h-10 rounded" />
                    </div>
                </div>
            </div>
        </div>

        {/* Other Sections (Collapsed Accordions) */}
        {/* Market Cap Definitions */}
        <div className="h-14 bg-muted/20 rounded-lg border border-border-subtle flex items-center px-4">
             <Skeleton variant="text" className="w-56 h-6" />
        </div>

        {/* Symbol Renames */}
        <div className="h-14 bg-muted/20 rounded-lg border border-border-subtle flex items-center px-4">
             <Skeleton variant="text" className="w-48 h-6" />
        </div>

        {/* Corporate Actions */}
        <div className="h-14 bg-muted/20 rounded-lg border border-border-subtle flex items-center px-4">
             <Skeleton variant="text" className="w-52 h-6" />
        </div>
        
        {/* Import History */}
        <div className="h-14 bg-muted/20 rounded-lg border border-border-subtle flex items-center px-4">
             <Skeleton variant="text" className="w-40 h-6" />
        </div>
    </div>
  );
}
