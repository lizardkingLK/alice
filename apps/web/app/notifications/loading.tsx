import { DashboardShell } from '@/app/dashboard/_components/dashboard-shell';
import { NotificationsPageSkeleton } from '@/app/notifications/_components/notifications-page-skeleton';

export default function NotificationsLoading() {
  return (
    <DashboardShell description="Review mentions, due dates, and worklog pace alerts.">
      <NotificationsPageSkeleton />
    </DashboardShell>
  );
}
