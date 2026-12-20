import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, UserPlus } from 'lucide-react';
import { api, ApiError } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import {
  Badge,
  Button,
  EmptyState,
  formatDate,
  formatRole,
  shortenMiddle,
  useToast,
} from '../components/ui';
import { useAuthStore } from '../store/authStore';
import type { WorkspaceRole } from '../types';

export function SettingsPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const workspaces = useAuthStore((s) => s.workspaces);
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId);
  const setWorkspaces = useAuthStore((s) => s.setWorkspaces);
  const setActiveWorkspaceId = useAuthStore((s) => s.setActiveWorkspaceId);

  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId);
  const isAdmin = activeWorkspace?.role === 'owner' || activeWorkspace?.role === 'admin';

  const [profileName, setProfileName] = useState(user?.full_name ?? '');
  const [newWsName, setNewWsName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<WorkspaceRole>('editor');
  const [auditLimit, setAuditLimit] = useState(25);

  const membersQuery = useQuery({
    queryKey: ['workspace-members', activeWorkspaceId],
    queryFn: () => api.listMembers(activeWorkspaceId!),
    enabled: Boolean(activeWorkspaceId),
  });

  const auditQuery = useQuery({
    queryKey: ['workspace-audit', activeWorkspaceId, auditLimit],
    queryFn: () => api.listAuditLogs(activeWorkspaceId!, auditLimit),
    enabled: Boolean(activeWorkspaceId && isAdmin),
  });

  const updateProfileMutation = useMutation({
    mutationFn: (name: string) => api.updateMe(name),
    onSuccess: (updated) => {
      setUser(updated);
      showToast('Profile saved.');
    },
    onError: (err) =>
      showToast(err instanceof ApiError ? err.message : 'Could not update profile.', 'error'),
  });

  const createWorkspaceMutation = useMutation({
    mutationFn: (name: string) => api.createWorkspace(name),
    onSuccess: async (ws) => {
      const updated = await api.listWorkspaces();
      setWorkspaces(updated);
      setActiveWorkspaceId(ws.id);
      setNewWsName('');
      showToast(`Created workspace "${ws.name}".`);
    },
    onError: (err) =>
      showToast(err instanceof ApiError ? err.message : 'Could not create workspace.', 'error'),
  });

  const inviteMemberMutation = useMutation({
    mutationFn: () => api.addMember(activeWorkspaceId!, inviteEmail, inviteRole),
    onSuccess: () => {
      setInviteEmail('');
      showToast('Member added to workspace.');
      queryClient.invalidateQueries({ queryKey: ['workspace-members', activeWorkspaceId] });
      queryClient.invalidateQueries({ queryKey: ['workspace-audit', activeWorkspaceId] });
    },
    onError: (err) =>
      showToast(err instanceof ApiError ? err.message : 'Could not add member.', 'error'),
  });

  const updateRoleMutation = useMutation({
    mutationFn: ({ memberId, role }: { memberId: string; role: WorkspaceRole }) =>
      api.updateMemberRole(activeWorkspaceId!, memberId, role),
    onSuccess: () => {
      showToast('Member role updated.');
      queryClient.invalidateQueries({ queryKey: ['workspace-members', activeWorkspaceId] });
      queryClient.invalidateQueries({ queryKey: ['workspace-audit', activeWorkspaceId] });
    },
  });

  const removeMemberMutation = useMutation({
    mutationFn: (memberId: string) => api.removeMember(activeWorkspaceId!, memberId),
    onSuccess: () => {
      showToast('Member removed.');
      queryClient.invalidateQueries({ queryKey: ['workspace-members', activeWorkspaceId] });
      queryClient.invalidateQueries({ queryKey: ['workspace-audit', activeWorkspaceId] });
    },
  });

  function onSaveProfile(e: FormEvent) {
    e.preventDefault();
    if (!profileName.trim()) return;
    updateProfileMutation.mutate(profileName.trim());
  }

  function onCreateWorkspace(e: FormEvent) {
    e.preventDefault();
    if (!newWsName.trim()) return;
    createWorkspaceMutation.mutate(newWsName.trim());
  }

  function onInvite(e: FormEvent) {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    inviteMemberMutation.mutate();
  }

  const auditLogs = auditQuery.data ?? [];

  return (
    <AppShell
      title="Workspace settings"
      statusLabel={activeWorkspace ? formatRole(activeWorkspace.role) : undefined}
      statusTone="neutral"
    >
      {/* Row 1: Profile + Create workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <section className="bg-surface border border-border rounded-lg p-6 flex flex-col gap-5 shadow-xs">
          <div>
            <h2 className="text-[18px] leading-[26px] font-semibold text-text-primary">Profile</h2>
            <p className="text-[13px] text-text-muted mt-0.5">
              Update the display name shown across workspaces.
            </p>
          </div>
          <form onSubmit={onSaveProfile} className="flex flex-col gap-4 flex-1">
            <div className="space-y-1.5">
              <label
                htmlFor="profile-email"
                className="block text-[14px] font-medium text-text-primary"
              >
                Email
              </label>
              <input
                id="profile-email"
                type="email"
                readOnly
                aria-readonly="true"
                value={user?.email ?? ''}
                className="w-full h-[38px] px-3 rounded-md border border-border bg-subtle text-[14px] text-text-secondary cursor-default"
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="profile-name"
                className="block text-[14px] font-medium text-text-primary"
              >
                Full name
              </label>
              <input
                id="profile-name"
                type="text"
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className="w-full h-[38px] px-3 rounded-md border border-border-strong bg-surface text-[14px] text-text-primary focus:border-brand-500"
              />
            </div>
            <div className="mt-auto pt-1">
              <Button
                type="submit"
                variant="primary"
                loading={updateProfileMutation.isPending}
              >
                Save profile
              </Button>
            </div>
          </form>
        </section>

        <section className="bg-surface border border-border rounded-lg p-6 flex flex-col gap-5 shadow-xs">
          <div>
            <h2 className="text-[18px] leading-[26px] font-semibold text-text-primary">
              Workspaces
            </h2>
            <p className="text-[13px] text-text-muted mt-0.5">
              Workspaces isolate workflows, credentials, members, and execution histories.
            </p>
          </div>
          <form onSubmit={onCreateWorkspace} className="flex items-end gap-2">
            <div className="flex-1 space-y-1.5">
              <label
                htmlFor="new-ws-name"
                className="block text-[14px] font-medium text-text-primary"
              >
                Workspace name
              </label>
              <input
                id="new-ws-name"
                type="text"
                value={newWsName}
                onChange={(e) => setNewWsName(e.target.value)}
                placeholder="Production Ops"
                className="w-full h-[38px] px-3 rounded-md border border-border-strong bg-surface text-[14px] text-text-primary placeholder:text-text-disabled focus:border-brand-500"
              />
            </div>
            <Button
              type="submit"
              variant="secondary"
              loading={createWorkspaceMutation.isPending}
              disabled={!newWsName.trim()}
              icon={<Plus className="w-4 h-4" />}
            >
              Create
            </Button>
          </form>

          <div className="divide-y divide-border border border-border rounded-lg overflow-hidden">
            {workspaces.map((ws) => {
              const isCurrent = ws.id === activeWorkspaceId;
              return (
                <button
                  key={ws.id}
                  type="button"
                  onClick={() => setActiveWorkspaceId(ws.id)}
                  className={[
                    'w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left transition-colors duration-fast',
                    isCurrent ? 'bg-brand-50' : 'bg-surface hover:bg-hover',
                  ].join(' ')}
                >
                  <span className="text-[14px] font-medium text-text-primary truncate">
                    {ws.name}
                  </span>
                  <Badge tone={isCurrent ? 'brand' : 'neutral'}>{formatRole(ws.role)}</Badge>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Members & Roles */}
      <section className="bg-surface border border-border rounded-lg overflow-hidden shadow-xs">
        <div className="px-6 py-5 border-b border-border flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-[18px] leading-[26px] font-semibold text-text-primary">
              Members &amp; roles
            </h2>
            <p className="text-[13px] text-text-muted mt-0.5">
              Role hierarchy: Owner → Admin → Editor → Viewer.
            </p>
          </div>
          {isAdmin && (
            <form onSubmit={onInvite} className="flex flex-wrap items-end gap-2">
              <div className="space-y-1">
                <label
                  htmlFor="invite-email"
                  className="block text-[12px] font-medium text-text-secondary"
                >
                  Email
                </label>
                <input
                  id="invite-email"
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="h-[38px] w-56 px-3 rounded-md border border-border-strong bg-surface text-[14px] placeholder:text-text-disabled focus:border-brand-500"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="invite-role"
                  className="block text-[12px] font-medium text-text-secondary"
                >
                  Role
                </label>
                <select
                  id="invite-role"
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as WorkspaceRole)}
                  className="h-[38px] px-3 rounded-md border border-border-strong bg-surface text-[14px] focus:border-brand-500"
                >
                  <option value="admin">Admin</option>
                  <option value="editor">Editor</option>
                  <option value="viewer">Viewer</option>
                </select>
              </div>
              <Button
                type="submit"
                variant="secondary"
                loading={inviteMemberMutation.isPending}
                icon={<UserPlus className="w-4 h-4" />}
              >
                Add member
              </Button>
            </form>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-subtle border-b border-border text-[12px] font-medium text-text-muted">
                <th className="px-6 py-3">Name</th>
                <th className="px-6 py-3">Email</th>
                <th className="px-6 py-3">Role</th>
                <th className="px-6 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-[14px]">
              {(membersQuery.data ?? []).map((member) => (
                <tr key={member.id} className="hover:bg-hover transition-colors duration-fast">
                  <td className="px-6 py-3 font-medium text-text-primary">{member.full_name}</td>
                  <td className="px-6 py-3 text-[13px] text-text-secondary">{member.email}</td>
                  <td className="px-6 py-3">
                    {isAdmin && member.role !== 'owner' ? (
                      <select
                        value={member.role}
                        aria-label={`Role for ${member.full_name}`}
                        onChange={(e) =>
                          updateRoleMutation.mutate({
                            memberId: member.id,
                            role: e.target.value as WorkspaceRole,
                          })
                        }
                        className="h-8 px-2.5 rounded-md border border-border-strong bg-surface text-[13px] text-text-primary focus:border-brand-500"
                      >
                        <option value="admin">Admin</option>
                        <option value="editor">Editor</option>
                        <option value="viewer">Viewer</option>
                      </select>
                    ) : (
                      <Badge tone="neutral">{formatRole(member.role)}</Badge>
                    )}
                  </td>
                  <td className="px-6 py-3 text-right">
                    {isAdmin && member.role !== 'owner' && member.user_id !== user?.id && (
                      <button
                        type="button"
                        onClick={() => removeMemberMutation.mutate(member.id)}
                        aria-label={`Remove ${member.email}`}
                        title="Remove member"
                        className="inline-flex items-center justify-center w-8 h-8 rounded-md text-text-muted hover:bg-danger-bg hover:text-danger-text transition-colors duration-fast"
                      >
                        <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Audit Log */}
      {isAdmin && (
        <section className="bg-surface border border-border rounded-lg overflow-hidden shadow-xs">
          <div className="px-6 py-5 border-b border-border">
            <h2 className="text-[18px] leading-[26px] font-semibold text-text-primary">
              Audit log
            </h2>
            <p className="text-[13px] text-text-muted mt-0.5">
              Security-relevant workspace events. Secrets are masked automatically.
            </p>
          </div>
          {auditLogs.length === 0 ? (
            <EmptyState
              compact
              icon={<Plus className="w-5 h-5" />}
              title="No audit events yet"
              description="Workspace activity will appear here as actions occur."
            />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-subtle border-b border-border text-[12px] font-medium text-text-muted">
                      <th className="px-6 py-3">Action</th>
                      <th className="px-6 py-3">Resource</th>
                      <th className="px-6 py-3">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-[13px]">
                    {auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-hover transition-colors duration-fast">
                        <td className="px-6 py-3 font-mono text-[12px] text-brand-700">
                          {log.action}
                        </td>
                        <td
                          className="px-6 py-3 font-mono text-[12px] text-text-secondary"
                          title={log.resource_id ?? undefined}
                        >
                          {log.resource_type}
                          {log.resource_id ? ` · ${shortenMiddle(log.resource_id, 6, 4)}` : ''}
                        </td>
                        <td className="px-6 py-3 text-text-muted tabular-nums whitespace-nowrap">
                          {formatDate(log.created_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {auditLogs.length >= auditLimit && (
                <div className="px-6 py-3 border-t border-border bg-hover flex justify-center">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setAuditLimit((n) => n + 25)}
                  >
                    Load more
                  </Button>
                </div>
              )}
            </>
          )}
        </section>
      )}
    </AppShell>
  );
}
