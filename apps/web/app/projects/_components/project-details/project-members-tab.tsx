'use client';

import {
  useCallback,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { useRouter } from 'next/navigation';
import {
  type CellContext,
  type ColumnDef,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@repo/ui/components/ui/card';
import { Button } from '@repo/ui/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@repo/ui/components/ui/dialog';
import { Input } from '@repo/ui/components/ui/input';
import { Label } from '@repo/ui/components/ui/label';
import { TruncatedText } from '@repo/ui/components/ui/truncated-text';
import {
  AlertTriangle,
  FolderOpen,
  Loader2,
  Plus,
  Trash2,
  Users,
} from '@repo/ui/lib/icons';
import { DataTable } from '@/components/data-table';
import { RegistryConfirmDialog } from '@/components/registry-confirm-dialog';
import { SearchInput } from '@/components/search-input';
import { SearchableSelect } from '@/components/searchable-select';
import { useRealtime } from '@/components/realtime/realtime-provider';
import { UserAvatar } from '@/components/user-avatar';
import { UserRoleEnum, type UserLimitStatus } from '@repo/types';
import { cn } from '@repo/ui/lib/utils';
import { userLimitWarning } from '@/app/projects/_helpers/user-limit-warning';
import {
  addProjectMember,
  inviteProjectMemberByEmail,
  removeProjectMember,
  revokeProjectMemberInvitation,
  type Project,
  type ProjectMemberWithUser,
} from '@/app/projects/_services/projects.mutations.client';
import type { ProjectMemberInvitation } from '@/app/projects/_types/projects.types';
import type { User } from '@/app/users/_services/users.mutations.client';

function MemberStatusBadge({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <span className="bg-primary/20 text-primary py-0.2 shrink-0 rounded-full px-1.5 text-[9px] font-bold uppercase">
      {children}
    </span>
  );
}

function protectedMemberRemoveTitle(params: {
  readonly isOwner: boolean;
  readonly isCreator: boolean;
  readonly userName: string;
}): string {
  if (params.isOwner) {
    return 'Cannot remove the project owner. Change the owner on the project first.';
  }
  if (params.isCreator) {
    return 'Cannot remove the project creator. The admin who created this project stays assigned.';
  }
  return `Remove ${params.userName}`;
}

export type ProjectMembersTabProps = {
  readonly project: Project;
  readonly members: ProjectMemberWithUser[];
  readonly invitations?: readonly ProjectMemberInvitation[];
  readonly allUsers: User[];
  readonly userLimit?: UserLimitStatus | null;
  readonly currentUserId?: string | null;
  readonly currentUserRole?: string | null;
};

function UserLimitNotice({
  status,
}: Readonly<{ status?: UserLimitStatus | null }>) {
  const warning = userLimitWarning(status);
  if (!warning) {
    return null;
  }

  const atCap = warning.tone === 'at-cap';

  return (
    <div
      role="status"
      className={cn(
        'flex items-center gap-2 rounded-lg border p-3 text-sm',
        atCap
          ? 'border-destructive/20 bg-destructive/10 text-destructive'
          : 'border-border bg-muted/40'
      )}
    >
      <AlertTriangle className="h-4 w-4 shrink-0" />
      <span>{warning.message}</span>
    </div>
  );
}

type MemberRow = {
  readonly member: ProjectMemberWithUser;
  readonly userName: string;
  readonly userEmail: string;
  readonly userRole: string;
  readonly isSelf: boolean;
  readonly isOwner: boolean;
  readonly isCreator: boolean;
  readonly invitationId: string | null;
  readonly isInvited: boolean;
};

function ProjectMemberIdentityCell({
  row,
  isOnline,
}: Readonly<{
  row: MemberRow;
  isOnline: boolean;
}>) {
  const {
    userName,
    userEmail,
    userRole,
    isSelf,
    isOwner,
    isCreator,
    isInvited,
  } = row;

  return (
    <div className="flex min-w-0 items-center gap-3">
      <UserAvatar
        name={userName}
        title={userName}
        isOnline={isOnline}
        className="size-8 border-0 after:border-0 data-[size=sm]:size-8"
        fallbackClassName="bg-muted text-foreground text-xs font-bold"
      />
      <div className="min-w-0">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-sm font-semibold">
          <TruncatedText className="text-foreground min-w-0">
            {userName}
          </TruncatedText>
          <span className="bg-muted border-border text-muted-foreground py-0.2 shrink-0 rounded-full border px-1.5 text-[10px] font-semibold tracking-wider uppercase">
            {userRole}
          </span>
          {isOwner ? <MemberStatusBadge>Owner</MemberStatusBadge> : null}
          {isCreator && !isOwner ? (
            <MemberStatusBadge>Creator</MemberStatusBadge>
          ) : null}
          {isSelf ? <MemberStatusBadge>You</MemberStatusBadge> : null}
          {isInvited ? <MemberStatusBadge>Invited</MemberStatusBadge> : null}
        </div>
        {userEmail ? (
          <TruncatedText className="text-muted-foreground text-xs">
            {userEmail}
          </TruncatedText>
        ) : null}
      </div>
    </div>
  );
}

function ProjectMemberActionsHeader() {
  return <span className="sr-only">Actions</span>;
}

type ProjectMembersTableMeta = {
  // eslint-disable-next-line no-unused-vars -- meta callback
  readonly isUserOnline: (userId: string) => boolean;
  readonly deletingUserId: string | null;
  readonly isAddPending: boolean;
  // eslint-disable-next-line no-unused-vars -- meta callback
  readonly onRemove: (toRemove: {
    userId: string;
    userName: string;
    invitationId: string | null;
  }) => void;
};

type MemberCellRenderer = (
  // eslint-disable-next-line no-unused-vars -- renderer signature
  context: CellContext<MemberRow, unknown>
) => ReactNode;

function getProjectMembersTableMeta(
  table: CellContext<MemberRow, unknown>['table']
) {
  return table.options.meta as ProjectMembersTableMeta;
}

function ProjectMemberActionsCell({
  row,
  deletingUserId,
  isAddPending,
  onRemove,
}: Readonly<{
  row: MemberRow;
  deletingUserId: string | null;
  isAddPending: boolean;
  // eslint-disable-next-line no-unused-vars -- callback option bag
  onRemove: (toRemove: {
    userId: string;
    userName: string;
    invitationId: string | null;
  }) => void;
}>) {
  const { member, userName, isOwner, isCreator, invitationId } = row;
  const isProtectedMember = isOwner || isCreator;

  return (
    <div className="flex justify-end">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        disabled={Boolean(deletingUserId) || isAddPending || isProtectedMember}
        onClick={() => {
          if (isProtectedMember) {
            return;
          }
          onRemove({
            userId: member.user_id,
            userName,
            invitationId,
          });
        }}
        className="text-muted-foreground hover:text-foreground hover:bg-muted h-8 w-8 cursor-pointer items-center justify-center rounded-md transition-colors disabled:opacity-50"
        title={protectedMemberRemoveTitle({
          isOwner,
          isCreator,
          userName,
        })}
      >
        {deletingUserId === member.user_id ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Trash2 className="h-4 w-4" />
        )}
      </Button>
    </div>
  );
}

// Module-scope cell renderers (Sonar S6478 / react/no-unstable-nested-components).
const MEMBER_CELL_RENDERERS: Record<string, MemberCellRenderer> = {
  member: ({ row, table }) => {
    const meta = getProjectMembersTableMeta(table);
    return (
      <ProjectMemberIdentityCell
        row={row.original}
        isOnline={meta.isUserOnline(row.original.member.user_id)}
      />
    );
  },
  actions: ({ row, table }) => {
    const meta = getProjectMembersTableMeta(table);
    return (
      <ProjectMemberActionsCell
        row={row.original}
        deletingUserId={meta.deletingUserId}
        isAddPending={meta.isAddPending}
        onRemove={meta.onRemove}
      />
    );
  },
};

const MEMBER_BASE_COLUMNS: ColumnDef<MemberRow>[] = [
  {
    id: 'member',
    header: 'Member',
    cell: MEMBER_CELL_RENDERERS.member,
  },
];

const MEMBER_ACTIONS_COLUMN: ColumnDef<MemberRow> = {
  id: 'actions',
  header: ProjectMemberActionsHeader,
  cell: MEMBER_CELL_RENDERERS.actions,
};

export function ProjectMembersTab({
  project,
  members,
  invitations = [],
  allUsers,
  userLimit = null,
  currentUserId,
  currentUserRole,
}: Readonly<ProjectMembersTabProps>) {
  const router = useRouter();
  const { isUserOnline } = useRealtime();
  const [error, setError] = useState<string | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);
  const [memberToRemove, setMemberToRemove] = useState<{
    readonly userId: string;
    readonly userName: string;
    readonly invitationId: string | null;
  } | null>(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [isAddPending, setIsAddPending] = useState(false);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');

  const isManagerOrAdmin =
    currentUserRole === UserRoleEnum.admin ||
    currentUserRole === UserRoleEnum.manager;

  const memberUserIds = new Set(members.map((m) => m.user_id));
  const candidateUsers = allUsers.filter((u) => !memberUserIds.has(u.id));

  const rows = useMemo<MemberRow[]>(() => {
    const normalized = searchQuery.trim().toLowerCase();
    const memberRows: MemberRow[] = members.map((member) => {
      const userName = member.user?.name ?? 'Unknown User';
      const userEmail = member.user?.email ?? '';
      const userRole = member.user?.role ?? 'member';
      return {
        member,
        userName,
        userEmail,
        userRole,
        isSelf: member.user_id === currentUserId,
        isOwner: member.user_id === project.owner_id,
        isCreator:
          Boolean(project.created_by) && member.user_id === project.created_by,
        invitationId: null,
        isInvited: member.user?.membership_status === 'pending',
      };
    });
    const invitationRows: MemberRow[] = invitations.map((invitation) => ({
      member: {
        project_id: invitation.project_id,
        user_id: `invitation:${invitation.id}`,
        status: 'active',
        created_at: invitation.created_at,
        user: {
          id: invitation.id,
          name: invitation.email,
          email: invitation.email,
          role: 'member',
        },
      },
      userName: invitation.email,
      userEmail: invitation.email,
      userRole: 'invited',
      isSelf: false,
      isOwner: false,
      isCreator: false,
      invitationId: invitation.id,
      isInvited: true,
    }));
    return [...memberRows, ...invitationRows].filter((row) => {
      if (!normalized) {
        return true;
      }
      return (
        row.userName.toLowerCase().includes(normalized) ||
        row.userEmail.toLowerCase().includes(normalized) ||
        row.userRole.toLowerCase().includes(normalized)
      );
    });
  }, [
    members,
    invitations,
    searchQuery,
    currentUserId,
    project.owner_id,
    project.created_by,
  ]);

  const handleAddMember = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const formData = new FormData(form);
    const userId = (formData.get('userId') as string) || selectedUserId;
    const email = inviteEmail.trim();
    if (!userId && !email) {
      setAddError('Choose a user or enter an email.');
      return;
    }
    setAddError(null);
    setIsAddPending(true);
    try {
      if (email) {
        await inviteProjectMemberByEmail(project.id, email);
      } else {
        await addProjectMember(project.id, userId);
      }
      form.reset();
      setSelectedUserId('');
      setInviteEmail('');
      setIsAddOpen(false);
      router.refresh();
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Failed to add member.');
    } finally {
      setIsAddPending(false);
    }
  };

  const confirmRemoveMember = useCallback(async () => {
    if (!memberToRemove) {
      return;
    }
    const { userId, invitationId } = memberToRemove;
    setError(null);
    setDeletingUserId(userId);
    try {
      if (invitationId) {
        await revokeProjectMemberInvitation(project.id, invitationId);
      } else {
        await removeProjectMember(project.id, userId);
      }
      setMemberToRemove(null);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to remove member from project.'
      );
    } finally {
      setDeletingUserId(null);
    }
  }, [memberToRemove, project.id, router]);

  const columns = useMemo<ColumnDef<MemberRow>[]>(() => {
    if (!isManagerOrAdmin) {
      return MEMBER_BASE_COLUMNS;
    }
    return [...MEMBER_BASE_COLUMNS, MEMBER_ACTIONS_COLUMN];
  }, [isManagerOrAdmin]);

  const table = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => row.member.user_id,
    meta: {
      isUserOnline,
      deletingUserId,
      isAddPending,
      onRemove: setMemberToRemove,
    } satisfies ProjectMembersTableMeta,
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-md flex-1">
          <SearchInput
            value={searchQuery}
            onValueChange={setSearchQuery}
            placeholder="Search members by name, email, or role…"
          />
        </div>

        {isManagerOrAdmin ? (
          <Button
            type="button"
            onClick={() => {
              setAddError(null);
              setIsAddOpen(true);
            }}
            className="flex h-10 w-36 shrink-0 cursor-pointer items-center justify-center rounded-lg px-6 text-xs font-semibold shadow-md duration-300 hover:shadow-lg"
            title="Add member"
          >
            <Plus className="mr-1.5 h-4 w-4 shrink-0" />
            Add Member
          </Button>
        ) : null}
      </div>

      <UserLimitNotice status={userLimit} />

      {error ? (
        <div className="text-destructive bg-destructive/10 border-destructive/20 relative flex items-center gap-2 rounded-lg border p-3 text-sm">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
          <Button
            variant="link"
            onClick={() => setError(null)}
            className="text-destructive ml-auto h-auto cursor-pointer p-0 text-xs hover:underline focus:outline-none"
          >
            Dismiss
          </Button>
        </div>
      ) : null}

      <Card className="border-border/60 bg-card/40 backdrop-blur-md">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-xl font-bold tracking-tight">
            <Users className="text-primary h-5 w-5" />
            Project Members
          </CardTitle>
          <CardDescription className="text-muted-foreground text-sm">
            People who can open this project workspace and its work items.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable
            table={table}
            columnCount={columns.length}
            rowClassName="hover:bg-accent/40 h-16"
            emptyState={
              <div className="flex flex-col items-center justify-center gap-2">
                <FolderOpen className="text-muted-foreground/50 h-8 w-8 stroke-1" />
                <p>
                  {searchQuery.trim()
                    ? 'No members found matching the search.'
                    : 'No project members assigned yet.'}
                </p>
              </div>
            }
          />
        </CardContent>
      </Card>

      <Dialog
        open={isAddOpen}
        onOpenChange={(open) => {
          setIsAddOpen(open);
          if (!open) {
            setAddError(null);
            setSelectedUserId('');
            setInviteEmail('');
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add member</DialogTitle>
            <DialogDescription>
              Choose someone in Alice, or invite an email that is not a user
              yet. They show up here as invited until they finish signup.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddMember} className="space-y-4">
            {candidateUsers.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                Everyone already in Alice is on this project. Invite someone new
                by email.
              </p>
            ) : (
              <SearchableSelect
                id="userId"
                name="userId"
                placeholder="Search users…"
                ariaLabel="Select user to allocate"
                className="bg-background border-input h-10 w-full"
                options={candidateUsers.map((u) => ({
                  value: u.id,
                  label: `${u.name} (${u.email})`,
                }))}
                emptyText="No matching users."
                value={selectedUserId || undefined}
                onValueChange={setSelectedUserId}
              />
            )}
            <div className="space-y-2">
              <Label htmlFor="invite-member-email">Or invite by email</Label>
              <Input
                id="invite-member-email"
                name="email"
                type="email"
                value={inviteEmail}
                onChange={(event) => setInviteEmail(event.target.value)}
                placeholder="name@company.com"
                autoComplete="email"
                disabled={isAddPending}
              />
            </div>

            {addError ? (
              <div className="text-destructive bg-destructive/10 border-destructive/20 flex items-center gap-1.5 rounded-lg border p-2.5 text-xs">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{addError}</span>
              </div>
            ) : null}

            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setIsAddOpen(false)}
                disabled={isAddPending}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isAddPending}>
                {isAddPending ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Adding…
                  </>
                ) : (
                  'Add to Project'
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {memberToRemove ? (
        <RegistryConfirmDialog
          title={
            memberToRemove.invitationId ? 'Remove invitation' : 'Remove Member'
          }
          subject={memberToRemove.userName}
          detail={
            memberToRemove.invitationId
              ? 'They will no longer be reserved on this project. You can invite the email again.'
              : 'They will lose access to this project workspace until they are added again.'
          }
          confirmLabel="Remove Member"
          pendingLabel="Removing…"
          isPending={deletingUserId === memberToRemove.userId}
          isSoft
          actionVerb="remove"
          onCancel={() => {
            if (deletingUserId) {
              return;
            }
            setMemberToRemove(null);
          }}
          onConfirm={() => {
            void confirmRemoveMember();
          }}
        />
      ) : null}
    </div>
  );
}
