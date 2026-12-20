import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Clock,
  Copy,
  RefreshCw,
  RotateCcw,
  Search,
  Square,
} from 'lucide-react';
import { api } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import {
  Badge,
  type BadgeTone,
  Button,
  EmptyState,
  JsonViewer,
  formatDate,
  formatDuration,
  formatRelativeTime,
  pluralize,
  useToast,
} from '../components/ui';
import { useAuthStore } from '../store/authStore';

const FILTERS = ['all', 'running', 'succeeded', 'failed'] as const;

function statusTone(status: string): BadgeTone {
  if (status === 'succeeded') return 'success';
  if (status === 'failed') return 'danger';
  if (status === 'running') return 'info';
  if (status === 'queued') return 'warning';
  return 'neutral';
}

function StatusIcon({ status }: { status: string }) {
  if (status === 'succeeded') {
    return <CheckCircle2 className="w-4 h-4 text-success-solid shrink-0" aria-hidden="true" />;
  }
  if (status === 'failed') {
    return <AlertCircle className="w-4 h-4 text-danger-solid shrink-0" aria-hidden="true" />;
  }
  if (status === 'running') {
    return <RefreshCw className="w-4 h-4 text-info-solid shrink-0 motion-safe:animate-spin" aria-hidden="true" />;
  }
  return <Clock className="w-4 h-4 text-text-muted shrink-0" aria-hidden="true" />;
}

