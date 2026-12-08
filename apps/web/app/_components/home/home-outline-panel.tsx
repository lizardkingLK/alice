import type { ReactNode } from 'react';
import { cn } from '@repo/ui/lib/utils';

type HomeOutlinePanelProps = {
  readonly header?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
  /** Extra classes for the body wrapper that recolors nested muted/foreground text. */
  readonly bodyClassName?: string;
};

const OUTLINE_SHELL =
  'border-primary-foreground/25 text-primary-foreground space-y-3 rounded-2xl border bg-transparent p-5';

const OUTLINE_BODY_TEXT =
  '[&_a]:text-primary-foreground [&_.text-foreground]:text-primary-foreground [&_.text-muted-foreground]:text-primary-foreground/70';

/** Shared outline shell for launchpad WIP / notifications on the green field. */
export function HomeOutlinePanel({
  header,
  children,
  className,
  bodyClassName,
}: Readonly<HomeOutlinePanelProps>) {
  return (
    <section className={cn(OUTLINE_SHELL, className)}>
      {header}
      <div className={cn(OUTLINE_BODY_TEXT, bodyClassName)}>{children}</div>
    </section>
  );
}
