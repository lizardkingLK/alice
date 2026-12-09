import { Skeleton } from '@repo/ui/components/ui/skeleton';

export function HelpPageSkeleton() {
  return (
    <div className="relative" aria-hidden>
      <aside className="border-border bg-background mb-6 flex h-72 w-full flex-col gap-4 border-r p-4 md:fixed md:top-16 md:bottom-0 md:mb-0 md:h-auto md:w-64">
        <Skeleton className="h-11 w-full rounded-md" />
        <div className="flex flex-col gap-4">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-8 w-full rounded-md" />
          <Skeleton className="h-8 w-full rounded-md" />
          <Skeleton className="h-8 w-5/6 rounded-md" />
          <Skeleton className="mt-2 h-3 w-24" />
          <Skeleton className="h-8 w-full rounded-md" />
          <Skeleton className="h-8 w-4/5 rounded-md" />
        </div>
      </aside>
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 md:pl-[18rem]">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-4 w-72" />
        <div className="grid gap-3 sm:grid-cols-2">
          <Skeleton className="h-20 w-full rounded-lg" />
          <Skeleton className="h-20 w-full rounded-lg" />
          <Skeleton className="h-20 w-full rounded-lg" />
          <Skeleton className="h-20 w-full rounded-lg" />
        </div>
      </div>
    </div>
  );
}
