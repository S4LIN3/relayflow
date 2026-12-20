import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  BookOpen,
  Bot,
  CheckCircle2,
  Clock,
  GitBranch,
  MessageSquare,
  Play,
  ShieldCheck,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import {
  Badge,
  type BadgeTone,
  Button,
  EmptyState,
  formatDate,
  formatDuration,
  formatRelativeTime,
  formatRole,
  pluralize,
  useToast,
} from '../components/ui';
import { useAuthStore } from '../store/authStore';

function execTone(status: string): BadgeTone {
  if (status === 'succeeded') return 'success';
  if (status === 'failed') return 'danger';
  if (status === 'running') return 'info';
  return 'neutral';
}

export function OverviewPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId);
  const workspaces = useAuthStore((s) => s.workspaces);
  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId);

  const [runningId, setRunningId] = useState<string | null>(null);

  const healthQuery = useQuery({
    queryKey: ['health'],
    queryFn: api.health,
  });

  const workflowsQuery = useQuery({
    queryKey: ['overview-workflows', activeWorkspaceId],
    queryFn: () => api.listWorkflows(activeWorkspaceId!),
    enabled: Boolean(activeWorkspaceId),
  });

  const executionsQuery = useQuery({
    queryKey: ['overview-executions', activeWorkspaceId],
    queryFn: () => api.listExecutions(activeWorkspaceId!),
    enabled: Boolean(activeWorkspaceId),
  });

  const agentsQuery = useQuery({
    queryKey: ['overview-agents', activeWorkspaceId],
    queryFn: () => api.listAgents(activeWorkspaceId!),
    enabled: Boolean(activeWorkspaceId),
  });

  const knowledgeQuery = useQuery({
    queryKey: ['overview-knowledge', activeWorkspaceId],
    queryFn: () => api.listKnowledgeSources(activeWorkspaceId!),
    enabled: Boolean(activeWorkspaceId),
  });

  const workflows = workflowsQuery.data ?? [];
  const executions = executionsQuery.data ?? [];
  const agents = agentsQuery.data ?? [];
  const sources = knowledgeQuery.data ?? [];

  const activeWorkflowsCount = workflows.filter((w) => w.is_active).length;
  const succeededCount = executions.filter((e) => e.status === 'succeeded').length;
  const successRate =
    executions.length > 0 ? Math.round((succeededCount / executions.length) * 100) : null;

  async function handleRun(workflowId: string, name: string) {
    if (!activeWorkspaceId) return;
    setRunningId(workflowId);
    try {
      const exec = await api.executeWorkflow(activeWorkspaceId, workflowId, {});
      showToast(
        `Executed "${name}" — ${exec.status} (${formatDuration(exec.duration_ms ?? 0)}).`,
        exec.status === 'succeeded' ? 'success' : 'error',
      );
      queryClient.invalidateQueries({ queryKey: ['overview-executions', activeWorkspaceId] });
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Execution failed.', 'error');
    } finally {
      setRunningId(null);
    }
  }

  return (
    <AppShell
      title="Overview"
      statusLabel={healthQuery.data?.status === 'ok' ? 'API connected' : 'Checking API'}
      statusTone={healthQuery.data?.status === 'ok' ? 'success' : 'neutral'}
    >
      {/* Row 1: 4 StatCards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="bg-surface border border-border rounded-lg p-5 shadow-xs flex flex-col gap-2">
          <div className="flex items-center justify-between text-[13px] font-medium text-text-secondary">
            <span>Workflows</span>
            <GitBranch className="w-[18px] h-[18px] text-text-secondary" strokeWidth={1.75} />
          </div>
          <div className="text-[28px] leading-9 font-bold text-text-primary tabular-nums">
            {workflows.length}
          </div>
          <div className="text-[13px] text-text-muted tabular-nums">
            {activeWorkflowsCount} active · {workflows.length - activeWorkflowsCount} draft
          </div>
        </div>

        <div className="bg-surface border border-border rounded-lg p-5 shadow-xs flex flex-col gap-2">
          <div className="flex items-center justify-between text-[13px] font-medium text-text-secondary">
            <span>Executions</span>
            <Activity className="w-[18px] h-[18px] text-text-secondary" strokeWidth={1.75} />
          </div>
          <div className="text-[28px] leading-9 font-bold text-text-primary tabular-nums">
            {executions.length}
          </div>
          <div className="text-[13px] text-text-muted tabular-nums">
            {successRate !== null ? `${successRate}% success rate` : 'No runs yet'}
          </div>
        </div>

        <div className="bg-surface border border-border rounded-lg p-5 shadow-xs flex flex-col gap-2">
          <div className="flex items-center justify-between text-[13px] font-medium text-text-secondary">
            <span>AI agents</span>
            <Bot className="w-[18px] h-[18px] text-text-secondary" strokeWidth={1.75} />
          </div>
          <div className="text-[28px] leading-9 font-bold text-text-primary tabular-nums">
            {agents.length}
          </div>
          <div className="text-[13px] text-text-muted tabular-nums">
            {pluralize(sources.length, 'knowledge source')}
          </div>
        </div>

        <div className="bg-surface border border-border rounded-lg p-5 shadow-xs flex flex-col gap-2">
          <div className="flex items-center justify-between text-[13px] font-medium text-text-secondary">
            <span>Workspace</span>
            <span className="w-7 h-7 rounded-md bg-brand-50 text-brand-700 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" strokeWidth={1.75} />
            </span>
          </div>
          <div className="text-[20px] leading-7 font-bold text-text-primary truncate">
            {activeWorkspace?.name ?? '—'}
          </div>
          <div className="text-[13px] text-text-muted">
            {formatRole(activeWorkspace?.role)} ·{' '}
            {healthQuery.data?.status === 'ok' ? 'Connected' : 'Connecting'}
          </div>
        </div>
      </section>

      {/* Row 2: Recent Workflows (2/3) + Recent Executions (1/3) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-8 bg-surface border border-border rounded-lg overflow-hidden shadow-xs">
          <div className="px-6 py-4 border-b border-border flex items-baseline justify-between gap-3">
            <div>
              <h2 className="text-[18px] leading-[26px] font-semibold text-text-primary">
                Recent workflows
              </h2>
              <p className="text-[13px] text-text-muted mt-0.5">
                Launch a manual run or jump into the visual editor.
              </p>
            </div>
            <Link
              to="/workflows"
              className="inline-flex items-center gap-1 text-[13px] font-medium text-brand-700 hover:underline shrink-0"
            >
              View all <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {workflows.length === 0 ? (
            <EmptyState
              compact
              icon={<GitBranch className="w-5 h-5" />}
              title="No workflows yet"
              description="Create your first workflow to automate webhooks, APIs, and AI agents."
              action={
                <Button variant="secondary" onClick={() => navigate('/workflows')}>
                  Go to workflows
                </Button>
              }
            />
          ) : (
            <div className="divide-y divide-border">
              {workflows.slice(0, 6).map((wf) => (
                <div
                  key={wf.id}
                  className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-hover transition-colors duration-fast"
                >
                  <button
                    type="button"
                    onClick={() => navigate(`/editor/${wf.id}`)}
                    className="min-w-0 flex-1 text-left group"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="text-[15px] font-semibold text-text-primary truncate group-hover:text-brand-700 transition-colors duration-fast">
                        {wf.name}
                      </span>
                      <Badge tone={wf.is_active ? 'success' : 'neutral'}>
                        {wf.is_active ? 'Active' : 'Draft'}
                      </Badge>
                    </div>
                    <div className="text-[13px] text-text-muted mt-0.5 tabular-nums">
                      {pluralize(wf.node_count, 'node')} · v{wf.current_version} · Updated{' '}
                      {formatDate(wf.updated_at)}
                    </div>
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={runningId === wf.id}
                      icon={<Play className="w-3.5 h-3.5" />}
                      onClick={() => void handleRun(wf.id, wf.name)}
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
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-4 bg-surface border border-border rounded-lg overflow-hidden shadow-xs">
          <div className="px-5 py-4 border-b border-border flex items-baseline justify-between gap-2">
            <h2 className="text-[18px] leading-[26px] font-semibold text-text-primary">
              Recent executions
            </h2>
            <Link
              to="/executions"
              className="inline-flex items-center gap-1 text-[13px] font-medium text-brand-700 hover:underline shrink-0"
            >
              Open monitor <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {executions.length === 0 ? (
            <EmptyState
              compact
              icon={<Activity className="w-5 h-5" />}
              title="No executions yet"
              description="Run a workflow to see execution timings here."
            />
          ) : (
            <div className="divide-y divide-border">
              {executions.slice(0, 6).map((exec) => (
                <Link
                  key={exec.id}
                  to="/executions"
                  className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-hover transition-colors duration-fast"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {exec.status === 'succeeded' ? (
                        <CheckCircle2 className="w-4 h-4 text-success-solid shrink-0" />
                      ) : exec.status === 'failed' ? (
                        <AlertCircle className="w-4 h-4 text-danger-solid shrink-0" />
                      ) : (
                        <Clock className="w-4 h-4 text-text-muted shrink-0" />
                      )}
                      <span className="font-mono text-[13px] font-medium text-text-primary truncate">
                        run_{exec.id.slice(0, 8)}
                      </span>
                      <Badge tone={execTone(exec.status)}>
                        {exec.status.charAt(0).toUpperCase() + exec.status.slice(1)}
                      </Badge>
                    </div>
                    <div className="text-[13px] text-text-muted mt-0.5 pl-6 capitalize truncate">
                      {exec.trigger_type} ·{' '}
                      <span title={formatDate(exec.started_at)}>
                        {formatRelativeTime(exec.started_at)}
                      </span>
                    </div>
                  </div>
                  <span className="text-[13px] text-text-muted tabular-nums shrink-0">
                    {formatDuration(exec.duration_ms ?? 0)}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Row 3: Quick links */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Link
          to="/agents"
          className="bg-surface border border-border rounded-lg p-5 flex items-start gap-3.5 hover:border-border-strong transition-colors duration-fast shadow-xs"
        >
          <span className="w-10 h-10 rounded-md bg-brand-50 text-brand-700 flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5" strokeWidth={1.75} />
          </span>
          <div className="min-w-0">
            <div className="text-[15px] font-semibold text-text-primary">Agent Studio</div>
            <p className="text-[13px] text-text-muted mt-0.5">
              Design Classic and Generative AI agents ({pluralize(agents.length, 'agent')}).
            </p>
          </div>
        </Link>

        <Link
          to="/knowledge"
          className="bg-surface border border-border rounded-lg p-5 flex items-start gap-3.5 hover:border-border-strong transition-colors duration-fast shadow-xs"
        >
          <span className="w-10 h-10 rounded-md bg-brand-50 text-brand-700 flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5" strokeWidth={1.75} />
          </span>
          <div className="min-w-0">
            <div className="text-[15px] font-semibold text-text-primary">Knowledge base</div>
            <p className="text-[13px] text-text-muted mt-0.5">
              Upload documents for RAG search ({pluralize(sources.length, 'source')}).
            </p>
          </div>
        </Link>

        <Link
          to="/playground"
          className="bg-surface border border-border rounded-lg p-5 flex items-start gap-3.5 hover:border-border-strong transition-colors duration-fast shadow-xs"
        >
          <span className="w-10 h-10 rounded-md bg-brand-50 text-brand-700 flex items-center justify-center shrink-0">
            <MessageSquare className="w-5 h-5" strokeWidth={1.75} />
          </span>
          <div className="min-w-0">
            <div className="text-[15px] font-semibold text-text-primary">Agent playground</div>
            <p className="text-[13px] text-text-muted mt-0.5">
              Test chat, tools, traces, and human-in-the-loop approvals.
            </p>
          </div>
        </Link>
      </section>
    </AppShell>
  );
}
