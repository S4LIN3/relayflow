import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Network, Play } from 'lucide-react';
import { api } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import { useAuthStore } from '../store/authStore';
import type { PlaygroundChatResponse } from '../types';

export function MultiAgentPage() {
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId);
  const [supervisorId, setSupervisorId] = useState('');
  const [specialistIds, setSpecialistIds] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [running, setRunning] = useState(false);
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

  function toggleSpec(id: string) {
    setSpecialistIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function onTest(e: FormEvent) {
    e.preventDefault();
    if (!activeWorkspaceId || !activeSupervisorId || !message.trim()) return;
    setRunning(true);
    try {
      const resp = await api.routeMultiAgent(activeWorkspaceId, {
        supervisor_id: activeSupervisorId,
        message: message.trim(),
        specialist_ids: specialistIds.length > 0 ? specialistIds : undefined,
      });
      setResult(resp);
    } finally {
      setRunning(false);
    }
  }

  return (
    <AppShell title="Multi-Agent Orchestration" statusLabel="Supervisor Router" statusTone="success">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-5 bg-surface-lowest border border-surface-container rounded-md p-6 space-y-4">
          <h2 className="font-headline text-[16px] font-semibold flex items-center gap-2">
            <Network className="w-4 h-4 text-primary" />
            Routing Configuration
          </h2>
          <div className="space-y-1">
            <label className="text-xs font-medium text-on-surface-variant">Supervisor Agent</label>
            <select
              value={activeSupervisorId}
              onChange={(e) => setSupervisorId(e.target.value)}
              className="w-full h-10 px-3 rounded border border-outline-variant bg-surface text-sm"
            >
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <label className="text-xs font-medium text-on-surface-variant">
              Specialist Agents (optional filter)
            </label>
            {agents
              .filter((a) => a.id !== activeSupervisorId)
              .map((a) => (
                <label
                  key={a.id}
                  className="flex items-center gap-2.5 p-2.5 rounded border border-surface-container hover:bg-surface-low cursor-pointer text-sm"
                >
                  <input
                    type="checkbox"
                    checked={specialistIds.includes(a.id)}
                    onChange={() => toggleSpec(a.id)}
                    className="rounded border-outline-variant text-primary"
                  />
                  <span>{a.name}</span>
                </label>
              ))}
          </div>
        </section>

        <section className="lg:col-span-7 bg-surface-lowest border border-surface-container rounded-md p-6 space-y-4">
          <h2 className="font-headline text-[16px] font-semibold">Delegation Test</h2>
          <form onSubmit={onTest} className="space-y-3">
            <textarea
              rows={3}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Enter a request to see which specialist the supervisor selects…"
              className="w-full p-3 rounded border border-outline-variant bg-surface text-sm focus:outline-none focus:border-primary"
            />
            <button
              type="submit"
              disabled={running || !activeSupervisorId}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded bg-primary text-on-primary text-sm font-medium hover:bg-primary-container disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              {running ? 'Routing…' : 'Route & Execute'}
            </button>
          </form>

          {result && (
            <div className="space-y-3 pt-2 border-t border-surface-container">
              <div className="flex items-center gap-2 text-xs font-mono">
                <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container">
                  Delegated → {result.delegated_agent.name}
                </span>
                <span className="text-outline">{result.trace.duration_ms}ms</span>
              </div>
              <div className="p-3 rounded bg-surface-low text-sm">{result.reply}</div>
              <div className="space-y-1.5">
                {result.trace.steps.map((s, i) => (
                  <div
                    key={i}
                    className="p-2.5 rounded border border-surface-container text-xs font-mono flex justify-between gap-2"
                  >
                    <span>
                      {s.name} · {s.detail}
                    </span>
                    <span className="text-outline shrink-0">{s.duration_ms}ms</span>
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
