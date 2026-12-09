'use client';

import { useCallback, useRef, type ReactNode } from 'react';
import { ScrollArea } from '@repo/ui/components/ui/scroll-area';
import { useSidebar } from '@repo/ui/components/ui/sidebar';
import { cn } from '@repo/ui/lib/utils';
import { DocsNav } from '@/app/docs/_components/docs-nav';
import { DocsSearchDialog } from '@/app/docs/_components/docs-search-dialog';
import type {
  DocsBasePath,
  DocsIndexEntry,
  DocsSectionGroup,
} from '@/lib/docs/docs-shared';

type DocsShellProps = {
  readonly sections: ReadonlyArray<DocsSectionGroup>;
  readonly entries: readonly DocsIndexEntry[];
  readonly children: ReactNode;
  readonly basePath?: DocsBasePath;
  readonly searchLabel?: string;
  readonly dialogTitle?: string;
  readonly dialogDescription?: string;
  readonly emptyLabel?: string;
};

/** Width of the docs index rail (matches Tailwind `w-64`). */
const DOCS_INDEX_WIDTH_REM = 16;
/** Gap between index and article. */
const DOCS_INDEX_GAP_REM = 2;

export function DocsShell({
  sections,
  entries,
  children,
  basePath = '/docs',
  searchLabel,
  dialogTitle,
  dialogDescription,
  emptyLabel,
}: DocsShellProps) {
  const { state, isMobile } = useSidebar();
  const dashboardRailRem = state === 'collapsed' ? 3 : 16;
  // Content padding from DashboardShell (`p-4` / `sm:p-6`) ≈ 1.5rem on desktop.
  const contentPadRem = 1.5;
  const fixedLeftRem = dashboardRailRem + contentPadRem;
  const articlePadRem = DOCS_INDEX_WIDTH_REM + DOCS_INDEX_GAP_REM;
  const navViewportRef = useRef<HTMLDivElement | null>(null);

  const captureNavViewport = useCallback((root: HTMLDivElement | null) => {
    navViewportRef.current = root?.querySelector(
      '[data-slot="scroll-area-viewport"]'
    ) as HTMLDivElement | null;
  }, []);

  return (
    <div className="relative">
      <aside
        className={cn(
          'border-border bg-background flex w-full min-w-0 flex-col gap-4',
          isMobile
            ? 'mb-6 h-72 p-4'
            : 'fixed top-16 bottom-0 z-20 w-64 border-r p-4'
        )}
        style={
          isMobile
            ? undefined
            : {
                left: `${fixedLeftRem}rem`,
              }
        }
      >
        <div className="min-w-0 shrink-0">
          <DocsSearchDialog
            entries={entries}
            basePath={basePath}
            searchLabel={searchLabel}
            dialogTitle={dialogTitle}
            dialogDescription={dialogDescription}
            emptyLabel={emptyLabel}
          />
        </div>
        <ScrollArea
          ref={captureNavViewport}
          className="h-0 min-h-0 flex-1 pr-2"
        >
          <DocsNav
            sections={sections}
            scrollViewportRef={navViewportRef}
            basePath={basePath}
          />
        </ScrollArea>
      </aside>

      <div
        className="min-w-0"
        style={
          isMobile
            ? undefined
            : {
                paddingLeft: `${articlePadRem}rem`,
              }
        }
      >
        {children}
      </div>
    </div>
  );
}
