import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  Copy,
  Download,
  FolderPlus,
  GitBranch,
  Play,
  Plus,
  Power,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import {
  Badge,
  Button,
  EmptyState,
  Modal,
  formatDuration,
  pluralize,
  useToast,
} from '../components/ui';
import { useAuthStore } from '../store/authStore';
import type { WorkflowDefinition } from '../types';

export function WorkflowsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId);

  const [search, setSearch] = useState('');
  const [selectedFolder, setSelectedFolder] = useState<string>('');
  const [newWorkflowOpen, setNewWorkflowOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [deleteFolderTarget, setDeleteFolderTarget] = useState<{ id: string; name: string } | null>(
    null,
  );
  const [deleteFolderWorkflows, setDeleteFolderWorkflows] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [runningId, setRunningId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const foldersQuery = useQuery({
    queryKey: ['folders', activeWorkspaceId],
    queryFn: () => api.listFolders(activeWorkspaceId!),
    enabled: Boolean(activeWorkspaceId),
  });

  const workflowsQuery = useQuery({
    queryKey: ['workflows', activeWorkspaceId, search, selectedFolder],
    queryFn: () =>
      api.listWorkflows(activeWorkspaceId!, {
        q: search.trim() || undefined,
        folder_id: selectedFolder || undefined,
      }),
    enabled: Boolean(activeWorkspaceId),
  });

  const createWorkflowMutation = useMutation({
    mutationFn: (name: string) =>
      api.createWorkflow(activeWorkspaceId!, {
        name,
        folder_id: selectedFolder || null,
      }),
    onSuccess: (wf) => {
      setNewName('');
      setNewWorkflowOpen(false);
      queryClient.invalidateQueries({ queryKey: ['workflows', activeWorkspaceId] });
      navigate(`/editor/${wf.id}`);
    },
    onError: (err) =>
      showToast(err instanceof ApiError ? err.message : 'Could not create workflow.', 'error'),
  });

  const createFolderMutation = useMutation({
    mutationFn: (name: string) => api.createFolder(activeWorkspaceId!, name),
    onSuccess: (folder) => {
      setNewFolderName('');
      setNewFolderOpen(false);
      setSelectedFolder(folder.id);
      showToast(`Created folder "${folder.name}".`);
      queryClient.invalidateQueries({ queryKey: ['folders', activeWorkspaceId] });
    },
    onError: (err) =>
      showToast(err instanceof ApiError ? err.message : 'Could not create folder.', 'error'),
  });

  const deleteFolderMutation = useMutation({
    mutationFn: ({ id, deleteWorkflows }: { id: string; deleteWorkflows: boolean }) =>
      api.deleteFolder(activeWorkspaceId!, id, deleteWorkflows),
    onSuccess: (_res, vars) => {
      const folderName = deleteFolderTarget?.name ?? 'Folder';
      setDeleteFolderTarget(null);
      setDeleteFolderWorkflows(false);
      if (selectedFolder === vars.id) {
        setSelectedFolder('');
      }
      queryClient.invalidateQueries({ queryKey: ['folders', activeWorkspaceId] });
      queryClient.invalidateQueries({ queryKey: ['workflows', activeWorkspaceId] });
      showToast(
        vars.deleteWorkflows
          ? `Deleted "${folderName}" and its workflows.`
          : `Deleted "${folderName}". Workflows were kept.`,
      );
    },
    onError: (err) =>
      showToast(err instanceof ApiError ? err.message : 'Could not delete folder.', 'error'),
  });

  const moveFolderMutation = useMutation({
    mutationFn: ({ workflowId, folderId }: { workflowId: string; folderId: string | null }) =>
      api.updateWorkflow(activeWorkspaceId!, workflowId, { folder_id: folderId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workflows', activeWorkspaceId] });
      showToast('Moved workflow.');
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      api.updateWorkflow(activeWorkspaceId!, id, { is_active: isActive }),
    onSuccess: (wf) => {
      queryClient.invalidateQueries({ queryKey: ['workflows', activeWorkspaceId] });
      showToast(wf.is_active ? `Activated "${wf.name}".` : `Deactivated "${wf.name}".`);
    },
  });

  const duplicateMutation = useMutation({
    mutationFn: (id: string) => api.duplicateWorkflow(activeWorkspaceId!, id),
    onSuccess: (wf) => {
      queryClient.invalidateQueries({ queryKey: ['workflows', activeWorkspaceId] });
      showToast(`Duplicated "${wf.name}".`);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteWorkflow(activeWorkspaceId!, id),
    onSuccess: () => {
      setDeleteTarget(null);
      queryClient.invalidateQueries({ queryKey: ['workflows', activeWorkspaceId] });
      showToast('Workflow deleted.');
    },
  });

  async function handleRunWorkflow(workflowId: string, name: string) {
    if (!activeWorkspaceId) return;
    setRunningId(workflowId);
    try {
      const exec = await api.executeWorkflow(activeWorkspaceId, workflowId, {});
      showToast(
        `Executed "${name}" — ${exec.status} (${formatDuration(exec.duration_ms ?? 0)}).`,
        exec.status === 'succeeded' ? 'success' : 'error',
      );
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Execution failed.', 'error');
    } finally {
      setRunningId(null);
    }
  }

  async function handleExport(workflowId: string, name: string) {
    if (!activeWorkspaceId) return;
    try {
      const data = await api.exportWorkflow(activeWorkspaceId, workflowId);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`Exported "${name}".`);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Export failed.', 'error');
    }
  }

  async function handleImportFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !activeWorkspaceId) return;
    try {
      const parsed = JSON.parse(await file.text()) as {
        name?: string;
        description?: string;
        definition?: WorkflowDefinition;
        nodes?: Record<string, unknown>[];
        connections?: Record<string, unknown>;
      };
      const wf = await api.importWorkflow(activeWorkspaceId, {
        name: parsed.name || file.name.replace(/\.json$/i, ''),
        description: parsed.description ?? '',
        folder_id: selectedFolder || null,
        definition: parsed.definition,
        nodes: parsed.nodes,
        connections: parsed.connections,
      });
      queryClient.invalidateQueries({ queryKey: ['workflows', activeWorkspaceId] });
      showToast(`Imported "${wf.name}".`);
      navigate(`/editor/${wf.id}`);
    } catch (err) {
      showToast(
        err instanceof Error ? `Import failed: ${err.message}` : 'Invalid workflow JSON.',
        'error',
      );
    } finally {
      e.target.value = '';
    }
  }

  const folders = foldersQuery.data ?? [];
  const workflows = workflowsQuery.data ?? [];

  return (
    <AppShell
      title="Workflows"
      statusLabel={`${workflows.length} total`}
      statusTone="neutral"
      headerAction={
        <>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={(e) => void handleImportFile(e)}
            className="hidden"
          />
          <Button
            variant="secondary"
            icon={<Upload className="w-4 h-4" />}
            onClick={() => fileInputRef.current?.click()}
          >
            Import JSON
          </Button>
          <Button
            variant="primary"
            icon={<Plus className="w-4 h-4" />}
            onClick={() => setNewWorkflowOpen(true)}
          >
            New workflow
          </Button>
        </>
      }
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-[360px]">
          <Search
            className="w-4 h-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search workflows…"
            aria-label="Search workflows"
            className="w-full h-[38px] pl-9 pr-3 rounded-md border border-border-strong bg-surface text-[14px] placeholder:text-text-disabled focus:border-brand-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedFolder('')}
            className={[
              'h-8 px-3 rounded-full text-[13px] font-medium border transition-colors duration-fast',
              selectedFolder === ''
                ? 'bg-brand-700 text-text-on-brand border-brand-700'
                : 'bg-surface text-text-secondary border-border hover:bg-hover hover:text-text-primary',
            ].join(' ')}
          >
            All folders
          </button>
          {folders.map((folder) => {
            const active = selectedFolder === folder.id;
            return (
              <div
                key={folder.id}
                className={[
                  'inline-flex items-center h-8 rounded-full border transition-colors duration-fast overflow-hidden',
                  active
                    ? 'bg-brand-700 text-text-on-brand border-brand-700'
                    : 'bg-surface text-text-secondary border-border hover:bg-hover hover:text-text-primary',
                ].join(' ')}
              >
                <button
                  type="button"
                  onClick={() => setSelectedFolder(active ? '' : folder.id)}
                  className="h-full pl-3 pr-2 text-[13px] font-medium"
                >
                  {folder.name}
                </button>
                <button
                  type="button"
                  title={`Delete folder "${folder.name}"`}
                  aria-label={`Delete folder ${folder.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setDeleteFolderWorkflows(false);
                    setDeleteFolderTarget({ id: folder.id, name: folder.name });
                  }}
                  className={[
                    'h-full w-7 flex items-center justify-center transition-colors duration-fast border-l',
                    active
                      ? 'border-white/25 text-text-on-brand/85 hover:text-text-on-brand hover:bg-black/10'
                      : 'border-border text-text-muted hover:text-danger-text hover:bg-danger-bg',
                  ].join(' ')}
                >
                  <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              </div>
            );
          })}
          <Button
            variant="ghost"
            size="sm"
            icon={<FolderPlus className="w-4 h-4" />}
            onClick={() => setNewFolderOpen(true)}
          >
            New folder
          </Button>
        </div>
      </div>

      {/* Grid */}
      {workflowsQuery.isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-52 rounded-lg bg-surface border border-border animate-pulse" />
          ))}
        </div>
      ) : workflows.length === 0 && !search.trim() && !selectedFolder ? (
        <div className="bg-surface border border-border rounded-lg">
          <EmptyState
            icon={<GitBranch className="w-5 h-5" />}
            title="No workflows yet"
            description="Create your first workflow or import a JSON file."
            action={
              <>
                <Button
                  variant="primary"
                  icon={<Plus className="w-4 h-4" />}
                  onClick={() => setNewWorkflowOpen(true)}
                >
                  New workflow
                </Button>
                <Button
                  variant="secondary"
                  icon={<Upload className="w-4 h-4" />}
                  onClick={() => fileInputRef.current?.click()}
                >
                  Import JSON
                </Button>
              </>
            }
          />
        </div>
      ) : workflows.length === 0 ? (
        <div className="bg-surface border border-border rounded-lg">
          <EmptyState
            icon={<Search className="w-5 h-5" />}
            title="No workflows match your search"
            description="Try a different keyword or clear the active folder filter."
            action={
              <Button
                variant="ghost"
                onClick={() => {
                  setSearch('');
                  setSelectedFolder('');
                }}
              >
                Clear filters
              </Button>
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {workflows.map((wf) => (
            <article
              key={wf.id}
              className="bg-surface border border-border rounded-lg p-5 flex flex-col gap-4 hover:border-border-strong transition-colors duration-fast shadow-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => navigate(`/editor/${wf.id}`)}
                  className="text-left min-w-0 flex-1 group"
                >
                  <h2 className="text-[15px] leading-[22px] font-semibold text-text-primary truncate group-hover:text-brand-700 transition-colors duration-fast">
                    {wf.name}
                  </h2>
                </button>
                <Badge tone={wf.is_active ? 'success' : 'neutral'}>
                  {wf.is_active ? 'Active' : 'Draft'}
                </Badge>
              </div>

              <p className="text-[13px] leading-5 text-text-secondary line-clamp-2 flex-1">
                {wf.description || 'No description provided.'}
              </p>

              <div className="pt-3 border-t border-border flex items-center justify-between gap-2 text-[13px] text-text-muted tabular-nums">
                <span>
                  {pluralize(wf.node_count, 'node')} · v{wf.current_version}
                </span>
                <select
                  aria-label={`Folder for ${wf.name}`}
                  value={wf.folder_id ?? ''}
                  onChange={(e) =>
                    moveFolderMutation.mutate({
                      workflowId: wf.id,
                      folderId: e.target.value || null,
                    })
                  }
                  className="h-7 px-2 rounded-sm border border-border bg-subtle text-[12px] text-text-secondary max-w-[140px] truncate"
                >
                  <option value="">No folder</option>
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={runningId === wf.id}
                    icon={<Play className="w-3.5 h-3.5" />}
                    onClick={() => void handleRunWorkflow(wf.id, wf.name)}
                  >
                    Run
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => navigate(`/editor/${wf.id}`)}
                  >
                    Edit
                  </Button>
                </div>

                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    title={wf.is_active ? 'Deactivate' : 'Activate'}
                    aria-label={wf.is_active ? `Deactivate ${wf.name}` : `Activate ${wf.name}`}
                    onClick={() =>
                      toggleActiveMutation.mutate({ id: wf.id, isActive: !wf.is_active })
                    }
                    className="w-8 h-8 rounded-md flex items-center justify-center text-text-secondary hover:bg-subtle hover:text-text-primary transition-colors duration-fast"
                  >
                    <Power className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                  <button
                    type="button"
                    title="Duplicate"
                    aria-label={`Duplicate ${wf.name}`}
                    onClick={() => duplicateMutation.mutate(wf.id)}
                    className="w-8 h-8 rounded-md flex items-center justify-center text-text-secondary hover:bg-subtle hover:text-text-primary transition-colors duration-fast"
                  >
                    <Copy className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                  <button
                    type="button"
                    title="Export JSON"
                    aria-label={`Export ${wf.name}`}
                    onClick={() => void handleExport(wf.id, wf.name)}
                    className="w-8 h-8 rounded-md flex items-center justify-center text-text-secondary hover:bg-subtle hover:text-text-primary transition-colors duration-fast"
                  >
                    <Download className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                  <div className="w-px h-5 bg-border mx-1" aria-hidden="true" />
                  <button
                    type="button"
                    title="Delete"
                    aria-label={`Delete ${wf.name}`}
                    onClick={() => setDeleteTarget({ id: wf.id, name: wf.name })}
                    className="w-8 h-8 rounded-md flex items-center justify-center text-text-secondary hover:bg-danger-bg hover:text-danger-text transition-colors duration-fast"
                  >
                    <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* New workflow modal */}
      <Modal
        open={newWorkflowOpen}
        onClose={() => setNewWorkflowOpen(false)}
        title="New workflow"
        description="Start from a blank canvas and add triggers, logic, and integrations."
        footer={
          <>
            <Button variant="secondary" onClick={() => setNewWorkflowOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={createWorkflowMutation.isPending}
              disabled={!newName.trim()}
              onClick={() => createWorkflowMutation.mutate(newName.trim())}
            >
              Create workflow
            </Button>
          </>
        }
      >
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            if (newName.trim()) createWorkflowMutation.mutate(newName.trim());
          }}
          className="space-y-1.5"
        >
          <label
            htmlFor="new-workflow-name"
            className="block text-[14px] font-medium text-text-primary"
          >
            Workflow name
          </label>
          <input
            id="new-workflow-name"
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="e.g. Inbound lead router"
            className="w-full h-[38px] px-3 rounded-md border border-border-strong bg-surface text-[14px] placeholder:text-text-disabled focus:border-brand-500"
          />
        </form>
      </Modal>

      {/* New folder modal */}
      <Modal
        open={newFolderOpen}
        onClose={() => setNewFolderOpen(false)}
        title="New folder"
        description="Organize related workflows together."
        footer={
          <>
            <Button variant="secondary" onClick={() => setNewFolderOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={createFolderMutation.isPending}
              disabled={!newFolderName.trim()}
              onClick={() => createFolderMutation.mutate(newFolderName.trim())}
            >
              Create folder
            </Button>
          </>
        }
      >
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            if (newFolderName.trim()) createFolderMutation.mutate(newFolderName.trim());
          }}
          className="space-y-1.5"
        >
          <label
            htmlFor="new-folder-name"
            className="block text-[14px] font-medium text-text-primary"
          >
            Folder name
          </label>
          <input
            id="new-folder-name"
            type="text"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder="e.g. Production automations"
            className="w-full h-[38px] px-3 rounded-md border border-border-strong bg-surface text-[14px] placeholder:text-text-disabled focus:border-brand-500"
          />
        </form>
      </Modal>

      {/* Delete folder confirmation */}
      <Modal
        open={Boolean(deleteFolderTarget)}
        onClose={() => {
          setDeleteFolderTarget(null);
          setDeleteFolderWorkflows(false);
        }}
        title={`Delete folder "${deleteFolderTarget?.name ?? ''}"?`}
        description="Choose what should happen to the workflows inside this folder."
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setDeleteFolderTarget(null);
                setDeleteFolderWorkflows(false);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={deleteFolderMutation.isPending}
              onClick={() =>
                deleteFolderTarget &&
                deleteFolderMutation.mutate({
                  id: deleteFolderTarget.id,
                  deleteWorkflows: deleteFolderWorkflows,
                })
              }
            >
              Delete folder
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-[14px] leading-6 text-text-secondary">
            By default, workflows inside this folder are <strong>kept</strong> and moved to No
            folder.
          </p>
          <label className="flex items-start gap-3 p-3.5 rounded-md border border-border bg-subtle cursor-pointer hover:bg-hover transition-colors duration-fast">
            <input
              type="checkbox"
              checked={deleteFolderWorkflows}
              onChange={(e) => setDeleteFolderWorkflows(e.target.checked)}
              className="mt-1 rounded-sm border-border-strong accent-danger-solid"
            />
            <div>
              <div className="text-[14px] font-medium text-text-primary">
                Also delete workflows inside this folder
              </div>
              <div className="text-[13px] text-text-muted mt-0.5">
                {deleteFolderWorkflows
                  ? 'All workflows inside this folder will be permanently deleted.'
                  : 'Leave unchecked to keep all workflows safe.'}
              </div>
            </div>
          </label>
        </div>
      </Modal>

      {/* Delete workflow confirmation */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={`Delete "${deleteTarget?.name ?? ''}"?`}
        description="This workflow and its version history will be permanently deleted."
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={deleteMutation.isPending}
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
            >
              Delete workflow
            </Button>
          </>
        }
      >
        <p className="text-[14px] text-text-secondary">
          Any webhook triggers or schedules pointing to this workflow will stop firing.
        </p>
      </Modal>
    </AppShell>
  );
}
