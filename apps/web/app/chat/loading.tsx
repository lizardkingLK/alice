import { DashboardShell } from '@/app/dashboard/_components/dashboard-shell';
import { ChatPageSkeleton } from '@/app/chat/_components/chat-page-skeleton';

export default function ChatLoading() {
  return (
    <DashboardShell
      description="Chat with the Alice AI assistant to create projects, sprints, and work items."
      stickyHeader
      contentScrollable={false}
      contentClassName="flex min-h-0 flex-1 flex-col overflow-hidden p-0"
    >
      <ChatPageSkeleton />
    </DashboardShell>
  );
}
