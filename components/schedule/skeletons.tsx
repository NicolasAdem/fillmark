import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** Loading shapes that match the final layouts, so nothing jumps when data arrives. */

export function ScheduleSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn("flex flex-col gap-5", className)} data-testid="schedule-skeleton" aria-busy>
      <div className="flex gap-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-[62px] w-32 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-[84px] rounded-xl" />
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-dashed px-5 pt-5 pb-4">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-4 w-32" />
        </div>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-3 border-b border-dashed px-5 py-4">
            <Skeleton className="size-5 rounded-full" />
            <Skeleton className="h-4 w-56" />
            <Skeleton className="ml-auto h-4 w-48" />
          </div>
        ))}
        <Skeleton className="m-0 h-10 rounded-none" />
      </Card>
      <Skeleton className="h-9 w-40 rounded-lg" />
      <Skeleton className="h-[200px] rounded-xl" />
    </div>
  );
}

export function MyShiftsSkeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn("flex flex-col gap-5", className)}
      data-testid="my-shifts-skeleton"
      aria-busy
    >
      <Skeleton className="h-[148px] rounded-xl" />
      <Skeleton className="h-[116px] rounded-xl" />
      <Skeleton className="h-[230px] rounded-xl" />
      <Skeleton className="h-[420px] rounded-xl" />
    </div>
  );
}

export function StatsSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn("flex flex-col gap-5", className)} data-testid="stats-skeleton" aria-busy>
      <div className="grid gap-5 md:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[300px] rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-[320px] rounded-xl" />
      <Skeleton className="h-[220px] rounded-xl" />
    </div>
  );
}
