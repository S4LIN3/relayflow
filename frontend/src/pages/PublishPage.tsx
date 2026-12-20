import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Check, Copy, Rocket, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import {
  Badge,
  Button,
  CodeBlock,
  EmptyState,
  Modal,
  formatDate,
  getPublicOrigin,
  useToast,
} from '../components/ui';
import { useAuthStore } from '../store/authStore';

export function PublishPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId);

  const [agentId, setAgentId] = useState('');
  const [label, setLabel] = useState('Production');
  const [freshKey, setFreshKey] = useState<string | null>(null);
  const [copiedFreshKey, setCopiedFreshKey] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<{ id: string; label: string } | null>(null);

  const agentsQuery = useQuery({
    queryKey: ['agents', activeWorkspaceId],
    queryFn: () => api.listAgents(activeWorkspaceId!),
    enabled: Boolean(activeWorkspaceId),
  });

  const agents = agentsQuery.data ?? [];
  const activeAgent = agents.find((a) => a.id === agentId) ?? agents[0] ?? null;
  const activeAgentId = activeAgent?.id ?? '';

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
      showToast('API key generated and agent deployed.');
      queryClient.invalidateQueries({
        queryKey: ['deployments', activeWorkspaceId, activeAgentId],
      });
    },
    onError: () => showToast('Could not create deployment.', 'error'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteDeployment(activeWorkspaceId!, id),
    onSuccess: () => {
      setRevokeTarget(null);
      showToast('Deployment revoked.');
      queryClient.invalidateQueries({
        queryKey: ['deployments', activeWorkspaceId, activeAgentId],
      });
    },
    onError: () => showToast('Could not revoke deployment.', 'error'),
  });

  const publicOrigin = getPublicOrigin();
  const keyPlaceholder = freshKey ?? '<YOUR_API_KEY>';
  const agentPlaceholder = activeAgentId || '<AGENT_ID>';

  const curlSnippet = `curl -X POST ${publicOrigin}/api/v1/publish/chat/${agentPlaceholder} \\
  -H "Authorization: Bearer ${keyPlaceholder}" \\
  -H "Content-Type: application/json" \\
  -d '{"message": "Hello!"}'`;

  const widgetSnippet = `<script src="${publicOrigin}/widget.js" data-agent-id="${agentPlaceholder}" data-api-key="${keyPlaceholder}"></script>`;

  async function copyFreshKey() {
    if (!freshKey) return;
    try {
      await navigator.clipboard.writeText(freshKey);
      setCopiedFreshKey(true);
      showToast('API key copied.');
      window.setTimeout(() => setCopiedFreshKey(false), 2000);
    } catch {
      // ignore
    }
  }

  const deployments = deploymentsQuery.data ?? [];

  return (
    <AppShell title="Publish & deploy" statusLabel="API & widget" statusTone="neutral">
      {/* Card 1: Deploy agent */}
      <section className="bg-surface border border-border rounded-lg p-6 flex flex-col gap-5 shadow-xs">
        <div>
          <h2 className="text-[18px] leading-[26px] font-semibold text-text-primary">
            Deploy agent
          </h2>
          <p className="text-[13px] text-text-muted mt-0.5">
            Creates an API key once. Copy it immediately; it cannot be shown again.
          </p>
        </div>

        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            if (!activeAgentId) return;
            createMutation.mutate();
          }}
          className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end"
        >
          <div className="md:col-span-4 space-y-1.5">
            <label htmlFor="publish-agent" className="block text-[14px] font-medium text-text-primary">
              Agent
            </label>
            <select
              id="publish-agent"
              value={activeAgentId}
              onChange={(e) => {
                setAgentId(e.target.value);
                setFreshKey(null);
              }}
              className="w-full h-[38px] px-3 rounded-md border border-border-strong bg-surface text-[14px] text-text-primary focus:border-brand-500"
            >
              {agents.length === 0 ? (
                <option value="">No agents available</option>
              ) : (
                agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="md:col-span-4 space-y-1.5">
            <label htmlFor="publish-env" className="block text-[14px] font-medium text-text-primary">
              Environment
            </label>
            <select
              id="publish-env"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="w-full h-[38px] px-3 rounded-md border border-border-strong bg-surface text-[14px] text-text-primary focus:border-brand-500"
            >
              <option value="Production">Production</option>
              <option value="Staging">Staging</option>
            </select>
          </div>

          <div className="md:col-span-4">
            <Button
              type="submit"
              variant="primary"
              loading={createMutation.isPending}
              disabled={!activeAgentId}
              icon={<Rocket className="w-4 h-4" />}
              className="w-full md:w-auto"
            >
              Generate API key &amp; deploy
            </Button>
          </div>
        </form>

        {/* One-time key reveal */}
        {freshKey && (
          <div className="rounded-lg bg-warning-bg border border-warning-solid/30 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertTriangle className="w-4 h-4 text-warning-text mt-0.5 shrink-0" />
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-warning-text">
                  Save this API key now — it will not be shown again
                </div>
                <code className="block mt-1 font-mono text-[13px] text-text-primary break-all">
                  {freshKey}
                </code>
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              icon={
                copiedFreshKey ? (
                  <Check className="w-3.5 h-3.5 text-success-text" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )
              }
              onClick={() => void copyFreshKey()}
            >
              {copiedFreshKey ? 'Copied' : 'Copy key'}
            </Button>
          </div>
        )}

        {/* Deployments table */}
        <div className="border border-border rounded-lg overflow-hidden">
          {deployments.length === 0 ? (
            <EmptyState
              compact
              icon={<Rocket className="w-5 h-5" />}
              title="No deployments yet"
              description="Generate a key to expose this agent over the REST API."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-subtle border-b border-border text-[12px] font-medium text-text-muted">
                    <th className="py-3 px-4">Agent</th>
                    <th className="py-3 px-4">Environment</th>
                    <th className="py-3 px-4">Key</th>
                    <th className="py-3 px-4">Created</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-[13px]">
                  {deployments.map((dep) => (
                    <tr key={dep.id} className="hover:bg-hover transition-colors duration-fast">
                      <td className="py-3 px-4 font-medium text-text-primary">
                        {activeAgent?.name ?? 'Agent'}{' '}
                        <span className="text-text-muted font-normal">v{dep.version_number}</span>
                      </td>
                      <td className="py-3 px-4 text-text-secondary">{dep.label}</td>
                      <td className="py-3 px-4 font-mono text-[12px] text-text-secondary">
                        {dep.api_key_prefix}…
                      </td>
                      <td className="py-3 px-4 text-text-muted whitespace-nowrap">
                        {formatDate(dep.created_at)}
                      </td>
                      <td className="py-3 px-4">
                        <Badge tone={dep.is_active ? 'success' : 'neutral'}>
                          {dep.is_active ? 'Active' : 'Revoked'}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          title="Revoke deployment"
                          aria-label={`Revoke ${dep.label} deployment`}
                          onClick={() => setRevokeTarget({ id: dep.id, label: dep.label })}
                          className="w-8 h-8 rounded-md inline-flex items-center justify-center text-text-muted hover:bg-danger-bg hover:text-danger-text transition-colors duration-fast"
                        >
                          <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Row 2: Snippets */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-surface border border-border rounded-lg p-6 flex flex-col gap-3 shadow-xs">
          <div>
            <h3 className="text-[18px] leading-[26px] font-semibold text-text-primary">
              REST API snippet
            </h3>
            <p className="text-[13px] text-text-muted mt-0.5">
              Invoke the deployed agent from any backend service.
            </p>
          </div>
          <CodeBlock code={curlSnippet} language="curl" showWrapToggle defaultWrap={false} />
        </section>

        <section className="bg-surface border border-border rounded-lg p-6 flex flex-col gap-3 shadow-xs">
          <div>
            <h3 className="text-[18px] leading-[26px] font-semibold text-text-primary">
              Embeddable chat widget
            </h3>
            <p className="text-[13px] text-text-muted mt-0.5">
              Paste this script tag before the closing body tag of your site.
            </p>
          </div>
          <CodeBlock code={widgetSnippet} language="html" showWrapToggle defaultWrap />
        </section>
      </div>

      {/* Revoke confirmation modal */}
      <Modal
        open={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        title={`Revoke "${revokeTarget?.label ?? ''}" key?`}
        description="Requests using this API key will immediately receive 401 Unauthorized."
        footer={
          <>
            <Button variant="secondary" onClick={() => setRevokeTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={deleteMutation.isPending}
              onClick={() => revokeTarget && deleteMutation.mutate(revokeTarget.id)}
            >
              Revoke deployment
            </Button>
          </>
        }
      >
        <p className="text-[14px] text-text-secondary">
          This action cannot be undone. You can generate a new API key at any time.
        </p>
      </Modal>
    </AppShell>
  );
}
