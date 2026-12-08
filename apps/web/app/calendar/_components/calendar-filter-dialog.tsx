'use client';

import { useEffect, useMemo, useState } from 'react';
import { ALL_OPTION } from '@/app/_shared/values';
import { buildSprintFilterOptionsForQuery } from '@/app/board/_services/board.defaults.shared';
import type { BoardDefaultsPreference } from '@/app/board/_helpers/board-defaults-storage';
import type { Project } from '@/app/projects/_services/projects.mutations.client';
import type { Sprint } from '@/app/sprints/_services/sprints.mutations.client';
import type { User } from '@/app/users/_services/users.mutations.client';
import { collectWorkItemTypeFilterOptions } from '@/app/work-items/_helpers/collect-work-item-type-filter-options';
import {
  FilterDialogShell,
  FilterOptionsChecklistPane,
  filterDialogOptionsBySearch,
  type FilterDialogNavField,
  type FilterDialogOption,
} from '@/components/filter-dialog-shell';
import { useSoftInvalidateUserId } from '@/components/soft-invalidate/soft-invalidate-provider';
import { QUERY_FILTER_ALL_VALUE } from '@/hooks/use-query-filter';

export type CalendarFilterDraft = {
  readonly project: string;
  readonly sprint: string;
  readonly assignee: string;
  readonly type: string;
};

type CalendarFilterDialogProps = {
  readonly projects: readonly Project[];
  readonly sprints: readonly Sprint[];
  readonly users: readonly User[];
  readonly projectValue: string;
  readonly sprintValue: string;
  readonly assigneeValue: string;
  readonly typeValue: string;
  readonly allowAllFilters: boolean;
  readonly hasActiveFilters: boolean;
  // eslint-disable-next-line no-unused-vars -- apply staged filters
  readonly onApplyFilters: (draft: CalendarFilterDraft) => void;
  readonly onSaveWorkspaceDefaults?: (
    // eslint-disable-next-line no-unused-vars -- callback signature
    preference: BoardDefaultsPreference | null
  ) => void;
};

const CALENDAR_FILTER_FIELDS = [
  { id: 'sprint', label: 'Sprint', searchPlaceholder: 'Search sprints' },
  { id: 'assignee', label: 'Assignee', searchPlaceholder: 'Search assignees' },
  { id: 'type', label: 'Type', searchPlaceholder: 'Search types' },
] as const satisfies ReadonlyArray<
  FilterDialogNavField & { readonly searchPlaceholder: string }
>;

type CalendarFilterFieldId = (typeof CALENDAR_FILTER_FIELDS)[number]['id'];

const ALL_LABELS: Record<CalendarFilterFieldId, string> = {
  sprint: 'All sprints',
  assignee: 'All assignees',
  type: 'All types',
};

export function CalendarFilterDialog({
  projects,
  sprints,
  users,
  projectValue,
  sprintValue,
  assigneeValue,
  typeValue,
  allowAllFilters,
  hasActiveFilters,
  onApplyFilters,
}: Readonly<CalendarFilterDialogProps>) {
  const userId = useSoftInvalidateUserId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<CalendarFilterDraft>({
    project: projectValue || QUERY_FILTER_ALL_VALUE,
    sprint: sprintValue || QUERY_FILTER_ALL_VALUE,
    assignee: assigneeValue,
    type: typeValue,
  });
  const [activeFieldId, setActiveFieldId] =
    useState<CalendarFilterFieldId>('sprint');
  const [optionSearch, setOptionSearch] = useState('');

  useEffect(() => {
    if (!open) {
      return;
    }
    setDraft({
      project: projectValue || QUERY_FILTER_ALL_VALUE,
      sprint: sprintValue || QUERY_FILTER_ALL_VALUE,
      assignee: assigneeValue,
      type: typeValue,
    });
    setOptionSearch('');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- open transition only
  }, [open]);

  useEffect(() => {
    setOptionSearch('');
  }, [activeFieldId]);

  const activeField =
    CALENDAR_FILTER_FIELDS.find((field) => field.id === activeFieldId) ??
    CALENDAR_FILTER_FIELDS[0];

  const options: FilterDialogOption[] = useMemo(() => {
    switch (activeFieldId) {
      case 'sprint':
        return buildSprintFilterOptionsForQuery(
          sprints,
          draft.project,
          QUERY_FILTER_ALL_VALUE
        );
      case 'assignee':
        return users.map((user) => ({
          value: user.id,
          label: user.name,
        }));
      case 'type':
        return collectWorkItemTypeFilterOptions({
          projects,
          projectId:
            draft.project && draft.project !== QUERY_FILTER_ALL_VALUE
              ? draft.project
              : null,
          userId,
        });
      default:
        return [];
    }
  }, [activeFieldId, draft.project, projects, sprints, users, userId]);

  const filteredOptions = filterDialogOptionsBySearch(options, optionSearch);

  const selectedValue = draft[activeFieldId];
  const showAllOption =
    activeFieldId === 'assignee' || activeFieldId === 'type' || allowAllFilters;

  const applySelection = (value: string) => {
    setDraft((current) => ({ ...current, [activeFieldId]: value }));
  };

  const clearActiveField = () => {
    if (!showAllOption) {
      return;
    }
    const clearValue =
      activeFieldId === 'assignee' || activeFieldId === 'type'
        ? ALL_OPTION
        : QUERY_FILTER_ALL_VALUE;
    setDraft((current) => ({ ...current, [activeFieldId]: clearValue }));
  };

  const emptyDraft = (): CalendarFilterDraft => ({
    project: draft.project,
    sprint: allowAllFilters ? QUERY_FILTER_ALL_VALUE : draft.sprint,
    assignee: ALL_OPTION,
    type: ALL_OPTION,
  });

  return (
    <FilterDialogShell
      open={open}
      onOpenChange={setOpen}
      hasActiveFilters={hasActiveFilters}
      fields={CALENDAR_FILTER_FIELDS}
      activeFieldId={activeFieldId}
      onActiveFieldIdChange={(id) =>
        setActiveFieldId(id as CalendarFilterFieldId)
      }
      onClearAll={() => setDraft(emptyDraft())}
      onClearActiveField={showAllOption ? clearActiveField : undefined}
      onOkay={() => {
        onApplyFilters(draft);
        setOpen(false);
      }}
      footerCountLabel={`${filteredOptions.length + (showAllOption ? 1 : 0)} of ${filteredOptions.length + (showAllOption ? 1 : 0)}`}
    >
      <FilterOptionsChecklistPane
        fieldId={activeField.id}
        searchPlaceholder={activeField.searchPlaceholder}
        optionSearch={optionSearch}
        onOptionSearchChange={setOptionSearch}
        filteredOptions={filteredOptions}
        showAllOption={showAllOption}
        allOptionLabel={ALL_LABELS[activeFieldId]}
        selectedValue={selectedValue}
        allValue={
          activeFieldId === 'assignee' || activeFieldId === 'type'
            ? ALL_OPTION
            : QUERY_FILTER_ALL_VALUE
        }
        onApplySelection={applySelection}
        onClearActiveField={clearActiveField}
      />
    </FilterDialogShell>
  );
}
