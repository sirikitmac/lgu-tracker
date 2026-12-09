import { Skeleton } from '@/components/ui/StateViews';

/** Shown inside the signed-in frame (navbar and sidebar stay put) while the next tab loads. */
export default function AppLoading() {
  return (
    <div role="status" aria-busy="true" className="space-y-5">
      <span className="sr-only">Loading…</span>
      <div aria-hidden="true" className="space-y-2">
        <Skeleton className="h-9 w-1/2" />
        <Skeleton className="h-4 w-2/3" />
      </div>
      <div aria-hidden="true" className="space-y-3">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-16 w-full !rounded-card" />
        ))}
      </div>
    </div>
  );
}
