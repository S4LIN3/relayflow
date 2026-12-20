import { useEffect, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import {
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  RotateCcw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import { Badge, Button, EmptyState, formatDuration } from '../components/ui';
import { useAuthStore } from '../store/authStore';
import type { ExecutionTraceRecord } from '../types';

interface LocalMsg {
  role: 'user' | 'assistant';
  content: string;
}

const DEFAULT_PROMPTS = [
  'What does my plan include?',
  'Check invoice status',
  'What is the refund policy?',
];

export function PlaygroundPage() {
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId);
  const [searchParams] = useSearchParams();

  const [agentId, setAgentId] = useState(searchParams.get('agentId') ?? '');
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<LocalMsg[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [latestTrace, setLatestTrace] = useState<ExecutionTraceRecord | null>(null);
  const [expandedStep, setExpandedStep] = useState<number | null>(0);
  const [pendingApproval, setPendingApproval] = useState<{
    reason: string;
    draft_reply: string;
  } | null>(null);

  const agentsQuery = useQuery({
    queryKey: ['agents', activeWorkspaceId],
    queryFn: () => api.listAgents(activeWorkspaceId!),
    enabled: Boolean(activeWorkspaceId),
  });

  const agents = agentsQuery.data ?? [];
  const activeAgent = agents.find((a) => a.id === agentId) ?? agents[0] ?? null;

  useEffect(() => {
    if (!agentId && agents.length > 0) {
      setAgentId(agents[0].id);
    }
  }, [agentId, agents]);

  function resetSession() {
    setConversationId(null);
    setMessages([]);
    setLatestTrace(null);
    setPendingApproval(null);
    setExpandedStep(0);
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
      setExpandedStep(0);
    } finally {
      setLoading(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!input.trim() || loading) return;
    void sendChat(input.trim());
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (input.trim() && !loading) {
        void sendChat(input.trim());
      }
    }
  }

  return (
    <AppShell
      title="Agent playground"
      statusLabel={
        latestTrace
          ? `${latestTrace.status === 'failed' ? 'Failed' : 'Completed'} · ${formatDuration(latestTrace.duration_ms)}`
          : 'Ready'
      }
      statusTone={latestTrace?.status === 'failed' ? 'danger' : 'success'}
      headerAction={
        <Button
          variant="secondary"
          icon={<RotateCcw className="w-4 h-4" />}
          onClick={resetSession}
        >
          Reset
        </Button>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch h-[calc(100vh-144px)] min-h-[560px]">
        {/* Chat panel */}
        <section className="lg:col-span-7 bg-surface border border-border rounded-lg flex flex-col overflow-hidden shadow-xs min-h-0">
          {/* Chat header */}
          <div className="h-12 px-4 border-b border-border flex items-center justify-between gap-3 shrink-0 bg-surface">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-7 h-7 rounded-md bg-brand-50 text-brand-700 flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4" strokeWidth={1.75} />
              </span>
              <select
                aria-label="Select agent"
                value={agentId}
                onChange={(e) => {
                  setAgentId(e.target.value);
                  resetSession();
                }}
                className="h-8 px-2 rounded-md border border-transparent hover:border-border bg-transparent text-[14px] font-semibold text-text-primary focus:border-brand-500 max-w-[260px] truncate"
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
              {activeAgent && (
                <span className="px-1.5 py-0.5 rounded-sm bg-subtle text-text-secondary text-[12px] font-medium capitalize shrink-0">
                  {activeAgent.orchestration_mode}
                </span>
              )}
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center">
                <EmptyState
                  icon={<Bot className="w-5 h-5" />}
                  title="Test your agent"
                  description="Send a message to test RAG retrieval, tools, topics, or human-in-the-loop approval."
                  action={
                    <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
                      {DEFAULT_PROMPTS.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          disabled={!agentId || loading}
                          onClick={() => void sendChat(prompt)}
                          className="h-8 px-3 rounded-full border border-border bg-surface text-[13px] text-text-secondary hover:bg-hover hover:border-border-strong hover:text-text-primary transition-colors duration-fast disabled:opacity-50"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  }
                />
              </div>
            ) : (
              messages.map((m, idx) =>
                m.role === 'user' ? (
                  <div key={idx} className="flex justify-end">
                    <div className="max-w-[80%] rounded-xl bg-brand-50 border border-brand-100 px-4 py-2.5 text-[14px] leading-6 text-text-primary whitespace-pre-wrap">
                      {m.content}
                    </div>
                  </div>
                ) : (
                  <div key={idx} className="flex items-start gap-2.5">
                    <span className="w-7 h-7 rounded-md bg-brand-50 text-brand-700 flex items-center justify-center shrink-0 mt-0.5">
                      <Bot className="w-4 h-4" strokeWidth={1.75} />
                    </span>
                    <div className="max-w-[85%] text-[14px] leading-6 text-text-primary whitespace-pre-wrap">
                      {m.content}
                    </div>
                  </div>
                ),
              )
            )}

            {loading && (
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-md bg-brand-50 text-brand-700 flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4" strokeWidth={1.75} />
                </span>
                <div className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-subtle">
                  <span className="w-1.5 h-1.5 rounded-full bg-text-muted motion-safe:animate-pulse" />
                  <span className="w-1.5 h-1.5 rounded-full bg-text-muted motion-safe:animate-pulse [animation-delay:150ms]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-text-muted motion-safe:animate-pulse [animation-delay:300ms]" />
                </div>
              </div>
            )}
          </div>

          {/* HITL approval banner */}
          {pendingApproval && (
            <div className="mx-4 mb-3 p-3.5 rounded-lg border border-warning-solid/30 bg-warning-bg flex flex-wrap items-center justify-between gap-3">
              <div className="text-[13px] text-warning-text min-w-0 flex-1">
                <strong className="font-semibold">Approval required:</strong>{' '}
                <span className="line-clamp-2">{pendingApproval.draft_reply}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  variant="primary"
                  size="sm"
                  icon={<Check className="w-3.5 h-3.5" />}
                  onClick={() => void sendChat('', true)}
                >
                  Approve
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<X className="w-3.5 h-3.5" />}
                  onClick={() => void sendChat('', false)}
                >
                  Reject
                </Button>
              </div>
            </div>
          )}

          {/* Input bar */}
          <form
            onSubmit={onSubmit}
            className="p-3 border-t border-border flex items-end gap-2 bg-surface shrink-0"
          >
            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={!agentId || loading}
              placeholder="Message your agent… (Enter to send, Shift+Enter for new line)"
              aria-label="Message your agent"
              className="flex-1 min-h-[38px] max-h-28 py-2 px-3 rounded-md border border-border-strong bg-surface text-[14px] text-text-primary placeholder:text-text-disabled focus:border-brand-500 resize-none"
            />
            <Button
              type="submit"
              variant="primary"
              disabled={!agentId || !input.trim() || loading}
              loading={loading}
              icon={<Send className="w-4 h-4" />}
            >
              Send
            </Button>
          </form>
        </section>

        {/* Execution Trace panel */}
        <section className="lg:col-span-5 bg-surface border border-border rounded-lg flex flex-col overflow-hidden shadow-xs min-h-0">
          <div className="h-12 px-4 border-b border-border flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2">
              <h2 className="text-[15px] font-semibold text-text-primary">Execution trace</h2>
              {latestTrace && (
                <span className="text-[13px] text-text-muted tabular-nums">
                  {formatDuration(latestTrace.duration_ms)}
                </span>
              )}
            </div>
            {latestTrace && (
              <button
                type="button"
                onClick={() => setLatestTrace(null)}
                title="Clear trace"
                aria-label="Clear trace"
                className="w-7 h-7 rounded-md flex items-center justify-center text-text-muted hover:bg-subtle hover:text-text-primary transition-colors duration-fast"
              >
                <Trash2 className="w-4 h-4" strokeWidth={1.75} />
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            {!latestTrace ? (
              <EmptyState
                compact
                icon={<Bot className="w-5 h-5" />}
                title="No trace yet"
                description="Trace details appear here after you send a message."
                className="h-full"
              />
            ) : (
              <div className="space-y-2">
                {latestTrace.steps.map((step, i) => {
                  const isOpen = expandedStep === i;
                  const tone =
                    step.status === 'failed'
                      ? 'danger'
                      : step.status === 'pending'
                        ? 'warning'
                        : 'success';
                  return (
                    <div
                      key={i}
                      className="rounded-lg border border-border bg-surface overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedStep(isOpen ? null : i)}
                        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-hover text-left transition-colors duration-fast"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {isOpen ? (
                            <ChevronDown className="w-4 h-4 text-text-muted shrink-0" />
                          ) : (
                            <ChevronRight className="w-4 h-4 text-text-muted shrink-0" />
                          )}
                          <span className="text-[13px] font-medium text-text-primary truncate">
                            {step.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <Badge tone={tone}>{step.status}</Badge>
                          <span className="text-[12px] text-text-muted tabular-nums">
                            {formatDuration(step.duration_ms)}
                          </span>
                        </div>
                      </button>
                      {isOpen && (
                        <div className="px-3.5 py-2.5 border-t border-border bg-subtle text-[13px] space-y-1">
                          <div className="font-mono text-[12px] text-brand-700">{step.type}</div>
                          <p className="text-text-secondary whitespace-pre-wrap leading-5">
                            {step.detail}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
