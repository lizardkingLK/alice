'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Settings, User, ChevronRight } from '@repo/ui/lib/icons';
import { cn } from '@repo/ui/lib/utils';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@repo/ui/components/ui/collapsible';
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@repo/ui/components/ui/sidebar';
import type { BoardDefaultsPreference } from '@/app/board/_helpers/board-defaults-storage';
import { useWorkspaceDefaultsNavPreference } from '@/app/board/_hooks/use-workspace-defaults-nav-preference';
import { buildWorkspaceNavHref } from '@/app/board/_services/board.defaults.shared';
import { useFavorites } from '@/lib/favorites/use-favorites';
import {
  favoriteHref,
  isFavoriteActive,
} from '@/lib/favorites/favorites-storage';
import {
  readFavoritesSidebarOpen,
  writeFavoritesSidebarOpen,
} from '@/lib/favorites/favorites-sidebar-storage';
import { resolveFavoriteNavIcon } from '@/lib/favorites/favorite-nav-icon';
import {
  HELP_NAV,
  PLATFORM_NAV,
  PROJECTS_NAV,
  SYSTEM_NAV,
  type DashboardNavItem,
} from '@/lib/dashboard/nav-registry';
import { canAccessNavGroup } from '@/lib/rbac/route-policy';
import type { AppRole } from '@/lib/rbac/roles';
import { SidebarNavLink } from '@/app/dashboard/_components/sidebar-nav-link';
import { SidebarProjectSwitcher } from '@/app/dashboard/_components/sidebar-project-switcher';
import { useOptionalGlobalProject } from '@/components/projects/global-project-provider';
import {
  ENABLE_SIDEBAR_PROJECT_SWITCHER,
  resolveGlobalSidebarNavHref,
  type GlobalSidebarSelection,
} from '@/lib/projects/global-project-navigation';

const PROJECT_ROOTED_AREA_NAV_MAP: Readonly<Record<string, string>> = {
  board: '/board',
  backlog: '/backlog',
  member: '/member',
  'work-items': '/work-items',
  issues: '/issues',
  sprints: '/sprints',
};

function resolveProjectRootedNavPath(pathname: string): string | null {
  if (!pathname.startsWith('/projects/')) {
    return null;
  }
  const segments = pathname.split('/').filter(Boolean);
  // `/projects/<id>/<area>/...`
  const area = segments[2];
  if (!area) {
    return null;
  }
  if (area === 'sprints' && segments[4] === 'work-items') {
    return '/work-items';
  }
  return PROJECT_ROOTED_AREA_NAV_MAP[area] ?? null;
}

export function isDashboardNavActive(pathname: string, path: string): boolean {
  const projectRootedNav = resolveProjectRootedNavPath(pathname);
  if (projectRootedNav !== null) {
    return path === projectRootedNav;
  }
  return pathname === path || pathname.startsWith(`${path}/`);
}

function SidebarNavItems({
  items,
  pathname,
  preference,
  globalSelection,
}: Readonly<{
  items: readonly DashboardNavItem[];
  pathname: string;
  preference: BoardDefaultsPreference | null;
  globalSelection: GlobalSidebarSelection | null;
}>) {
  return (
    <SidebarMenu>
      {items.map(({ path, label, icon }) => (
        <SidebarNavLink
          key={path}
          href={
            globalSelection
              ? resolveGlobalSidebarNavHref(path, globalSelection)
              : buildWorkspaceNavHref(path, preference)
          }
          label={label}
          icon={icon}
          isActive={isDashboardNavActive(pathname, path)}
        />
      ))}
    </SidebarMenu>
  );
}

