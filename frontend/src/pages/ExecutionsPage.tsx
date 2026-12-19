import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RotateCcw, Search, Square, Activity } from 'lucide-react';
import { api } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import { useAuthStore } from '../store/authStore';

const FILTERS = ['all', 'running', 'succeeded', 'failed'] as const;

export function ExecutionsPage() {
  const queryClient = useQueryClient();
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId);
  const [statusFilter, setStatusFilter] = useState<(typeof FILTERS)[number]>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);

  const listQuery = useQuery({
    queryKey: ['executions', activeWorkspaceId, statusFilter],
    queryFn: () =>
      api.listExecutions(activeWorkspaceId!, {
        status: statusFilter === 'all' ? undefined : statusFilter,
      }),
    enabled: Boolean(activeWorkspaceId),
    refetchInterval: wsConnected ? false : 5000,
  });

  // Live WebSocket stream
  useEffect(() => {
    if (!activeWorkspaceId) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(
      `${protocol}//${window.location.host}/api/v1/ws/executions/${activeWorkspaceId}`,
    );
    ws.onopen = () => setWsConnected(true);
    ws.onclose = () => setWsConnected(false);
    ws.onerror = () => setWsConnected(false);
    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data as string) as { type?: string };
        if (msg.type === 'execution.finished') {
          queryClient.invalidateQueries({ queryKey: ['executions', activeWorkspaceId] });
        }
      } catch {
        // ignore malformed frames
      }
    };
    return () => ws.close();
  }, [activeWorkspaceId, queryClient]);

  const executions = useMemo(() => {
    const items = listQuery.data ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (e) =>
        e.id.toLowerCase().includes(q) ||
        e.workflow_id.toLowerCase().includes(q) ||
        e.trigger_type.toLowerCase().includes(q),
    );
  }, [listQuery.data, search]);

  useEffect(() => {
    if (!selectedId && executions.length > 0) {
      setSelectedId(executions[0].id);
    }
  }, [selectedId, executions]);

  const detailQuery = useQuery({
    queryKey: ['execution-detail', activeWorkspaceId, selectedId],
    queryFn: () => api.getExecution(activeWorkspaceId!, selectedId!),
    enabled: Boolean(activeWorkspaceId && selectedId),
  });

  const retryMutation = useMutation({
    mutationFn: (id: string) => api.retryExecution(activeWorkspaceId!, id),
    onSuccess: (next) => {
      queryClient.invalidateQueries({ queryKey: ['executions', activeWorkspaceId] });
      setSelectedId(next.id);
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => api.cancelExecution(activeWorkspaceId!, id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['executions', activeWorkspaceId] });
      queryClient.invalidateQueries({
        queryKey: ['execution-detail', activeWorkspaceId, selectedId],
      });
    },
  });

  const detail = detailQuery.data;

  const badgeClass = (status: string) => {
    if (status === 'succeeded') return 'bg-success-container text-on-success-container';
    if (status === 'failed') return 'bg-error-container text-on-error-container';
    if (status === 'running') return 'bg-warning-container text-on-warning-container';
    return 'bg-surface-container text-on-surface-variant';
  };

  return (
    <AppShell
      title="Live Execution Monitor"
      statusLabel={wsConnected ? 'Streaming Live' : 'Polling'}
      statusTone={wsConnected ? 'success' : 'neutral'}
    >
      {/* Filter & Search Bar */}
      <section className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setStatusFilter(f)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium capitalize border transition-colors ${
                statusFilter === f
                  ? 'bg-primary text-on-primary border-primary'
                  : 'bg-surface-lowest text-on-surface border-outline-variant hover:bg-surface-low'
              }`}
            >
              {f}
            </button>
          ))}
        </div>

        <div className="relative w-72">
          <Search className="w-4 h-4 text-outline absolute left-3 top-2.5" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by run ID or trigger…"
            className="w-full h-9 pl-9 pr-3 rounded border border-outline-variant bg-surface-lowest text-sm focus:outline-none focus:border-primary"
          />
        </div>
      </section>

      {/* Master-Detail Split Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 5 Columns: Execution Feed */}
        <section className="lg:col-span-5 bg-surface-lowest border border-surface-container rounded-md overflow-hidden">
          <div className="px-5 py-3.5 border-b border-surface-container flex items-center justify-between">
            <h2 className="font-headline text-[15px] font-semibold text-on-surface">
              Recent Executions
            </h2>
            <span className="font-mono text-xs text-outline tabular-nums">
              {executions.length}
            </span>
          </div>

          {executions.length === 0 ? (
            <div className="p-8 text-center space-y-1.5">
              <Activity className="w-6 h-6 text-outline mx-auto" />
              <p className="text-sm font-medium text-on-surface">No executions yet</p>
              <p className="text-xs text-outline">
                Run a workflow from the Editor or trigger a webhook to see traces here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-surface-container max-h-[640px] overflow-y-auto">
              {executions.map((exec) => (
                <button
                  key={exec.id}
                  type="button"
                  onClick={() => setSelectedId(exec.id)}
                  className={`w-full text-left px-5 py-3.5 flex flex-col gap-1.5 transition-colors ${
                    selectedId === exec.id ? 'bg-surface-variant/60' : 'hover:bg-surface-low'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-medium text-on-surface">
                      run_{exec.id.slice(0, 8)}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-medium capitalize ${badgeClass(
                        exec.status,
                      )}`}
                    >
                      {exec.status}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs font-mono text-outline tabular-nums">
                    <span>{exec.trigger_type} · v{exec.workflow_version}</span>
                    <span>{exec.duration_ms ?? 0}ms</span>
                  </div>
                  <div className="text-[11px] font-mono text-outline">
                    {new Date(exec.started_at).toLocaleString()}
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Right 7 Columns: Trace Inspector */}
        <section className="lg:col-span-7 bg-surface-lowest border border-surface-container rounded-md overflow-hidden">
          {!detail ? (
            <div className="p-12 text-center text-sm text-outline">
              Select an execution to inspect its node trace and payloads.
            </div>
          ) : (
            <div className="flex flex-col">
              <div className="px-6 py-4 border-b border-surface-container flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-headline text-[18px] font-semibold text-on-surface">
                    Trace: run_{detail.id.slice(0, 8)}
                  </h2>
                  <p className="font-mono text-xs text-outline tabular-nums">
                    {detail.trigger_type} · {detail.duration_ms ?? 0}ms ·{' '}
                    {detail.node_results.length} nodes
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {(detail.status === 'queued' || detail.status === 'running') && (
                    <button
                      type="button"
                      onClick={() => cancelMutation.mutate(detail.id)}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded border border-error/40 text-error text-xs font-medium hover:bg-error-container"
                    >
                      <Square className="w-3 h-3" />
                      Cancel
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => retryMutation.mutate(detail.id)}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded bg-primary text-on-primary text-xs font-medium hover:bg-primary-container"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Retry Run
                  </button>
                </div>
              </div>

              {detail.error_message && (
                <div className="mx-6 mt-4 rounded border border-error/30 bg-error-container px-3.5 py-2.5 text-xs font-mono text-on-error-container">
                  {detail.error_message}
                </div>
              )}

              <div className="p-6 space-y-4">
                {detail.node_results.map((node) => (
                  <div
                    key={node.id}
                    className="border border-surface-container rounded-md overflow-hidden"
                  >
                    <div className="px-4 py-2.5 bg-surface-low flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-medium capitalize ${badgeClass(
                            node.status,
                          )}`}
                        >
                          {node.status}
                        </span>
                        <span className="font-headline text-sm font-semibold text-on-surface truncate">
                          {node.node_name || node.node_id}
                        </span>
                        <span className="font-mono text-[11px] text-outline truncate">
                          {node.node_type}
                        </span>
                      </div>
                      <span className="font-mono text-xs text-outline tabular-nums shrink-0">
                        {node.duration_ms}ms · try {node.attempt}
                      </span>
                    </div>
                    <div className="p-3 bg-surface-lowest space-y-2">
                      {node.error_detail && (
                        <div className="rounded bg-error-container p-2 font-mono text-xs text-on-error-container">
                          {node.error_detail.message}
                        </div>
                      )}
                      <pre className="font-mono text-[11px] text-on-surface overflow-x-auto bg-surface-low rounded p-2.5 leading-relaxed">
                        {JSON.stringify(node.output_data, null, 2)}
                      </pre>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
