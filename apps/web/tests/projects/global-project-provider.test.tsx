import { beforeEach, describe, expect, it } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import {
  GlobalProjectProvider,
  useGlobalProject,
  useOptionalGlobalProject,
} from '@/components/projects/global-project-provider';
import {
  GLOBAL_PROJECT_COOKIE_NAME,
  encodeGlobalProjectCookie,
  writeGlobalProjectCookie,
} from '@/lib/projects/global-project-cookie';
import type { ResolvedGlobalProjectState } from '@/lib/projects/resolve-global-project';

const PROJECTS = [
  { id: 'proj-1', key: 'ALPHA', name: 'Alpha' },
  { id: 'proj-2', key: 'BETA', name: 'Beta' },
] as const;

function makeState(
  overrides: Partial<ResolvedGlobalProjectState> = {}
): ResolvedGlobalProjectState {
  return {
    activeProjectId: null,
    activeProjectKey: null,
    activeProject: null,
    isActiveProjectArchived: false,
    savedProjectId: null,
    savedProjectKey: null,
    projects: PROJECTS,
    source: 'default-all',
    isRouteOverride: false,
    isExplicitRouteUnauthorized: false,
    shouldClearStaleCookie: false,
    ...overrides,
  };
}

function Probe() {
  const ctx = useGlobalProject();
  return (
    <div>
      <span data-testid="active-id">{ctx.activeProjectId ?? 'all'}</span>
      <span data-testid="active-key">{ctx.activeProjectKey ?? 'none'}</span>
      <span data-testid="saved-id">{ctx.savedProjectId ?? 'all'}</span>
      <span data-testid="source">{ctx.source}</span>
      <span data-testid="is-all">{String(ctx.isAllProjects)}</span>
      <span data-testid="route-override">{String(ctx.isRouteOverride)}</span>
      <button type="button" onClick={() => ctx.setSavedProject('proj-2')}>
        Select Beta
      </button>
      <button type="button" onClick={() => ctx.setSavedProject('unauthorized')}>
        Select Unauthorized
      </button>
      <button type="button" onClick={() => ctx.clearSavedProject()}>
        Clear
      </button>
    </div>
  );
}

function OptionalProbe() {
  const ctx = useOptionalGlobalProject();
  return <span data-testid="optional">{ctx ? 'present' : 'null'}</span>;
}

describe('GlobalProjectProvider', () => {
  beforeEach(() => {
    document.cookie = `${GLOBAL_PROJECT_COOKIE_NAME}=; path=/; max-age=0`;
  });

  it('hydrates from initial state and updates cookie and state on setSavedProject/clearSavedProject', () => {
    render(
      <GlobalProjectProvider userId="user-1" initialState={makeState()}>
        <Probe />
      </GlobalProjectProvider>
    );

    expect(screen.getByTestId('active-id')).toHaveTextContent('all');
    expect(screen.getByTestId('is-all')).toHaveTextContent('true');

    fireEvent.click(screen.getByRole('button', { name: 'Select Beta' }));
    expect(screen.getByTestId('active-id')).toHaveTextContent('proj-2');
    expect(screen.getByTestId('active-key')).toHaveTextContent('BETA');
    expect(screen.getByTestId('saved-id')).toHaveTextContent('proj-2');
    expect(screen.getByTestId('source')).toHaveTextContent('cookie');
    expect(document.cookie).toContain(`${GLOBAL_PROJECT_COOKIE_NAME}=`);

    // Unauthorized IDs are ignored.
    fireEvent.click(
      screen.getByRole('button', { name: 'Select Unauthorized' })
    );
    expect(screen.getByTestId('active-id')).toHaveTextContent('proj-2');

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.getByTestId('active-id')).toHaveTextContent('all');
    expect(screen.getByTestId('saved-id')).toHaveTextContent('all');
    expect(screen.getByTestId('source')).toHaveTextContent('default-all');
  });

  it('preserves route override while allowing saved preference updates', () => {
    render(
      <GlobalProjectProvider
        userId="user-1"
        initialState={makeState({
          activeProjectId: 'proj-1',
          activeProjectKey: 'ALPHA',
          savedProjectId: null,
          savedProjectKey: null,
          source: 'route',
          isRouteOverride: true,
        })}
      >
        <Probe />
      </GlobalProjectProvider>
    );

    expect(screen.getByTestId('active-id')).toHaveTextContent('proj-1');
    expect(screen.getByTestId('route-override')).toHaveTextContent('true');

    fireEvent.click(screen.getByRole('button', { name: 'Select Beta' }));
    expect(screen.getByTestId('active-id')).toHaveTextContent('proj-1');
    expect(screen.getByTestId('saved-id')).toHaveTextContent('proj-2');
  });

  it('self-heals stale cookies on mount when shouldClearStaleCookie is true', async () => {
    const stale = encodeGlobalProjectCookie({
      userId: 'user-other',
      projectId: 'proj-1',
    });
    document.cookie = `${GLOBAL_PROJECT_COOKIE_NAME}=${stale}; path=/`;

    render(
      <GlobalProjectProvider
        userId="user-1"
        initialState={makeState({ shouldClearStaleCookie: true })}
      >
        <Probe />
      </GlobalProjectProvider>
    );

    await waitFor(() => {
      expect(document.cookie).not.toContain('user-other');
    });
  });

  it('syncs same-tab change events for the same user and ignores other users', async () => {
    render(
      <GlobalProjectProvider userId="user-1" initialState={makeState()}>
        <Probe />
      </GlobalProjectProvider>
    );

    act(() => {
      writeGlobalProjectCookie('user-2', 'proj-2');
    });
    expect(screen.getByTestId('active-id')).toHaveTextContent('all');

    act(() => {
      writeGlobalProjectCookie('user-1', 'proj-2');
    });
    await waitFor(() => {
      expect(screen.getByTestId('active-id')).toHaveTextContent('proj-2');
    });
  });

  it('returns null from useOptionalGlobalProject outside provider', () => {
    render(<OptionalProbe />);
    expect(screen.getByTestId('optional')).toHaveTextContent('null');
  });
});
