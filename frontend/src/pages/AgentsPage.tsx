import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Bot, Copy, MessageSquare, Plus, Power, Search, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import { NewAgentModal } from '../components/agents/NewAgentModal';
import { useAuthStore } from '../store/authStore';

export function AgentsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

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
      queryClient.invalidateQueries({ queryKey: ['agents', activeWorkspaceId] });
      navigate(`/agents/${agent.id}`);
    },
  });

  const duplicateMutation = useMutation({
    mutationFn: (id: string) => api.duplicateAgent(activeWorkspaceId!, id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['agents', activeWorkspaceId] }),
  });

  const toggleStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      api.updateAgent(activeWorkspaceId!, id, { status }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['agents', activeWorkspaceId] }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteAgent(activeWorkspaceId!, id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['agents', activeWorkspaceId] }),
  });

  const agents = agentsQuery.data ?? [];

  return (
    <AppShell
      title="Agent Studio"
      statusLabel={`${agents.length} agents`}
      statusTone="success"
      headerAction={
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded bg-primary text-on-primary text-sm font-medium hover:bg-primary-container"
        >
          <Plus className="w-4 h-4" />
          New Agent
        </button>
      }
    >
      <div className="relative max-w-sm">
        <Search className="w-4 h-4 text-outline absolute left-3 top-3" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search agents…"
          className="w-full h-10 pl-9 pr-3 rounded border border-outline-variant bg-surface-lowest text-sm focus:outline-none focus:border-primary"
        />
      </div>

      {agents.length === 0 ? (
        <div className="bg-surface-lowest border border-dashed border-outline-variant rounded-md p-12 text-center space-y-3">
          <Bot className="w-8 h-8 text-outline mx-auto" />
          <h2 className="font-headline text-[16px] font-semibold text-on-surface">
            No agents yet
          </h2>
          <p className="text-sm text-on-surface-variant max-w-md mx-auto">
            Create an AI agent with offline demo mode, or connect OpenAI, Gemini, Claude, or Ollama
            using your encrypted Credentials Vault.
          </p>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded bg-primary text-on-primary text-sm font-medium hover:bg-primary-container"
          >
            <Plus className="w-4 h-4" />
            Create First Agent
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {agents.map((agent) => (
            <article
              key={agent.id}
              className="bg-surface-lowest border border-surface-container rounded-md p-5 flex flex-col gap-3 hover:border-outline-variant transition-colors"
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => navigate(`/agents/${agent.id}`)}
                  className="text-left min-w-0 flex-1"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-8 h-8 rounded bg-surface-variant text-primary flex items-center justify-center shrink-0">
                      <Bot className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="font-headline text-[15px] font-semibold text-on-surface truncate hover:text-primary">
                        {agent.name}
                      </h2>
                      <span className="font-mono text-[11px] text-outline">
                        {agent.model_provider}:{agent.model_name}
                      </span>
                    </div>
                  </div>
                </button>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-medium capitalize shrink-0 ${
                    agent.status === 'active'
                      ? 'bg-success-container text-on-success-container'
                      : 'bg-surface-container text-on-surface-variant'
                  }`}
                >
                  {agent.status}
                </span>
              </div>

              <p className="text-xs text-on-surface-variant line-clamp-2 flex-1">
                {agent.description || agent.system_instructions}
              </p>

              <div className="pt-2 border-t border-surface-container flex items-center justify-between font-mono text-[11px] text-outline tabular-nums">
                <span className="capitalize">{agent.orchestration_mode}</span>
                <span>
                  v{agent.current_version} · {agent.linked_knowledge_ids.length} KB ·{' '}
                  {agent.linked_tool_ids.length} tools
                </span>
              </div>

              <div className="flex items-center justify-between gap-1 pt-1">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => navigate(`/agents/${agent.id}`)}
                    className="h-8 px-3 rounded bg-surface-variant text-primary text-xs font-medium hover:bg-surface-container"
                  >
                    Configure
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(`/playground?agentId=${agent.id}`)}
                    className="inline-flex items-center gap-1 h-8 px-2.5 rounded border border-outline-variant text-xs font-medium text-on-surface hover:bg-surface-low"
                  >
                    <MessageSquare className="w-3 h-3" />
                    Test
                  </button>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    title="Duplicate agent"
                    onClick={() => duplicateMutation.mutate(agent.id)}
                    className="w-8 h-8 rounded flex items-center justify-center text-on-surface-variant hover:bg-surface-low"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Toggle status"
                    onClick={() =>
                      toggleStatusMutation.mutate({
                        id: agent.id,
                        status: agent.status === 'active' ? 'disabled' : 'active',
                      })
                    }
                    className="w-8 h-8 rounded flex items-center justify-center text-on-surface-variant hover:bg-surface-low"
                  >
                    <Power className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Delete agent"
                    onClick={() => deleteMutation.mutate(agent.id)}
                    className="w-8 h-8 rounded flex items-center justify-center text-on-surface-variant hover:bg-error-container hover:text-error"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <NewAgentModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        submitting={createMutation.isPending}
        onSubmit={(payload) => createMutation.mutate(payload)}
      />
    </AppShell>
  );
}
