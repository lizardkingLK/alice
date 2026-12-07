'use client';

import { formatDate } from '@/app/_shared/utility';
import { projectDetailHref } from '@/app/projects/_helpers/project-links';
import { PriorityBadge } from '@/app/work-items/_components/work-item-badge/work-item-badge-priority';
import {
  WORK_ITEM_PATCH_FIELD_CONFIG,
  WorkItemFieldPatchDialog,
  type WorkItemPatchFieldId,
  type WorkItemPatchMemberOption,
} from '@/app/work-items/_components/work-item-details/work-item-field-patch-dialog';
import { WorkItemDetailsConfigureDialog } from '@/app/work-items/_components/work-item-details/work-item-details-configure-dialog';
import type { WorkItemSprintOption } from '@/app/work-items/_helpers/work-item-sprint';
import { IncompleteSubtasksDoneBlockedDialog } from '@/app/work-items/_components/work-item-subtasks/incomplete-subtasks-done-blocked-dialog';
import { LinkedIssuesRequireBlockedDialog } from '@/app/work-items/_components/work-item-links/linked-issues-require-blocked-dialog';
import { WorkItemResolutionDialog } from '@/app/work-items/_components/work-item-details/work-item-resolution-dialog';
import { hasIncompleteStatuses } from '@/app/work-items/_helpers/work-item-status';
import {
  boardColumnIdForStateOption,
  resolutionPresetForMove,
  resolveStatePresentation,
  resolveWorkItemStatePickerModel,
} from '@/app/work-items/_helpers/workflow-state-options';
import {
  extractDynamicFieldValues,
  patchWorkItemDynamicFields,
} from '@/app/work-items/_helpers/work-item-dynamic-fields';
import type { WorkItemDetailsPreferences } from '@/app/work-items/_helpers/work-item-details-preferences';
import {
  resolveWorkItemDisplayKey,
  resolveWorkItemJiraKey,
} from '@/app/work-items/_helpers/work-item-key';
import { DbWorkItem } from '@/app/work-items/_services/work-items.reads.server';
import { useRealtime } from '@/components/realtime/realtime-provider';
import { UserAvatar } from '@/components/user-avatar';
import { useRouter } from 'next/navigation';
import {
  parseWorkItemLabels,
  type WorkItemStatus,
  type WorkItemWorkLog,
  ProjectFieldsConfigSchema,
  WorkItemGithubConfigStatusEnum,
  WORK_ITEM_GITHUB_STATUS_MESSAGES,
  type WorkItemGithubConfigStatus,
} from '@repo/types';
import { isManagerOrAdmin, type AppRole } from '@/lib/rbac';
import { Button } from '@repo/ui/components/ui/button';
import { ButtonGroup } from '@repo/ui/components/ui/button-group';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
} from '@repo/ui/components/ui/card';
import { Badge } from '@repo/ui/components/ui/badge';
import {
  CollapsibleTrigger,
  CollapsibleContent,
  Collapsible,
} from '@repo/ui/components/ui/collapsible';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from '@repo/ui/components/ui/dropdown-menu';
import {
  ChevronDown,
  GitBranch,
  GitCommit,
  GitPullRequest,
  Rocket,
  CheckCircle2,
  Cloud,
  PencilIcon,
  Settings,
  Plus,
  Trash,
  Copy,
  Check,
  ExternalLink,
  Loader2,
} from '@repo/ui/lib/icons';
import { WorkItemTimeTracking } from '@/app/work-items/_components/work-item-work-logs/work-item-time-tracking';
import { cn } from '@repo/ui/lib/utils';
import {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import type { Project as DbProject } from '@/app/projects/_services/projects.mutations.client';
import {
  linkPR,
  unlinkPR,
  updateWorkItem,
  updateWorkItemStatus,
} from '@/app/work-items/_services/work-items.mutations.client';
import { SafeDynamicFieldsSection } from './safe-dynamic-fields-section';
import { ProjectFieldsErrorDialog } from '@/app/projects/_components/project-details/project-fields-error-dialog';
import {
  getLinkedPRs,
  type GithubCommit,
  type LinkedGithubPR,
} from '@/app/work-items/_services/work-items.reads.client';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@repo/ui/components/ui/dialog';
import { Input } from '@repo/ui/components/ui/input';
import { toast } from '@repo/ui/components/ui/sonner';
import {
  isWorkflowMoveBlockedError,
  toastWorkflowMoveBlockedFromError,
} from '@/app/board/_helpers/workflow-move-blocked-toast';
import { FormStatusAlerts } from '@/app/work-items/_components/work-item-form/work-item-form-alerts';

function StatusDropdown({
  workItemId,
  expectedUpdatedAt,
  workItemStatus,
  workItemState,
  boardColumnId,
  childStatuses,
  workItemType,
  workflowConfig,
  onPatched,
}: Readonly<{
  workItemId: string;
  expectedUpdatedAt: string;
  workItemStatus: DbWorkItem['status'];
  workItemState: DbWorkItem['state'];
  boardColumnId: DbWorkItem['board_column_id'];
  childStatuses: readonly WorkItemStatus[];
  workItemType: DbWorkItem['type'];
  workflowConfig: unknown;
  // eslint-disable-next-line no-unused-vars -- callback signature
  onPatched: (updated: Partial<DbWorkItem>) => void;
}>) {
  const picker = useMemo(
    () =>
      resolveWorkItemStatePickerModel({
        workflowConfig,
        workItemType,
        status: workItemStatus,
        state: workItemState,
        boardColumnId,
      }),
    [workflowConfig, workItemType, workItemStatus, workItemState, boardColumnId]
  );

  const [dialogOpen, setDialogOpen] = useState(false);
  const [resolutionOpen, setResolutionOpen] = useState(false);
  const [blockedOpen, setBlockedOpen] = useState(false);
  const [linkedIssuesBlockedMessage, setLinkedIssuesBlockedMessage] = useState<
    string | null
  >(null);
  const [isSavingResolution, setIsSavingResolution] = useState(false);
  const [pendingStateId, setPendingStateId] = useState(picker.currentStateId);

  useEffect(() => {
    setPendingStateId(picker.currentStateId);
  }, [picker.currentStateId]);

  const incompleteSubtaskCount = childStatuses.filter(
    (status) => status !== 'Done'
  ).length;

  const pendingOption =
    picker.options.find((option) => option.id === pendingStateId) ?? null;
  const currentOption =
    picker.options.find((option) => option.id === picker.currentStateId) ??
    null;
  const currentPresentation = resolveStatePresentation({
    category: currentOption?.category,
    status: currentOption?.status ?? workItemStatus,
    stateName: picker.currentLabel,
  });
  const CurrentIcon = currentPresentation.icon;

  const statusFieldConfig = useMemo(
    () => ({
      ...WORK_ITEM_PATCH_FIELD_CONFIG.status,
      title: picker.usesWorkflow ? 'Change State' : 'Change Status',
      description: picker.usesWorkflow
        ? 'Confirm the new workflow state for this work item.'
        : WORK_ITEM_PATCH_FIELD_CONFIG.status.description,
      label: picker.fieldLabel,
    }),
    [picker.fieldLabel, picker.usesWorkflow]
  );

  const resolutionPreset = useMemo(() => {
    if (!picker.workflow || !pendingOption) {
      return null;
    }
    return resolutionPresetForMove(
      picker.workflow,
      picker.currentStateId,
      pendingOption.id
    );
  }, [picker.workflow, picker.currentStateId, pendingOption]);

  const handleStatusSelect = (value: string) => {
    if (value === picker.currentStateId) {
      return;
    }
    const nextOption = picker.options.find((option) => option.id === value);
    if (!nextOption) {
      return;
    }
    if (
      nextOption.category === 'done' &&
      hasIncompleteStatuses(childStatuses)
    ) {
      setBlockedOpen(true);
      return;
    }
    setPendingStateId(nextOption.id);

    if (
      picker.workflow &&
      resolutionPresetForMove(
        picker.workflow,
        picker.currentStateId,
        nextOption.id
      )
    ) {
      setResolutionOpen(true);
      return;
    }
    setDialogOpen(true);
  };

  return (
    <>
      <ButtonGroup className="w-full">
        <Button
          variant="outline"
          className={cn(
            'flex-1 justify-start gap-2 border font-semibold',
            currentPresentation.borderClass,
            currentPresentation.bgClass,
            currentPresentation.textClass,
            'hover:opacity-90'
          )}
        >
          <CurrentIcon className="h-4 w-4 shrink-0" />
          {picker.currentLabel}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              className={cn(
                'cursor-pointer border px-2',
                currentPresentation.borderClass,
                currentPresentation.bgClass,
                currentPresentation.textClass
              )}
            >
              <ChevronDown />
              <span className="sr-only">{picker.changeLabel}</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuGroup>
              <DropdownMenuLabel>{picker.changeLabel}</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={picker.currentStateId}
                onValueChange={handleStatusSelect}
              >
                {picker.options.map((option) => {
                  const presentation = resolveStatePresentation({
                    category: option.category,
                    status: option.status,
                    stateName: option.name,
                  });
                  const OptionIcon = presentation.icon;
                  return (
                    <DropdownMenuRadioItem
                      key={option.id}
                      value={option.id}
                      className="gap-2"
                    >
                      <OptionIcon
                        className={cn('h-3.5 w-3.5', presentation.textClass)}
                      />
                      <span className={presentation.textClass}>
                        {option.name}
                      </span>
                    </DropdownMenuRadioItem>
                  );
                })}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </ButtonGroup>

      <WorkItemFieldPatchDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        workItemId={workItemId}
        expectedUpdatedAt={expectedUpdatedAt}
        fieldConfig={statusFieldConfig}
        currentValue={pendingStateId}
        stateOptions={picker.options}
        onPatched={onPatched}
      />

      {resolutionPreset && pendingOption ? (
        <WorkItemResolutionDialog
          open={resolutionOpen}
          onOpenChange={setResolutionOpen}
          preset={resolutionPreset}
          targetStatusLabel={pendingOption.name}
          isPending={isSavingResolution}
          onSubmit={async (payload) => {
            setIsSavingResolution(true);
            try {
              const response = await updateWorkItemStatus(
                workItemId,
                pendingOption.status,
                expectedUpdatedAt,
                boardColumnIdForStateOption(pendingOption),
                payload
              );
              toast.success(
                `${picker.fieldLabel} updated to ${pendingOption.name}.`
              );
              onPatched({
                status: response.data?.status ?? pendingOption.status,
                board_column_id:
                  response.data?.board_column_id ??
                  boardColumnIdForStateOption(pendingOption),
                state: response.data?.state ?? workItemState,
                updated_at: response.data?.updated_at,
              });
              setResolutionOpen(false);
            } catch (error) {
              if (isWorkflowMoveBlockedError(error)) {
                const message =
                  error instanceof Error ? error.message : 'Move blocked';
                if (/linked issue/i.test(message)) {
                  setLinkedIssuesBlockedMessage(message);
                  setResolutionOpen(false);
                } else {
                  toastWorkflowMoveBlockedFromError(error);
                }
              } else {
                toast.error(
                  error instanceof Error
                    ? error.message
                    : `Could not update ${picker.fieldLabel.toLowerCase()}.`
                );
              }
            } finally {
              setIsSavingResolution(false);
            }
          }}
        />
      ) : null}

      <IncompleteSubtasksDoneBlockedDialog
        open={blockedOpen}
        onOpenChange={setBlockedOpen}
        incompleteCount={incompleteSubtaskCount}
      />

      <LinkedIssuesRequireBlockedDialog
        open={Boolean(linkedIssuesBlockedMessage)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setLinkedIssuesBlockedMessage(null);
          }
        }}
        message={linkedIssuesBlockedMessage ?? ''}
      />
    </>
  );
}

