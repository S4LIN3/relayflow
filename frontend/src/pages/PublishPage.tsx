import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Rocket, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import { useAuthStore } from '../store/authStore';

export function PublishPage() {
  const queryClient = useQueryClient();
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId);
  const [agentId, setAgentId] = useState('');
  const [label, setLabel] = useState('Production');
  const [freshKey, setFreshKey] = useState<string | null>(null);

  const agentsQuery = useQuery({
    queryKey: ['agents', activeWorkspaceId],
    queryFn: () => api.listAgents(activeWorkspaceId!),
    enabled: Boolean(activeWorkspaceId),
  });

  const agents = agentsQuery.data ?? [];
  const activeAgentId = agentId || agents[0]?.id || '';

  const deploymentsQuery = useQuery({
    queryKey: ['deployments', activeWorkspaceId, activeAgentId],
    queryFn: () => api.listDeployments(activeWorkspaceId!, activeAgentId),
    enabled: Boolean(activeWorkspaceId && activeAgentId),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api.createDeployment(activeWorkspaceId!, activeAgentId, {
        label: label.trim() || 'Production',
      }),
    onSuccess: (dep) => {
      setFreshKey(dep.api_key ?? null);
      queryClient.invalidateQueries({
        queryKey: ['deployments', activeWorkspaceId, activeAgentId],
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteDeployment(activeWorkspaceId!, id),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: ['deployments', activeWorkspaceId, activeAgentId],
      }),
  });

  const origin = window.location.origin;
  const keyPlaceholder = freshKey ?? '<YOUR_API_KEY>';
  const curlSnippet = `curl -X POST ${origin}/api/v1/publish/chat/${activeAgentId || '<AGENT_ID>'} \\
  -H "Authorization: Bearer ${keyPlaceholder}" \\
  -H "Content-Type: application/json" \\
  -d '{"message": "Hello!"}'`;

  const widgetSnippet = `<script src="${origin}/widget.js" data-agent-id="${activeAgentId || '<AGENT_ID>'}" data-api-key="${keyPlaceholder}"></script>`;

  function copy(text: string) {
    void navigator.clipboard.writeText(text);
  }

  return (
    <AppShell title="Publish & Deploy" statusLabel="API & Widget" statusTone="success">
      <section className="bg-surface-lowest border border-surface-container rounded-md p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-headline text-[16px] font-semibold flex items-center gap-2">
            <Rocket className="w-4 h-4 text-primary" />
            Deploy Agent
          </h2>
          <select
            value={activeAgentId}
            onChange={(e) => {
              setAgentId(e.target.value);
              setFreshKey(null);
            }}
            className="h-9 px-3 rounded border border-outline-variant bg-surface text-sm"
          >
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>

        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            if (!activeAgentId) return;
            createMutation.mutate();
          }}
          className="flex flex-wrap gap-2"
        >
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Deployment label (e.g. Production)"
            className="h-9 w-64 px-3 rounded border border-outline-variant bg-surface text-sm"
          />
          <button
            type="submit"
            disabled={!activeAgentId || createMutation.isPending}
            className="h-9 px-4 rounded bg-primary text-on-primary text-sm font-medium hover:bg-primary-container disabled:opacity-50"
          >
            Generate API Key &amp; Deploy
          </button>
        </form>

        {freshKey && (
          <div className="p-3.5 rounded border border-success/40 bg-success-container text-on-success-container text-xs font-mono flex items-center justify-between gap-2">
            <span className="truncate">
              Copy now (shown once): <strong>{freshKey}</strong>
            </span>
            <button
              type="button"
              onClick={() => copy(freshKey)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-primary text-on-primary font-sans"
            >
              <Copy className="w-3 h-3" />
              Copy
            </button>
          </div>
        )}

        <div className="divide-y divide-surface-container border border-surface-container rounded">
          {(deploymentsQuery.data ?? []).length === 0 ? (
            <div className="p-6 text-center text-xs text-outline">
              No deployments yet for this agent.
            </div>
          ) : (
            (deploymentsQuery.data ?? []).map((dep) => (
              <div key={dep.id} className="px-4 py-3 flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium">
                    {dep.label} · v{dep.version_number}
                  </div>
                  <div className="font-mono text-xs text-outline">{dep.api_key_prefix}</div>
                </div>
                <button
                  type="button"
                  onClick={() => deleteMutation.mutate(dep.id)}
                  className="w-8 h-8 rounded flex items-center justify-center text-on-surface-variant hover:bg-error-container hover:text-error"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-surface-lowest border border-surface-container rounded-md p-5 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="font-headline text-[15px] font-semibold">REST API Snippet</h3>
            <button
              type="button"
              onClick={() => copy(curlSnippet)}
              className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
            >
              <Copy className="w-3 h-3" /> Copy
            </button>
          </div>
          <pre className="p-3 rounded bg-surface-low font-mono text-[11px] overflow-x-auto leading-relaxed">
            {curlSnippet}
          </pre>
        </section>

        <section className="bg-surface-lowest border border-surface-container rounded-md p-5 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="font-headline text-[15px] font-semibold">Embeddable Chat Widget</h3>
            <button
              type="button"
              onClick={() => copy(widgetSnippet)}
              className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
            >
              <Copy className="w-3 h-3" /> Copy
            </button>
          </div>
          <pre className="p-3 rounded bg-surface-low font-mono text-[11px] overflow-x-auto leading-relaxed">
            {widgetSnippet}
          </pre>
        </section>
      </div>
    </AppShell>
  );
}
