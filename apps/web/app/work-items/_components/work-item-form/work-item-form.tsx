'use client';

import {
  DEFAULT_WORK_ITEM_PRIORITY,
  WORK_ITEM_PRIORITIES,
  WORK_ITEM_TYPES,
  getAllowedParentType,
  parseWorkItemLabels,
  normalizeProjectWorkItemTypeDefs,
  resolveProjectTypeKeys,
  workItemTypeDisplayName,
  type WorkItemPriority,
  type WorkItemStatus,
  type WorkItemType,
} from '@repo/types';
import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@repo/ui/components/ui/button';
import { useSoftInvalidateHoldAutoRefresh } from '@/lib/soft-invalidate/use-soft-invalidate-hold-auto-refresh';
import { useSoftInvalidateProject } from '@/lib/soft-invalidate/use-soft-invalidate-project';
import { DialogFooter } from '@repo/ui/components/ui/dialog';
import { Loader2 } from '@repo/ui/lib/icons';
import { cn } from '@repo/ui/lib/utils';
import {
  HIERARCHY_TYPE_CHANGE_CODE,
  type ProjectWorkflowConfig,
} from '@repo/types/api/v1';
import { User as DbUser } from '@/app/users/_services/users.mutations.client';
import { DbWorkItem } from '@/app/work-items/_services/work-items.reads.server';
import {
  createWorkItem,
  updateWorkItem,
} from '@/app/work-items/_services/work-items.mutations.client';
import {
  getWorkItemById,
  listParentCandidateWorkItems,
} from '@/app/work-items/_services/work-items.reads.client';
import { FormStatusAlerts } from '@/app/work-items/_components/work-item-form/work-item-form-alerts';
import { WorkItemFormClassicFields } from '@/app/work-items/_components/work-item-form/work-item-form-classic';
import { WorkItemFormModernFields } from '@/app/work-items/_components/work-item-form/work-item-form-modern';
import { WorkItemTypeChangeDetachDialog } from '@/app/work-items/_components/work-item-form/work-item-type-change-detach-dialog';
import type { WorkItemCreateFormMode } from '@/app/work-items/_helpers/work-item-create-form-preference';
import type { WorkItemFormDialogLayout } from '@/app/work-items/_components/work-item-form/work-item-form-dialog-layout';
import { Project as DbProject } from '@/app/projects/_services/projects.mutations.client';
import { useProjectMembers } from '@/app/work-items/_hooks/use-project-members';
import { useProjectSprints } from '@/app/work-items/_hooks/use-project-sprints';
import type { WorkItemSprintOption } from '@/app/work-items/_helpers/work-item-sprint';
import { delay } from '@/app/_shared/utility';
import { resolveWorkItemDisplayKey } from '@/app/work-items/_helpers/work-item-key';
import { ResponseDTO } from '@repo/types/connection';
import { useOptimisticLock } from '@/components/optimistic-lock/optimistic-lock-provider';
import { runLockedMutationOrThrow } from '@/lib/optimistic-lock/run-locked-mutation';
import type { SearchableSelectOption } from '@/components/searchable-select';
import { ApiError } from '@/lib/api/api-fetch.helper';

type WorkItemFormMember = Pick<DbUser, 'id' | 'name' | 'email'>;

function isHierarchyTypeChangeConflict(
  error: unknown,
  alreadyDetaching: boolean
): error is ApiError {
  return (
    !alreadyDetaching &&
    error instanceof ApiError &&
    error.code === HIERARCHY_TYPE_CHANGE_CODE
  );
}

function formErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

