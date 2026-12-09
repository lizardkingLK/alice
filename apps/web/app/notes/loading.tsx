import { DashboardShell } from '@/app/dashboard/_components/dashboard-shell';
import { NotesPageSkeleton } from '@/app/notes/_components/notes-page-skeleton';

export default function NotesLoading() {
  return (
    <DashboardShell
      stickyHeader
      contentScrollable={false}
      contentClassName="flex min-h-0 flex-1 flex-col overflow-hidden p-0"
    >
      <NotesPageSkeleton />
    </DashboardShell>
  );
}