export function ExecutionsPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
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
      showToast('Retry started.');
      queryClient.invalidateQueries({ queryKey: ['executions', activeWorkspaceId] });
      setSelectedId(next.id);
    },
    onError: () => showToast('Could not retry run.', 'error'),
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => api.cancelExecution(activeWorkspaceId!, id),
    onSuccess: () => {
      showToast('Execution cancelled.');
      queryClient.invalidateQueries({ queryKey: ['executions', activeWorkspaceId] });
      queryClient.invalidateQueries({
        queryKey: ['execution-detail', activeWorkspaceId, selectedId],
      });
    },
  });

  const detail = detailQuery.data;

  async function copyRunId(id: string) {
    try {
      await navigator.clipboard.writeText(id);
      showToast('Run ID copied.');
    } catch {
      // ignore
    }
  }

  return (
    <AppShell
      title="Live execution monitor"
      statusLabel={wsConnected ? 'Streaming live' : 'Polling'}
      statusTone={wsConnected ? 'success' : 'neutral'}
      statusPulse={!wsConnected || true}
      headerAction={
        <Button
          variant="ghost"
          size="sm"
          icon={<RefreshCw className="w-4 h-4" />}
          onClick={() => {
            void listQuery.refetch();
            if (selectedId) void detailQuery.refetch();
          }}
        >
          Refresh
        </Button>
      }
    >
      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 rounded-md bg-subtle border border-border">
          {FILTERS.map((f) => {
            const active = statusFilter === f;
            return (
              <button
                key={f}
                type="button"
                onClick={() => setStatusFilter(f)}
                className={[
                  'h-7 px-3 rounded-sm text-[13px] font-medium capitalize transition-colors duration-fast',
                  active
                    ? 'bg-surface text-text-primary shadow-xs'
                    : 'text-text-secondary hover:text-text-primary',
                ].join(' ')}
              >
                {f}
              </button>
            );
          })}
        </div>

        <div className="relative flex-1 min-w-[240px] max-w-[340px]">
          <Search
            className="w-4 h-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by run ID or trigger…"
            aria-label="Filter executions"
            className="w-full h-[38px] pl-9 pr-3 rounded-md border border-border-strong bg-surface text-[14px] placeholder:text-text-disabled focus:border-brand-500"
          />
        </div>
      </div>

      {/* Master-Detail layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Executions list */}
        <section className="lg:col-span-4 bg-surface border border-border rounded-lg overflow-hidden shadow-xs">
          <div className="px-5 py-3.5 border-b border-border flex items-center justify-between">
            <h2 className="text-[15px] font-semibold text-text-primary">Recent executions</h2>
            <span className="text-[13px] text-text-muted tabular-nums">{executions.length}</span>
          </div>

          {listQuery.isLoading ? (
            <div className="p-4 space-y-3 animate-pulse">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-14 rounded bg-subtle" />
              ))}
            </div>
          ) : executions.length === 0 ? (
            <EmptyState
              compact
              icon={<Activity className="w-5 h-5" />}
              title="No executions yet"
              description="Run a workflow or trigger a webhook to see traces here."
            />
          ) : (
            <div className="divide-y divide-border max-h-[680px] overflow-y-auto">
              {executions.map((exec) => {
                const selected = selectedId === exec.id;
                return (
                  <button
                    key={exec.id}
                    type="button"
                    onClick={() => setSelectedId(exec.id)}
                    className={[
                      'w-full text-left px-5 py-3.5 min-h-[72px] flex flex-col gap-1.5 transition-colors duration-fast relative',
                      selected ? 'bg-brand-50' : 'bg-surface hover:bg-hover',
                    ].join(' ')}
                  >
                    {selected && (
                      <span
                        className="absolute left-0 top-0 bottom-0 w-[3px] bg-brand-700"
                        aria-hidden="true"
                      />
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <StatusIcon status={exec.status} />
                        <span className="font-mono text-[13px] font-medium text-text-primary truncate">
                          run_{exec.id.slice(0, 8)}
                        </span>
                      </div>
                      <Badge tone={statusTone(exec.status)}>
                        {exec.status.charAt(0).toUpperCase() + exec.status.slice(1)}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[13px] text-text-muted tabular-nums pl-6">
                      <span className="truncate capitalize">
                        {exec.trigger_type} ·{' '}
                        <span title={formatDate(exec.started_at)}>
                          {formatRelativeTime(exec.started_at)}
                        </span>
                      </span>
                      <span className="shrink-0">{formatDuration(exec.duration_ms ?? 0)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Trace panel */}
        <section className="lg:col-span-8 bg-surface border border-border rounded-lg overflow-hidden shadow-xs min-w-0">
          {!detail ? (
            <EmptyState
              icon={<Activity className="w-5 h-5" />}
              title="Select an execution"
              description="Choose a run from the list to inspect its timeline and node payloads."
            />
          ) : (
            <div className="flex flex-col">
              {/* Trace header */}
              <div className="px-6 py-5 border-b border-border flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-[18px] leading-[26px] font-semibold text-text-primary">
                      Trace
                    </h2>
                    <code className="font-mono text-[13px] px-1.5 py-0.5 rounded-sm bg-subtle text-text-primary">
                      run_{detail.id.slice(0, 8)}
                    </code>
                    <button
                      type="button"
                      onClick={() => void copyRunId(detail.id)}
                      aria-label="Copy run ID"
                      title="Copy full run ID"
                      className="w-7 h-7 rounded-sm flex items-center justify-center text-text-muted hover:bg-subtle hover:text-text-primary transition-colors duration-fast"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-[13px] text-text-muted mt-1 tabular-nums capitalize">
                    {detail.trigger_type} · {formatDuration(detail.duration_ms ?? 0)} ·{' '}
                    {pluralize(detail.node_results.length, 'node')} · {formatDate(detail.started_at)}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {(detail.status === 'queued' || detail.status === 'running') && (
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={cancelMutation.isPending}
                      icon={<Square className="w-3.5 h-3.5" />}
                      onClick={() => cancelMutation.mutate(detail.id)}
                    >
                      Cancel
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={retryMutation.isPending}
                    icon={<RotateCcw className="w-3.5 h-3.5" />}
                    onClick={() => retryMutation.mutate(detail.id)}
                  >
                    Retry run
                  </Button>
                </div>
              </div>

              {/* Error callout */}
              {detail.error_message && (
                <div className="mx-6 mt-5 rounded-lg bg-danger-bg border border-danger-solid/25 px-4 py-3 text-[13px] text-danger-text flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span className="break-words">{detail.error_message}</span>
                </div>
              )}

              {/* Node timeline strip */}
              {detail.node_results.length > 0 && (
                <div className="px-6 pt-5 flex flex-wrap items-center gap-1.5">
                  {detail.node_results.map((node) => (
                    <span
                      key={node.id}
                      className={[
                        'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] font-medium border',
                        node.status === 'failed'
                          ? 'bg-danger-bg text-danger-text border-danger-solid/20'
                          : node.status === 'succeeded'
                            ? 'bg-success-bg text-success-text border-success-solid/20'
                            : 'bg-subtle text-text-secondary border-border',
                      ].join(' ')}
                    >
                      <span className="truncate max-w-[140px]">
                        {node.node_name || node.node_id}
                      </span>
                      <span className="opacity-75 tabular-nums">
                        {formatDuration(node.duration_ms)}
                      </span>
                    </span>
                  ))}
                </div>
              )}

              {/* Node blocks */}
              <div className="p-6 space-y-4">
                {detail.node_results.map((node) => {
                  const isFailed = node.status === 'failed';
                  return (
                    <div
                      key={node.id}
                      className="border border-border rounded-lg overflow-hidden"
                    >
                      <div
                        className={[
                          'px-4 py-3 flex flex-wrap items-center justify-between gap-2 border-b border-border',
                          isFailed ? 'bg-danger-bg' : 'bg-hover',
                        ].join(' ')}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Badge tone={statusTone(node.status)}>
                            {node.status.charAt(0).toUpperCase() + node.status.slice(1)}
                          </Badge>
                          <span className="text-[14px] font-semibold text-text-primary truncate">
                            {node.node_name || node.node_id}
                          </span>
                          <span className="font-mono text-[12px] text-text-muted truncate">
                            {node.node_type}
                          </span>
                        </div>
                        <span className="text-[13px] text-text-muted tabular-nums shrink-0">
                          {formatDuration(node.duration_ms)} · try {node.attempt}
                        </span>
                      </div>
                      <div className="p-4 bg-surface space-y-3">
                        {node.error_detail && (
                          <div className="rounded-md bg-danger-bg border border-danger-solid/25 px-3 py-2 text-[13px] text-danger-text">
                            {node.error_detail.message}
                          </div>
                        )}
                        <JsonViewer data={node.output_data} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
