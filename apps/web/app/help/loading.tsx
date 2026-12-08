import { DashboardShell } from '@/app/dashboard/_components/dashboard-shell';
import { HelpPageSkeleton } from '@/app/help/_components/help-page-skeleton';

export default function HelpLoading() {
  return (
    <DashboardShell
      description="Product help for Alice."
      contentClassName="p-4 sm:p-6"
      stickyHeader
    >
      <HelpPageSkeleton />
    </DashboardShell>
  );
}
