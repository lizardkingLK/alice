import {
  BarChart3,
  Bell,
  BookOpen,
  CircleAlert,
  CircleDot,
  CircleHelp,
  ClipboardPenIcon,
  FolderKanban,
  FileText,
  Kanban,
  Layers,
  LayoutDashboard,
  ListTodo,
  Settings,
  Sparkles,
  StickyNote,
  Timer,
  User,
  Users,
  type LucideIcon,
} from '@repo/ui/lib/icons';
import { normalizeFavoritePathname } from '@/lib/favorites/favorites-storage';

export type DashboardNavItem = {
  /** Pathname used for active matching and favorite icon lookup (no query). */
  readonly path: string;
  readonly label: string;
  readonly icon: LucideIcon;
};

/**
 * Canonical dashboard nav registry — sidebar groups and favorite icons share
 * this path → icon (and label) map so they cannot drift.
 */
export const PLATFORM_NAV: readonly DashboardNavItem[] = [
  { path: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { path: '/backlog', label: 'Backlog', icon: ListTodo },
  { path: '/board', label: 'Board', icon: Kanban },
  { path: '/work-items', label: 'Work Items', icon: ClipboardPenIcon },
  { path: '/issues', label: 'Issues', icon: CircleAlert },
  { path: '/member', label: 'My Work', icon: CircleDot },
  { path: '/notifications', label: 'Notifications', icon: Bell },
  { path: '/reports', label: 'Reports', icon: FileText },
  { path: '/chat', label: 'Alice', icon: Sparkles },
  { path: '/notes', label: 'Notes', icon: StickyNote },
  { path: '/views', label: 'Views', icon: Layers },
  { path: '/charts', label: 'Charts', icon: BarChart3 },
];

export const SYSTEM_NAV: readonly DashboardNavItem[] = [
  { path: '/users', label: 'Users', icon: Users },
];

export const PROJECTS_NAV: readonly DashboardNavItem[] = [
  { path: '/projects', label: 'Projects', icon: FolderKanban },
];

export const SPRINTS_NAV: readonly DashboardNavItem[] = [
  { path: '/sprints', label: 'Sprints', icon: Timer },
];

const HELP_NAV_BASE: readonly DashboardNavItem[] = [
  { path: '/help', label: 'Help', icon: CircleHelp },
];

const DOCS_NAV_ITEM: DashboardNavItem = {
  path: '/docs',
  label: 'Docs',
  icon: BookOpen,
};

/**
 * Help group: Help always; Docs only outside production (engineering Docs).
 * Roadmap was removed from the product surface.
 */
export const HELP_NAV: readonly DashboardNavItem[] =
  process.env.NODE_ENV === 'production'
    ? HELP_NAV_BASE
    : [...HELP_NAV_BASE, DOCS_NAV_ITEM];

/** Extra path→icon pairs used by favorites but not primary sidebar links. */
const EXTRA_FAVORITE_NAV_ICONS: readonly DashboardNavItem[] = [
  { path: '/profile', label: 'Profile', icon: User },
  { path: '/manager', label: 'Manager', icon: Settings },
];

const ALL_FAVORITE_NAV_ICONS: readonly DashboardNavItem[] = [
  ...PLATFORM_NAV,
  ...SYSTEM_NAV,
  ...PROJECTS_NAV,
  ...SPRINTS_NAV,
  ...HELP_NAV,
  ...EXTRA_FAVORITE_NAV_ICONS,
];

/** Fallback when pathname does not match a known area. */
export const DEFAULT_FAVORITE_NAV_ICON: LucideIcon = CircleDot;

/**
 * Longest path-prefix match against the nav registry (icons + labels).
 */
export function resolveDashboardNavItem(
  pathname: string
): DashboardNavItem | null {
  const normalized = normalizeFavoritePathname(pathname);
  return (
    [...ALL_FAVORITE_NAV_ICONS]
      .sort((a, b) => b.path.length - a.path.length)
      .find(
        ({ path }) => normalized === path || normalized.startsWith(`${path}/`)
      ) ?? null
  );
}

/**
 * Resolve the sidebar icon for a favorited pathname (query already stripped).
 * Longest path prefix wins.
 */
export function resolveFavoriteNavIcon(pathname: string): LucideIcon {
  return resolveDashboardNavItem(pathname)?.icon ?? DEFAULT_FAVORITE_NAV_ICON;
}

/** Human label for a dashboard pathname (fallback: last segment / path). */
export function resolveDashboardNavLabel(pathname: string): string {
  const match = resolveDashboardNavItem(pathname);
  if (match) {
    return match.label;
  }
  const normalized = normalizeFavoritePathname(pathname);
  const segment = normalized.split('/').findLast(Boolean);
  if (!segment) {
    return 'Page';
  }
  return segment
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}