function DetailRow({
  label,
  children,
}: Readonly<{ label: string; children: ReactNode }>) {
  return (
    <div className="grid grid-cols-[7rem_1fr] items-start gap-3 py-2.5">
      <span className="text-muted-foreground pt-0.5 text-sm">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function SidebarCollapsibleHeader({
  title,
  open,
  collapsedHint,
}: Readonly<{
  title: string;
  open: boolean;
  collapsedHint?: string;
}>) {
  return (
    <CardHeader className="px-4 py-3">
      <CollapsibleTrigger
        className="bg-transparent hover:bg-transparent"
        asChild
      >
        <button
          type="button"
          className="hover:bg-muted/50 flex w-full cursor-pointer items-center justify-between gap-3 rounded-md text-left transition-colors"
        >
          <div className="min-w-0">
            <CardTitle className="text-sm font-semibold">{title}</CardTitle>
            {!open && collapsedHint ? (
              <p className="text-muted-foreground mt-0.5 truncate text-xs">
                {collapsedHint}
              </p>
            ) : null}
          </div>
          <ChevronDown
            className={cn(
              'text-muted-foreground size-4 shrink-0 transition-transform',
              open && 'rotate-180'
            )}
          />
        </button>
      </CollapsibleTrigger>
    </CardHeader>
  );
}

function SidebarCollapsibleSection({
  title,
  open,
  onOpenChange,
  collapsedHint,
  contentClassName,
  children,
}: Readonly<{
  title: string;
  open: boolean;
  // eslint-disable-next-line no-unused-vars -- open-change callback
  onOpenChange: (open: boolean) => void;
  collapsedHint?: string;
  contentClassName?: string;
  children: ReactNode;
}>) {
  return (
    <Card className="border-border gap-0 py-0 shadow-none">
      <Collapsible open={open} onOpenChange={onOpenChange}>
        <SidebarCollapsibleHeader
          title={title}
          open={open}
          collapsedHint={collapsedHint}
        />
        <CollapsibleContent>
          <CardContent
            className={cn('border-t px-4 pt-1 pb-4', contentClassName)}
          >
            {children}
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}

function UserPill({
  name,
  imageUrl,
  isOnline,
  emptyLabel = 'Unassigned',
}: Readonly<{
  name?: string | null;
  imageUrl?: string | null;
  isOnline: boolean;
  emptyLabel?: string;
}>) {
  const displayName = name?.trim() || emptyLabel;

  return (
    <div className="flex items-center gap-2">
      <UserAvatar
        name={name}
        imageUrl={imageUrl}
        isOnline={isOnline}
        className="border-0"
        fallbackClassName="text-xs font-normal"
      />
      <span className="text-sm font-medium">{displayName}</span>
    </div>
  );
}

/* eslint-disable no-unused-vars */
type EditableUserFieldProps = {
  readonly name?: string | null;
  readonly imageUrl?: string | null;
  readonly isOnline: boolean;
  readonly field: 'assignee_id' | 'reporter_id';
  readonly onEdit: (field: 'assignee_id' | 'reporter_id') => void;
  readonly readOnly?: boolean;
};
/* eslint-enable no-unused-vars */

function DetailFieldEditButton({
  ariaLabel,
  onClick,
  className,
}: Readonly<{
  ariaLabel: string;
  onClick: () => void;
  className?: string;
}>) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      className={cn('cursor-pointer', className)}
      aria-label={ariaLabel}
      title={ariaLabel}
      onClick={onClick}
    >
      <PencilIcon className="size-3.5" />
    </Button>
  );
}

function EditableUserField({
  name,
  imageUrl,
  isOnline,
  field,
  onEdit,
  readOnly = false,
}: Readonly<EditableUserFieldProps>) {
  const config = WORK_ITEM_PATCH_FIELD_CONFIG[field];

  return (
    <div className="flex items-center justify-between gap-2">
      <UserPill
        name={name}
        imageUrl={imageUrl}
        isOnline={isOnline}
        emptyLabel={config.unassignedLabel ?? 'Unassigned'}
      />
      {readOnly ? null : (
        <DetailFieldEditButton
          ariaLabel={`Edit ${config.label.toLowerCase()}`}
          onClick={() => onEdit(field)}
        />
      )}
    </div>
  );
}

function EditableLabelsField({
  labels,
  onEdit,
  readOnly = false,
}: Readonly<{
  readonly labels: readonly string[];
  readonly onEdit: () => void;
  readonly readOnly?: boolean;
}>) {
  return (
    <div className="flex items-start justify-between gap-2">
      <div className="flex min-w-0 flex-wrap gap-1.5">
        {labels.length === 0 ? (
          <span className="text-muted-foreground text-sm">No labels</span>
        ) : (
          labels.map((label) => (
            <Badge key={label} variant="outline">
              {label}
            </Badge>
          ))
        )}
      </div>
      {readOnly ? null : (
        <DetailFieldEditButton
          ariaLabel="Edit labels"
          className="shrink-0"
          onClick={onEdit}
        />
      )}
    </div>
  );
}

function EditableDetailTextField({
  displayText,
  editAriaLabel,
  onEdit,
  readOnly = false,
}: Readonly<{
  readonly displayText: string;
  readonly editAriaLabel: string;
  readonly onEdit: () => void;
  readonly readOnly?: boolean;
}>) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-sm font-medium">{displayText}</span>
      {readOnly ? null : (
        <DetailFieldEditButton
          ariaLabel={editAriaLabel}
          className="shrink-0"
          onClick={onEdit}
        />
      )}
    </div>
  );
}

