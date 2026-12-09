import { Skeleton } from '@repo/ui/components/ui/skeleton';

export function NotesPageSkeleton() {
  return (
    <div className="flex h-full min-h-0 flex-1 overflow-hidden" aria-hidden>
      <aside className="border-border bg-muted/20 flex w-64 shrink-0 flex-col border-r">
        <div className="border-border flex h-14 items-center gap-2 border-b px-3">
          <Skeleton className="h-8 w-full rounded-md" />
        </div>
        <div className="flex flex-col gap-2 p-3">
          <Skeleton className="h-9 w-full rounded-md" />
          <Skeleton className="h-9 w-full rounded-md" />
          <Skeleton className="h-9 w-full rounded-md" />
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col gap-4 p-6">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-full max-w-xl" />
        <Skeleton className="h-4 w-full max-w-lg" />
        <Skeleton className="mt-4 h-40 w-full max-w-2xl rounded-lg" />
      </div>
    </div>
  );
}