function SidebarNavGroup({
  label,
  items,
  pathname,
  preference,
  globalSelection,
}: Readonly<{
  label: string;
  items: readonly DashboardNavItem[];
  pathname: string;
  preference: BoardDefaultsPreference | null;
  globalSelection: GlobalSidebarSelection | null;
}>) {
  return (
    <SidebarGroup>
      <SidebarGroupLabel>{label}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarNavItems
          items={items}
          pathname={pathname}
          preference={preference}
          globalSelection={globalSelection}
        />
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

function FavoritesSidebarGroup({
  favorites,
  pathname,
  search,
  userId,
}: Readonly<{
  favorites: ReturnType<typeof useFavorites>['favorites'];
  pathname: string;
  search: string;
  userId: string | null | undefined;
}>) {
  const [open, setOpen] = useState(true);

  useEffect(() => {
    setOpen(readFavoritesSidebarOpen(userId));
  }, [userId]);

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    writeFavoritesSidebarOpen(userId, next);
  };

  return (
    <SidebarGroup>
      <Collapsible open={open} onOpenChange={handleOpenChange}>
        <SidebarGroupLabel asChild>
          <CollapsibleTrigger
            className="hover:bg-sidebar-accent flex w-full cursor-pointer items-center justify-between gap-2 rounded-md"
            aria-label={open ? 'Collapse Favorites' : 'Expand Favorites'}
          >
            <span>Favorites</span>
            <ChevronRight
              className={cn(
                'size-3.5 shrink-0 transition-transform duration-200',
                open && 'rotate-90'
              )}
            />
          </CollapsibleTrigger>
        </SidebarGroupLabel>
        <CollapsibleContent>
          <SidebarGroupContent>
            <SidebarMenu>
              {favorites.map((favorite) => (
                <SidebarNavLink
                  key={favorite.id}
                  href={favoriteHref(favorite)}
                  label={favorite.label}
                  icon={resolveFavoriteNavIcon(favorite.pathname)}
                  isActive={isFavoriteActive(pathname, search, favorite)}
                  truncateLabel
                />
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </CollapsibleContent>
      </Collapsible>
    </SidebarGroup>
  );
}

type DashboardSidebarProps = {
  readonly userId?: string | null;
  /** App role from `public.users.role`; null hides role-gated nav items. */
  readonly role?: AppRole | null;
  /** Gate for rendering the global project switcher and global nav hrefs. */
  readonly showProjectSwitcher?: boolean;
};

export function DashboardSidebar({
  userId = null,
  role = null,
  showProjectSwitcher = ENABLE_SIDEBAR_PROJECT_SWITCHER,
}: Readonly<DashboardSidebarProps>) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  const globalProject = useOptionalGlobalProject();
  const useGlobalNav = showProjectSwitcher && globalProject !== null;
  const preference = useWorkspaceDefaultsNavPreference(
    useGlobalNav ? null : userId
  );
  const globalSelection: GlobalSidebarSelection | null = useGlobalNav
    ? {
        activeProjectId: globalProject.activeProjectId,
        activeProjectKey: globalProject.activeProjectKey,
        savedProjectId: globalProject.savedProjectId,
        savedProjectKey: globalProject.savedProjectKey,
        isExplicitRouteUnauthorized: globalProject.isExplicitRouteUnauthorized,
      }
    : null;
  const { favorites } = useFavorites(userId);
  const showSystem = canAccessNavGroup(role, 'system');
  const showProjects = canAccessNavGroup(role, 'projects');

  const platformItems: DashboardNavItem[] = [
    ...PLATFORM_NAV,
    ...(showSystem ? SYSTEM_NAV : []),
    ...(showProjects ? PROJECTS_NAV : []),
  ];

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-sidebar-border flex h-16 shrink-0 items-center overflow-hidden border-b px-3 py-2 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-1.5">
        {useGlobalNav ? (
          <SidebarProjectSwitcher />
        ) : (
          <Link
            href="/"
            className={cn(
              'flex h-16 flex-col justify-center text-base font-semibold tracking-tight whitespace-nowrap',
              'transition-[opacity,max-width] duration-200 ease-out',
              'group-data-[collapsible=icon]:pointer-events-none group-data-[collapsible=icon]:max-w-0 group-data-[collapsible=icon]:opacity-0'
            )}
          >
            Alice
          </Link>
        )}
      </SidebarHeader>

      {/*
        SidebarContent already scrolls (`overflow-y-auto`). Do not wrap in
        ScrollArea — Radix viewport/scrollbar markup hydrates differently and
        was surfacing recoverable mismatches under SidebarGroup.
      */}
      <SidebarContent className="flex flex-col gap-0 p-0 group-data-[collapsible=icon]:gap-1 group-data-[collapsible=icon]:px-1 group-data-[collapsible=icon]:py-2">
        {favorites.length > 0 ? (
          <FavoritesSidebarGroup
            favorites={favorites}
            pathname={pathname}
            search={search}
            userId={userId}
          />
        ) : null}

        <SidebarNavGroup
          label="Platform"
          items={platformItems}
          pathname={pathname}
          preference={preference}
          globalSelection={globalSelection}
        />

        <SidebarGroup>
          <SidebarGroupLabel>Account</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  isActive={isDashboardNavActive(pathname, '/profile')}
                  tooltip="Profile"
                >
                  <Link href="/profile">
                    <User />
                    <span>Profile</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  isActive={isDashboardNavActive(pathname, '/settings')}
                  tooltip="Settings"
                >
                  <Link href="/settings">
                    <Settings />
                    <span>Settings</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarNavGroup
          label="Help"
          items={HELP_NAV}
          pathname={pathname}
          preference={preference}
          globalSelection={globalSelection}
        />
      </SidebarContent>
    </Sidebar>
  );
}
