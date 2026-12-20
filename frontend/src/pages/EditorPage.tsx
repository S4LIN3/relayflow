import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Undo2,
  Redo2,
  Save,
  Download,
  History,
  PanelLeft,
  Power,
  RotateCcw,
  Play,
} from 'lucide-react';
import { api } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import { InspectorDrawer } from '../components/editor/InspectorDrawer';
import { NodeLibraryPanel } from '../components/editor/NodeLibraryPanel';
import { RelayNodeCard } from '../components/editor/RelayNodeCard';
import { useAuthStore } from '../store/authStore';
import { useEditorStore } from '../store/editorStore';
import type { NodeCatalogItem } from '../types';

const nodeTypes = { relayNode: RelayNodeCard };

function EditorInner() {
  const { workflowId } = useParams<{ workflowId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId);
  const reactFlow = useReactFlow();
  const wrapperRef = useRef<HTMLDivElement>(null);

  const [view, setView] = useState<'canvas' | 'history'>('canvas');
  const [libraryOpen, setLibraryOpen] = useState(true);
  const [commitNote, setCommitNote] = useState('');

  const {
    workflowId: loadedId,
    workflowName,
    isActive,
    currentVersion,
    nodes,
    edges,
    past,
    future,
    isDirty,
    saveState,
    lastSavedAt,
    loadWorkflow,
    setMeta,
    onNodesChange,
    onEdgesChange,
    onConnect,
    addNode,
    selectNode,
    copySelectedNode,
    pasteNode,
    undo,
    redo,
    markSaving,
    markSaved,
    markSaveError,
    applyExecution,
    lastExecution,
    toDefinition,
  } = useEditorStore();

  const catalogQuery = useQuery({
    queryKey: ['node-catalog'],
    queryFn: api.getNodeCatalog,
  });
  const catalog = useMemo(() => catalogQuery.data ?? [], [catalogQuery.data]);

  // If no workflowId in URL, load the most recent workflow or create one
  const workflowsListQuery = useQuery({
    queryKey: ['workflows', activeWorkspaceId],
    queryFn: () => api.listWorkflows(activeWorkspaceId!),
    enabled: Boolean(activeWorkspaceId && !workflowId),
  });

  useEffect(() => {
    if (workflowId || !activeWorkspaceId || !workflowsListQuery.data) return;
    if (workflowsListQuery.data.length > 0) {
      navigate(`/editor/${workflowsListQuery.data[0].id}`, { replace: true });
    }
  }, [workflowId, activeWorkspaceId, workflowsListQuery.data, navigate]);

  const workflowQuery = useQuery({
    queryKey: ['workflow', activeWorkspaceId, workflowId],
    queryFn: () => api.getWorkflow(activeWorkspaceId!, workflowId!),
    enabled: Boolean(activeWorkspaceId && workflowId && catalog.length > 0),
  });

  useEffect(() => {
    if (workflowQuery.data && catalog.length > 0 && loadedId !== workflowQuery.data.id) {
      loadWorkflow(workflowQuery.data, catalog);
    }
  }, [workflowQuery.data, catalog, loadedId, loadWorkflow]);

  const versionsQuery = useQuery({
    queryKey: ['workflow-versions', activeWorkspaceId, workflowId],
    queryFn: () => api.listWorkflowVersions(activeWorkspaceId!, workflowId!),
    enabled: Boolean(activeWorkspaceId && workflowId && view === 'history'),
  });

  const persistWorkflow = useCallback(
    async (opts?: { saveVersion?: boolean; note?: string; toggleActive?: boolean }) => {
      if (!activeWorkspaceId || !workflowId) return;
      markSaving();
      try {
        const updated = await api.updateWorkflow(activeWorkspaceId, workflowId, {
          name: workflowName,
          is_active: opts?.toggleActive ?? isActive,
          definition: toDefinition(),
          save_version: opts?.saveVersion ?? false,
          commit_note: opts?.note ?? '',
        });
        markSaved(new Date().toISOString(), updated.current_version);
        if (opts?.toggleActive !== undefined) {
          setMeta({ isActive: updated.is_active });
        }
        if (opts?.saveVersion) {
          setCommitNote('');
          queryClient.invalidateQueries({
            queryKey: ['workflow-versions', activeWorkspaceId, workflowId],
          });
        }
        queryClient.invalidateQueries({ queryKey: ['workflows', activeWorkspaceId] });
      } catch {
        markSaveError();
      }
    },
    [
      activeWorkspaceId,
      workflowId,
      workflowName,
      isActive,
      toDefinition,
      markSaving,
      markSaved,
      markSaveError,
      setMeta,
      queryClient,
    ],
  );

  // Debounced auto-save
  useEffect(() => {
    if (!isDirty || !workflowId) return;
    const timer = window.setTimeout(() => {
      void persistWorkflow();
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [isDirty, nodes, edges, workflowName, workflowId, persistWorkflow]);

  // Keyboard shortcuts: Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl/Cmd+C/V, Ctrl/Cmd+S
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      if (inInput) return;

      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (mod && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        redo();
      } else if (mod && e.key.toLowerCase() === 'c') {
        copySelectedNode();
      } else if (mod && e.key.toLowerCase() === 'v') {
        pasteNode();
      } else if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void persistWorkflow();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undo, redo, copySelectedNode, pasteNode, persistWorkflow]);

  const restoreMutation = useMutation({
    mutationFn: (versionNumber: number) =>
      api.restoreWorkflowVersion(activeWorkspaceId!, workflowId!, versionNumber),
    onSuccess: (wf) => {
      loadWorkflow(wf, catalog);
      queryClient.invalidateQueries({
        queryKey: ['workflow-versions', activeWorkspaceId, workflowId],
      });
      setView('canvas');
    },
  });

  const handleAddNodeFromPalette = useCallback(
    (item: NodeCatalogItem) => {
      const center = reactFlow.screenToFlowPosition({
        x: window.innerWidth / 2,
        y: window.innerHeight / 2,
      });
      addNode(item, {
        x: center.x + (Math.random() - 0.5) * 80,
        y: center.y + (Math.random() - 0.5) * 80,
      });
    },
    [reactFlow, addNode],
  );

  const onDragOver = useCallback((e: DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  }, []);

  const onDrop = useCallback(
    (e: DragEvent) => {
      e.preventDefault();
      const nodeType = e.dataTransfer.getData('application/relayflow-node');
      const item = catalog.find((c) => c.type === nodeType);
      if (!item) return;
      const position = reactFlow.screenToFlowPosition({ x: e.clientX, y: e.clientY });
      addNode(item, position);
    },
    [catalog, reactFlow, addNode],
  );

  const runWorkflowMutation = useMutation({
    mutationFn: () =>
      api.executeWorkflow(activeWorkspaceId!, workflowId!, {
        definition_override: toDefinition(),
      }),
    onSuccess: (execution) => {
      applyExecution(execution);
    },
  });

  const handleExport = async () => {
    if (!activeWorkspaceId || !workflowId) return;
    const payload = await api.exportWorkflow(activeWorkspaceId, workflowId);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${workflowName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!workflowId) {
    return (
      <AppShell title="Visual Workflow Editor" statusLabel="No Workflow" statusTone="neutral">
        <div className="bg-surface-lowest border border-outline-variant rounded-md p-10 max-w-md mx-auto text-center space-y-4">
          <h2 className="font-headline text-[18px] font-semibold text-on-surface">
            Create or open a workflow
          </h2>
          <p className="text-sm text-on-surface-variant">
            No workflows exist in this workspace yet.
          </p>
          <button
            type="button"
            onClick={() => navigate('/workflows')}
            className="h-9 px-4 rounded bg-primary text-on-primary text-sm font-medium hover:bg-primary-container"
          >
            Go to Workflows
          </button>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell
      title={workflowName}
      statusLabel={isActive ? 'Active' : 'Draft'}
      statusTone={isActive ? 'success' : 'neutral'}
      fullBleed
      headerAction={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void persistWorkflow({ toggleActive: !isActive })}
            className={`inline-flex items-center gap-1.5 h-9 px-3 rounded border text-xs font-medium ${
              isActive
                ? 'border-success/40 bg-success-container text-on-success-container'
                : 'border-outline-variant bg-surface-lowest text-on-surface hover:bg-surface-low'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            {isActive ? 'Active' : 'Activate'}
          </button>
          <button
            type="button"
            onClick={handleExport}
            title="Export JSON"
            aria-label="Export JSON"
            className="inline-flex items-center justify-center w-9 h-9 rounded border border-outline-variant bg-surface-lowest text-on-surface-variant hover:bg-surface-low"
          >
            <Download className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={runWorkflowMutation.isPending}
            onClick={() => runWorkflowMutation.mutate()}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded bg-primary text-on-primary text-sm font-medium hover:bg-primary-container disabled:opacity-60"
          >
            <Play className="w-3.5 h-3.5" />
            {runWorkflowMutation.isPending ? 'Running…' : 'Test Workflow'}
          </button>
          <button
            type="button"
            onClick={() => void persistWorkflow()}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded border border-outline-variant bg-surface-lowest text-sm font-medium text-on-surface hover:bg-surface-low"
          >
            <Save className="w-4 h-4" />
            Save
          </button>
        </div>
      }
    >
      {/* Editor Sub-bar (matches RelayFlow reference) */}
      <div className="px-6 py-2 bg-surface-low border-b border-surface-container flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setLibraryOpen((v) => !v)}
            aria-label="Toggle node library"
            className={`w-8 h-8 rounded flex items-center justify-center border ${
              libraryOpen
                ? 'bg-surface-lowest border-outline-variant text-primary'
                : 'border-transparent text-on-surface-variant hover:bg-surface-container'
            }`}
          >
            <PanelLeft className="w-4 h-4" />
          </button>

          <div
            role="tablist"
            className="inline-flex items-center bg-surface-container rounded p-0.5 gap-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={view === 'canvas'}
              onClick={() => setView('canvas')}
              className={`px-3 py-1 rounded-sm text-xs font-medium ${
                view === 'canvas'
                  ? 'bg-surface-lowest text-on-surface shadow-sm'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Canvas
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === 'history'}
              onClick={() => setView('history')}
              className={`inline-flex items-center gap-1 px-3 py-1 rounded-sm text-xs font-medium ${
                view === 'history'
                  ? 'bg-surface-lowest text-on-surface shadow-sm'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <History className="w-3 h-3" />
              History
            </button>
          </div>

          <div className="flex items-center gap-1 border-l border-surface-container pl-3">
            <button
              type="button"
              disabled={past.length === 0}
              onClick={undo}
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
              className="w-8 h-8 rounded flex items-center justify-center text-on-surface-variant hover:bg-surface-container disabled:opacity-35"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={future.length === 0}
              onClick={redo}
              title="Redo (Ctrl+Shift+Z)"
              aria-label="Redo"
              className="w-8 h-8 rounded flex items-center justify-center text-on-surface-variant hover:bg-surface-container disabled:opacity-35"
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="font-mono text-xs text-outline tabular-nums">
            v{currentVersion} ·{' '}
            {saveState === 'saving'
              ? 'Saving…'
              : saveState === 'error'
                ? 'Save failed'
                : isDirty
                  ? 'Unsaved changes'
                  : lastSavedAt
                    ? `Saved ${new Date(lastSavedAt).toLocaleTimeString()}`
                    : 'Ready'}
          </span>
          <input
            type="text"
            value={commitNote}
            onChange={(e) => setCommitNote(e.target.value)}
            placeholder="Version note…"
            className="hidden sm:block h-8 w-40 px-2.5 rounded border border-outline-variant bg-surface-lowest text-xs focus:outline-none focus:border-primary"
          />
          <button
            type="button"
            onClick={() => void persistWorkflow({ saveVersion: true, note: commitNote })}
            className="h-8 px-3 rounded border border-outline-variant bg-surface-lowest text-xs font-medium text-on-surface hover:bg-surface-container"
          >
            Publish Version
          </button>
        </div>
      </div>

      {/* Last run compact banner */}
      {lastExecution && (
        <div
          className={`px-6 py-1.5 text-xs font-mono flex items-center justify-between border-b border-surface-container ${
            lastExecution.status === 'succeeded'
              ? 'bg-success-container text-on-success-container'
              : 'bg-error-container text-on-error-container'
          }`}
        >
          <span>
            Last run {lastExecution.id.slice(0, 8)} · {lastExecution.status} ·{' '}
            {lastExecution.duration_ms ?? 0}ms · {lastExecution.node_results.length} nodes
          </span>
          {lastExecution.error_message && (
            <span className="truncate max-w-md">{lastExecution.error_message}</span>
          )}
        </div>
      )}

      {/* Body */}
      {view === 'canvas' ? (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {libraryOpen && (
            <NodeLibraryPanel
              catalog={catalog}
              onAddNode={handleAddNodeFromPalette}
              onClose={() => setLibraryOpen(false)}
            />
          )}

          <div ref={wrapperRef} className="flex-1 min-w-0 relative bg-surface">
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onNodeClick={(_e, node) => selectNode(node.id)}
              onPaneClick={() => selectNode(null)}
              onDragOver={onDragOver}
              onDrop={onDrop}
              fitView
              snapToGrid
              snapGrid={[20, 20]}
              deleteKeyCode={['Backspace', 'Delete']}
              proOptions={{ hideAttribution: true }}
            >
              <Background variant={BackgroundVariant.Dots} gap={20} size={1.25} color="#BFC9C0" />
              <Controls position="bottom-left" showInteractive={false} />
              <MiniMap
                position="bottom-right"
                pannable
                zoomable
                nodeColor="#635bff"
                maskColor="rgba(242, 244, 246, 0.72)"
                nodeBorderRadius={4}
                style={{ width: 180, height: 112 }}
              />
            </ReactFlow>
          </div>

          <InspectorDrawer />
        </div>
      ) : (
        <div className="flex-1 p-6 max-w-4xl w-full mx-auto space-y-4">
          <div className="bg-surface-lowest border border-surface-container rounded-md overflow-hidden">
            <div className="px-6 py-4 border-b border-surface-container">
              <h2 className="font-headline text-[16px] font-semibold text-on-surface">
                Version History
              </h2>
              <p className="text-sm text-on-surface-variant">
                Every published version is an immutable snapshot you can restore at any time.
              </p>
            </div>
            <div className="divide-y divide-surface-container">
              {(versionsQuery.data ?? []).map((v) => (
                <div key={v.id} className="px-6 py-3.5 flex items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-medium text-primary">
                        v{v.version_number}
                      </span>
                      <span className="text-sm font-medium text-on-surface">
                        {v.commit_note || 'Snapshot'}
                      </span>
                    </div>
                    <div className="font-mono text-xs text-outline tabular-nums">
                      {(v.definition?.nodes ?? []).length} nodes ·{' '}
                      {new Date(v.created_at).toLocaleString()}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => restoreMutation.mutate(v.version_number)}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded border border-outline-variant bg-surface-lowest text-xs font-medium text-on-surface hover:bg-surface-low"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Restore
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}

export function EditorPage() {
  return (
    <ReactFlowProvider>
      <EditorInner />
    </ReactFlowProvider>
  );
}
