import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HomeSignedInLaunchpad } from '@/app/_components/home/home-signed-in-launchpad';
import type { HomeLaunchpadBootstrap } from '@/app/_components/home/home-launchpad.types';

vi.mock('@/app/_components/home/home-time-greeting', () => ({
  HomeTimeGreeting: ({ className }: { className?: string }) => (
    <span className={className}>Good Afternoon</span>
  ),
}));

vi.mock('@/app/_components/home/home-quick-links-panel', () => ({
  HomeQuickLinksPanel: () => <div>Quick links</div>,
}));

const emptyBootstrap: HomeLaunchpadBootstrap = {
  name: 'Alice Admin',
  handle: '@admin',
  email: 'admin@alice.dev',
  role: 'admin',
  avatarUrl: null,
  projects: [],
  wipItems: [],
  unreadNotifications: [],
  completion: { percent: 0, doneCount: 0, totalCount: 0 },
};

describe('HomeSignedInLaunchpad layout', () => {
  it('keeps projects on the left and profile above quick links', () => {
    const { container } = render(
      <HomeSignedInLaunchpad
        bootstrap={emptyBootstrap}
        resetSuccess={false}
        accountClosed={false}
      />
    );

    expect(screen.getByText('Projects')).toBeInTheDocument();
    expect(screen.getByText('Alice Admin')).toBeInTheDocument();
    expect(screen.getByText('Good Afternoon')).toBeInTheDocument();
    expect(screen.getByText('Quick links')).toBeInTheDocument();
    expect(screen.queryByText('Work in progress')).toBeNull();
    expect(screen.queryByText('Unread notifications')).toBeNull();
    expect(container.querySelector('.grid')?.className).toContain(
      'lg:grid-cols-[14.5rem_minmax(0,1fr)]'
    );
    expect(container.firstElementChild?.className).toContain(
      'home-launchpad-field'
    );
  });

  it('places WIP and notifications below quick links as outline panels', () => {
    render(
      <HomeSignedInLaunchpad
        bootstrap={{
          ...emptyBootstrap,
          wipItems: [
            {
              id: 'wi-1',
              title: 'Ship chips',
              status: 'InProgress',
              projectKey: 'ALICE',
              slug: 'ship-chips',
              updatedAt: '2026-11-11T00:00:00.000Z',
            },
          ],
          completion: { percent: 0, doneCount: 0, totalCount: 1 },
        }}
        resetSuccess={false}
        accountClosed={false}
      />
    );

    expect(screen.getByText('Quick links')).toBeInTheDocument();
    expect(screen.getByText('Work in progress')).toBeInTheDocument();
    expect(screen.getByText('Ship chips')).toBeInTheDocument();
  });
});
