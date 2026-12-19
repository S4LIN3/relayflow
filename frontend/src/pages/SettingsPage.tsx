import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2, UserPlus, Plus } from 'lucide-react';
import { api, ApiError } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import { useAuthStore } from '../store/authStore';
import type { WorkspaceRole } from '../types';

export function SettingsPage() {
  const queryClient = useQueryClient();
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
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const membersQuery = useQuery({
    queryKey: ['workspace-members', activeWorkspaceId],
    queryFn: () => api.listMembers(activeWorkspaceId!),
    enabled: Boolean(activeWorkspaceId),
  });

  const auditQuery = useQuery({
    queryKey: ['workspace-audit', activeWorkspaceId],
    queryFn: () => api.listAuditLogs(activeWorkspaceId!, 25),
    enabled: Boolean(activeWorkspaceId && isAdmin),
  });

  const updateProfileMutation = useMutation({
    mutationFn: (name: string) => api.updateMe(name),
    onSuccess: (updated) => {
      setUser(updated);
      setFeedback({ tone: 'ok', text: 'Profile updated.' });
    },
    onError: (err) =>
      setFeedback({ tone: 'err', text: err instanceof ApiError ? err.message : 'Update failed' }),
  });

  const createWorkspaceMutation = useMutation({
    mutationFn: (name: string) => api.createWorkspace(name),
    onSuccess: async (ws) => {
      const updated = await api.listWorkspaces();
      setWorkspaces(updated);
      setActiveWorkspaceId(ws.id);
      setNewWsName('');
      setFeedback({ tone: 'ok', text: `Created workspace "${ws.name}".` });
    },
    onError: (err) =>
      setFeedback({ tone: 'err', text: err instanceof ApiError ? err.message : 'Create failed' }),
  });

  const inviteMemberMutation = useMutation({
    mutationFn: () => api.addMember(activeWorkspaceId!, inviteEmail, inviteRole),
    onSuccess: () => {
      setInviteEmail('');
      queryClient.invalidateQueries({ queryKey: ['workspace-members', activeWorkspaceId] });
      queryClient.invalidateQueries({ queryKey: ['workspace-audit', activeWorkspaceId] });
      setFeedback({ tone: 'ok', text: 'Member added to workspace.' });
    },
    onError: (err) =>
      setFeedback({ tone: 'err', text: err instanceof ApiError ? err.message : 'Invite failed' }),
  });

  const updateRoleMutation = useMutation({
    mutationFn: ({ memberId, role }: { memberId: string; role: WorkspaceRole }) =>
      api.updateMemberRole(activeWorkspaceId!, memberId, role),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workspace-members', activeWorkspaceId] });
      queryClient.invalidateQueries({ queryKey: ['workspace-audit', activeWorkspaceId] });
    },
  });

  const removeMemberMutation = useMutation({
    mutationFn: (memberId: string) => api.removeMember(activeWorkspaceId!, memberId),
    onSuccess: () => {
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

  return (
    <AppShell
      title="Workspace Settings"
      statusLabel={activeWorkspace ? `${activeWorkspace.role ?? 'member'}` : undefined}
      statusTone="neutral"
    >
      {feedback && (
        <div
          className={`rounded border px-4 py-2.5 text-sm ${
            feedback.tone === 'ok'
              ? 'border-success/30 bg-success-container text-on-success-container'
              : 'border-error/30 bg-error-container text-on-error-container'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Profile */}
        <section className="bg-surface-lowest border border-surface-container rounded-md p-6 space-y-4">
          <h2 className="font-headline text-[16px] font-semibold text-on-surface">Profile</h2>
          <form onSubmit={onSaveProfile} className="space-y-3">
            <div className="space-y-1">
              <label htmlFor="profile-email" className="text-xs font-medium text-on-surface-variant">
                Email
              </label>
              <input
                id="profile-email"
                type="email"
                disabled
                value={user?.email ?? ''}
                className="w-full h-10 px-3 rounded border border-surface-container bg-surface-low text-sm text-outline font-mono"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="profile-name" className="text-xs font-medium text-on-surface-variant">
                Full Name
              </label>
              <input
                id="profile-name"
                type="text"
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className="w-full h-10 px-3 rounded border border-outline-variant bg-surface text-sm text-on-surface focus:outline-none focus:border-primary"
              />
            </div>
            <button
              type="submit"
              disabled={updateProfileMutation.isPending}
              className="h-9 px-4 rounded bg-primary text-on-primary text-sm font-medium hover:bg-primary-container transition-colors duration-100"
            >
              Save Profile
            </button>
          </form>
        </section>

        {/* Create Workspace */}
        <section className="bg-surface-lowest border border-surface-container rounded-md p-6 space-y-4">
          <h2 className="font-headline text-[16px] font-semibold text-on-surface">
            Create Workspace
          </h2>
          <p className="text-sm text-on-surface-variant">
            Workspaces isolate workflows, credentials, members, and execution histories.
          </p>
          <form onSubmit={onCreateWorkspace} className="flex items-center gap-2">
            <input
              type="text"
              value={newWsName}
              onChange={(e) => setNewWsName(e.target.value)}
              placeholder="Production Ops"
              className="flex-1 h-10 px-3 rounded border border-outline-variant bg-surface text-sm text-on-surface focus:outline-none focus:border-primary"
            />
            <button
              type="submit"
              disabled={createWorkspaceMutation.isPending}
              className="inline-flex items-center gap-1.5 h-10 px-4 rounded bg-primary text-on-primary text-sm font-medium hover:bg-primary-container transition-colors duration-100"
            >
              <Plus className="w-4 h-4" />
              Create
            </button>
          </form>
          <div className="pt-2 space-y-1.5">
            {workspaces.map((ws) => (
              <div
                key={ws.id}
                className="flex items-center justify-between px-3 py-2 rounded bg-surface-low text-sm"
              >
                <span className="font-medium text-on-surface">{ws.name}</span>
                <span className="font-mono text-xs text-outline capitalize">{ws.role}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Members & RBAC */}
      <section className="bg-surface-lowest border border-surface-container rounded-md overflow-hidden">
        <div className="px-6 py-4 border-b border-surface-container flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-headline text-[16px] font-semibold text-on-surface">
              Members &amp; Roles
            </h2>
            <p className="text-sm text-on-surface-variant">
              Role hierarchy: Owner &gt; Admin &gt; Editor &gt; Viewer.
            </p>
          </div>
          {isAdmin && (
            <form onSubmit={onInvite} className="flex flex-wrap items-center gap-2">
              <input
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="registered-user@company.com"
                className="h-9 w-60 px-3 rounded border border-outline-variant bg-surface text-sm text-on-surface focus:outline-none focus:border-primary"
              />
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as WorkspaceRole)}
                className="h-9 px-2.5 rounded border border-outline-variant bg-surface text-sm text-on-surface focus:outline-none focus:border-primary"
              >
                <option value="admin">Admin</option>
                <option value="editor">Editor</option>
                <option value="viewer">Viewer</option>
              </select>
              <button
                type="submit"
                disabled={inviteMemberMutation.isPending}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded bg-primary text-on-primary text-sm font-medium hover:bg-primary-container"
              >
                <UserPlus className="w-4 h-4" />
                Add
              </button>
            </form>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-surface-container bg-surface-low text-left text-xs font-medium text-on-surface-variant">
                <th className="px-6 py-2.5">Name</th>
                <th className="px-6 py-2.5">Email</th>
                <th className="px-6 py-2.5">Role</th>
                <th className="px-6 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-container">
              {(membersQuery.data ?? []).map((member) => (
                <tr key={member.id}>
                  <td className="px-6 py-3 font-medium text-on-surface">{member.full_name}</td>
                  <td className="px-6 py-3 font-mono text-xs text-on-surface-variant">
                    {member.email}
                  </td>
                  <td className="px-6 py-3">
                    {isAdmin && member.role !== 'owner' ? (
                      <select
                        value={member.role}
                        onChange={(e) =>
                          updateRoleMutation.mutate({
                            memberId: member.id,
                            role: e.target.value as WorkspaceRole,
                          })
                        }
                        className="h-8 px-2 rounded border border-outline-variant bg-surface text-xs text-on-surface"
                      >
                        <option value="admin">Admin</option>
                        <option value="editor">Editor</option>
                        <option value="viewer">Viewer</option>
                      </select>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-surface-container text-xs font-medium capitalize text-on-surface-variant">
                        {member.role}
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-3 text-right">
                    {isAdmin && member.role !== 'owner' && (
                      <button
                        type="button"
                        onClick={() => removeMemberMutation.mutate(member.id)}
                        aria-label={`Remove ${member.email}`}
                        className="inline-flex items-center justify-center w-8 h-8 rounded text-on-surface-variant hover:bg-error-container hover:text-error"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Audit Logs (Admin/Owner only) */}
      {isAdmin && (
        <section className="bg-surface-lowest border border-surface-container rounded-md overflow-hidden">
          <div className="px-6 py-4 border-b border-surface-container">
            <h2 className="font-headline text-[16px] font-semibold text-on-surface">Audit Log</h2>
            <p className="text-sm text-on-surface-variant">
              Security-relevant workspace events (secrets automatically masked).
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-surface-container bg-surface-low text-left text-xs font-medium text-on-surface-variant">
                  <th className="px-6 py-2.5">Action</th>
                  <th className="px-6 py-2.5">Resource</th>
                  <th className="px-6 py-2.5">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container">
                {(auditQuery.data ?? []).map((log) => (
                  <tr key={log.id}>
                    <td className="px-6 py-2.5 font-mono text-xs text-primary">{log.action}</td>
                    <td className="px-6 py-2.5 font-mono text-xs text-on-surface-variant">
                      {log.resource_type}
                      {log.resource_id ? ` · ${log.resource_id.slice(0, 8)}` : ''}
                    </td>
                    <td className="px-6 py-2.5 font-mono text-xs text-outline tabular-nums">
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </AppShell>
  );
}
