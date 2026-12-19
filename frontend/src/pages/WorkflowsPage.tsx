import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  Plus,
  Search,
  Copy,
  Trash2,
  Download,
  Upload,
  FolderPlus,
  Power,
  GitBranch,
  Play,
  X,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import { useAuthStore } from '../store/authStore';
import type { WorkflowDefinition } from '../types';

export function WorkflowsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId);

  const [search, setSearch] = useState('');
  const [selectedFolder, setSelectedFolder] = useState<string>('');
  const [newName, setNewName] = useState('');
  const [newFolderName, setNewFolderName] = useState('');
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [runStates, setRunStates] = useState<
    Record<string, { status: 'running' | 'succeeded' | 'failed'; text: string }>
  >({});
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
      queryClient.invalidateQueries({ queryKey: ['workflows', activeWorkspaceId] });
      navigate(`/editor/${wf.id}`);
    },
    onError: (err) =>
      setFeedback({ tone: 'err', text: err instanceof ApiError ? err.message : 'Failed to create workflow' }),
  });

  const createFolderMutation = useMutation({
    mutationFn: (name: string) => api.createFolder(activeWorkspaceId!, name),
    onSuccess: (folder) => {
      setNewFolderName('');
      setSelectedFolder(folder.id);
      setFeedback({ tone: 'ok', text: `Created folder "${folder.name}".` });
      queryClient.invalidateQueries({ queryKey: ['folders', activeWorkspaceId] });
    },
    onError: (err) =>
      setFeedback({ tone: 'err', text: err instanceof ApiError ? err.message : 'Failed to create folder' }),
  });

  const deleteFolderMutation = useMutation({
    mutationFn: (folderId: string) => api.deleteFolder(activeWorkspaceId!, folderId),
    onSuccess: (_res, folderId) => {
      if (selectedFolder === folderId) setSelectedFolder('');
      queryClient.invalidateQueries({ queryKey: ['folders', activeWorkspaceId] });
      queryClient.invalidateQueries({ queryKey: ['workflows', activeWorkspaceId] });
    },
  });

  const moveFolderMutation = useMutation({
    mutationFn: ({ workflowId, folderId }: { workflowId: string; folderId: string | null }) =>
      api.updateWorkflow(activeWorkspaceId!, workflowId, { folder_id: folderId }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['workflows', activeWorkspaceId] }),
  });

  const toggleActiveMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      api.updateWorkflow(activeWorkspaceId!, id, { is_active: isActive }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['workflows', activeWorkspaceId] }),
  });

  const duplicateMutation = useMutation({
    mutationFn: (id: string) => api.duplicateWorkflow(activeWorkspaceId!, id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['workflows', activeWorkspaceId] }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteWorkflow(activeWorkspaceId!, id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['workflows', activeWorkspaceId] }),
  });

  async function handleRunWorkflow(workflowId: string, name: string) {
    if (!activeWorkspaceId) return;
    setRunStates((s) => ({ ...s, [workflowId]: { status: 'running', text: 'Running…' } }));
    try {
      const exec = await api.executeWorkflow(activeWorkspaceId, workflowId, {});
      setRunStates((s) => ({
        ...s,
        [workflowId]: {
          status: exec.status === 'succeeded' ? 'succeeded' : 'failed',
          text:
            exec.status === 'succeeded'
              ? `Succeeded · ${exec.duration_ms ?? 0}ms`
              : `Failed: ${exec.error_message ?? 'error'}`,
        },
      }));
      setFeedback({
        tone: exec.status === 'succeeded' ? 'ok' : 'err',
        text: `Executed "${name}" — ${exec.status} (${exec.duration_ms ?? 0}ms).`,
      });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Execution failed';
      setRunStates((s) => ({ ...s, [workflowId]: { status: 'failed', text: msg } }));
      setFeedback({ tone: 'err', text: msg });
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
    } catch (err) {
      setFeedback({ tone: 'err', text: err instanceof ApiError ? err.message : 'Export failed' });
    }
  }

  async function handleImportFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !activeWorkspaceId) return;
    setFeedback(null);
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
      navigate(`/editor/${wf.id}`);
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? `Import failed: ${err.message}` : 'Invalid workflow JSON',
      });
    } finally {
      e.target.value = '';
    }
  }

  function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!activeWorkspaceId || !newName.trim()) return;
    setFeedback(null);
    createWorkflowMutation.mutate(newName.trim());
  }

  function onCreateFolder(e: FormEvent) {
    e.preventDefault();
    if (!activeWorkspaceId) {
      setFeedback({ tone: 'err', text: 'Select a workspace before creating a folder.' });
      return;
    }
    if (!newFolderName.trim()) {
      setFeedback({ tone: 'err', text: 'Enter a folder name first.' });
      return;
    }
    setFeedback(null);
    createFolderMutation.mutate(newFolderName.trim());
  }

  const folders = foldersQuery.data ?? [];
  const workflows = workflowsQuery.data ?? [];

  return (
    <AppShell
      title="Workflows"
      statusLabel={`${workflows.length} total`}
      statusTone="neutral"
      headerAction={
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded border border-outline-variant bg-surface-lowest text-sm font-medium text-on-surface hover:bg-surface-low"
          >
            <Upload className="w-4 h-4" />
            Import JSON
          </button>
        </div>
      }
    >
      {feedback && (
        <div
          className={`rounded border px-4 py-2.5 text-sm flex items-center justify-between gap-2 ${
            feedback.tone === 'ok'
              ? 'border-success/30 bg-success-container text-on-success-container'
              : 'border-error/30 bg-error-container text-on-error-container'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss"
            className="opacity-70 hover:opacity-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Create & Search bar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
        <form onSubmit={onCreate} className="lg:col-span-5 flex items-center gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New workflow name…"
            className="flex-1 h-10 px-3 rounded border border-outline-variant bg-surface-lowest text-sm text-on-surface focus:outline-none focus:border-primary"
          />
          <button
            type="submit"
            disabled={createWorkflowMutation.isPending || !activeWorkspaceId}
            className="inline-flex items-center gap-1.5 h-10 px-4 rounded bg-primary text-on-primary text-sm font-medium hover:bg-primary-container shrink-0 disabled:opacity-60"
          >
            <Plus className="w-4 h-4" />
            Create
          </button>
        </form>

        <div className="lg:col-span-4 relative">
          <Search className="w-4 h-4 text-outline absolute left-3 top-3" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search workflows…"
            className="w-full h-10 pl-9 pr-3 rounded border border-outline-variant bg-surface-lowest text-sm text-on-surface focus:outline-none focus:border-primary"
          />
        </div>

        <form onSubmit={onCreateFolder} className="lg:col-span-3 flex items-center gap-2">
          <input
            type="text"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder="New folder…"
            className="flex-1 h-10 px-3 rounded border border-outline-variant bg-surface-lowest text-sm text-on-surface focus:outline-none focus:border-primary min-w-0"
          />
          <button
            type="submit"
            disabled={createFolderMutation.isPending}
            title="Create folder"
            aria-label="Create folder"
            className="h-10 w-10 rounded border border-outline-variant bg-surface-lowest flex items-center justify-center text-on-surface-variant hover:bg-surface-low shrink-0 disabled:opacity-50"
          >
            <FolderPlus className="w-4 h-4" />
          </button>
        </form>
      </div>

      {/* Folder pills */}
      {folders.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedFolder('')}
            className={`px-3 py-1 rounded-full text-xs font-medium border ${
              selectedFolder === ''
                ? 'bg-primary text-on-primary border-primary'
                : 'bg-surface-lowest text-on-surface-variant border-outline-variant hover:bg-surface-low'
            }`}
          >
            All Folders
          </button>
          {folders.map((f) => (
            <span
              key={f.id}
              className={`inline-flex items-center gap-1 pl-3 pr-1.5 py-1 rounded-full text-xs font-medium border ${
                selectedFolder === f.id
                  ? 'bg-primary text-on-primary border-primary'
                  : 'bg-surface-lowest text-on-surface-variant border-outline-variant hover:bg-surface-low'
              }`}
            >
              <button type="button" onClick={() => setSelectedFolder(f.id)}>
                {f.name}
              </button>
              <button
                type="button"
                aria-label={`Delete folder ${f.name}`}
                onClick={() => deleteFolderMutation.mutate(f.id)}
                className="rounded-full p-0.5 opacity-70 hover:opacity-100"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Workflows Grid */}
      {workflows.length === 0 ? (
        <div className="bg-surface-lowest border border-dashed border-outline-variant rounded-md p-12 text-center space-y-2">
          <GitBranch className="w-7 h-7 text-outline mx-auto" />
          <p className="font-headline text-[16px] font-semibold text-on-surface">
            {selectedFolder ? 'No workflows in this folder yet' : 'No workflows yet'}
          </p>
          <p className="text-sm text-on-surface-variant">
            {selectedFolder
              ? 'Create a workflow above or assign an existing workflow using the folder dropdown on its card.'
              : 'Create your first workflow above or import a RelayFlow / n8n JSON definition.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {workflows.map((wf) => {
            const run = runStates[wf.id];
            return (
              <article
                key={wf.id}
                className="bg-surface-lowest border border-surface-container rounded-md p-5 flex flex-col gap-3 hover:border-outline-variant transition-colors duration-100"
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => navigate(`/editor/${wf.id}`)}
                    className="text-left min-w-0 flex-1"
                  >
                    <h3 className="font-headline text-[16px] font-semibold text-on-surface truncate hover:text-primary">
                      {wf.name}
                    </h3>
                    <p className="text-xs text-on-surface-variant line-clamp-2 mt-0.5">
                      {wf.description || 'No description'}
                    </p>
                  </button>
                  <span
                    className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                      wf.is_active
                        ? 'bg-success-container text-on-success-container'
                        : 'bg-surface-container text-on-surface-variant'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        wf.is_active ? 'bg-success' : 'bg-outline'
                      }`}
                    />
                    {wf.is_active ? 'Active' : 'Draft'}
                  </span>
                </div>

                <div className="pt-2 border-t border-surface-container flex items-center justify-between gap-2 text-xs font-mono text-outline tabular-nums">
                  <span>
                    {wf.node_count} nodes · v{wf.current_version}
                  </span>
                  {folders.length > 0 ? (
                    <select
                      aria-label={`Folder for ${wf.name}`}
                      value={wf.folder_id ?? ''}
                      onChange={(e) =>
                        moveFolderMutation.mutate({
                          workflowId: wf.id,
                          folderId: e.target.value || null,
                        })
                      }
                      className="h-6 px-1.5 rounded border border-outline-variant bg-surface font-body text-[11px] text-on-surface"
                    >
                      <option value="">No folder</option>
                      {folders.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span>{new Date(wf.updated_at).toLocaleDateString()}</span>
                  )}
                </div>

                {run && (
                  <div
                    className={`px-2.5 py-1 rounded font-mono text-[11px] truncate ${
                      run.status === 'succeeded'
                        ? 'bg-success-container text-on-success-container'
                        : run.status === 'failed'
                          ? 'bg-error-container text-on-error-container'
                          : 'bg-warning-container text-on-warning-container'
                    }`}
                  >
                    {run.text}
                  </div>
                )}

                <div className="flex items-center justify-between gap-1 pt-1">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={run?.status === 'running'}
                      onClick={() => void handleRunWorkflow(wf.id, wf.name)}
                      className="inline-flex items-center gap-1 h-8 px-2.5 rounded bg-primary text-on-primary text-xs font-medium hover:bg-primary-container disabled:opacity-60 transition-colors duration-100"
                    >
                      <Play className="w-3 h-3" />
                      Run
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/editor/${wf.id}`)}
                      className="h-8 px-2.5 rounded bg-surface-variant text-primary text-xs font-medium hover:bg-surface-container transition-colors duration-100"
                    >
                      Edit
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      title={wf.is_active ? 'Deactivate' : 'Activate'}
                      aria-label={wf.is_active ? 'Deactivate workflow' : 'Activate workflow'}
                      onClick={() =>
                        toggleActiveMutation.mutate({ id: wf.id, isActive: !wf.is_active })
                      }
                      className="w-8 h-8 rounded flex items-center justify-center text-on-surface-variant hover:bg-surface-low"
                    >
                      <Power className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Duplicate"
                      aria-label="Duplicate workflow"
                      onClick={() => duplicateMutation.mutate(wf.id)}
                      className="w-8 h-8 rounded flex items-center justify-center text-on-surface-variant hover:bg-surface-low"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Download Portable JSON"
                      aria-label="Download workflow JSON"
                      onClick={() => void handleExport(wf.id, wf.name)}
                      className="w-8 h-8 rounded flex items-center justify-center text-on-surface-variant hover:bg-surface-low"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Delete"
                      aria-label="Delete workflow"
                      onClick={() => deleteMutation.mutate(wf.id)}
                      className="w-8 h-8 rounded flex items-center justify-center text-on-surface-variant hover:bg-error-container hover:text-error"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
