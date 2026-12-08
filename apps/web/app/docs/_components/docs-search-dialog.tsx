'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@repo/ui/components/ui/button';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@repo/ui/components/ui/command';
import { Search } from '@repo/ui/lib/icons';
import { useToggleKeyboardShortcut } from '@repo/ui/hooks/use-keyboard-shortcut';
import { isModKey } from '@repo/ui/lib/shortcut-gate';
import { DIALOG_CLOSE_ANIMATION_MS } from '@/lib/dialog-close';
import {
  contentHref,
  filterDocsIndex,
  type DocsBasePath,
  type DocsIndexEntry,
} from '@/lib/docs/docs-shared';

type DocsSearchDialogProps = {
  readonly entries: readonly DocsIndexEntry[];
  readonly basePath?: DocsBasePath;
  readonly searchLabel?: string;
  readonly dialogTitle?: string;
  readonly dialogDescription?: string;
  readonly emptyLabel?: string;
};

export function DocsSearchDialog({
  entries,
  basePath = '/docs',
  searchLabel = 'Search docs…',
  dialogTitle = 'Search documentation',
  dialogDescription = 'Find a documentation page by title or content.',
  emptyLabel = 'No matching docs.',
}: DocsSearchDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  useToggleKeyboardShortcut((event) => isModKey(event, 'k'), open, setOpen);

  useEffect(() => {
    if (open) {
      return;
    }

    const timer = window.setTimeout(() => {
      setQuery('');
    }, DIALOG_CLOSE_ANIMATION_MS);

    return () => window.clearTimeout(timer);
  }, [open]);

  const results = filterDocsIndex(entries, query).slice(0, 40);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="text-muted-foreground h-11 w-full max-w-full min-w-0 justify-start gap-2 overflow-hidden px-3.5 py-2.5"
        onClick={() => setOpen(true)}
      >
        <Search className="size-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate text-left text-sm">
          {searchLabel}
        </span>
        <kbd className="bg-muted text-muted-foreground pointer-events-none hidden shrink-0 rounded border px-1.5 py-1 font-mono text-[10px] xl:inline">
          Ctrl K
        </kbd>
      </Button>

      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title={dialogTitle}
        description={dialogDescription}
        shouldFilter={false}
      >
        <CommandInput
          placeholder={dialogTitle}
          value={query}
          onValueChange={setQuery}
        />
        <CommandList>
          <CommandEmpty>{emptyLabel}</CommandEmpty>
          <CommandGroup heading="Pages">
            {results.map((entry) => (
              <CommandItem
                key={entry.slug}
                value={`${entry.title} ${entry.section} ${entry.excerpt}`}
                onSelect={() => {
                  setOpen(false);
                  router.push(contentHref(basePath, entry.slug));
                }}
              >
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="truncate font-medium">{entry.title}</span>
                  <span className="text-muted-foreground truncate text-xs">
                    {entry.section}
                    {entry.excerpt ? ` · ${entry.excerpt}` : ''}
                  </span>
                </div>
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}