function EditableSprintField({
  sprintName,
  onEdit,
  readOnly = false,
}: Readonly<{
  readonly sprintName?: string | null;
  readonly onEdit: () => void;
  readonly readOnly?: boolean;
}>) {
  return (
    <EditableDetailTextField
      displayText={sprintName?.trim() || 'Backlog'}
      editAriaLabel="Edit sprint"
      onEdit={onEdit}
      readOnly={readOnly}
    />
  );
}

function EditableDueDateField({
  dueDate,
  onEdit,
  readOnly = false,
}: Readonly<{
  readonly dueDate?: string | null;
  readonly onEdit: () => void;
  readonly readOnly?: boolean;
}>) {
  return (
    <EditableDetailTextField
      displayText={formatDate(dueDate ?? null)}
      editAriaLabel="Edit due date"
      onEdit={onEdit}
      readOnly={readOnly}
    />
  );
}

function SidebarDetailsFieldsSection({
  workItem,
  detailsOpen,
  setDetailsOpen,
  detailsFields,
  assigneeIsOnline,
  reporterIsOnline,
  sprintDisplayName,
  labels,
  setActiveField,
  readOnly,
}: Readonly<{
  readonly workItem: DbWorkItem;
  readonly detailsOpen: boolean;
  readonly setDetailsOpen: Dispatch<SetStateAction<boolean>>;
  readonly detailsFields: WorkItemDetailsPreferences['detailsFields'];
  readonly assigneeIsOnline: boolean;
  readonly reporterIsOnline: boolean;
  readonly sprintDisplayName: string | null;
  readonly labels: readonly string[];
  // eslint-disable-next-line no-unused-vars -- field edit callback
  readonly setActiveField: (field: WorkItemPatchFieldId) => void;
  readonly readOnly: boolean;
}>) {
  return (
    <SidebarCollapsibleSection
      title="Details"
      open={detailsOpen}
      onOpenChange={setDetailsOpen}
    >
      {detailsFields.assignee ? (
        <DetailRow label="Assignee">
          <EditableUserField
            name={workItem.assignee?.name}
            imageUrl={workItem.assignee?.profile_picture}
            isOnline={assigneeIsOnline}
            field="assignee_id"
            onEdit={setActiveField}
            readOnly={readOnly}
          />
        </DetailRow>
      ) : null}
      {detailsFields.reporter ? (
        <DetailRow label="Reporter">
          <EditableUserField
            name={workItem.reporter?.name}
            imageUrl={workItem.reporter?.profile_picture}
            isOnline={reporterIsOnline}
            field="reporter_id"
            onEdit={setActiveField}
            readOnly={readOnly}
          />
        </DetailRow>
      ) : null}
      {detailsFields.priority ? (
        <DetailRow label="Priority">
          <PriorityBadge priority={workItem.priority} />
        </DetailRow>
      ) : null}
      {detailsFields.sprint ? (
        <DetailRow label="Sprint">
          <EditableSprintField
            sprintName={sprintDisplayName}
            onEdit={() => setActiveField('sprint_id')}
            readOnly={readOnly || Boolean(workItem.parent_id)}
          />
        </DetailRow>
      ) : null}
      {detailsFields.dueDate ? (
        <DetailRow label="Due date">
          <EditableDueDateField
            dueDate={workItem.due_date}
            onEdit={() => setActiveField('due_date')}
            readOnly={readOnly}
          />
        </DetailRow>
      ) : null}
      {detailsFields.labels ? (
        <DetailRow label="Labels">
          <EditableLabelsField
            labels={labels}
            onEdit={() => setActiveField('labels')}
            readOnly={readOnly}
          />
        </DetailRow>
      ) : null}
    </SidebarCollapsibleSection>
  );
}

