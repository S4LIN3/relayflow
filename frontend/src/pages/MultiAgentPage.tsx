import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Copy, Info, Network, Play } from 'lucide-react';
import { api } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import {
  Badge,
  Button,
  EmptyState,
  formatDuration,
  useToast,
} from '../components/ui';
import { useAuthStore } from '../store/authStore';
import type { PlaygroundChatResponse } from '../types';

export function MultiAgentPage() {
  const { showToast } = useToast();
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId);

  const [supervisorId, setSupervisorId] = useState('');
  const [specialistIds, setSpecialistIds] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedReply, setCopiedReply] = useState(false);
  const [result, setResult] = useState<
    | (PlaygroundChatResponse & {
        delegated_agent: { id: string; name: string };
        candidates?: { id: string; name: string; score: number }[];
      })
    | null
  >(null);

  const agentsQuery = useQuery({
    queryKey: ['agents', activeWorkspaceId],
    queryFn: () => api.listAgents(activeWorkspaceId!),
    enabled: Boolean(activeWorkspaceId),
  });

  const agents = agentsQuery.data ?? [];
  const activeSupervisorId = supervisorId || agents[0]?.id || '';
  const candidateSpecialists = agents.filter((a) => a.id !== activeSupervisorId);

  function toggleSpec(id: string) {
    setSpecialistIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function onTest(e: FormEvent) {
    e.preventDefault();
    if (!activeWorkspaceId || !activeSupervisorId || !message.trim()) return;
    setRunning(true);
    setErrorMsg(null);
    try {
      const resp = await api.routeMultiAgent(activeWorkspaceId, {
        supervisor_id: activeSupervisorId,
        message: message.trim(),
        specialist_ids: specialistIds.length > 0 ? specialistIds : undefined,
      });
      setResult(resp);
    } catch {
      setErrorMsg('Could not route this request. Verify your agents and try again.');
    } finally {
      setRunning(false);
    }
  }

  async function copyReply() {
    if (!result?.reply) return;
    try {
      await navigator.clipboard.writeText(result.reply);
      setCopiedReply(true);
      showToast('Response copied.');
      window.setTimeout(() => setCopiedReply(false), 2000);
    } catch {
      // ignore
    }
  }

  return (
    <AppShell title="Multi-agent orchestration" statusLabel="Supervisor router" statusTone="info">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Left: Routing configuration */}
        <section className="bg-surface border border-border rounded-lg p-6 flex flex-col gap-5 shadow-xs">
          <div>
            <h2 className="text-[18px] leading-[26px] font-semibold text-text-primary">
              Routing configuration
            </h2>
            <p className="text-[13px] text-text-muted mt-0.5">
              Choose a supervisor and the specialists it may delegate requests to.
            </p>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="supervisor-agent"
              className="block text-[14px] font-medium text-text-primary"
            >
              Supervisor agent
            </label>
            <select
              id="supervisor-agent"
              value={activeSupervisorId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSupervisorId(nextId);
                setSpecialistIds((prev) => prev.filter((id) => id !== nextId));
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
            <p className="text-[13px] text-text-muted">
              The supervisor reads the request and picks one specialist.
            </p>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-[14px] font-medium text-text-primary">
              Specialist agents
            </legend>
            {candidateSpecialists.length === 0 ? (
              <div className="rounded-md bg-subtle border border-border p-3 text-[13px] text-text-muted">
                Create at least two agents to configure specialist delegation.
              </div>
            ) : (
              <div className="space-y-2">
                {candidateSpecialists.map((a) => {
                  const checked = specialistIds.includes(a.id);
                  return (
                    <label
                      key={a.id}
                      className={[
                        'flex items-start gap-3 p-3 rounded-md border cursor-pointer transition-colors duration-fast',
                        checked
                          ? 'border-brand-500 bg-brand-50'
                          : 'border-border hover:bg-hover',
                      ].join(' ')}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSpec(a.id)}
                        className="mt-1 rounded-sm border-border-strong accent-brand-700"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[14px] font-medium text-text-primary truncate">
                            {a.name}
                          </span>
                          <span className="px-1.5 py-0.5 rounded-sm bg-subtle text-text-secondary text-[12px] font-medium capitalize">
                            {a.orchestration_mode}
                          </span>
                        </div>
                        <p className="text-[13px] text-text-muted line-clamp-1 mt-0.5">
                          {a.description || a.system_instructions || 'Specialist agent'}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
            <p className="text-[13px] text-text-muted">
              Leave all unchecked to allow every agent except the supervisor.
            </p>
          </fieldset>

          <div className="mt-auto rounded-md bg-subtle border border-border p-3.5 flex items-start gap-2.5">
            <Info className="w-4 h-4 text-text-muted mt-0.5 shrink-0" />
            <p className="text-[13px] leading-5 text-text-secondary">
              <strong className="font-medium text-text-primary">How routing works:</strong> the
              supervisor scores candidate descriptions and instructions, delegates to the best match,
              and returns both the final answer and routing trace.
            </p>
          </div>
        </section>

        {/* Right: Delegation test */}
        <section className="bg-surface border border-border rounded-lg p-6 flex flex-col gap-5 shadow-xs">
          <div>
            <h2 className="text-[18px] leading-[26px] font-semibold text-text-primary">
              Delegation test
            </h2>
            <p className="text-[13px] text-text-muted mt-0.5">
              Send a sample request to inspect which specialist handles it.
            </p>
          </div>

          <form onSubmit={(e) => void onTest(e)} className="space-y-3">
            <div className="space-y-1.5">
              <label
                htmlFor="delegation-message"
                className="block text-[14px] font-medium text-text-primary"
              >
                Request message
              </label>
              <textarea
                id="delegation-message"
                rows={4}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Enter a request to see which specialist the supervisor selects…"
                className="w-full p-3 rounded-md border border-border-strong bg-surface text-[14px] text-text-primary placeholder:text-text-disabled focus:border-brand-500 resize-y min-h-[120px]"
              />
            </div>

            {errorMsg && (
              <p className="text-[13px] text-danger-text">{errorMsg}</p>
            )}

            <div className="flex items-center gap-2">
              <Button
                type="submit"
                variant="primary"
                loading={running}
                disabled={!activeSupervisorId || !message.trim()}
                icon={<Play className="w-4 h-4" />}
              >
                {running ? 'Routing…' : 'Route & execute'}
              </Button>
              {(result || message) && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setMessage('');
                    setResult(null);
                    setErrorMsg(null);
                  }}
                >
                  Clear
                </Button>
              )}
            </div>
          </form>

          <div className="flex-1 flex flex-col border-t border-border pt-4">
            {running ? (
              <div className="space-y-3 animate-pulse">
                <div className="h-6 w-48 rounded bg-subtle" />
                <div className="h-20 rounded bg-subtle" />
                <div className="h-10 rounded bg-subtle" />
              </div>
            ) : !result ? (
              <EmptyState
                compact
                icon={<Network className="w-5 h-5" />}
                title="No routing result yet"
                description="Send a request to see the selected specialist and the routing trace here."
                className="my-auto"
              />
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge tone="success">Delegated to {result.delegated_agent.name}</Badge>
                  <span className="text-[13px] text-text-muted tabular-nums">
                    {formatDuration(result.trace.duration_ms)}
                  </span>
                </div>

                <div className="rounded-lg border border-border bg-hover p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-text-muted uppercase tracking-[0.03em]">
                      Response
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyReply()}
                      className="inline-flex items-center gap-1 text-[12px] font-medium text-text-secondary hover:text-text-primary"
                    >
                      {copiedReply ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-success-text" />
                          <span className="text-success-text">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                  <p className="text-[14px] leading-6 text-text-primary whitespace-pre-wrap">
                    {result.reply}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[12px] font-medium text-text-muted uppercase tracking-[0.03em]">
                    Routing trace
                  </div>
                  <div className="divide-y divide-border border border-border rounded-lg overflow-hidden">
                    {result.trace.steps.map((s, i) => (
                      <div
                        key={i}
                        className="px-3.5 py-2.5 flex items-start justify-between gap-3 text-[13px] bg-surface"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-text-primary">{s.name}</div>
                          <div className="text-text-muted mt-0.5">{s.detail}</div>
                        </div>
                        <span className="text-text-muted tabular-nums shrink-0">
                          {formatDuration(s.duration_ms)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
