'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from '@repo/ui/components/ui/avatar';
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from '@repo/ui/components/ui/combobox';
import { Loader2 } from '@repo/ui/lib/icons';
import { listIssueAssignees } from '@/app/issues/_services/issues.reads.client';
import type { IssueAssignee } from '@/app/issues/_types/issues.types';

type AssigneeOption = {
  readonly value: string;
  readonly label: string;
  readonly avatarUrl?: string;
};

/* eslint-disable no-unused-vars -- callback prop types */
type IssueAssigneePickerProps = {
  readonly id: string;
  readonly projectId: string;
  readonly value: readonly string[];
  readonly knownAssignees?: readonly IssueAssignee[];
  readonly disabled?: boolean;
  readonly onChange: (logins: string[]) => void;
};
/* eslint-enable no-unused-vars */

function toOption(assignee: IssueAssignee): AssigneeOption {
  return {
    value: assignee.login,
    label: assignee.login,
    avatarUrl: assignee.avatarUrl,
  };
}

function mergeAssigneeOptions(
  fetched: readonly IssueAssignee[],
  known: readonly IssueAssignee[],
  selectedLogins: readonly string[]
): AssigneeOption[] {
  const byLogin = new Map<string, AssigneeOption>();

  for (const assignee of [...known, ...fetched]) {
    const login = assignee.login.trim();
    if (!login) {
      continue;
    }
    byLogin.set(login.toLowerCase(), toOption({ ...assignee, login }));
  }

  for (const login of selectedLogins) {
    const key = login.trim().toLowerCase();
    if (!key || byLogin.has(key)) {
      continue;
    }
    byLogin.set(key, { value: login.trim(), label: login.trim() });
  }

  return [...byLogin.values()].sort((left, right) =>
    left.label.localeCompare(right.label, undefined, { sensitivity: 'base' })
  );
}

function AssigneeAvatar({
  login,
  avatarUrl,
}: Readonly<{ login: string; avatarUrl?: string }>) {
  const initials = login.slice(0, 2).toUpperCase();

  return (
    <Avatar size="sm" className="size-4">
      {avatarUrl ? <AvatarImage src={avatarUrl} alt="" /> : null}
      <AvatarFallback className="text-[9px]">{initials}</AvatarFallback>
    </Avatar>
  );
}

function AssigneeEmptyState({
  loading,
  loadError,
}: Readonly<{ loading: boolean; loadError: string | null }>) {
  if (loading) {
    return (
      <span className="text-muted-foreground flex items-center justify-center gap-2 py-1">
        <Loader2 className="size-3.5 animate-spin" aria-hidden />
        Loading assignees…
      </span>
    );
  }
  if (loadError) {
    return loadError;
  }
  return 'No assignable GitHub users found.';
}

export function IssueAssigneePicker({
  id,
  projectId,
  value,
  knownAssignees = [],
  disabled = false,
  onChange,
}: Readonly<IssueAssigneePickerProps>) {
  const anchor = useComboboxAnchor();
  const [fetched, setFetched] = useState<IssueAssignee[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    listIssueAssignees(projectId)
      .then((users) => {
        if (!cancelled) {
          setFetched(users);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setFetched([]);
          setLoadError(
            error instanceof Error
              ? error.message
              : 'Could not load GitHub assignees.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const options = useMemo(
    () => mergeAssigneeOptions(fetched, knownAssignees, value),
    [fetched, knownAssignees, value]
  );

  const selected = useMemo(
    () =>
      value
        .map((login) =>
          options.find(
            (option) => option.value.toLowerCase() === login.toLowerCase()
          )
        )
        .filter((option): option is AssigneeOption => option != null),
    [options, value]
  );

  return (
    <div className="grid gap-1.5">
      <Combobox
        items={options}
        multiple
        value={selected}
        onValueChange={(next) => {
          onChange((next ?? []).map((option) => option.value));
        }}
        isItemEqualToValue={(left, right) => left.value === right.value}
        disabled={disabled}
        autoHighlight
      >
        <ComboboxChips ref={anchor} className="w-full">
          <ComboboxValue>
            {(selectedOptions: AssigneeOption[] | null) => {
              const chips = selectedOptions ?? [];
              return (
                <>
                  {chips.map((option) => (
                    <ComboboxChip key={option.value}>
                      <AssigneeAvatar
                        login={option.label}
                        avatarUrl={option.avatarUrl}
                      />
                      {option.label}
                    </ComboboxChip>
                  ))}
                  <ComboboxChipsInput
                    id={id}
                    placeholder={
                      chips.length > 0 ? 'Add assignee…' : 'Search assignees…'
                    }
                    disabled={disabled}
                  />
                </>
              );
            }}
          </ComboboxValue>
        </ComboboxChips>
        <ComboboxContent anchor={anchor} className="w-(--anchor-width)">
          <ComboboxEmpty>
            <AssigneeEmptyState loading={loading} loadError={loadError} />
          </ComboboxEmpty>
          <ComboboxList>
            {(item: AssigneeOption) => (
              <ComboboxItem key={item.value} value={item}>
                <AssigneeAvatar login={item.label} avatarUrl={item.avatarUrl} />
                {item.label}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      {loadError ? (
        <p className="text-destructive text-xs">{loadError}</p>
      ) : null}
    </div>
  );
}