function SidebarDevelopmentBlock({
  workItem,
  developmentOpen,
  setDevelopmentOpen,
  readOnly,
  currentUserRole,
}: Readonly<{
  readonly workItem: DbWorkItem;
  readonly developmentOpen: boolean;
  readonly setDevelopmentOpen: Dispatch<SetStateAction<boolean>>;
  readonly readOnly: boolean;
  readonly currentUserRole?: string | null;
}>) {
  return (
    <SidebarCollapsibleSection
      title="Development"
      open={developmentOpen}
      onOpenChange={setDevelopmentOpen}
      collapsedHint="Branches, PRs, builds, releases…"
    >
      <DevelopmentSection
        workItem={workItem}
        readOnly={readOnly}
        currentUserRole={currentUserRole}
      />

      <DetailRow label="Releases">
        <div className="space-y-2 text-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2">
              <Cloud className="text-muted-foreground size-3.5" />
              Production
            </span>
            <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-auto cursor-pointer px-0"
          >
            + Add feature flag
          </Button>
          <Button
            type="button"
            variant="link"
            size="sm"
            className="text-muted-foreground h-auto cursor-pointer px-0"
          >
            See all deployments
          </Button>
        </div>
      </DetailRow>
    </SidebarCollapsibleSection>
  );
}

function SidebarMoreFieldsBlock({
  workItem,
  moreFieldsOpen,
  setMoreFieldsOpen,
  moreFieldsItems,
  workLogs,
  onLogWorkClick,
  readOnly,
  remainingFillClassName,
  setActiveField,
}: Readonly<{
  readonly workItem: DbWorkItem;
  readonly moreFieldsOpen: boolean;
  // eslint-disable-next-line no-unused-vars -- open-change callback
  readonly setMoreFieldsOpen: (open: boolean) => void;
  readonly moreFieldsItems: WorkItemDetailsPreferences['moreFieldsItems'];
  readonly workLogs: WorkItemWorkLog[];
  readonly onLogWorkClick?: () => void;
  readonly readOnly: boolean;
  readonly remainingFillClassName: string;
  // eslint-disable-next-line no-unused-vars -- field edit callback
  readonly setActiveField: (field: WorkItemPatchFieldId) => void;
}>) {
  return (
    <SidebarCollapsibleSection
      title="More fields"
      open={moreFieldsOpen}
      onOpenChange={setMoreFieldsOpen}
      collapsedHint="Time tracking, dates, short ID…"
      contentClassName="text-muted-foreground space-y-3 pt-3 text-sm"
    >
      {moreFieldsItems.timeTracking ? (
        <WorkItemTimeTracking
          storyPoints={workItem.story_points}
          workLogs={workLogs}
          onLogWorkClick={readOnly ? undefined : onLogWorkClick}
          remainingFillClassName={remainingFillClassName}
        />
      ) : null}

      {moreFieldsItems.storyPoints ? (
        <DetailRow label="Story points">
          <EditableDetailTextField
            displayText={
              workItem.story_points == null
                ? '—'
                : String(workItem.story_points)
            }
            editAriaLabel="Edit story points"
            onEdit={() => setActiveField('story_points')}
            readOnly={readOnly}
          />
        </DetailRow>
      ) : null}

      {moreFieldsItems.shortId &&
      resolveWorkItemDisplayKey(workItem, workItem.project?.key) ? (
        <DetailRow label="Short ID">
          <Badge
            variant="outline"
            className="text-muted-foreground font-mono text-xs font-medium"
          >
            {resolveWorkItemDisplayKey(workItem, workItem.project?.key)}
          </Badge>
        </DetailRow>
      ) : null}

      {resolveWorkItemJiraKey(workItem) ? (
        <DetailRow label="Jira">
          <Badge
            variant="outline"
            className="text-muted-foreground font-mono text-xs font-medium"
          >
            {resolveWorkItemJiraKey(workItem)}
          </Badge>
        </DetailRow>
      ) : null}

      {moreFieldsItems.createdAt ? (
        <DetailRow label="Created">
          <span>{formatDate(workItem.created_at)}</span>
        </DetailRow>
      ) : null}

      {moreFieldsItems.updatedAt ? (
        <DetailRow label="Updated">
          <span>{formatDate(workItem.updated_at)}</span>
        </DetailRow>
      ) : null}

      {moreFieldsItems.resolvedAt && workItem.status === 'Done' ? (
        <DetailRow label="Resolved">
          <span>{formatDate(workItem.updated_at)}</span>
        </DetailRow>
      ) : null}
    </SidebarCollapsibleSection>
  );
}

