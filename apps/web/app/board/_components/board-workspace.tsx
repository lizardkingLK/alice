'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@repo/ui/components/ui/tabs';
import { Calendar, Kanban } from '@repo/ui/lib/icons';
import { UNDERLINE_TAB_TRIGGER_CLASS } from '@/components/underline-tab-trigger';
import { KanbanBoard } from '@/app/board/_components/kanban-board';
import { CalendarRegistry } from '@/app/calendar/_components/calendar-registry';
import type {
  Project,
  ProjectMembersByProjectId,
} from '@/app/projects/_services/projects.mutations.shared';
import type { Sprint } from '@/app/sprints/_services/sprints.mutations.client';
import type { User } from '@/app/users/_services/users.mutations.client';
import type { DbWorkItem } from '@/app/work-items/_services/work-items.reads.server';
import { parseBoardPageTab, type BoardPageTab } from '@/lib/search-params';
import type {
  BoardColumn,
  BoardWorkflowTab,
  TransitionRuleActorContext,
} from '@repo/types/api/v1';
import type { BoardTransitionAuthRule } from '@/app/board/_helpers/board-transition-auth';

type BoardWorkspaceProps = {
  readonly boardColumns: BoardColumn[];
  readonly usesCustomBoardConfig: boolean;
  readonly workflowTabs: readonly BoardWorkflowTab[];
  readonly activeWorkflowId: string | null;
  readonly boardMode: 'workflow' | 'legacy' | 'default';
  readonly transitionAuthRules: readonly BoardTransitionAuthRule[];
  readonly transitionActor: TransitionRuleActorContext | null;
  readonly initialWorkItems: DbWorkItem[];
  readonly projects: Project[];
  readonly sprints: Sprint[];
  readonly users: User[];
  readonly projectMembersByProjectId: ProjectMembersByProjectId;
  readonly projectFilter: string;
  readonly sprintFilter: string;
  readonly allowAllFilters: boolean;
  readonly userId: string | null;
  readonly needsClientBootstrap: boolean;
};

export function BoardWorkspace({
  boardColumns,
  usesCustomBoardConfig,
  workflowTabs,
  activeWorkflowId,
  boardMode,
  transitionAuthRules,
  transitionActor,
  initialWorkItems,
  projects,
  sprints,
  users,
  projectMembersByProjectId,
  projectFilter,
  sprintFilter,
  allowAllFilters,
  userId,
  needsClientBootstrap,
}: Readonly<BoardWorkspaceProps>) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeTab: BoardPageTab = parseBoardPageTab(searchParams.get('tab'));

  const handleTabChange = (value: string) => {
    const nextTab = parseBoardPageTab(value);
    const params = new URLSearchParams(searchParams.toString());
    if (nextTab === 'board') {
      params.delete('tab');
    } else {
      params.set('tab', nextTab);
    }
    const query = params.toString();
    router.push(query ? `${pathname}?${query}` : pathname);
  };

  return (
    <Tabs
      value={activeTab}
      onValueChange={handleTabChange}
      className="flex h-full min-h-0 w-full flex-1 flex-col gap-6"
    >
      <TabsList className="border-border flex h-auto shrink-0 justify-start gap-4 rounded-none border-b bg-transparent p-0">
        <TabsTrigger value="board" className={UNDERLINE_TAB_TRIGGER_CLASS}>
          <Kanban className="h-4 w-4" />
          Board
        </TabsTrigger>
        <TabsTrigger value="calendar" className={UNDERLINE_TAB_TRIGGER_CLASS}>
          <Calendar className="h-4 w-4" />
          Calendar
        </TabsTrigger>
      </TabsList>

      <TabsContent
        value="board"
        className="m-0 flex min-h-0 flex-1 flex-col focus-visible:ring-0 focus-visible:ring-offset-0"
      >
        <KanbanBoard
          boardColumns={boardColumns}
          usesCustomBoardConfig={usesCustomBoardConfig}
          workflowTabs={workflowTabs}
          activeWorkflowId={activeWorkflowId}
          boardMode={boardMode}
          transitionAuthRules={transitionAuthRules}
          transitionActor={transitionActor}
          initialWorkItems={initialWorkItems}
          projects={projects}
          sprints={sprints}
          projectMembersByProjectId={projectMembersByProjectId}
          projectFilter={projectFilter}
          sprintFilter={sprintFilter}
          allowAllFilters={allowAllFilters}
          userId={userId}
          needsClientBootstrap={needsClientBootstrap}
        />
      </TabsContent>

      <TabsContent
        value="calendar"
        className="m-0 flex min-h-0 flex-1 flex-col focus-visible:ring-0 focus-visible:ring-offset-0"
      >
        <CalendarRegistry
          projects={projects}
          sprints={sprints}
          users={users}
          projectFilter={projectFilter}
          sprintFilter={sprintFilter}
          allowAllFilters={allowAllFilters}
          userId={userId}
          needsClientBootstrap={needsClientBootstrap}
        />
      </TabsContent>
    </Tabs>
  );
}
