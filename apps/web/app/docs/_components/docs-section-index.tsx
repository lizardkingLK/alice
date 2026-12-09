/* eslint-disable no-unused-vars -- callback param names in prop types */
import Link from 'next/link';
import type { DocsSectionGroup } from '@/lib/docs/docs-shared';

type DocsSectionIndexProps = {
  readonly title: string;
  readonly intro: string;
  readonly description?: string;
  readonly sections: ReadonlyArray<DocsSectionGroup>;
  readonly hrefForSlug: (slug: string) => string;
};

/** Shared Help / Docs landing body: title, search hint, section grids. */
export function DocsSectionIndex({
  title,
  intro,
  description,
  sections,
  hrefForSlug,
}: DocsSectionIndexProps) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
        <p className="text-muted-foreground text-sm">
          {intro}{' '}
          <kbd className="bg-muted rounded border px-1.5 py-0.5 font-mono text-[10px]">
            Ctrl+K
          </kbd>{' '}
          to search.
        </p>
        {description ? (
          <p className="text-muted-foreground text-xs">{description}</p>
        ) : null}
      </header>

      {sections.map(({ id, section, entries: sectionEntries }) => (
        <section key={id} className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold tracking-tight">{section}</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {sectionEntries.map((entry) => (
              <li key={entry.slug}>
                <Link
                  href={hrefForSlug(entry.slug)}
                  className="border-border hover:bg-muted/50 block rounded-lg border p-3 transition-colors"
                >
                  <p className="font-medium">{entry.title}</p>
                  {entry.excerpt ? (
                    <p className="text-muted-foreground mt-1 line-clamp-2 text-xs">
                      {entry.excerpt}
                    </p>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
