'use client';

import { useEffect, useState } from 'react';
import { toast } from '@repo/ui/components/ui/sonner';
import { delay } from '@/app/_shared/utility';
import { resolveWorkItemDisplayKey } from '@/app/work-items/_helpers/work-item-key';
import { WorkItemActionDialog } from '@/app/work-items/_components/work-item-details/work-item-action-dialog';
import { FormStatusAlerts } from '@/app/work-items/_components/work-item-form/work-item-form-alerts';
import { patchWorkItemParentId } from '@/app/work-items/_helpers/patch-work-item-parent';
import type { DbWorkItem } from '@/app/work-items/_services/work-items.reads.server';
import type { WorkItemType } from '@repo/types';
import { Label } from '@repo/ui/components/ui/label';
import { SearchableSelect } from '@/components/searchable-select';

type LinkableWorkItemOption = Pick<
  DbWorkItem,
  'id' | 'title' | 'type' | 'updated_at'
>;

/* eslint-disable no-unused-vars */
type WorkItemLinkSubtaskDialogProps = {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly parentWorkItemId: string;
  readonly parentType: WorkItemType;
  /** Catalog display name for `parentType` (falls back to key). */
  readonly parentTypeLabel?: string;
  readonly childType: WorkItemType;
  /** Catalog display name for `childType` (falls back to key). */
  readonly childTypeLabel?: string;
  readonly candidates: readonly LinkableWorkItemOption[];
  readonly onLinked: () => void;
};
/* eslint-enable no-unused-vars */

export function WorkItemLinkSubtaskDialog({
  open,
  onOpenChange,
  parentWorkItemId,
  parentType,
  parentTypeLabel,
  childType,
  childTypeLabel,
  candidates,
  onLinked,
}: Readonly<WorkItemLinkSubtaskDialogProps>) {
  const parentLabel = parentTypeLabel ?? parentType;
  const childLabel = childTypeLabel ?? childType;
  const [selectedId, setSelectedId] = useState('');
  const [isPending, setIsPending] = useState(false);
  const [alert, setAlert] = useState<{
    success: string | null;
    error: string | null;
  } | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    setSelectedId('');
    setAlert(null);
    setIsPending(false);
  }, [open]);

  const handleSave = async () => {
    if (!selectedId) {
      setAlert({
        success: null,
        error: `Please select a ${childType} to link.`,
      });
      return;
    }

    const selected = candidates.find((item) => item.id === selectedId);
    if (!selected) {
      setAlert({
        success: null,
        error: `Please select a ${childType} to link.`,
      });
      return;
    }

    setIsPending(true);
    setAlert(null);

    try {
      await patchWorkItemParentId(
        selectedId,
        parentWorkItemId,
        selected.updated_at
      );

      setAlert({ success: 'Subtask linked successfully.', error: null });
      await delay();
      toast.success('Subtask linked');
      onLinked();
      onOpenChange(false);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to link subtask.';
      setAlert({ success: null, error: message });
    } finally {
      setIsPending(false);
    }
  };

  return (
    <WorkItemActionDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Link Subtask"
      description={`Link an existing ${childLabel} under this ${parentLabel}.`}
      isPending={isPending}
      onSubmit={() => {
        handleSave().catch(() => {});
      }}
      submitLabel="Link"
      pendingLabel="Linking..."
      submitDisabled={candidates.length === 0}
    >
      <div className="space-y-2">
        <Label htmlFor="link-subtask-work-item">{childLabel}</Label>
        {candidates.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No unparented {childLabel} items in this project to link.
          </p>
        ) : (
          <SearchableSelect
            id="link-subtask-work-item"
            value={selectedId}
            onValueChange={setSelectedId}
            disabled={isPending}
            placeholder={`Search ${childType}…`}
            options={candidates.map((item) => {
              const itemKey = resolveWorkItemDisplayKey(item);
              return {
                value: item.id,
                label: itemKey ? `${itemKey} — ${item.title}` : item.title,
              };
            })}
            emptyText={`No matching ${childType} items.`}
          />
        )}
      </div>

      <FormStatusAlerts error={alert?.error} success={alert?.success} />
    </WorkItemActionDialog>
  );
}
