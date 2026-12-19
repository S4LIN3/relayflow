import { useEffect, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { Check, RotateCcw, Send, X } from 'lucide-react';
import { api } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import { useAuthStore } from '../store/authStore';
import type { ExecutionTraceRecord } from '../types';

interface LocalMsg {
  role: 'user' | 'assistant';
  content: string;
}

export function PlaygroundPage() {
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId);
  const [searchParams] = useSearchParams();

  const [agentId, setAgentId] = useState(searchParams.get('agentId') ?? '');
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<LocalMsg[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [latestTrace, setLatestTrace] = useState<ExecutionTraceRecord | null>(null);
  const [pendingApproval, setPendingApproval] = useState<{
    reason: string;
    draft_reply: string;
  } | null>(null);

  const agentsQuery = useQuery({
    queryKey: ['agents', activeWorkspaceId],
    queryFn: () => api.listAgents(activeWorkspaceId!),
    enabled: Boolean(activeWorkspaceId),
  });

  useEffect(() => {
    const list = agentsQuery.data ?? [];
    if (!agentId && list.length > 0) {
      setAgentId(list[0].id);
    }
  }, [agentId, agentsQuery.data]);

  function resetSession() {
    setConversationId(null);
    setMessages([]);
    setLatestTrace(null);
    setPendingApproval(null);
  }

  async function sendChat(msgText: string, approval?: boolean) {
    if (!activeWorkspaceId || !agentId) return;
    setLoading(true);
    if (approval === undefined) {
      setMessages((m) => [...m, { role: 'user', content: msgText }]);
      setInput('');
    }
    try {
      const resp = await api.playgroundChat(activeWorkspaceId, {
        agent_id: agentId,
        message: msgText,
        conversation_id: conversationId,
        approval_granted: approval,
      });
      setConversationId(resp.conversation_id);
      setMessages((m) => [...m, { role: 'assistant', content: resp.reply }]);
      setLatestTrace(resp.trace);
      setPendingApproval(resp.pending_approval);
    } finally {
      setLoading(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!input.trim() || loading) return;
    void sendChat(input.trim());
  }

  return (
    <AppShell
      title="Agent Playground"
      statusLabel={latestTrace ? `${latestTrace.status} · ${latestTrace.duration_ms}ms` : 'Ready'}
      statusTone={latestTrace?.status === 'failed' ? 'warning' : 'success'}
      headerAction={
        <div className="flex items-center gap-2">
          <select
            value={agentId}
            onChange={(e) => {
              setAgentId(e.target.value);
              resetSession();
            }}
            className="h-9 px-3 rounded border border-outline-variant bg-surface text-sm"
          >
            {(agentsQuery.data ?? []).map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={resetSession}
            className="inline-flex items-center gap-1 h-9 px-3 rounded border border-outline-variant bg-surface-lowest text-xs font-medium hover:bg-surface-low"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Chat Pane */}
        <section className="lg:col-span-7 bg-surface-lowest border border-surface-container rounded-md flex flex-col h-[620px] overflow-hidden">
          <div className="flex-1 overflow-y-auto p-5 space-y-3">
            {messages.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-outline text-center">
                Send a message to test RAG retrieval, tools, Classic topics, or Human-in-the-Loop
                approval.
              </div>
            ) : (
              messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`max-w-[85%] rounded-md px-3.5 py-2.5 text-sm leading-relaxed ${
                    m.role === 'user'
                      ? 'ml-auto bg-primary text-on-primary'
                      : 'bg-surface-low text-on-surface border border-surface-container'
                  }`}
                >
                  {m.content}
                </div>
              ))
            )}
          </div>

          {pendingApproval && (
            <div className="mx-4 mb-3 p-3 rounded border border-secondary/30 bg-warning-container flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-on-warning-container">
                <strong>HITL Approval Required:</strong> {pendingApproval.draft_reply.slice(0, 120)}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void sendChat('', true)}
                  className="inline-flex items-center gap-1 h-7 px-2.5 rounded bg-primary text-on-primary text-xs font-medium"
                >
                  <Check className="w-3 h-3" />
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() => void sendChat('', false)}
                  className="inline-flex items-center gap-1 h-7 px-2.5 rounded bg-error text-on-primary text-xs font-medium"
                >
                  <X className="w-3 h-3" />
                  Reject
                </button>
              </div>
            </div>
          )}

          <form
            onSubmit={onSubmit}
            className="p-3 border-t border-surface-container flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={!agentId || loading}
              placeholder="Message your agent…"
              className="flex-1 h-10 px-3 rounded border border-outline-variant bg-surface text-sm focus:outline-none focus:border-primary"
            />
            <button
              type="submit"
              disabled={!agentId || loading}
              className="inline-flex items-center gap-1.5 h-10 px-4 rounded bg-primary text-on-primary text-sm font-medium hover:bg-primary-container disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              Send
            </button>
          </form>
        </section>

        {/* Execution Trace Panel */}
        <section className="lg:col-span-5 bg-surface-lowest border border-surface-container rounded-md overflow-hidden">
          <div className="px-5 py-3.5 border-b border-surface-container flex items-center justify-between">
            <h2 className="font-headline text-[15px] font-semibold">Execution Trace</h2>
            {latestTrace && (
              <span className="font-mono text-xs text-outline tabular-nums">
                {latestTrace.duration_ms}ms
              </span>
            )}
          </div>
          <div className="p-4 space-y-3 max-h-[560px] overflow-y-auto">
            {!latestTrace ? (
              <p className="text-xs text-outline text-center py-8">
                Step-by-step RAG, tool, and LLM traces appear here after sending a message.
              </p>
            ) : (
              latestTrace.steps.map((step, i) => (
                <div
                  key={i}
                  className="rounded border border-surface-container bg-surface-low p-3 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-on-surface">{step.name}</span>
                    <span className="font-mono text-[11px] text-outline tabular-nums">
                      {step.duration_ms}ms
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-primary">
                    {step.type} · {step.status}
                  </div>
                  <p className="text-xs text-on-surface-variant">{step.detail}</p>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
