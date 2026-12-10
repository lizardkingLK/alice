import { Loader2 } from '@repo/ui/lib/icons';
import { Skeleton } from '@repo/ui/components/ui/skeleton';
import { skeletonKeys } from '@/app/_shared/utility';
import { cn } from '@repo/ui/lib/utils';

type ProjectDetailsSkeletonProps = {
  /** SSR cookie seed — matches live sidebar so loading does not flash width. */
  readonly sidebarOpen?: boolean;
};

/** Centered spinner used when switching tabs inside `details/layout.tsx`. */
export function ProjectDetailsContentSkeleton() {
  return (
    <main
      className="flex min-h-0 flex-1 items-center justify-center p-6"
      aria-busy="true"
      aria-label="Loading project section"
    >
      <Loader2
        className="text-muted-foreground size-6 animate-spin"
        aria-hidden="true"
      />
    </main>
  );
}

export function ProjectDetailsSkeleton({
  sidebarOpen = true,
}: Readonly<ProjectDetailsSkeletonProps>) {
  return (
    <div
      className="flex h-full min-h-0 flex-1 flex-col md:flex-row"
      aria-busy="true"
      aria-label="Loading project details"
    >
      <aside
        className={cn(
          'border-border shrink-0 border-b md:flex md:h-full md:flex-col md:border-r md:border-b-0',
          sidebarOpen ? 'md:w-56' : 'md:w-14'
        )}
      >
        <div
          className={cn(
            'space-y-2 py-4',
            sidebarOpen ? 'px-4 sm:px-5' : 'flex flex-col items-center px-1.5'
          )}
        >
          {sidebarOpen ? (
            <>
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-4 w-32" />
            </>
          ) : (
            <Skeleton className="size-8 rounded-lg" />
          )}
        </div>
        <div
          className={cn(
            'space-y-1 pb-4',
            sidebarOpen ? 'px-2' : 'flex flex-col items-center px-1.5'
          )}
        >
          {skeletonKeys('nav', 6).map((key) => (
            <Skeleton
              key={key}
              className={cn(
                'rounded-lg',
                sidebarOpen ? 'h-8 w-full' : 'size-10'
              )}
            />
          ))}
        </div>
      </aside>

      <ProjectDetailsContentSkeleton />
    </div>
  );
}
