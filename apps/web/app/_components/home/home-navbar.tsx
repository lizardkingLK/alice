import Link from 'next/link';
import { AuthControls } from '@/app/dashboard/_components/dashboard-auth';
import { appTitle } from '@/app/_shared/values';
import { cn } from '@repo/ui/lib/utils';
import '@/app/_components/home/home-signed-in-hero.css';

const MARKETING_NAV_LINKS = [
  { href: '/#how-it-works', label: 'How it works' },
  { href: '/#pricing', label: 'Pricing' },
] as const;

const ALWAYS_NAV_LINKS = [
  { href: '/about', label: 'About' },
  { href: '/contact', label: 'Contact' },
] as const;

type HomeNavbarProps = {
  readonly email?: string | null;
  readonly profilePicture?: string | null;
  /** `primary` matches the signed-in launchpad green field. */
  readonly tone?: 'default' | 'primary';
};

export function HomeNavbar({
  email,
  profilePicture,
  tone = 'default',
}: Readonly<HomeNavbarProps>) {
  const isSignedIn = Boolean(email);
  const isPrimary = tone === 'primary';
  const navLinks = isSignedIn
    ? []
    : [...MARKETING_NAV_LINKS, ...ALWAYS_NAV_LINKS];

  return (
    <header
      className={cn(
        'shrink-0 border-b',
        isPrimary
          ? 'home-launchpad-surface border-primary-foreground/15 text-primary-foreground'
          : 'border-border/60 bg-background'
      )}
    >
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-6">
        <Link
          href="/"
          className="flex items-center gap-2.5"
          aria-label={`${appTitle} home`}
        >
          <span
            className={cn(
              'flex size-8 items-center justify-center rounded-lg text-sm font-bold',
              isPrimary
                ? 'bg-primary-foreground text-primary'
                : 'bg-primary text-primary-foreground'
            )}
          >
            A
          </span>
          <span className="text-base font-semibold tracking-tight">
            {appTitle}
          </span>
        </Link>

        {navLinks.length > 0 ? (
          <nav
            aria-label="Marketing"
            className="hidden items-center gap-7 md:flex"
          >
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="text-muted-foreground hover:text-foreground text-sm font-medium transition-colors"
              >
                {link.label}
              </Link>
            ))}
          </nav>
        ) : (
          <div className="flex-1" aria-hidden />
        )}

        <div className="flex items-center gap-3">
          <AuthControls
            email={email}
            profilePicture={profilePicture}
            triggerClassName={
              isPrimary
                ? 'border-primary-foreground/30 bg-primary-foreground/10 text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground'
                : undefined
            }
          />
        </div>
      </div>
    </header>
  );
}
