import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  DashboardSidebar,
  isDashboardNavActive,
} from '@/app/dashboard/_components/dashboard-sidebar';
import { SidebarProvider } from '@repo/ui/components/ui/sidebar';
import { TooltipProvider } from '@repo/ui/components/ui/tooltip';
import type { AppRole } from '@/lib/rbac/roles';

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard',
  useSearchParams: () => ({
    get: () => null,
    toString: () => '',
  }),
}));

vi.mock('@/app/board/_hooks/use-workspace-defaults-nav-preference', () => ({
  useWorkspaceDefaultsNavPreference: () => null,
}));

const useFavoritesMock = vi.fn(() => ({
  favorites: [] as Array<{
    id: string;
    pathname: string;
    search: string;
    label: string;
    createdAt: string;
  }>,
  toggle: vi.fn(),
  isFavorited: () => false as boolean,
  normalizePathname: (path: string) => path,
}));

vi.mock('@/lib/favorites/use-favorites', () => ({
  useFavorites: () => useFavoritesMock(),
}));

function renderSidebar(role: AppRole | null) {
  return render(
    <TooltipProvider>
      <SidebarProvider>
        <DashboardSidebar role={role} userId="user-1" />
      </SidebarProvider>
    </TooltipProvider>
  );
}

describe('DashboardSidebar RBAC', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useFavoritesMock.mockReturnValue({
      favorites: [],
      toggle: vi.fn(),
      isFavorited: () => false,
      normalizePathname: (path: string) => path,
    });
  });

  it('shows Users and Projects under Platform for admin', () => {
    renderSidebar('admin');

    expect(screen.queryByText('System')).not.toBeInTheDocument();
    expect(screen.getByText('Platform')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Users$/i })).toHaveAttribute(
      'href',
      '/users'
    );
    expect(screen.getByRole('link', { name: /^Projects$/i })).toHaveAttribute(
      'href',
      '/projects'
    );
    expect(
      screen.queryByRole('link', { name: /^Sprints$/i })
    ).not.toBeInTheDocument();
  });

  it('hides Users for manager but keeps Projects under Platform', () => {
    renderSidebar('manager');

    expect(screen.queryByText('System')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /^Users$/i })
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /^Projects$/i })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /^Sprints$/i })
    ).not.toBeInTheDocument();
  });

  it('hides Users for member but keeps Projects under Platform (not Sprints)', () => {
    renderSidebar('member');

    expect(screen.queryByText('System')).not.toBeInTheDocument();
    expect(screen.queryByText('Users')).not.toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /^Projects$/i })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /^Sprints$/i })
    ).not.toBeInTheDocument();
    expect(screen.getByText('Platform')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Overview/i })).toBeInTheDocument();
    expect(screen.queryByText('Favorites')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Views$/i })).toHaveAttribute(
      'href',
      '/views'
    );
    expect(screen.getByRole('link', { name: /^Charts$/i })).toHaveAttribute(
      'href',
      '/charts'
    );
  });

  it('shows Favorites above Platform with query href when favorites exist', () => {
    useFavoritesMock.mockReturnValue({
      favorites: [
        {
          id: '1',
          pathname: '/board',
          search: 'project=abc',
          label: 'Favorite Board',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      toggle: vi.fn(),
      isFavorited: () => true,
      normalizePathname: (path: string) => path,
    });

    renderSidebar('member');

    expect(screen.getByText('Favorites')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Favorite Board/i })
    ).toHaveAttribute('href', '/board?project=abc');

    const favoritesLabel = screen.getByText('Favorites');
    const platformLabel = screen.getByText('Platform');
    expect(
      favoritesLabel.compareDocumentPosition(platformLabel) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole('button', { name: /Collapse Favorites/i })
    );
    expect(
      screen.getByRole('button', { name: /Expand Favorites/i })
    ).toBeInTheDocument();
  });

  it('always shows Reports, Views, Charts, Alice, and Notes under Platform', () => {
    renderSidebar('member');

    expect(screen.getByRole('link', { name: /^Reports$/i })).toHaveAttribute(
      'href',
      '/reports'
    );
    expect(screen.getByRole('link', { name: /^Views$/i })).toHaveAttribute(
      'href',
      '/views'
    );
    expect(screen.getByRole('link', { name: /^Charts$/i })).toHaveAttribute(
      'href',
      '/charts'
    );
    const aliceChatLink = screen
      .getAllByRole('link', { name: /^Alice$/i })
      .find((link) => link.getAttribute('href') === '/chat');
    expect(aliceChatLink).toBeDefined();
    expect(screen.getByRole('link', { name: /^Notes$/i })).toHaveAttribute(
      'href',
      '/notes'
    );
  });
});

describe('isDashboardNavActive', () => {
  it('highlights workspace nav items for project-rooted URLs instead of Projects', () => {
    expect(isDashboardNavActive('/projects/ALICE/board', '/board')).toBe(true);
    expect(isDashboardNavActive('/projects/ALICE/board', '/projects')).toBe(
      false
    );
    expect(isDashboardNavActive('/projects/all/board', '/board')).toBe(true);
    expect(
      isDashboardNavActive('/projects/all/work-items', '/work-items')
    ).toBe(true);
    expect(isDashboardNavActive('/projects/ALICE/sprints', '/sprints')).toBe(
      true
    );
    expect(
      isDashboardNavActive(
        '/projects/ALICE/sprints/sprint-1/work-items/WI-1',
        '/work-items'
      )
    ).toBe(true);
  });

  it('highlights Projects for project hub and /details/<tab> routes', () => {
    expect(isDashboardNavActive('/projects/ALICE', '/projects')).toBe(true);
    expect(
      isDashboardNavActive('/projects/ALICE/details/work-items', '/projects')
    ).toBe(true);
    expect(
      isDashboardNavActive('/projects/ALICE/details/work-items', '/work-items')
    ).toBe(false);
  });
});