export interface WorkItemFormProps {
  onClose?: () => void;
  // eslint-disable-next-line no-unused-vars
  onSuccess: (workItem: DbWorkItem) => void;
  projects: DbProject[];
  itemToEdit?: DbWorkItem | null;
  projectMembers: readonly WorkItemFormMember[];
  /** When true, project select is disabled (value still submitted). */
  lockProject?: boolean;
  /** When set, assignee select is disabled and defaults to this user on create. */
  lockAssigneeId?: string;
  /** Parent work item for subtask create (submitted as parent_id). */
  parentId?: string | null;
  /** When true, parent cannot be changed (e.g. create-subtask from details). */
  lockParent?: boolean;
  /** Restrict selectable types (defaults to all work-item types). */
  allowedTypes?: readonly WorkItemType[];
  /** When true, type select is disabled (value still submitted). */
  lockType?: boolean;
  /**
   * Direct child count when editing. Used to confirm detach-before-type-change
   * (#482). When omitted, the API 409 path still prompts after submit.
   */
  childCount?: number;
  /** Initial / locked status for create (e.g. board column). */
  defaultStatus?: WorkItemStatus;
  /** When true, status is fixed and submitted via hidden input. */
  lockStatus?: boolean;
  /** Optional sprint for create (e.g. board sprint filter). */
  defaultSprintId?: string | null;
  /** Optional sprint list when skipping network fetch (charts mocks). */
  projectSprints?: readonly WorkItemSprintOption[];
  /** Pre-filled due date for create (YYYY-MM-DD). */
  defaultDueDate?: string;
  /** When true, due date is fixed on create (value still submitted). */
  lockDueDate?: boolean;
  /**
   * Form layout preference (classic | modern). Applies to create and edit.
   * Defaults to classic when omitted.
   */
  createFormMode?: WorkItemCreateFormMode;
  /**
   * Dialog chrome layout from {@link WorkItemFormDialog}. Expanded (`fullscreen`)
   * and floating use a vertical label+control list; center uses compact pills.
   */
  dialogLayout?: WorkItemFormDialogLayout;
  /**
   * When set, skips API create/update and uses this handler instead
   * (charts mock board / local-only demos). Still calls `onSuccess`.
   */
  // eslint-disable-next-line no-unused-vars -- local mutate signature
  localMutate?: (args: {
    mode: 'create' | 'update';
    formData: FormData;
    itemToEdit: DbWorkItem | null;
  }) => Promise<DbWorkItem> | DbWorkItem;
  /**
   * Keep the provided `projectMembers` list and skip fetching members for the
   * selected project (charts sample projects are not real API ids).
   */
  preferProvidedMembers?: boolean;
  /**
   * Keep the provided `projectSprints` list and skip fetching sprints for the
   * selected project (charts sample projects are not real API ids).
   */
  preferProvidedSprints?: boolean;
  /**
   * Pin form actions to the bottom (calendar day-sheet create). Scrolls fields
   * above a sticky footer with equal top/bottom/right padding. Status alerts
   * always sit in a tray above the footer (even when this is false).
   */
  stickyActions?: boolean;
}

const taskTypes = WORK_ITEM_TYPES;
const ALERT_DISMISS_MS = 5000;

function LockedDueDateInput({
  isEditMode,
  lockDueDate,
  dueDate,
}: Readonly<{
  isEditMode: boolean;
  lockDueDate: boolean;
  dueDate: string;
}>) {
  if (isEditMode || !lockDueDate || !dueDate) {
    return null;
  }
  return <input type="hidden" name="due_date" value={dueDate} />;
}

function isWorkItemPriority(value: string): value is WorkItemPriority {
  return (WORK_ITEM_PRIORITIES as readonly string[]).includes(value);
}

function isWorkItemType(value: string): value is WorkItemType {
  return value.trim().length > 0;
}

function keepOrClearParentId(
  current: string,
  options: readonly SearchableSelectOption[]
): string {
  if (current && options.some((option) => option.value === current)) {
    return current;
  }
  return '';
}

