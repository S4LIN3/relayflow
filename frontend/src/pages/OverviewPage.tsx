import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Bot,
  BookOpen,
  GitBranch,
  MessageSquare,
  Play,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import { useAuthStore } from '../store/authStore';

export function OverviewPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId);
  const workspaces = useAuthStore((s) => s.workspaces);
  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId);

  const [runningId, setRunningId] = useState<string | null>(null);
  const [runNotice, setRunNotice] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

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
    setRunNotice(null);
    try {
      const exec = await api.executeWorkflow(activeWorkspaceId, workflowId, {});
      setRunNotice({
        tone: exec.status === 'succeeded' ? 'ok' : 'err',
        text: `Executed "${name}" — ${exec.status} (${exec.duration_ms ?? 0}ms).`,
      });
      queryClient.invalidateQueries({ queryKey: ['overview-executions', activeWorkspaceId] });
    } catch (err) {
      setRunNotice({
        tone: 'err',
        text: err instanceof ApiError ? err.message : 'Execution failed',
      });
    } finally {
      setRunningId(null);
    }
  }

  const execBadge = (status: string) => {
    if (status === 'succeeded') return 'bg-success-container text-on-success-container';
    if (status === 'failed') return 'bg-error-container text-on-error-container';
    if (status === 'running') return 'bg-warning-container text-on-warning-container';
    return 'bg-surface-container text-on-surface-variant';
  };

  return (
    <AppShell
      title="Workflows & Runs Overview"
      statusLabel={healthQuery.data?.status === 'ok' ? 'API Connected' : 'Checking API'}
      statusTone={healthQuery.data?.status === 'ok' ? 'success' : 'neutral'}
    >
      {runNotice && (
        <div
          className={`rounded border px-4 py-2.5 text-sm ${
            runNotice.tone === 'ok'
              ? 'border-success/30 bg-success-container text-on-success-container'
              : 'border-error/30 bg-error-container text-on-error-container'
          }`}
        >
          {runNotice.text}
        </div>
      )}

      {/* KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-surface-lowest border border-surface-container rounded-md p-5 space-y-1.5">
          <div className="flex items-center justify-between text-on-surface-variant text-xs font-medium">
            <span>Workflows</span>
            <GitBranch className="w-4 h-4 text-primary" />
          </div>
          <div className="font-headline text-[28px] leading-tight font-semibold text-on-surface tabular-nums">
            {workflows.length}
          </div>
          <div className="font-mono text-xs text-outline">
            {activeWorkflowsCount} active · {workflows.length - activeWorkflowsCount} draft
          </div>
        </div>

        <div className="bg-surface-lowest border border-surface-container rounded-md p-5 space-y-1.5">
          <div className="flex items-center justify-between text-on-surface-variant text-xs font-medium">
            <span>Executions</span>
            <Activity className="w-4 h-4 text-primary" />
          </div>
          <div className="font-headline text-[28px] leading-tight font-semibold text-on-surface tabular-nums">
            {executions.length}
          </div>
          <div className="font-mono text-xs text-outline">
            {successRate !== null ? `${successRate}% success rate` : 'No runs yet'}
          </div>
        </div>

        <div className="bg-surface-lowest border border-surface-container rounded-md p-5 space-y-1.5">
          <div className="flex items-center justify-between text-on-surface-variant text-xs font-medium">
            <span>AI Agents</span>
            <Bot className="w-4 h-4 text-primary" />
          </div>
          <div className="font-headline text-[28px] leading-tight font-semibold text-on-surface tabular-nums">
            {agents.length}
          </div>
          <div className="font-mono text-xs text-outline">
            {sources.length} knowledge source{sources.length === 1 ? '' : 's'}
          </div>
        </div>

        <div className="bg-surface-lowest border border-surface-container rounded-md p-5 space-y-1.5">
          <div className="flex items-center justify-between text-on-surface-variant text-xs font-medium">
            <span>Workspace</span>
            <ShieldCheck className="w-4 h-4 text-success" />
          </div>
          <div className="font-headline text-[18px] font-semibold text-on-surface truncate">
            {activeWorkspace?.name ?? '—'}
          </div>
          <div className="font-mono text-xs text-outline flex items-center gap-1.5">
            <Server className="w-3 h-3" />
            <span className="capitalize">
              {activeWorkspace?.role ?? 'member'} · {healthQuery.data?.database ?? '…'}
            </span>
          </div>
        </div>
      </section>

      {/* Main Split Grid: Recent Workflows (7 cols) + Recent Executions (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Recent Workflows */}
        <section className="lg:col-span-7 bg-surface-lowest border border-surface-container rounded-md overflow-hidden">
          <div className="px-6 py-4 border-b border-surface-container flex items-center justify-between gap-2">
            <div>
              <h2 className="font-headline text-[16px] font-semibold text-on-surface">
                Recent Workflows
              </h2>
              <p className="text-xs text-on-surface-variant">
                Launch a manual run or jump directly into the visual editor.
              </p>
            </div>
            <Link
              to="/workflows"
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline shrink-0"
            >
              View all <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {workflows.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <GitBranch className="w-6 h-6 text-outline mx-auto" />
              <p className="text-sm font-medium text-on-surface">No workflows yet</p>
              <p className="text-xs text-outline">
                Create your first workflow to automate webhooks, APIs, and AI agents.
              </p>
              <button
                type="button"
                onClick={() => navigate('/workflows')}
                className="h-8 px-3.5 rounded bg-primary text-on-primary text-xs font-medium hover:bg-primary-container"
              >
                Create Workflow
              </button>
            </div>
          ) : (
            <div className="divide-y divide-surface-container">
              {workflows.slice(0, 6).map((wf) => (
                <div
                  key={wf.id}
                  className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-surface-low transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => navigate(`/editor/${wf.id}`)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-headline text-sm font-semibold text-on-surface truncate hover:text-primary">
                        {wf.name}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                          wf.is_active
                            ? 'bg-success-container text-on-success-container'
                            : 'bg-surface-container text-on-surface-variant'
                        }`}
                      >
                        {wf.is_active ? 'Active' : 'Draft'}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-outline mt-0.5 tabular-nums">
                      {wf.node_count} nodes · v{wf.current_version} · Updated{' '}
                      {new Date(wf.updated_at).toLocaleDateString()}
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={runningId === wf.id}
                      onClick={() => void handleRun(wf.id, wf.name)}
                      className="inline-flex items-center gap-1 h-8 px-2.5 rounded bg-primary text-on-primary text-xs font-medium hover:bg-primary-container disabled:opacity-60"
                    >
                      <Play className="w-3 h-3" />
                      {runningId === wf.id ? 'Running…' : 'Run'}
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/editor/${wf.id}`)}
                      className="h-8 px-2.5 rounded border border-outline-variant bg-surface-lowest text-xs font-medium text-on-surface hover:bg-surface-container"
                    >
                      Edit
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Recent Executions */}
        <section className="lg:col-span-5 bg-surface-lowest border border-surface-container rounded-md overflow-hidden">
          <div className="px-6 py-4 border-b border-surface-container flex items-center justify-between gap-2">
            <div>
              <h2 className="font-headline text-[16px] font-semibold text-on-surface">
                Recent Executions
              </h2>
              <p className="text-xs text-on-surface-variant">Latest workflow runs and timings.</p>
            </div>
            <Link
              to="/executions"
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline shrink-0"
            >
              Monitor <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {executions.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Activity className="w-6 h-6 text-outline mx-auto" />
              <p className="text-sm font-medium text-on-surface">No executions yet</p>
              <p className="text-xs text-outline">
                Run any workflow to see real-time trace metrics here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-surface-container">
              {executions.slice(0, 7).map((exec) => (
                <Link
                  key={exec.id}
                  to="/executions"
                  className="px-6 py-3 flex items-center justify-between gap-3 hover:bg-surface-low transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-medium text-on-surface">
                        run_{exec.id.slice(0, 8)}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-medium capitalize ${execBadge(
                          exec.status,
                        )}`}
                      >
                        {exec.status}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-outline mt-0.5">
                      {exec.trigger_type} · {new Date(exec.started_at).toLocaleString()}
                    </div>
                  </div>
                  <span className="font-mono text-xs text-outline tabular-nums shrink-0">
                    {exec.duration_ms ?? 0}ms
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Agent Studio Quick Links */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link
          to="/agents"
          className="bg-surface-lowest border border-surface-container rounded-md p-5 flex items-center gap-3.5 hover:border-outline-variant transition-colors"
        >
          <span className="w-10 h-10 rounded bg-surface-variant text-primary flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <div className="font-headline text-sm font-semibold text-on-surface">
              Agent Studio ({agents.length})
            </div>
            <div className="text-xs text-on-surface-variant truncate">
              Design Classic &amp; Generative AI agents
            </div>
          </div>
        </Link>

        <Link
          to="/knowledge"
          className="bg-surface-lowest border border-surface-container rounded-md p-5 flex items-center gap-3.5 hover:border-outline-variant transition-colors"
        >
          <span className="w-10 h-10 rounded bg-surface-variant text-primary flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <div className="font-headline text-sm font-semibold text-on-surface">
              Knowledge Base ({sources.length})
            </div>
            <div className="text-xs text-on-surface-variant truncate">
              Upload docs for RAG semantic search
            </div>
          </div>
        </Link>

        <Link
          to="/playground"
          className="bg-surface-lowest border border-surface-container rounded-md p-5 flex items-center gap-3.5 hover:border-outline-variant transition-colors"
        >
          <span className="w-10 h-10 rounded bg-surface-variant text-primary flex items-center justify-center shrink-0">
            <MessageSquare className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <div className="font-headline text-sm font-semibold text-on-surface">
              Agent Playground
            </div>
            <div className="text-xs text-on-surface-variant truncate">
              Test chat, tools, traces &amp; HITL gates
            </div>
          </div>
        </Link>
      </section>
    </AppShell>
  );
}
