import Link from 'next/link';
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from '@repo/ui/components/ui/avatar';
import { Badge } from '@repo/ui/components/ui/badge';
import { Button } from '@repo/ui/components/ui/button';
import { TruncatedText } from '@repo/ui/components/ui/truncated-text';
import { cn } from '@repo/ui/lib/utils';
import {
  formatLabelFirstLetterCapitalized,
  getInitials,
} from '@/app/_shared/utility';
import { HomeNotificationsPanel } from '@/app/_components/home/home-notifications-panel';
import { HomeQuickLinksPanel } from '@/app/_components/home/home-quick-links-panel';
import { HomeTimeGreeting } from '@/app/_components/home/home-time-greeting';
import { HomeWipPanel } from '@/app/_components/home/home-wip-panel';
import type { HomeLaunchpadBootstrap } from '@/app/_components/home/home-launchpad.types';
import { projectDetailHref } from '@/app/projects/_helpers/project-links';
import '@/app/_components/home/home-signed-in-hero.css';

const ROLE_BADGE_CLASS =
  'border-transparent bg-primary text-primary-foreground';

type HomeSignedInLaunchpadProps = {
  readonly bootstrap: HomeLaunchpadBootstrap;
  readonly resetSuccess: boolean;
  readonly accountClosed: boolean;
};

export function HomeSignedInLaunchpad({
  bootstrap,
  resetSuccess,
  accountClosed,
}: Readonly<HomeSignedInLaunchpadProps>) {
  const {
    name,
    handle,
    role,
    avatarUrl,
    projects,
    wipItems,
    unreadNotifications,
    completion,
  } = bootstrap;

  const hasFeed = wipItems.length > 0 || unreadNotifications.length > 0;

  return (
    <div className="home-launchpad-surface home-launchpad-field text-primary-foreground flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-4 py-10 sm:px-6 sm:py-12">
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[14.5rem_minmax(0,1fr)] lg:gap-8 xl:gap-10">
          <aside className="flex w-full max-w-[14.5rem] flex-col items-start space-y-3 text-left lg:pt-2">
            <h2 className="text-primary-foreground/90 text-[11px] font-semibold tracking-wider uppercase">
              Projects
            </h2>
            {projects.length > 0 ? (
              <ul className="w-full space-y-2">
                {projects.map((project) => (
                  <li key={project.id}>
                    <Link
                      href={projectDetailHref(project.key ?? project.id)}
                      className="hover:bg-primary-foreground/10 flex items-center gap-2.5 rounded-md px-1.5 py-1.5 text-left transition-colors"
                    >
                      <Avatar size="sm">
                        <AvatarFallback className="bg-primary-foreground/15 text-primary-foreground text-[10px] font-semibold">
                          {getInitials(project.key ?? project.name)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <TruncatedText className="text-sm font-medium">
                          {project.name}
                        </TruncatedText>
                        {project.description ? (
                          <TruncatedText className="text-primary-foreground/85 text-xs">
                            {project.description}
                          </TruncatedText>
                        ) : null}
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-primary-foreground/85 text-sm">
                No projects yet.
              </p>
            )}
          </aside>

          <section className="mx-auto flex w-full max-w-2xl min-w-0 flex-col gap-5 sm:gap-6">
            <div className="relative pt-3">
              <div className="absolute top-0 left-4 z-10 flex max-w-[calc(100%-2rem)] flex-wrap items-center gap-2 sm:left-5">
                <HomeTimeGreeting
                  as="span"
                  showName={false}
                  className="bg-foreground text-background rounded-md px-2.5 py-1 font-mono text-xs font-medium tracking-wide sm:text-sm"
                />
                <Badge
                  variant="outline"
                  className={cn('capitalize', ROLE_BADGE_CLASS)}
                >
                  {formatLabelFirstLetterCapitalized(role)}
                </Badge>
              </div>

              <div
                className={cn(
                  'border-primary-foreground/25 flex flex-col gap-4 rounded-2xl border p-4 pt-6 sm:flex-row sm:items-center sm:gap-5 sm:p-5 sm:pt-7'
                )}
              >
                <Avatar className="border-primary-foreground/25 size-16 shrink-0 border-2 shadow-sm sm:size-20">
                  {avatarUrl ? (
                    <AvatarImage src={avatarUrl} alt={name} />
                  ) : null}
                  <AvatarFallback className="bg-primary-foreground/15 text-primary-foreground text-xl font-semibold">
                    {getInitials(name)}
                  </AvatarFallback>
                </Avatar>

                <div className="min-w-0 flex-1 space-y-1">
                  <h1
                    className="truncate text-xl font-semibold tracking-tight sm:text-2xl"
                    title={name}
                  >
                    {name}
                  </h1>
                  <p className="text-primary-foreground/90 text-sm">{handle}</p>
                </div>

                <Button
                  asChild
                  variant="secondary"
                  className="bg-primary-foreground text-primary hover:bg-primary-foreground/90 shrink-0"
                >
                  <Link href="/dashboard">Dashboard</Link>
                </Button>
              </div>
            </div>

            {resetSuccess ? (
              <output className="border-primary-foreground/25 block rounded-2xl border px-4 py-3 text-sm text-emerald-100">
                Password updated. Sign in with your new password.
              </output>
            ) : null}
            {accountClosed ? (
              <output className="border-primary-foreground/25 text-primary-foreground/80 block rounded-2xl border px-4 py-3 text-sm">
                Your account has been deactivated. Contact an administrator if
                you need access restored.
              </output>
            ) : null}

            <div className="[&_h2]:text-primary-foreground/90">
              <HomeQuickLinksPanel role={role} layout="grid" />
            </div>

            {hasFeed ? (
              <div className="flex flex-col gap-4">
                <HomeWipPanel
                  items={wipItems}
                  completion={completion}
                  variant="outline"
                />
                <HomeNotificationsPanel
                  notifications={unreadNotifications}
                  variant="outline"
                />
              </div>
            ) : null}
          </section>
        </div>
      </div>
    </div>
  );
}