export default function WorkItemSidebar({
  workItem,
  childStatuses = [],
  projectMembers = [],
  projectSprints = [],
  project,
  workLogs = [],
  detailsOpen,
  setDetailsOpen,
  moreFieldsOpen,
  setMoreFieldsOpen,
  preferences,
  onPreferencesChange,
  onWorkItemPatched,
  onLogWorkClick,
  readOnly = false,
  currentUserRole,
}: Readonly<{
  workItem: DbWorkItem;
  childStatuses?: readonly WorkItemStatus[];
  projectMembers?: readonly WorkItemPatchMemberOption[];
  projectSprints?: readonly WorkItemSprintOption[];
  project?: DbProject | null;
  workLogs?: WorkItemWorkLog[];
  detailsOpen: boolean;
  setDetailsOpen: Dispatch<SetStateAction<boolean>>;
  moreFieldsOpen: boolean;
  // eslint-disable-next-line no-unused-vars -- open-change callback
  setMoreFieldsOpen: (open: boolean) => void;
  preferences: WorkItemDetailsPreferences;
  // eslint-disable-next-line no-unused-vars -- preference change callback
  onPreferencesChange: (next: WorkItemDetailsPreferences) => void;
  // eslint-disable-next-line no-unused-vars -- callback signature
  onWorkItemPatched: (updated: Partial<DbWorkItem>) => void;
  onLogWorkClick?: () => void;
  readOnly?: boolean;
  currentUserRole?: string | null;
}>) {
  const { isUserOnline } = useRealtime();
  const [activeField, setActiveField] = useState<WorkItemPatchFieldId | null>(
    null
  );
  const [configureOpen, setConfigureOpen] = useState(false);
  const [developmentOpen, setDevelopmentOpen] = useState(true);
  const [additionalFieldsOpen, setAdditionalFieldsOpen] = useState(true);
  const labels = parseWorkItemLabels(workItem.labels);
  const assigneeIsOnline = Boolean(
    workItem.assignee_id && isUserOnline(workItem.assignee_id)
  );
  const reporterIsOnline = Boolean(
    workItem.reporter_id && isUserOnline(workItem.reporter_id)
  );

  const hasValidDynamicFields = useMemo(() => {
    if (!project?.attributes_config) return false;
    const validated = ProjectFieldsConfigSchema.safeParse(
      project.attributes_config
    );
    return (
      validated.success &&
      Boolean(validated.data.properties) &&
      Object.keys(validated.data.properties).length > 0
    );
  }, [project?.attributes_config]);

  const dynamicFieldValues = useMemo(() => {
    return extractDynamicFieldValues(workItem.description);
  }, [workItem.description]);

  const remainingFillClassName = useMemo(() => {
    const picker = resolveWorkItemStatePickerModel({
      workflowConfig: project?.workflow_config,
      workItemType: workItem.type,
      status: workItem.status,
      state: workItem.state,
      boardColumnId: workItem.board_column_id,
    });
    const currentOption =
      picker.options.find((option) => option.id === picker.currentStateId) ??
      null;
    return resolveStatePresentation({
      category: currentOption?.category,
      status: currentOption?.status ?? workItem.status,
      stateName: picker.currentLabel,
    }).indicatorClass;
  }, [
    project?.workflow_config,
    workItem.type,
    workItem.status,
    workItem.state,
    workItem.board_column_id,
  ]);

  const [dynamicFieldsError, setDynamicFieldsError] = useState<string | null>(
    null
  );

  const latestUpdatedAtRef = useRef(workItem.updated_at);
  const latestDescriptionRef = useRef(workItem.description);
  const mutationQueueRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    latestUpdatedAtRef.current = workItem.updated_at;
  }, [workItem.updated_at]);

  useEffect(() => {
    latestDescriptionRef.current = workItem.description;
  }, [workItem.description]);

  const handleDynamicFieldChange = useCallback(
    (key: string, value: unknown) => {
      mutationQueueRef.current = mutationQueueRef.current
        .then(async () => {
          const currentDesc = latestDescriptionRef.current;
          const currentUpdated = latestUpdatedAtRef.current;
          const updatedDescription = patchWorkItemDynamicFields(
            currentDesc,
            key,
            value
          );
          latestDescriptionRef.current =
            updatedDescription as DbWorkItem['description'];

          // Optimistically notify parent so UI updates immediately
          onWorkItemPatched({
            description: updatedDescription as DbWorkItem['description'],
          });

          const formData = new FormData();
          formData.set('description', JSON.stringify(updatedDescription));
          const res = await updateWorkItem(
            workItem.id,
            formData,
            currentUpdated
          );
          if (res.data) {
            latestUpdatedAtRef.current = res.data.updated_at;
            onWorkItemPatched({
              description: updatedDescription as DbWorkItem['description'],
              updated_at: res.data.updated_at,
            });
          }
        })
        .catch((err) => {
          const msg =
            err instanceof Error
              ? err.message
              : 'Failed to update dynamic field';
          setDynamicFieldsError(msg);
        });
    },
    [workItem.id, onWorkItemPatched]
  );

  const activeConfig = activeField
    ? WORK_ITEM_PATCH_FIELD_CONFIG[activeField]
    : null;

  let currentValue: string | null = null;
  if (activeField === 'assignee_id') {
    currentValue = workItem.assignee_id;
  } else if (activeField === 'reporter_id') {
    currentValue = workItem.reporter_id;
  } else if (activeField === 'sprint_id') {
    currentValue = workItem.sprint_id;
  } else if (activeField === 'due_date') {
    currentValue = workItem.due_date;
  } else if (activeField === 'story_points') {
    currentValue =
      workItem.story_points == null ? null : String(workItem.story_points);
  }

  const sprintDisplayName =
    workItem.sprint?.name ??
    projectSprints.find((sprint) => sprint.id === workItem.sprint_id)?.name ??
    null;

  return (
    <aside className="space-y-4 lg:col-span-2">
      <StatusDropdown
        workItemId={workItem.id}
        expectedUpdatedAt={workItem.updated_at}
        workItemStatus={workItem.status}
        workItemState={workItem.state}
        boardColumnId={workItem.board_column_id}
        childStatuses={childStatuses}
        workItemType={workItem.type}
        workflowConfig={project?.workflow_config}
        onPatched={onWorkItemPatched}
      />

      {preferences.sections.details ? (
        <SidebarDetailsFieldsSection
          workItem={workItem}
          detailsOpen={detailsOpen}
          setDetailsOpen={setDetailsOpen}
          detailsFields={preferences.detailsFields}
          assigneeIsOnline={assigneeIsOnline}
          reporterIsOnline={reporterIsOnline}
          sprintDisplayName={sprintDisplayName}
          labels={labels}
          setActiveField={setActiveField}
          readOnly={readOnly}
        />
      ) : null}

      {hasValidDynamicFields && (
        <SidebarCollapsibleSection
          title="Additional Fields"
          open={additionalFieldsOpen}
          onOpenChange={setAdditionalFieldsOpen}
          collapsedHint={`${
            Object.keys(
              (
                project?.attributes_config as {
                  properties?: Record<string, unknown>;
                }
              )?.properties || {}
            ).length
          } project fields`}
        >
          <SafeDynamicFieldsSection
            schema={project?.attributes_config}
            values={dynamicFieldValues}
            onFieldChange={handleDynamicFieldChange}
            readOnly={readOnly}
          />
        </SidebarCollapsibleSection>
      )}

      {preferences.sections.development ? (
        <SidebarDevelopmentBlock
          workItem={workItem}
          developmentOpen={developmentOpen}
          setDevelopmentOpen={setDevelopmentOpen}
          readOnly={readOnly}
          currentUserRole={currentUserRole}
        />
      ) : null}

      {preferences.sections.moreFields ? (
        <SidebarMoreFieldsBlock
          workItem={workItem}
          moreFieldsOpen={moreFieldsOpen}
          setMoreFieldsOpen={setMoreFieldsOpen}
          moreFieldsItems={preferences.moreFieldsItems}
          workLogs={workLogs}
          onLogWorkClick={onLogWorkClick}
          readOnly={readOnly}
          remainingFillClassName={remainingFillClassName}
          setActiveField={setActiveField}
        />
      ) : null}

      <div className="flex justify-end">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="cursor-pointer"
          onClick={() => setConfigureOpen(true)}
        >
          <Settings data-icon="inline-start" />
          Configure
        </Button>
      </div>

      <WorkItemDetailsConfigureDialog
        open={configureOpen}
        onOpenChange={setConfigureOpen}
        value={preferences}
        onChange={onPreferencesChange}
      />

      {activeConfig ? (
        <WorkItemFieldPatchDialog
          open={!!activeField}
          onOpenChange={(open) => {
            if (!open) {
              setActiveField(null);
            }
          }}
          workItemId={workItem.id}
          expectedUpdatedAt={workItem.updated_at}
          fieldConfig={activeConfig}
          options={projectMembers}
          sprintOptions={projectSprints}
          currentValue={currentValue}
          currentLabels={labels}
          onPatched={onWorkItemPatched}
        />
      ) : null}

      <ProjectFieldsErrorDialog
        open={Boolean(dynamicFieldsError)}
        title="Dynamic Field Update Error"
        description="Could not save the updated field value to this work item."
        error={dynamicFieldsError}
        onClose={() => setDynamicFieldsError(null)}
      />
    </aside>
  );
}

