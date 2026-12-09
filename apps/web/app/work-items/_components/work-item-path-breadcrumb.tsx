import Link from 'next/link';
import {
  Breadcrumb,
  BreadcrumbEllipsis,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@repo/ui/components/ui/breadcrumb';
import { TruncatedText } from '@repo/ui/components/ui/truncated-text';
import { projectDetailHref } from '@/app/projects/_helpers/project-links';
import { WorkItemTypeBadge } from '@/app/work-items/_components/work-item-badge/work-item-badge-type';
import { workItemDetailHref } from '@/app/work-items/_helpers/work-item-links';
import { resolveWorkItemDisplayKey } from '@/app/work-items/_helpers/work-item-key';
import type {
  DbWorkItem,
  WorkItemAncestor,
} from '@/app/work-items/_services/work-items.reads.server';
import type { WorkItemType } from '@repo/types';

type WorkItemPathBreadcrumbProps = {
  readonly workItem: Pick<
    DbWorkItem,
    'id' | 'type' | 'title' | 'sprint_id' | 'project' | 'sprint'
  > & {
    readonly work_item_number?: number;
    readonly work_item_key?: string | null;
  };
  /** Hierarchy ancestors root-first (Epic → … → immediate parent). */
  readonly ancestors?: readonly WorkItemAncestor[];
};

function PathTypeChip({
  type,
  title,
  workItemKey,
  projectId,
}: Readonly<{
  type: WorkItemType;
  title: string;
  workItemKey?: string | null;
  projectId?: string | null;
}>) {
  const label = title.trim() || 'Untitled';
  return (
    <span className="flex min-w-0 items-center gap-2">
      <WorkItemTypeBadge
        type={type}
        projectId={projectId}
        className="shrink-0 font-normal"
      />
      {workItemKey ? (
        <span className="text-muted-foreground shrink-0 font-mono text-xs font-medium">
          {workItemKey}
        </span>
      ) : null}
      <TruncatedText as="span" className="max-w-28 text-xs sm:max-w-40">
        {label}
      </TruncatedText>
    </span>
  );
}

/**
 * In-page hierarchy path (rendered inside the summary banner):
 * `PROJECT_KEY > Sprint name > [Epic] … > [Type] Title`
 * Unassigned sprint renders an ellipsis segment.
 * Ancestors (when present) link to parent work-item details.
 */
export function WorkItemPathBreadcrumb({
  workItem,
  ancestors = [],
}: Readonly<WorkItemPathBreadcrumbProps>) {
  const projectKey = workItem.project?.key?.trim() || '—';
  const projectHrefKey = workItem.project?.key?.trim();
  const projectId = workItem.project?.id;
  const projectHrefRef = projectHrefKey || projectId;
  const projectHref = projectHrefRef ? projectDetailHref(projectHrefRef) : null;
  const sprintName = workItem.sprint?.name?.trim() ?? null;
  const hasSprint = Boolean(workItem.sprint_id && sprintName);
  // Guard against duplicate ids (e.g. parent cycles) so React keys stay unique.
  const uniqueAncestors: WorkItemAncestor[] = [];
  const seenAncestorIds = new Set<string>();
  for (const ancestor of ancestors) {
    if (seenAncestorIds.has(ancestor.id)) {
      continue;
    }
    seenAncestorIds.add(ancestor.id);
    uniqueAncestors.push(ancestor);
  }

  return (
    <Breadcrumb>
      <BreadcrumbList className="gap-1.5 text-xs sm:gap-2">
        <BreadcrumbItem>
          {projectHref ? (
            <BreadcrumbLink
              asChild
              className="text-muted-foreground hover:text-primary font-mono tracking-wide uppercase"
            >
              <Link href={projectHref}>{projectKey}</Link>
            </BreadcrumbLink>
          ) : (
            <span className="text-muted-foreground font-mono tracking-wide uppercase">
              {projectKey}
            </span>
          )}
        </BreadcrumbItem>

        <BreadcrumbSeparator />

        <BreadcrumbItem>
          {hasSprint ? (
            <TruncatedText
              as="span"
              className="text-muted-foreground max-w-40 text-xs sm:max-w-56"
            >
              {sprintName!}
            </TruncatedText>
          ) : (
            <BreadcrumbEllipsis className="text-muted-foreground size-4" />
          )}
        </BreadcrumbItem>

        {uniqueAncestors.flatMap((ancestor) => [
          <BreadcrumbSeparator key={`sep-${ancestor.id}`} />,
          <BreadcrumbItem key={ancestor.id} className="min-w-0">
            <BreadcrumbLink asChild className="hover:text-primary min-w-0">
              <Link
                href={workItemDetailHref(ancestor.id, {
                  projectKey: projectHrefKey,
                  workItemSlug: ancestor.slug,
                })}
                className="min-w-0"
              >
                <PathTypeChip
                  type={ancestor.type}
                  title={ancestor.title}
                  workItemKey={resolveWorkItemDisplayKey(
                    ancestor,
                    projectHrefKey
                  )}
                  projectId={projectId}
                />
              </Link>
            </BreadcrumbLink>
          </BreadcrumbItem>,
        ])}

        <BreadcrumbSeparator />

        <BreadcrumbItem className="min-w-0">
          <BreadcrumbPage className="min-w-0">
            <PathTypeChip
              type={workItem.type}
              title={workItem.title}
              workItemKey={resolveWorkItemDisplayKey(workItem, projectHrefKey)}
              projectId={projectId}
            />
          </BreadcrumbPage>
        </BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  );
}
