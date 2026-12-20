import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Copy, Trash2 } from 'lucide-react';
import { api } from '../../api/client';
import { useAuthStore } from '../../store/authStore';
import { useEditorStore } from '../../store/editorStore';
import { getNodeBadgeClasses, getNodeIcon } from './nodeIcons';

type Tab = 'parameters' | 'output' | 'settings' | 'json';

export function InspectorDrawer() {
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId);
  const nodes = useEditorStore((s) => s.nodes);
  const selectedNodeId = useEditorStore((s) => s.selectedNodeId);
  const nodeResultsById = useEditorStore((s) => s.nodeResultsById);
  const updateNodeData = useEditorStore((s) => s.updateNodeData);
  const duplicateNode = useEditorStore((s) => s.duplicateNode);
  const deleteNode = useEditorStore((s) => s.deleteNode);

  const credsQuery = useQuery({
    queryKey: ['credentials', activeWorkspaceId],
    queryFn: () => api.listCredentials(activeWorkspaceId!),
    enabled: Boolean(activeWorkspaceId),
  });

  const [tab, setTab] = useState<Tab>('parameters');
  const [jsonDrafts, setJsonDrafts] = useState<Record<string, string>>({});
  const [jsonErrors, setJsonErrors] = useState<Record<string, string>>({});

  const node = nodes.find((n) => n.id === selectedNodeId);

  useEffect(() => {
    if (!node) return;
    const nextDrafts: Record<string, string> = {};
    for (const field of node.data.catalog?.configFields ?? []) {
      if (field.type === 'json') {
        nextDrafts[field.key] = JSON.stringify(node.data.config[field.key] ?? {}, null, 2);
      }
    }
    setJsonDrafts(nextDrafts);
    setJsonErrors({});
  }, [node?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!node) {
    return (
      <aside
        aria-label="Node Inspector"
        className="w-[360px] shrink-0 bg-surface border-l border-border p-6 flex flex-col items-center justify-center text-center"
      >
        <p className="font-headline text-[15px] font-semibold text-on-surface mb-1">
          No node selected
        </p>
        <p className="text-xs text-outline">
          Click a node on the canvas to inspect or edit its configuration.
        </p>
      </aside>
    );
  }

  const Icon = getNodeIcon(node.data.catalog?.icon ?? 'circle-dot');
  const badgeClasses = getNodeBadgeClasses(node.data.catalog?.colorToken ?? 'slate');
  const configFields = node.data.catalog?.configFields ?? [];

  function setConfigField(key: string, value: unknown) {
    if (!node) return;
    updateNodeData(node.id, {
      config: { ...node.data.config, [key]: value },
    });
  }

  function handleJsonChange(key: string, raw: string) {
    setJsonDrafts((d) => ({ ...d, [key]: raw }));
    try {
      const parsed = raw.trim() ? JSON.parse(raw) : null;
      setJsonErrors((e) => {
        const next = { ...e };
        delete next[key];
        return next;
      });
      setConfigField(key, parsed);
    } catch {
      setJsonErrors((e) => ({ ...e, [key]: 'Invalid JSON' }));
    }
  }

  return (
    <aside
      aria-label="Node Inspector"
      className="w-[360px] shrink-0 bg-surface border-l border-border flex flex-col min-h-0"
    >
      {/* Header */}
      <div className="p-4 border-b border-surface-container flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className={`w-8 h-8 rounded shrink-0 flex items-center justify-center ${badgeClasses}`}>
            <Icon className="w-4 h-4" strokeWidth={2} />
          </span>
          <div className="min-w-0">
            <h2 className="font-headline text-[15px] font-semibold text-on-surface truncate">
              {node.data.label}
            </h2>
            <span className="font-mono text-[11px] text-outline truncate block">{node.id}</span>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            title="Duplicate node"
            aria-label="Duplicate node"
            onClick={() => duplicateNode(node.id)}
            className="w-7 h-7 rounded flex items-center justify-center text-on-surface-variant hover:bg-surface-low hover:text-on-surface"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Delete node"
            aria-label="Delete node"
            onClick={() => deleteNode(node.id)}
            className="w-7 h-7 rounded flex items-center justify-center text-on-surface-variant hover:bg-error-container hover:text-error"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-5 px-5 border-b border-border">
        {(
          [
            { id: 'parameters', label: 'Parameters' },
            { id: 'output', label: 'Output' },
            { id: 'settings', label: 'Settings' },
            { id: 'json', label: 'JSON' },
          ] as { id: Tab; label: string }[]
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`py-3 text-[13px] font-medium border-b-2 -mb-px transition-colors duration-fast ${
              tab === item.id
                ? 'border-brand-700 text-text-primary'
                : 'border-transparent text-text-secondary hover:text-text-primary'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {tab === 'parameters' && (
          <>
            <div className="space-y-1">
              <label htmlFor="node-label" className="text-xs font-medium text-on-surface-variant">
                Node Name
              </label>
              <input
                id="node-label"
                type="text"
                value={node.data.label}
                onChange={(e) => updateNodeData(node.id, { label: e.target.value })}
                className="w-full h-9 px-2.5 rounded border border-outline-variant bg-surface text-sm text-on-surface focus:outline-none focus:border-primary"
              />
            </div>

            {(node.data.catalog?.credentialTypes?.length ?? 0) > 0 && (
              <div className="space-y-1">
                <label htmlFor="node-cred" className="text-xs font-medium text-on-surface-variant">
                  Credential
                </label>
                <select
                  id="node-cred"
                  value={node.data.credentialRef ?? ''}
                  onChange={(e) =>
                    updateNodeData(node.id, { credentialRef: e.target.value || null })
                  }
                  className="w-full h-9 px-2.5 rounded border border-outline-variant bg-surface text-xs text-on-surface focus:outline-none focus:border-primary"
                >
                  <option value="">— Select credential —</option>
                  {(credsQuery.data ?? []).map((cred) => (
                    <option key={cred.id} value={cred.id}>
                      {cred.name} ({cred.type})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {configFields.length === 0 && (
              <p className="text-xs text-outline bg-surface-low rounded p-3">
                This node has no configurable parameters.
              </p>
            )}

            {configFields.map((field) => {
              const val = node.data.config[field.key];
              if (field.type === 'select') {
                return (
                  <div key={field.key} className="space-y-1">
                    <label className="text-xs font-medium text-on-surface-variant">
                      {field.label}
                    </label>
                    <select
                      value={String(val ?? field.options?.[0] ?? '')}
                      onChange={(e) => setConfigField(field.key, e.target.value)}
                      className="w-full h-9 px-2.5 rounded border border-outline-variant bg-surface font-mono text-xs text-on-surface focus:outline-none focus:border-primary"
                    >
                      {(field.options ?? []).map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              }
              if (field.type === 'boolean') {
                return (
                  <label key={field.key} className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-on-surface-variant">{field.label}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(val)}
                      onChange={(e) => setConfigField(field.key, e.target.checked)}
                      className="rounded border-outline-variant text-primary focus:ring-primary"
                    />
                  </label>
                );
              }
              if (field.type === 'number') {
                return (
                  <div key={field.key} className="space-y-1">
                    <label className="text-xs font-medium text-on-surface-variant">
                      {field.label}
                    </label>
                    <input
                      type="number"
                      value={Number(val ?? 0)}
                      onChange={(e) => setConfigField(field.key, Number(e.target.value))}
                      className="w-full h-9 px-2.5 rounded border border-outline-variant bg-surface font-mono text-xs text-on-surface tabular-nums focus:outline-none focus:border-primary"
                    />
                  </div>
                );
              }
              if (field.type === 'json') {
                return (
                  <div key={field.key} className="space-y-1">
                    <label className="text-xs font-medium text-on-surface-variant">
                      {field.label}
                    </label>
                    <textarea
                      rows={4}
                      value={jsonDrafts[field.key] ?? JSON.stringify(val ?? {}, null, 2)}
                      onChange={(e) => handleJsonChange(field.key, e.target.value)}
                      className="w-full p-2.5 rounded border border-outline-variant bg-surface font-mono text-xs text-on-surface focus:outline-none focus:border-primary"
                    />
                    {jsonErrors[field.key] && (
                      <span className="text-[11px] text-error">{jsonErrors[field.key]}</span>
                    )}
                  </div>
                );
              }
              if (field.type === 'textarea') {
                return (
                  <div key={field.key} className="space-y-1">
                    <label className="text-xs font-medium text-on-surface-variant">
                      {field.label}
                    </label>
                    <textarea
                      rows={3}
                      placeholder={field.placeholder}
                      value={String(val ?? '')}
                      onChange={(e) => setConfigField(field.key, e.target.value)}
                      className="w-full p-2.5 rounded border border-outline-variant bg-surface font-mono text-xs text-on-surface focus:outline-none focus:border-primary"
                    />
                  </div>
                );
              }
              return (
                <div key={field.key} className="space-y-1">
                  <label className="text-xs font-medium text-on-surface-variant">
                    {field.label}
                  </label>
                  <input
                    type="text"
                    placeholder={field.placeholder}
                    value={String(val ?? '')}
                    onChange={(e) => setConfigField(field.key, e.target.value)}
                    className="w-full h-9 px-2.5 rounded border border-outline-variant bg-surface font-mono text-xs text-on-surface focus:outline-none focus:border-primary"
                  />
                </div>
              );
            })}
          </>
        )}

        {tab === 'output' && (() => {
          const result = nodeResultsById[node.id];
          if (!result) {
            return (
              <p className="text-xs text-outline bg-surface-low rounded p-3">
                Run <strong>Test Workflow</strong> to inspect live input and output payloads for
                this node.
              </p>
            );
          }
          return (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs font-mono">
                <span
                  className={`px-2 py-0.5 rounded-full font-sans font-medium ${
                    result.status === 'succeeded'
                      ? 'bg-success-container text-on-success-container'
                      : 'bg-error-container text-on-error-container'
                  }`}
                >
                  {result.status}
                </span>
                <span className="text-outline tabular-nums">
                  {result.duration_ms}ms · attempt {result.attempt}
                </span>
              </div>
              {result.error_detail && (
                <div className="rounded border border-error/30 bg-error-container p-2.5 text-xs text-on-error-container font-mono">
                  {result.error_detail.message}
                </div>
              )}
              <div className="bg-surface-low rounded p-2.5 space-y-1">
                <div className="text-[11px] font-medium text-on-surface-variant">Output</div>
                <pre className="font-mono text-[11px] text-on-surface overflow-x-auto leading-relaxed">
                  {JSON.stringify(result.output_data, null, 2)}
                </pre>
              </div>
              <div className="bg-surface-low rounded p-2.5 space-y-1">
                <div className="text-[11px] font-medium text-on-surface-variant">Input</div>
                <pre className="font-mono text-[11px] text-on-surface overflow-x-auto leading-relaxed">
                  {JSON.stringify(result.input_data, null, 2)}
                </pre>
              </div>
            </div>
          );
        })()}

        {tab === 'settings' && (
          <>
            <div className="space-y-1">
              <label className="text-xs font-medium text-on-surface-variant">On Error</label>
              <select
                value={node.data.onError}
                onChange={(e) =>
                  updateNodeData(node.id, {
                    onError: e.target.value as 'stop' | 'continue' | 'branch',
                  })
                }
                className="w-full h-9 px-2.5 rounded border border-outline-variant bg-surface text-xs text-on-surface focus:outline-none focus:border-primary"
              >
                <option value="stop">Stop Workflow</option>
                <option value="continue">Continue on Error</option>
                <option value="branch">Route to Error Branch</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-xs font-medium text-on-surface-variant">Max Retries</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={node.data.retry.maxAttempts}
                  onChange={(e) =>
                    updateNodeData(node.id, {
                      retry: { ...node.data.retry, maxAttempts: Number(e.target.value) || 1 },
                    })
                  }
                  className="w-full h-9 px-2.5 rounded border border-outline-variant bg-surface font-mono text-xs tabular-nums focus:outline-none focus:border-primary"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-on-surface-variant">Backoff (ms)</label>
                <input
                  type="number"
                  min={0}
                  step={100}
                  value={node.data.retry.backoffMs}
                  onChange={(e) =>
                    updateNodeData(node.id, {
                      retry: { ...node.data.retry, backoffMs: Number(e.target.value) || 0 },
                    })
                  }
                  className="w-full h-9 px-2.5 rounded border border-outline-variant bg-surface font-mono text-xs tabular-nums focus:outline-none focus:border-primary"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-on-surface-variant">Backoff Strategy</label>
              <select
                value={node.data.retry.strategy}
                onChange={(e) =>
                  updateNodeData(node.id, {
                    retry: {
                      ...node.data.retry,
                      strategy: e.target.value as 'fixed' | 'exponential',
                    },
                  })
                }
                className="w-full h-9 px-2.5 rounded border border-outline-variant bg-surface text-xs text-on-surface focus:outline-none focus:border-primary"
              >
                <option value="fixed">Fixed</option>
                <option value="exponential">Exponential</option>
              </select>
            </div>
          </>
        )}

        {tab === 'json' && (
          <div className="bg-surface-low rounded p-3 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-mono text-outline">
              <span>{node.data.nodeType}</span>
              <span>v{node.data.typeVersion}</span>
            </div>
            <pre className="font-mono text-[11px] text-on-surface overflow-x-auto leading-relaxed">
              {JSON.stringify(
                {
                  id: node.id,
                  type: node.data.nodeType,
                  name: node.data.label,
                  position: {
                    x: Math.round(node.position.x),
                    y: Math.round(node.position.y),
                  },
                  config: node.data.config,
                  onError: node.data.onError,
                  retry: node.data.retry,
                },
                null,
                2,
              )}
            </pre>
          </div>
        )}
      </div>
    </aside>
  );
}
