import { Badge } from '@repo/ui/components/ui/badge';
import { TruncatedText } from '@repo/ui/components/ui/truncated-text';
import { cn } from '@repo/ui/lib/utils';
import type {
  IssueAssignee,
  IssueLabel,
  IssueState,
} from '@/app/issues/_types/issues.types';

const STATE_STYLES: Record<IssueState, string> = {
  open: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  closed:
    'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-400',
};

export function IssueStateBadge({ state }: Readonly<{ state: IssueState }>) {
  return (
    <Badge
      variant="outline"
      className={cn('font-semibold uppercase', STATE_STYLES[state])}
    >
      {state}
    </Badge>
  );
}

function syncBadgeTone(status: string): string {
  if (status === 'error') {
    return 'border-destructive/40 text-destructive';
  }
  if (status === 'pending') {
    return 'border-amber-500/40 text-amber-700 dark:text-amber-400';
  }
  return 'border-border text-muted-foreground';
}

export function IssueSyncBadge({ status }: Readonly<{ status: string }>) {
  const normalized = status.trim().toLowerCase() || 'synced';

  return (
    <Badge
      variant="outline"
      className={cn('capitalize', syncBadgeTone(normalized))}
    >
      {normalized}
    </Badge>
  );
}

export function IssueLabelChips({
  labels,
  limit = 3,
}: Readonly<{ labels: readonly IssueLabel[]; limit?: number }>) {
  if (labels.length === 0) {
    return <span className="text-muted-foreground text-xs">—</span>;
  }

  const visible = labels.slice(0, limit);
  const overflow = labels.length - visible.length;

  return (
    <div className="flex flex-wrap items-center gap-1">
      {visible.map((label) => (
        <Badge
          key={label.name}
          variant="secondary"
          className="max-w-28 font-normal"
          style={
            label.color
              ? {
                  borderColor: `#${label.color}`,
                  backgroundColor: `#${label.color}22`,
                }
              : undefined
          }
        >
          <TruncatedText className="text-xs">{label.name}</TruncatedText>
        </Badge>
      ))}
      {overflow > 0 ? (
        <span className="text-muted-foreground text-xs">+{overflow}</span>
      ) : null}
    </div>
  );
}

export function IssueAssigneeChips({
  assignees,
  limit = 2,
}: Readonly<{ assignees: readonly IssueAssignee[]; limit?: number }>) {
  if (assignees.length === 0) {
    return <span className="text-muted-foreground text-xs">Unassigned</span>;
  }

  const visible = assignees.slice(0, limit);
  const overflow = assignees.length - visible.length;
  const label = visible.map((assignee) => assignee.login).join(', ');

  return (
    <div className="flex items-center gap-1">
      <TruncatedText className="text-sm">{label}</TruncatedText>
      {overflow > 0 ? (
        <span className="text-muted-foreground text-xs">+{overflow}</span>
      ) : null}
    </div>
  );
}