function getPrStatusColors(status: string) {
  if (status === 'merged') {
    return 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20';
  }
  if (status === 'closed') {
    return 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20';
  }
  return 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20';
}

/* eslint-disable no-unused-vars */
interface BranchesRowProps {
  branches: string[];
  branchesExpanded: boolean;
  setBranchesExpanded: (_expanded: boolean) => void;
  copiedBranchId: string | null;
  copyToClipboard: (_text: string, _id: string) => void;
}
/* eslint-enable no-unused-vars */

function BranchesRow({
  branches,
  branchesExpanded,
  setBranchesExpanded,
  copiedBranchId,
  copyToClipboard,
}: Readonly<BranchesRowProps>) {
  const branchCount = branches.length;
  return (
    <li className="space-y-2">
      <button
        type="button"
        onClick={() => setBranchesExpanded(!branchesExpanded)}
        className="hover:text-primary flex w-full cursor-pointer items-center justify-between gap-2 text-left transition-colors"
      >
        <span className="inline-flex items-center gap-2">
          <GitBranch className="text-muted-foreground size-3.5 shrink-0" />
          <span>
            {branchCount} {branchCount === 1 ? 'branch' : 'branches'}
          </span>
        </span>
        <ChevronDown
          className={cn(
            'text-muted-foreground h-3.5 w-3.5 shrink-0 transition-transform',
            branchesExpanded && 'rotate-180'
          )}
        />
      </button>
      {branchesExpanded && (
        <div className="space-y-2 pt-0.5 pl-5.5">
          {branches.length === 0 ? (
            <p className="text-muted-foreground text-xs">
              No branches linked. Link a pull request to sync branches.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {branches.map((b) => (
                <li
                  key={b}
                  className="bg-muted/40 flex items-center justify-between gap-2 rounded px-2.5 py-1 text-xs"
                >
                  <span className="truncate font-mono">{b}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={(e) => {
                      e.stopPropagation();
                      copyToClipboard(b, b);
                    }}
                    className="text-muted-foreground hover:text-foreground shrink-0 cursor-pointer"
                    aria-label={
                      copiedBranchId === b ? 'Copied' : `Copy branch ${b}`
                    }
                    title={copiedBranchId === b ? 'Copied' : 'Copy branch name'}
                  >
                    {copiedBranchId === b ? (
                      <Check className="h-3 w-3 text-emerald-500" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </li>
  );
}

/* eslint-disable no-unused-vars */
interface CommitsRowProps {
  commits: (GithubCommit & { prId: string; prNumber: number })[];
  commitsExpanded: boolean;
  setCommitsExpanded: (_expanded: boolean) => void;
}
/* eslint-enable no-unused-vars */

function CommitsRow({
  commits,
  commitsExpanded,
  setCommitsExpanded,
}: Readonly<CommitsRowProps>) {
  const commitCount = commits.length;
  return (
    <li className="space-y-2">
      <button
        type="button"
        onClick={() => setCommitsExpanded(!commitsExpanded)}
        className="hover:text-primary flex w-full cursor-pointer items-center justify-between gap-2 text-left transition-colors"
      >
        <span className="inline-flex items-center gap-2">
          <GitCommit className="text-muted-foreground size-3.5 shrink-0" />
          <span>
            {commitCount} {commitCount === 1 ? 'commit' : 'commits'}
          </span>
        </span>
        <span className="text-muted-foreground inline-flex shrink-0 items-center gap-1.5 text-xs">
          <ChevronDown
            className={cn(
              'h-3.5 w-3.5 transition-transform',
              commitsExpanded && 'rotate-180'
            )}
          />
        </span>
      </button>
      {commitsExpanded && (
        <div className="custom-scrollbar max-h-48 space-y-2 overflow-y-auto pt-0.5 pl-5.5">
          {commits.length === 0 ? (
            <p className="text-muted-foreground text-xs">No commits found.</p>
          ) : (
            <ul className="space-y-2 border-l pl-2.5">
              {commits.map((c) => (
                <li
                  key={c.sha}
                  className="space-y-0.5 font-sans text-[11px] leading-tight"
                >
                  <div className="text-muted-foreground flex items-center justify-between">
                    <span className="truncate font-semibold">{c.author}</span>
                    <span className="bg-muted/60 shrink-0 rounded px-1 font-mono text-[9px]">
                      {c.sha}
                    </span>
                  </div>
                  <p className="text-foreground line-clamp-1 font-medium">
                    {c.message}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </li>
  );
}

/* eslint-disable no-unused-vars */
interface PRsRowProps {
  prs: LinkedGithubPR[];
  prsExpanded: boolean;
  setPrsExpanded: (_expanded: boolean) => void;
  readOnly: boolean;
  onUnlink: (_prId: string) => void;
  onOpenLinkDialog: () => void;
}
/* eslint-enable no-unused-vars */

function PRsRow({
  prs,
  prsExpanded,
  setPrsExpanded,
  readOnly,
  onUnlink,
  onOpenLinkDialog,
}: Readonly<PRsRowProps>) {
  const prCount = prs.length;
  return (
    <li className="space-y-2">
      <button
        type="button"
        onClick={() => setPrsExpanded(!prsExpanded)}
        className="hover:text-primary flex w-full cursor-pointer items-center justify-between gap-2 text-left transition-colors"
      >
        <span className="inline-flex items-center gap-2">
          <GitPullRequest className="text-muted-foreground size-3.5 shrink-0" />
          <span>
            {prCount} {prCount === 1 ? 'pull request' : 'pull requests'}
          </span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1.5">
          <ChevronDown
            className={cn(
              'text-muted-foreground h-3.5 w-3.5 transition-transform',
              prsExpanded && 'rotate-180'
            )}
          />
        </span>
      </button>
      {prsExpanded && (
        <div className="space-y-2.5 pt-0.5 pl-5.5">
          {prs.length === 0 ? (
            <p className="text-muted-foreground text-xs">
              No pull requests linked.
            </p>
          ) : (
            <ul className="space-y-2">
              {prs.map((pr) => {
                return (
                  <li
                    key={pr.id}
                    className="bg-muted/10 space-y-1 rounded-md border p-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground text-[10px] font-semibold">
                        #{pr.pr_number}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Badge
                          variant="outline"
                          className={cn(
                            'px-1 py-0 text-[8px] font-bold uppercase',
                            getPrStatusColors(pr.status)
                          )}
                        >
                          {pr.status || 'open'}
                        </Badge>
                        {!readOnly && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            onClick={(e) => {
                              e.stopPropagation();
                              onUnlink(pr.id);
                            }}
                            className="text-muted-foreground hover:text-foreground shrink-0 cursor-pointer"
                            aria-label="Unlink PR"
                            title="Unlink PR"
                          >
                            <Trash className="h-3 w-3" />
                          </Button>
                        )}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <a
                        href={pr.pr_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:text-primary group line-clamp-1 inline-flex items-center gap-1 text-xs font-medium transition-colors"
                      >
                        {pr.pr_title}
                        <ExternalLink className="h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" />
                      </a>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {!readOnly && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onOpenLinkDialog}
              className="h-7 w-full py-1 text-xs"
            >
              <Plus className="mr-1 h-3 w-3" />
              Link Pull Request
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

function DevelopmentSection({
  workItem,
  readOnly = false,
  currentUserRole,
}: Readonly<{
  workItem: DbWorkItem;
  readOnly?: boolean;
  currentUserRole?: string | null;
}>) {
  const router = useRouter();
  const [githubLinks, setGithubLinks] = useState<LinkedGithubPR[]>([]);
  const [githubRepo, setGithubRepo] = useState<string | null>(null);
  const [githubStatus, setGithubStatus] = useState<WorkItemGithubConfigStatus>(
    WorkItemGithubConfigStatusEnum.connected
  );
  const [githubStatusMessage, setGithubStatusMessage] = useState<string | null>(
    null
  );
  const [loadingGithub, setLoadingGithub] = useState(false);
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);
  const [prUrlInput, setPrUrlInput] = useState('');
  const [isLinking, setIsLinking] = useState(false);
  const [copiedBranchId, setCopiedBranchId] = useState<string | null>(null);
  const [branchesExpanded, setBranchesExpanded] = useState(false);
  const [commitsExpanded, setCommitsExpanded] = useState(false);
  const [prsExpanded, setPrsExpanded] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);

  const fetchGithubLinks = useCallback(async () => {
    setLoadingGithub(true);
    try {
      const data = await getLinkedPRs(workItem.id);
      setGithubLinks(data.prs);
      setGithubRepo(data.githubRepo);
      if (data.status) {
        setGithubStatus(data.status);
      } else if (!data.githubRepo) {
        setGithubStatus(WorkItemGithubConfigStatusEnum.missing);
      } else {
        setGithubStatus(WorkItemGithubConfigStatusEnum.connected);
      }
      setGithubStatusMessage(data.message || null);
    } catch (e) {
      console.error('Failed to load GitHub PRs:', e);
      setGithubStatus(WorkItemGithubConfigStatusEnum.invalid);
      setGithubStatusMessage('Failed to load GitHub configuration.');
    } finally {
      setLoadingGithub(false);
    }
  }, [workItem.id]);

  useEffect(() => {
    void fetchGithubLinks();
  }, [fetchGithubLinks]);

  const handleLinkPRSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = prUrlInput.trim();
    if (!url) return;

    setLinkError(null);

    const githubPrRegex =
      /^(?:https?:\/\/github\.com\/)?([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+)\/pull\/(\d+)$/;
    const match = githubPrRegex.exec(url);
    if (!match) {
      setLinkError(
        'Invalid GitHub PR URL. Expected format: https://github.com/owner/repo/pull/number'
      );
      return;
    }

    const repoOwner = match[1]!;
    const repoName = match[2]!;

    if (githubRepo) {
      const [configOwner, configRepo] = githubRepo.split('/');
      if (
        !configOwner ||
        !configRepo ||
        repoOwner.toLowerCase() !== configOwner.toLowerCase() ||
        repoName.toLowerCase() !== configRepo.toLowerCase()
      ) {
        setLinkError(
          `PR does not belong to the project's configured GitHub repository: ${githubRepo}`
        );
        return;
      }
    }

    setIsLinking(true);
    try {
      await linkPR(workItem.id, url);
      setPrUrlInput('');
      setLinkDialogOpen(false);
      void fetchGithubLinks();
    } catch (err) {
      console.error(err);
      const message =
        err instanceof Error ? err.message : 'Failed to link pull request';
      setLinkError(message);
      toast.error(message);
    } finally {
      setIsLinking(false);
    }
  };

  const handleUnlinkPR = async (prId: string) => {
    try {
      await unlinkPR(workItem.id, prId);
      void fetchGithubLinks();
    } catch (err) {
      console.error(err);
      toast.error('Failed to unlink pull request');
    }
  };

  const copyToClipboard = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedBranchId(id);
      setTimeout(() => setCopiedBranchId(null), 2000);
      toast.success('Branch name copied to clipboard');
    } catch (err) {
      console.error('Failed to copy text: ', err);
    }
  };

  const branches = Array.from(
    new Set(githubLinks.map((l) => l.branch_name).filter(Boolean) as string[])
  );

  const allCommits = githubLinks.flatMap((pr) =>
    (pr.commits || []).map((c) => ({
      ...c,
      prId: pr.id,
      prNumber: pr.pr_number,
    }))
  );

  let content: React.ReactNode;

  const isConfigIssue =
    githubStatus !== WorkItemGithubConfigStatusEnum.connected || !githubRepo;
  const canUpdateConnection =
    !readOnly && isManagerOrAdmin(currentUserRole as AppRole);
  const displayMessage =
    githubStatusMessage ||
    (githubStatus ? WORK_ITEM_GITHUB_STATUS_MESSAGES[githubStatus] : null) ||
    WORK_ITEM_GITHUB_STATUS_MESSAGES[WorkItemGithubConfigStatusEnum.missing];

  let updateConnectionButton: React.ReactNode = null;
  if (canUpdateConnection) {
    updateConnectionButton = (
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          router.push(
            projectDetailHref(
              workItem.project?.key || workItem.project_id,
              'integrations'
            )
          );
        }}
        className="h-8 cursor-pointer px-4 text-xs"
      >
        Update Connection
      </Button>
    );
  } else if (!readOnly) {
    updateConnectionButton = (
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled
        title="Only project Admins and Managers can update GitHub connection"
        className="h-8 cursor-not-allowed px-4 text-xs opacity-50"
      >
        Update Connection
      </Button>
    );
  }

  if (loadingGithub) {
    content = (
      <div className="flex justify-center py-4">
        <Loader2 className="text-muted-foreground h-5 w-5 animate-spin" />
      </div>
    );
  } else if (isConfigIssue) {
    content = (
      <div className="bg-muted/5 my-1 flex flex-col items-center justify-center space-y-2.5 rounded-md border border-dashed p-4 text-center">
        <p className="text-muted-foreground text-xs font-medium">
          {displayMessage}
        </p>
        {updateConnectionButton}
      </div>
    );
  } else {
    content = (
      <ul className="space-y-3.5 text-sm">
        <BranchesRow
          branches={branches}
          branchesExpanded={branchesExpanded}
          setBranchesExpanded={setBranchesExpanded}
          copiedBranchId={copiedBranchId}
          copyToClipboard={copyToClipboard}
        />
        <CommitsRow
          commits={allCommits}
          commitsExpanded={commitsExpanded}
          setCommitsExpanded={setCommitsExpanded}
        />
        <PRsRow
          prs={githubLinks}
          prsExpanded={prsExpanded}
          setPrsExpanded={setPrsExpanded}
          readOnly={readOnly}
          onUnlink={handleUnlinkPR}
          onOpenLinkDialog={() => setLinkDialogOpen(true)}
        />
        {/* Builds Row */}
        <li className="flex items-center justify-between gap-2 text-sm">
          <span className="inline-flex items-center gap-2">
            <Rocket className="text-muted-foreground size-3.5 shrink-0" />
            <span>{githubLinks.length > 0 ? '1 build' : '0 builds'}</span>
          </span>
          {githubLinks.length > 0 ? (
            <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <span className="text-muted-foreground shrink-0 text-xs">—</span>
          )}
        </li>
      </ul>
    );
  }

  return (
    <div className="py-2.5">
      {content}

      <Dialog
        open={linkDialogOpen}
        onOpenChange={(open) => {
          setLinkDialogOpen(open);
          if (!open) {
            setLinkError(null);
            setPrUrlInput('');
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <form onSubmit={handleLinkPRSubmit}>
            <DialogHeader>
              <DialogTitle>Link GitHub Pull Request</DialogTitle>
              <DialogDescription>
                Paste the GitHub Pull Request URL to link it to this work item.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              {linkError && <FormStatusAlerts error={linkError} />}
              <div className="space-y-2">
                <Input
                  placeholder="https://github.com/owner/repo/pull/123"
                  value={prUrlInput}
                  onChange={(e) => {
                    setPrUrlInput(e.target.value);
                    if (linkError) setLinkError(null);
                  }}
                  disabled={isLinking}
                  required
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setPrUrlInput('');
                  setLinkDialogOpen(false);
                  setLinkError(null);
                }}
                disabled={isLinking}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isLinking}>
                {isLinking && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Link Pull Request
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
