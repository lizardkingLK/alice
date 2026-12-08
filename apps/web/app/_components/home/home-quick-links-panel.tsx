import Link from 'next/link';
import { TruncatedText } from '@repo/ui/components/ui/truncated-text';
import { ChevronRight } from '@repo/ui/lib/icons';
import { cn } from '@repo/ui/lib/utils';
import {
  getHomeQuickLinks,
  type HomeQuickLink,
} from '@/app/_components/home/home-quick-links';

type HomeQuickLinksPanelProps = {
  readonly role: string;
  /** `rail` stacks cards in a narrow right column; `grid` is a 2-up fill. */
  readonly layout?: 'rail' | 'grid';
};

function QuickLinkCard({ link }: Readonly<{ link: HomeQuickLink }>) {
  const Icon = link.icon;
  return (
    <Link
      href={link.href}
      className={cn(
        'group text-primary-foreground border-primary-foreground/30 bg-primary-foreground/8 hover:border-primary-foreground/55 hover:bg-primary-foreground/16 relative flex gap-4 rounded-2xl border p-5',
        'transition-colors duration-200',
        'focus-visible:ring-primary-foreground/40 focus-visible:ring-2 focus-visible:outline-hidden'
      )}
    >
      <span
        className={cn(
          'border-primary-foreground/35 text-primary-foreground bg-primary-foreground/10 flex size-11 shrink-0 items-center justify-center',
          'group-hover:border-primary-foreground/55 group-hover:bg-primary-foreground/20 rounded-xl border transition-colors'
        )}
      >
        <Icon className="size-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1 space-y-1">
        <span className="flex items-center gap-2">
          <span className="text-sm font-semibold tracking-tight">
            {link.title}
          </span>
          <ChevronRight
            className="text-primary-foreground/85 size-4 shrink-0 opacity-0 transition-all duration-200 group-hover:translate-x-0.5 group-hover:opacity-100"
            aria-hidden
          />
        </span>
        <TruncatedText className="text-primary-foreground/85 text-xs leading-relaxed">
          {link.description}
        </TruncatedText>
      </span>
    </Link>
  );
}

export function HomeQuickLinksPanel({
  role,
  layout = 'grid',
}: Readonly<HomeQuickLinksPanelProps>) {
  const links = getHomeQuickLinks(role);

  return (
    <section className="space-y-3.5">
      <h2 className="text-muted-foreground text-[11px] font-semibold tracking-wider uppercase">
        Quick links
      </h2>
      <div
        className={cn(
          'grid gap-3.5',
          layout === 'rail' ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'
        )}
      >
        {links.map((link) => (
          <QuickLinkCard key={link.id} link={link} />
        ))}
      </div>
    </section>
  );
}