const SubmitButtonText = ({
  isPending,
  isEditMode,
  modernCreate,
}: Readonly<{
  isPending: boolean;
  isEditMode: boolean;
  modernCreate: boolean;
}>) => {
  if (isPending) {
    return (
      <>
        <Loader2 className="animate-spin" />
        {isEditMode ? 'Saving...' : 'Creating...'}
      </>
    );
  }

  if (isEditMode) {
    return 'Save Changes';
  }

  return modernCreate ? 'Create' : 'Create Work Item';
};

function resolveAvailableTypes(
  explicitAllowedTypes?: readonly WorkItemType[] | null,
  projectConfig?: ProjectWorkflowConfig | null
): readonly WorkItemType[] {
  if (explicitAllowedTypes && explicitAllowedTypes.length > 0) {
    return explicitAllowedTypes;
  }
  const fromConfig = resolveProjectTypeKeys(projectConfig?.work_item_types);
  if (fromConfig.length > 0) {
    return fromConfig;
  }
  return taskTypes;
}

function resolveAllowedParentType(
  type: string,
  parentLocked: boolean,
  availableTypes: readonly WorkItemType[],
  hierarchy?: Record<string, string | null> | null,
  typeDefs?: ReturnType<typeof normalizeProjectWorkItemTypeDefs> | null
): WorkItemType | null {
  if (!isWorkItemType(type) || parentLocked) {
    return null;
  }
  return getAllowedParentType(type, availableTypes, hierarchy, typeDefs);
}

