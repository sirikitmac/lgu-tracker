import { Skeleton } from '@/components/ui/StateViews';

/**
 * Shown the moment someone clicks a dashboard link, while the page's
 * server work (sign-in check, data) finishes. Same frame as the dashboard,
 * so the switch feels instant instead of frozen.
 */
export default function DashboardLoading() {
  return (
    <div className="min-h-screen flex bg-ground text-ink" role="status" aria-busy="true">
      <span className="sr-only">Loading…</span>
      <aside className="hidden lg:block fixed inset-y-0 left-0 w-64 bg-night border-r border-white/10" aria-hidden="true" />
      <div className="flex-1 min-w-0 lg:pl-64">
        <div className="h-[57px] border-b border-line" aria-hidden="true" />
        <main className="p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6" aria-hidden="true">
          <div className="space-y-2">
            <Skeleton className="h-10 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-[124px] !rounded-card" />
            ))}
          </div>
          <Skeleton className="h-12 w-full !rounded-card" />
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-48 !rounded-card" />
            ))}
          </div>
        </main>
      </div>
    </div>
  );
}
