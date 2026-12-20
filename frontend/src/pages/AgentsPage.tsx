import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Bot, Copy, MessageSquare, Plus, Power, Search, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import { NewAgentModal } from '../components/agents/NewAgentModal';
import {
  Badge,
  Button,
  EmptyState,
  Modal,
  pluralize,
  useToast,
} from '../components/ui';
import { useAuthStore } from '../store/authStore';
import type { AgentRecord } from '../types';

type ModeFilter = 'all' | 'classic' | 'generative';

export function AgentsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId);

  const [search, setSearch] = useState('');
  const [modeFilter, setModeFilter] = useState<ModeFilter>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AgentRecord | null>(null);

  const agentsQuery = useQuery({
    queryKey: ['agents', activeWorkspaceId, search],
    queryFn: () => api.listAgents(activeWorkspaceId!, search.trim() || undefined),
    enabled: Boolean(activeWorkspaceId),
  });

  const createMutation = useMutation({
    mutationFn: (payload: Parameters<typeof api.createAgent>[1]) =>
      api.createAgent(activeWorkspaceId!, payload),
    onSuccess: (agent) => {
      setModalOpen(false);
      showToast(`Created "${agent.name}".`);
      queryClient.invalidateQueries({ queryKey: ['agents', activeWorkspaceId] });
      navigate(`/agents/${agent.id}`);
    },
    onError: () => showToast('Could not create agent. Please try again.', 'error'),
  });

  const duplicateMutation = useMutation({
    mutationFn: (id: string) => api.duplicateAgent(activeWorkspaceId!, id),
    onSuccess: (agent) => {
      showToast(`Duplicated "${agent.name}".`);
      queryClient.invalidateQueries({ queryKey: ['agents', activeWorkspaceId] });
    },
    onError: () => showToast('Could not duplicate agent.', 'error'),
  });

  const toggleStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      api.updateAgent(activeWorkspaceId!, id, { status }),
    onSuccess: (agent) => {
      showToast(
        agent.status === 'active'
          ? `Activated "${agent.name}".`
          : `Paused "${agent.name}".`,
      );
      queryClient.invalidateQueries({ queryKey: ['agents', activeWorkspaceId] });
    },
    onError: () => showToast('Could not update agent status.', 'error'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteAgent(activeWorkspaceId!, id),
    onSuccess: () => {
      setDeleteTarget(null);
      showToast('Agent deleted.');
      queryClient.invalidateQueries({ queryKey: ['agents', activeWorkspaceId] });
    },
    onError: () => showToast('Could not delete agent.', 'error'),
  });

  const allAgents = agentsQuery.data ?? [];
  const filteredAgents = useMemo(() => {
    if (modeFilter === 'all') return allAgents;
    return allAgents.filter(
      (a) => (a.orchestration_mode || '').toLowerCase() === modeFilter,
    );
  }, [allAgents, modeFilter]);

  return (
    <AppShell
      title="Agent Studio"
      statusLabel={pluralize(allAgents.length, 'agent')}
      statusTone="neutral"
      headerAction={
        <Button
          variant="primary"
          size="md"
          icon={<Plus className="w-4 h-4" />}
          onClick={() => setModalOpen(true)}
        >
          New agent
        </Button>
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
            placeholder="Search agents…"
            aria-label="Search agents"
            className="w-full h-[38px] pl-9 pr-3 rounded-md border border-border-strong bg-surface text-[14px] text-text-primary placeholder:text-text-disabled hover:border-text-muted focus:border-brand-500 transition-colors duration-fast"
          />
        </div>

        <div className="inline-flex items-center p-1 rounded-md bg-subtle border border-border">
          {(['all', 'classic', 'generative'] as ModeFilter[]).map((mode) => {
            const active = modeFilter === mode;
            const label = mode === 'all' ? 'All' : mode === 'classic' ? 'Classic' : 'Generative';
            return (
              <button
                key={mode}
                type="button"
                onClick={() => setModeFilter(mode)}
                className={[
                  'h-7 px-3 rounded-sm text-[13px] font-medium transition-colors duration-fast',
                  active
                    ? 'bg-surface text-text-primary shadow-xs'
                    : 'text-text-secondary hover:text-text-primary',
                ].join(' ')}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Loading / Error / Empty / Grid */}
      {agentsQuery.isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-48 rounded-lg bg-surface border border-border p-5 animate-pulse"
            />
          ))}
        </div>
      ) : agentsQuery.isError ? (
        <div className="rounded-lg bg-danger-bg border border-danger-solid/20 px-4 py-3 flex items-center justify-between gap-4 text-[13px] text-danger-text">
          <span>Could not load agents. Please try again.</span>
          <Button variant="secondary" size="sm" onClick={() => void agentsQuery.refetch()}>
            Retry
          </Button>
        </div>
      ) : allAgents.length === 0 && !search.trim() ? (
        <div className="bg-surface border border-border rounded-lg">
          <EmptyState
            icon={<Bot className="w-5 h-5" />}
            title="No agents yet"
            description="Create an agent to answer questions with your knowledge and tools."
            action={
              <Button
                variant="primary"
                icon={<Plus className="w-4 h-4" />}
                onClick={() => setModalOpen(true)}
              >
                New agent
              </Button>
            }
          />
        </div>
      ) : filteredAgents.length === 0 ? (
        <div className="bg-surface border border-border rounded-lg">
          <EmptyState
            icon={<Search className="w-5 h-5" />}
            title="No agents match your filters"
            description="Try a different search term or switch the agent type filter."
            action={
              <Button
                variant="ghost"
                onClick={() => {
                  setSearch('');
                  setModeFilter('all');
                }}
              >
                Clear filters
              </Button>
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredAgents.map((agent) => {
            const isActive = agent.status === 'active';
            const modeLabel =
              agent.orchestration_mode === 'classic' ? 'Classic' : 'Generative';
            return (
              <article
                key={agent.id}
                className="bg-surface border border-border rounded-lg p-5 flex flex-col gap-4 hover:border-border-strong transition-colors duration-fast shadow-xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => navigate(`/agents/${agent.id}`)}
                    className="flex items-center gap-3 min-w-0 text-left group"
                  >
                    <span className="w-9 h-9 rounded-md bg-brand-50 text-brand-700 flex items-center justify-center shrink-0">
                      <Bot className="w-[18px] h-[18px]" strokeWidth={1.75} />
                    </span>
                    <div className="min-w-0">
                      <h2 className="text-[15px] leading-[22px] font-semibold text-text-primary truncate group-hover:text-brand-700 transition-colors duration-fast">
                        {agent.name}
                      </h2>
                      <div className="flex items-center gap-2 mt-0.5 text-[13px] text-text-muted tabular-nums">
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded-sm bg-subtle text-text-secondary text-[12px] font-medium">
                          {modeLabel}
                        </span>
                        <span>v{agent.current_version}</span>
                        <span>·</span>
                        <span>{agent.linked_knowledge_ids.length} KB</span>
                        <span>·</span>
                        <span>{pluralize(agent.linked_tool_ids.length, 'tool')}</span>
                      </div>
                    </div>
                  </button>
                  <Badge tone={isActive ? 'success' : 'neutral'}>
                    {isActive ? 'Active' : agent.status === 'disabled' ? 'Paused' : 'Draft'}
                  </Badge>
                </div>

                <p className="text-[13px] leading-5 text-text-secondary line-clamp-2 flex-1">
                  {agent.description || agent.system_instructions || 'No description provided.'}
                </p>

                <div className="pt-3 border-t border-border flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => navigate(`/agents/${agent.id}`)}
                    >
                      Configure
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={<MessageSquare className="w-3.5 h-3.5" />}
                      onClick={() => navigate(`/playground?agentId=${agent.id}`)}
                    >
                      Test
                    </Button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      title="Duplicate agent"
                      aria-label={`Duplicate ${agent.name}`}
                      onClick={() => duplicateMutation.mutate(agent.id)}
                      className="w-8 h-8 rounded-md flex items-center justify-center text-text-secondary hover:bg-subtle hover:text-text-primary transition-colors duration-fast"
                    >
                      <Copy className="w-4 h-4" strokeWidth={1.75} />
                    </button>
                    <button
                      type="button"
                      title={isActive ? 'Pause agent' : 'Activate agent'}
                      aria-label={isActive ? `Pause ${agent.name}` : `Activate ${agent.name}`}
                      onClick={() =>
                        toggleStatusMutation.mutate({
                          id: agent.id,
                          status: isActive ? 'disabled' : 'active',
                        })
                      }
                      className="w-8 h-8 rounded-md flex items-center justify-center text-text-secondary hover:bg-subtle hover:text-text-primary transition-colors duration-fast"
                    >
                      <Power className="w-4 h-4" strokeWidth={1.75} />
                    </button>
                    <div className="w-px h-5 bg-border mx-1" aria-hidden="true" />
                    <button
                      type="button"
                      title="Delete agent"
                      aria-label={`Delete ${agent.name}`}
                      onClick={() => setDeleteTarget(agent)}
                      className="w-8 h-8 rounded-md flex items-center justify-center text-text-secondary hover:bg-danger-bg hover:text-danger-text transition-colors duration-fast"
                    >
                      <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <NewAgentModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        submitting={createMutation.isPending}
        onSubmit={(payload) => createMutation.mutate(payload)}
      />

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={`Delete "${deleteTarget?.name ?? ''}"?`}
        description="This agent and its configuration history will be permanently removed."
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
              Delete agent
            </Button>
          </>
        }
      >
        <p className="text-[14px] leading-6 text-text-secondary">
          Any workflows or published chat endpoints referencing this agent ID will stop working.
        </p>
      </Modal>
    </AppShell>
  );
}