export function WorkItemForm({
  onClose,
  onSuccess,
  itemToEdit = null,
  projectMembers,
  projects,
  lockProject = false,
  lockAssigneeId,
  parentId: lockedParentId = null,
  lockParent = false,
  allowedTypes,
  lockType = false,
  childCount = 0,
  defaultStatus,
  lockStatus = false,
  defaultSprintId = null,
  projectSprints = [],
  defaultDueDate,
  lockDueDate = false,
  createFormMode = 'classic',
  dialogLayout = 'center',
  localMutate,
  preferProvidedMembers = false,
  preferProvidedSprints = false,
  stickyActions = false,
}: Readonly<WorkItemFormProps>) {
  const { handleMutationError } = useOptimisticLock();
  const isEditMode = itemToEdit !== null;
  const useModernLayout = createFormMode === 'modern';
  const parentLocked = lockParent;
  const initialParentId = lockParent
    ? (lockedParentId ?? '')
    : (itemToEdit?.parent_id ?? lockedParentId ?? '');

  const [isPending, setPending] = useState(false);
  const [state, setState] = useState<{
    success: string | null;
    error: string | null;
  } | null>(null);
  const [projectId, setProjectId] = useState(
    itemToEdit?.project_id ?? (lockProject ? (projects[0]?.id ?? '') : '')
  );
  useSoftInvalidateHoldAutoRefresh(true);
  useSoftInvalidateProject(projectId || null);

  const selectedProject = projects.find((p) => p.id === projectId);
  const projectWorkflowConfig = selectedProject?.workflow_config as
    ProjectWorkflowConfig | null | undefined;
  const availableTypes = resolveAvailableTypes(
    allowedTypes,
    projectWorkflowConfig
  );
  const typeDefs = normalizeProjectWorkItemTypeDefs(
    projectWorkflowConfig?.work_item_types
  );
  const typeLocked = lockType || availableTypes.length === 1;

  const [assigneeId, setAssigneeId] = useState(
    itemToEdit?.assignee_id ?? lockAssigneeId ?? ''
  );
  const [sprintId, setSprintId] = useState(
    itemToEdit?.sprint_id ?? defaultSprintId ?? ''
  );
  const [type, setType] = useState(
    itemToEdit?.type ?? (typeLocked ? (availableTypes[0] ?? '') : '')
  );
  const [detachChildren, setDetachChildren] = useState(false);
  const [pendingType, setPendingType] = useState<string | null>(null);
  const [typeChangeChildCount, setTypeChangeChildCount] = useState(childCount);
  const [typeChangeDialogOpen, setTypeChangeDialogOpen] = useState(false);
  const [pendingFormData, setPendingFormData] = useState<FormData | null>(null);

  useEffect(() => {
    if (
      availableTypes.length > 0 &&
      type &&
      !availableTypes.includes(type as WorkItemType)
    ) {
      setType(availableTypes[0] ?? '');
    }
  }, [availableTypes, type]);

  useEffect(() => {
    if (typeLocked && availableTypes[0] && type !== availableTypes[0]) {
      setType(availableTypes[0]);
    }
  }, [typeLocked, availableTypes, type]);

  const [priority, setPriority] = useState<WorkItemPriority>(() => {
    const existing = itemToEdit?.priority;
    if (existing && isWorkItemPriority(existing)) {
      return existing;
    }
    return DEFAULT_WORK_ITEM_PRIORITY;
  });
  const [parentId, setParentId] = useState(initialParentId);
  const [parentOptions, setParentOptions] = useState<SearchableSelectOption[]>(
    []
  );
  const [parentOptionsLoading, setParentOptionsLoading] = useState(false);
  const lockAssignee = Boolean(lockAssigneeId);
  const statusValue: WorkItemStatus | '' =
    itemToEdit?.status ?? defaultStatus ?? '';
  const dueDateDefault =
    itemToEdit?.due_date?.split('T')[0] ?? defaultDueDate ?? '';

  const { members: currentMembers, isLoading: assigneeOptionsLoading } =
    useProjectMembers({
      projectId,
      projectMembers,
      assigneeId,
      lockAssignee,
      preferProvidedMembers,
      onAssigneeChange: (val) => setAssigneeId(val ?? ''),
    });

  const { sprints: currentSprints, isLoading: sprintOptionsLoading } =
    useProjectSprints({
      projectId,
      providedSprints: projectSprints,
      sprintId,
      preferProvidedSprints: preferProvidedSprints || preferProvidedMembers,
      onSprintChange: (val) => setSprintId(val ?? ''),
    });

  const allowedParentType = resolveAllowedParentType(
    type,
    parentLocked,
    availableTypes,
    projectWorkflowConfig?.hierarchy,
    typeDefs
  );

  const effectiveParentId = parentLocked
    ? (lockedParentId ?? parentId)
    : parentId;
  const lockSprintFromParent = Boolean(
    effectiveParentId || itemToEdit?.parent_id
  );

  useEffect(() => {
    if (parentLocked) {
      return;
    }
    if (!projectId || !allowedParentType) {
      setParentOptions([]);
      setParentId('');
      return;
    }

    let cancelled = false;
    setParentOptionsLoading(true);

    const loadParents = async () => {
      try {
        const items = await listParentCandidateWorkItems({
          projectId,
          parentType: allowedParentType,
          excludeId: itemToEdit?.id,
        });
        if (cancelled) {
          return;
        }
        const options = items.map((item) => {
          const itemKey = resolveWorkItemDisplayKey(item);
          return {
            value: item.id,
            label: itemKey ? `${itemKey} · ${item.title}` : item.title,
          };
        });
        setParentOptions(options);
        setParentId((current) => keepOrClearParentId(current, options));
      } catch {
        if (!cancelled) {
          setParentOptions([]);
        }
      } finally {
        if (!cancelled) {
          setParentOptionsLoading(false);
        }
      }
    };

    loadParents().catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [allowedParentType, itemToEdit?.id, parentLocked, projectId, type]);

  useEffect(() => {
    if (!effectiveParentId) {
      return;
    }
    let cancelled = false;
    getWorkItemById(effectiveParentId)
      .then((parent) => {
        if (!cancelled) {
          setSprintId(parent.sprint_id ?? '');
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [effectiveParentId]);

  useEffect(() => {
    if (!useModernLayout || !state?.error) {
      return;
    }
    const timer = globalThis.setTimeout(() => {
      setState((current) => (current ? { ...current, error: null } : current));
    }, ALERT_DISMISS_MS);
    return () => globalThis.clearTimeout(timer);
  }, [useModernLayout, state?.error]);

  const handleTypeChange = (nextType: string) => {
    if (
      isEditMode &&
      itemToEdit &&
      nextType !== itemToEdit.type &&
      childCount > 0 &&
      !detachChildren
    ) {
      setPendingType(nextType);
      setTypeChangeChildCount(childCount);
      setTypeChangeDialogOpen(true);
      return;
    }
    if (nextType === itemToEdit?.type) {
      setDetachChildren(false);
    }
    setType(nextType);
  };

  const openTypeChangeDialogFromConflict = (
    formData: FormData,
    error: ApiError
  ) => {
    setPendingFormData(formData);
    setPendingType(String(formData.get('type') ?? type));
    setTypeChangeChildCount(error.childCount ?? childCount);
    setTypeChangeDialogOpen(true);
  };

  const mutateExistingWorkItem = async (formData: FormData) => {
    if (!itemToEdit) {
      return null;
    }
    const expectedUpdatedAt = itemToEdit.updated_at;
    return await runLockedMutationOrThrow({
      mutate: () => updateWorkItem(itemToEdit.id, formData, expectedUpdatedAt),
      handleMutationError,
      entityType: 'work_item',
      entityId: itemToEdit.id,
      expectedUpdatedAt,
      pendingFields: Object.fromEntries(formData.entries()),
    });
  };

  const submitWorkItem = async (
    formData: FormData
  ): Promise<ResponseDTO<DbWorkItem> | 'hierarchy-dialog' | null> => {
    const isUpdate = isEditMode && itemToEdit;

    if (localMutate) {
      const data = await localMutate({
        mode: isUpdate ? 'update' : 'create',
        formData,
        itemToEdit: isUpdate ? itemToEdit : null,
      });
      return { data, error: null };
    }

    if (isUpdate) {
      try {
        return await mutateExistingWorkItem(formData);
      } catch (error) {
        if (isHierarchyTypeChangeConflict(error, detachChildren)) {
          openTypeChangeDialogFromConflict(formData, error);
          return 'hierarchy-dialog';
        }
        throw error;
      }
    }

    return await createWorkItem(formData);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    setState(null);

    const formData = new FormData(event.currentTarget);
    if (detachChildren) {
      formData.set('detachChildren', 'true');
    }

    try {
      const response = await submitWorkItem(formData);
      if (response === 'hierarchy-dialog' || !response) {
        return;
      }

      setState({
        success: isEditMode
          ? 'Work item updated successfully.'
          : 'Work item created successfully.',
        error: null,
      });

      await delay();
      onSuccess(response.data!);
    } catch (error) {
      setState({ success: null, error: formErrorMessage(error) });
    } finally {
      setPending(false);
    }
  };

  const retryUpdateWithDetach = async () => {
    if (!itemToEdit) {
      return;
    }
    setDetachChildren(true);
    if (pendingType) {
      setType(pendingType);
    }
    setPending(true);
    setState(null);
    try {
      if (!pendingFormData) {
        // Type was confirmed before submit — wait for next submit.
        setPendingFormData(null);
        setPendingType(null);
        return;
      }

      const formData = pendingFormData;
      formData.set('detachChildren', 'true');
      if (pendingType) {
        formData.set('type', pendingType);
      }

      const response = await mutateExistingWorkItem(formData);
      if (!response) {
        return;
      }
      setState({
        success: 'Work item updated successfully.',
        error: null,
      });
      await delay();
      onSuccess(response.data!);
    } catch (error) {
      setState({ success: null, error: formErrorMessage(error) });
    } finally {
      setPending(false);
      setPendingFormData(null);
      setPendingType(null);
    }
  };

  const fieldProps = {
    projects,
    projectMembers: currentMembers,
    availableTypes,
    typeDefs,
    projectId,
    assigneeId,
    sprintId,
    sprintOptions: currentSprints,
    sprintOptionsLoading,
    assigneeOptionsLoading,
    type,
    priority,
    parentId: effectiveParentId,
    parentOptions,
    parentOptionsLoading,
    parentTypeLabel: allowedParentType
      ? workItemTypeDisplayName(allowedParentType, typeDefs)
      : null,
    lockParent: parentLocked,
    lockSprintFromParent,
    lockProject,
    lockAssignee,
    typeLocked,
    lockStatus,
    status: statusValue,
    onProjectIdChange: setProjectId,
    onAssigneeIdChange: setAssigneeId,
    onSprintIdChange: setSprintId,
    onTypeChange: handleTypeChange,
    onPriorityChange: setPriority,
    onParentIdChange: setParentId,
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={cn(
        'flex min-h-0 flex-1 flex-col overflow-hidden',
        stickyActions ? 'h-full' : 'justify-between space-y-4'
      )}
    >
      <LockedDueDateInput
        isEditMode={isEditMode}
        lockDueDate={lockDueDate}
        dueDate={dueDateDefault}
      />
      {detachChildren ? (
        <input type="hidden" name="detachChildren" value="true" />
      ) : null}

      <WorkItemTypeChangeDetachDialog
        open={typeChangeDialogOpen}
        onOpenChange={(open) => {
          setTypeChangeDialogOpen(open);
          if (!open) {
            setPendingType(null);
            if (!detachChildren) {
              setPendingFormData(null);
            }
          }
        }}
        fromType={itemToEdit?.type ?? type}
        toType={pendingType ?? type}
        childCount={typeChangeChildCount}
        onConfirmDetach={() => {
          if (pendingFormData) {
            void retryUpdateWithDetach();
            return;
          }
          if (pendingType) {
            setDetachChildren(true);
            setType(pendingType);
            setPendingType(null);
          }
        }}
      />

      <div
        className={cn(
          'no-scrollbar min-h-0 flex-1 space-y-4 overflow-y-auto',
          // Horizontal padding keeps focus rings / borders from clipping under overflow.
          stickyActions ? 'p-6 pb-4' : 'px-1 py-0.5'
        )}
      >
        {useModernLayout ? (
          <WorkItemFormModernFields
            {...fieldProps}
            dialogLayout={dialogLayout}
            titleDefault={itemToEdit?.title ?? ''}
            dueDateDefault={dueDateDefault}
            lockDueDate={!isEditMode && lockDueDate}
            storyPointsDefault={itemToEdit?.story_points ?? null}
            labelsDefault={parseWorkItemLabels(itemToEdit?.labels)}
            descriptionDefault={itemToEdit?.description ?? null}
          />
        ) : (
          <WorkItemFormClassicFields
            {...fieldProps}
            titleDefault={itemToEdit?.title ?? ''}
            dueDateDefault={dueDateDefault}
            lockDueDate={!isEditMode && lockDueDate}
            storyPointsDefault={itemToEdit?.story_points ?? null}
            labelsDefault={parseWorkItemLabels(itemToEdit?.labels)}
            descriptionDefault={itemToEdit?.description ?? null}
          />
        )}
      </div>

      <div
        className={cn(
          'shrink-0 space-y-2',
          stickyActions ? 'px-6' : undefined,
          (state?.error || state?.success) && 'pb-2'
        )}
      >
        <FormStatusAlerts error={state?.error} success={state?.success} />
      </div>

      <DialogFooter
        className={cn(
          'mt-auto shrink-0 border-0 bg-transparent',
          stickyActions && 'mx-0 mb-0 rounded-none px-6 py-4'
        )}
      >
        {onClose ? (
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            onClick={onClose}
          >
            Cancel
          </Button>
        ) : null}
        <Button type="submit">
          <SubmitButtonText
            isPending={isPending}
            isEditMode={isEditMode}
            modernCreate={useModernLayout}
          />
        </Button>
      </DialogFooter>
    </form>
  );
}
