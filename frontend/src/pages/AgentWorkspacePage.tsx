import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { MessageSquare, Plus, Save, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import { useAuthStore } from '../store/authStore';
import type { AgentModelProvider, AgentOrchestrationMode, AgentToolRecord } from '../types';

type Tab = 'overview' | 'instructions' | 'knowledge' | 'tools' | 'topics' | 'orchestration';

export function AgentWorkspacePage() {
  const { agentId } = useParams<{ agentId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId);

  const [tab, setTab] = useState<Tab>('overview');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Editable local draft
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');
  const [temperature, setTemperature] = useState(0.3);
  const [mode, setMode] = useState<AgentOrchestrationMode>('generative');
  const [provider, setProvider] = useState<AgentModelProvider>('demo');
  const [modelName, setModelName] = useState('relayflow-demo-v1');
  const [credentialId, setCredentialId] = useState<string | null>(null);
  const [maxSteps, setMaxSteps] = useState(6);
  const [requireHitl, setRequireHitl] = useState(false);
  const [linkedKbs, setLinkedKbs] = useState<string[]>([]);
  const [linkedTools, setLinkedTools] = useState<string[]>([]);

  // New Topic / Tool form state
  const [topicName, setTopicName] = useState('');
  const [topicPhrases, setTopicPhrases] = useState('');
  const [topicResponse, setTopicResponse] = useState('');
  const [toolName, setToolName] = useState('');
  const [toolType, setToolType] = useState<AgentToolRecord['tool_type']>('math');
  const [toolUrl, setToolUrl] = useState('');

  const agentQuery = useQuery({
    queryKey: ['agent', activeWorkspaceId, agentId],
    queryFn: () => api.getAgent(activeWorkspaceId!, agentId!),
    enabled: Boolean(activeWorkspaceId && agentId),
  });

  const kbQuery = useQuery({
    queryKey: ['knowledge-sources', activeWorkspaceId],
    queryFn: () => api.listKnowledgeSources(activeWorkspaceId!),
    enabled: Boolean(activeWorkspaceId),
  });

  const toolsQuery = useQuery({
    queryKey: ['agent-tools', activeWorkspaceId],
    queryFn: () => api.listTools(activeWorkspaceId!),
    enabled: Boolean(activeWorkspaceId),
  });

  const topicsQuery = useQuery({
    queryKey: ['agent-topics', activeWorkspaceId, agentId],
    queryFn: () => api.listTopics(activeWorkspaceId!, agentId!),
    enabled: Boolean(activeWorkspaceId && agentId),
  });

  const historyQuery = useQuery({
    queryKey: ['agent-history', activeWorkspaceId, agentId],
    queryFn: () => api.listInstructionHistory(activeWorkspaceId!, agentId!),
    enabled: Boolean(activeWorkspaceId && agentId && tab === 'instructions'),
  });

  const credsQuery = useQuery({
    queryKey: ['credentials', activeWorkspaceId],
    queryFn: () => api.listCredentials(activeWorkspaceId!),
    enabled: Boolean(activeWorkspaceId),
  });

  useEffect(() => {
    const a = agentQuery.data;
    if (!a) return;
    setName(a.name);
    setDescription(a.description);
    setInstructions(a.system_instructions);
    setTemperature(a.temperature);
    setMode(a.orchestration_mode);
    setProvider(a.model_provider);
    setModelName(a.model_name);
    setCredentialId(a.credential_id);
    setMaxSteps(a.max_steps);
    setRequireHitl(a.require_human_approval);
    setLinkedKbs(a.linked_knowledge_ids ?? []);
    setLinkedTools(a.linked_tool_ids ?? []);
  }, [agentQuery.data]);

  const saveMutation = useMutation({
    mutationFn: (publishVersion: boolean) =>
      api.updateAgent(activeWorkspaceId!, agentId!, {
        name,
        description,
        system_instructions: instructions,
        temperature,
        orchestration_mode: mode,
        model_provider: provider,
        model_name: modelName,
        credential_id: credentialId,
        max_steps: maxSteps,
        require_human_approval: requireHitl,
        linked_knowledge_ids: linkedKbs,
        linked_tool_ids: linkedTools,
        publish_version: publishVersion,
        version_note: publishVersion ? 'Published from Agent Designer' : '',
      }),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['agent', activeWorkspaceId, agentId] });
      queryClient.invalidateQueries({ queryKey: ['agent-history', activeWorkspaceId, agentId] });
      setSavedNotice(`Saved v${updated.current_version}`);
      window.setTimeout(() => setSavedNotice(null), 2500);
    },
  });

  const createTopicMutation = useMutation({
    mutationFn: () =>
      api.createTopic(activeWorkspaceId!, agentId!, {
        name: topicName.trim(),
        trigger_phrases: topicPhrases
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        workflow_definition: { response: topicResponse.trim() },
      }),
    onSuccess: () => {
      setTopicName('');
      setTopicPhrases('');
      setTopicResponse('');
      queryClient.invalidateQueries({ queryKey: ['agent-topics', activeWorkspaceId, agentId] });
    },
  });

  const deleteTopicMutation = useMutation({
    mutationFn: (topicId: string) => api.deleteTopic(activeWorkspaceId!, agentId!, topicId),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ['agent-topics', activeWorkspaceId, agentId] }),
  });

  const createToolMutation = useMutation({
    mutationFn: () =>
      api.createTool(activeWorkspaceId!, {
        name: toolName.trim(),
        tool_type: toolType,
        config: toolType === 'rest_api' ? { method: 'GET', url: toolUrl.trim() } : {},
      }),
    onSuccess: (tool) => {
      setToolName('');
      setToolUrl('');
      setLinkedTools((prev) => Array.from(new Set([...prev, tool.id])));
      queryClient.invalidateQueries({ queryKey: ['agent-tools', activeWorkspaceId] });
    },
  });

  const agent = agentQuery.data;

  function toggleKb(id: string) {
    setLinkedKbs((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function toggleTool(id: string) {
    setLinkedTools((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  return (
    <AppShell
      title={agent?.name ?? 'Agent Designer'}
      statusLabel={savedNotice ?? (agent ? `v${agent.current_version} · ${agent.status}` : undefined)}
      statusTone={savedNotice ? 'success' : 'neutral'}
      headerAction={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate(`/playground?agentId=${agentId}`)}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded border border-outline-variant bg-surface-lowest text-sm font-medium text-on-surface hover:bg-surface-low"
          >
            <MessageSquare className="w-4 h-4" />
            Playground
          </button>
          <button
            type="button"
            onClick={() => saveMutation.mutate(false)}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded bg-primary text-on-primary text-sm font-medium hover:bg-primary-container"
          >
            <Save className="w-4 h-4" />
            Save
          </button>
          <button
            type="button"
            onClick={() => saveMutation.mutate(true)}
            className="h-9 px-3 rounded border border-outline-variant bg-surface-lowest text-xs font-medium text-on-surface hover:bg-surface-low"
          >
            Publish Version
          </button>
        </div>
      }
    >
      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 bg-surface-container rounded p-1 w-fit">
        {(['overview', 'instructions', 'knowledge', 'tools', 'topics', 'orchestration'] as Tab[]).map(
          (t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-3.5 py-1.5 rounded-sm text-xs font-medium capitalize ${
                tab === t
                  ? 'bg-surface-lowest text-on-surface shadow-sm'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {t}
            </button>
          ),
        )}
      </div>

      {tab === 'overview' && (
        <section className="bg-surface-lowest border border-surface-container rounded-md p-6 max-w-2xl space-y-4">
          <h2 className="font-headline text-[16px] font-semibold">Agent Overview</h2>
          <div className="space-y-1">
            <label className="text-xs font-medium text-on-surface-variant">Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-10 px-3 rounded border border-outline-variant bg-surface text-sm focus:outline-none focus:border-primary"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-on-surface-variant">Description</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full p-3 rounded border border-outline-variant bg-surface text-sm focus:outline-none focus:border-primary"
            />
          </div>
          <div className="font-mono text-xs text-outline bg-surface-low rounded p-3">
            Agent ID (for workflow <code>ai.agent_run</code> node):{' '}
            <strong className="text-on-surface">{agentId}</strong>
          </div>
        </section>
      )}

      {tab === 'instructions' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-8 bg-surface-lowest border border-surface-container rounded-md p-6 space-y-4">
            <h2 className="font-headline text-[16px] font-semibold">System Instructions</h2>
            <textarea
              rows={10}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              className="w-full p-3 rounded border border-outline-variant bg-surface font-mono text-xs leading-relaxed focus:outline-none focus:border-primary"
            />
            <div className="space-y-1">
              <div className="flex justify-between text-xs font-medium text-on-surface-variant">
                <span>Temperature</span>
                <span className="font-mono tabular-nums">{temperature.toFixed(1)}</span>
              </div>
              <input
                type="range"
                min={0}
                max={1.5}
                step={0.1}
                value={temperature}
                onChange={(e) => setTemperature(Number(e.target.value))}
                className="w-full accent-primary"
              />
            </div>
          </section>
          <section className="lg:col-span-4 bg-surface-lowest border border-surface-container rounded-md p-5 space-y-3">
            <h3 className="font-headline text-[14px] font-semibold">Instruction History</h3>
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {(historyQuery.data ?? []).map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => setInstructions(h.instructions)}
                  className="w-full text-left p-2.5 rounded border border-surface-container hover:bg-surface-low space-y-1"
                >
                  <p className="text-xs font-mono text-on-surface line-clamp-2">{h.instructions}</p>
                  <p className="text-[11px] font-mono text-outline">
                    temp {h.temperature.toFixed(1)} · {new Date(h.created_at).toLocaleString()}
                  </p>
                </button>
              ))}
            </div>
          </section>
        </div>
      )}

      {tab === 'knowledge' && (
        <section className="bg-surface-lowest border border-surface-container rounded-md p-6 max-w-2xl space-y-4">
          <h2 className="font-headline text-[16px] font-semibold">Attached Knowledge Bases (RAG)</h2>
          <p className="text-xs text-on-surface-variant">
            Select knowledge sources this agent can semantically retrieve from before answering.
          </p>
          <div className="space-y-2">
            {(kbQuery.data ?? []).length === 0 ? (
              <p className="text-sm text-outline">
                No knowledge sources yet. Create one in Knowledge Base (RAG).
              </p>
            ) : (
              (kbQuery.data ?? []).map((src) => (
                <label
                  key={src.id}
                  className="flex items-center justify-between gap-3 p-3 rounded border border-surface-container hover:bg-surface-low cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={linkedKbs.includes(src.id)}
                      onChange={() => toggleKb(src.id)}
                      className="rounded border-outline-variant text-primary focus:ring-primary"
                    />
                    <div>
                      <div className="text-sm font-medium text-on-surface">{src.name}</div>
                      <div className="text-xs font-mono text-outline">
                        {src.document_count} docs · {src.chunk_count} chunks
                      </div>
                    </div>
                  </div>
                </label>
              ))
            )}
          </div>
        </section>
      )}

      {tab === 'tools' && (
        <section className="bg-surface-lowest border border-surface-container rounded-md p-6 max-w-3xl space-y-4">
          <h2 className="font-headline text-[16px] font-semibold">Tools</h2>
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              if (!toolName.trim()) return;
              createToolMutation.mutate();
            }}
            className="grid grid-cols-1 md:grid-cols-12 gap-2"
          >
            <input
              type="text"
              required
              value={toolName}
              onChange={(e) => setToolName(e.target.value)}
              placeholder="Tool name (e.g. Calculator)"
              className="md:col-span-4 h-9 px-3 rounded border border-outline-variant bg-surface text-xs"
            />
            <select
              value={toolType}
              onChange={(e) => setToolType(e.target.value as AgentToolRecord['tool_type'])}
              className="md:col-span-3 h-9 px-2.5 rounded border border-outline-variant bg-surface text-xs"
            >
              <option value="math">Math (AST Safe)</option>
              <option value="datetime">Date / Time</option>
              <option value="rest_api">REST API (SSRF-safe)</option>
              <option value="custom">Custom</option>
            </select>
            <input
              type="text"
              disabled={toolType !== 'rest_api'}
              value={toolUrl}
              onChange={(e) => setToolUrl(e.target.value)}
              placeholder="https://api.example.com/{id}"
              className="md:col-span-3 h-9 px-3 rounded border border-outline-variant bg-surface font-mono text-xs disabled:opacity-40"
            />
            <button
              type="submit"
              className="md:col-span-2 inline-flex items-center justify-center gap-1 h-9 rounded bg-primary text-on-primary text-xs font-medium"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Tool
            </button>
          </form>

          <div className="space-y-2">
            {(toolsQuery.data ?? []).map((tool) => (
              <label
                key={tool.id}
                className="flex items-center justify-between p-3 rounded border border-surface-container hover:bg-surface-low cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={linkedTools.includes(tool.id)}
                    onChange={() => toggleTool(tool.id)}
                    className="rounded border-outline-variant text-primary"
                  />
                  <div>
                    <div className="text-sm font-medium">{tool.name}</div>
                    <div className="font-mono text-[11px] text-outline">{tool.tool_type}</div>
                  </div>
                </div>
              </label>
            ))}
          </div>
        </section>
      )}

      {tab === 'topics' && (
        <section className="bg-surface-lowest border border-surface-container rounded-md p-6 max-w-3xl space-y-4">
          <h2 className="font-headline text-[16px] font-semibold">Classic Mode Topics</h2>
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              if (!topicName.trim()) return;
              createTopicMutation.mutate();
            }}
            className="space-y-2 bg-surface-low p-4 rounded border border-surface-container"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={topicName}
                onChange={(e) => setTopicName(e.target.value)}
                placeholder="Topic name (e.g. Refund Policy)"
                className="h-9 px-3 rounded border border-outline-variant bg-surface-lowest text-xs"
              />
              <input
                type="text"
                value={topicPhrases}
                onChange={(e) => setTopicPhrases(e.target.value)}
                placeholder="Trigger phrases (comma-separated)"
                className="h-9 px-3 rounded border border-outline-variant bg-surface-lowest text-xs"
              />
            </div>
            <textarea
              rows={2}
              value={topicResponse}
              onChange={(e) => setTopicResponse(e.target.value)}
              placeholder="Deterministic response when matched…"
              className="w-full p-2.5 rounded border border-outline-variant bg-surface-lowest text-xs"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 h-8 px-3 rounded bg-primary text-on-primary text-xs font-medium"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Topic
            </button>
          </form>

          <div className="space-y-2">
            {(topicsQuery.data ?? []).map((topic) => (
              <div
                key={topic.id}
                className="p-3.5 rounded border border-surface-container flex items-start justify-between gap-3"
              >
                <div>
                  <div className="text-sm font-medium">{topic.name}</div>
                  <div className="font-mono text-[11px] text-primary mt-0.5">
                    {(topic.trigger_phrases ?? []).join(', ')}
                  </div>
                  <p className="text-xs text-on-surface-variant mt-1">
                    {String(topic.workflow_definition?.response ?? '')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => deleteTopicMutation.mutate(topic.id)}
                  className="w-8 h-8 rounded flex items-center justify-center text-on-surface-variant hover:bg-error-container hover:text-error"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {tab === 'orchestration' && (
        <section className="bg-surface-lowest border border-surface-container rounded-md p-6 max-w-2xl space-y-4">
          <h2 className="font-headline text-[16px] font-semibold">Orchestration &amp; Guardrails</h2>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-medium text-on-surface-variant">Mode</label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as AgentOrchestrationMode)}
                className="w-full h-10 px-3 rounded border border-outline-variant bg-surface text-sm"
              >
                <option value="generative">Generative (ReAct)</option>
                <option value="classic">Classic (Topics)</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-on-surface-variant">Max Tool Steps</label>
              <input
                type="number"
                min={1}
                max={20}
                value={maxSteps}
                onChange={(e) => setMaxSteps(Number(e.target.value) || 1)}
                className="w-full h-10 px-3 rounded border border-outline-variant bg-surface font-mono text-sm tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-medium text-on-surface-variant">Model Provider</label>
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value as AgentModelProvider)}
                className="w-full h-10 px-3 rounded border border-outline-variant bg-surface text-sm"
              >
                <option value="demo">Demo (Offline)</option>
                <option value="openai">OpenAI</option>
                <option value="gemini">Google Gemini</option>
                <option value="claude">Anthropic Claude</option>
                <option value="ollama">Ollama</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-on-surface-variant">Model Name</label>
              <input
                type="text"
                value={modelName}
                onChange={(e) => setModelName(e.target.value)}
                className="w-full h-10 px-3 rounded border border-outline-variant bg-surface font-mono text-xs"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-on-surface-variant">
              Encrypted Credential (optional for demo / ollama)
            </label>
            <select
              value={credentialId ?? ''}
              onChange={(e) => setCredentialId(e.target.value || null)}
              className="w-full h-10 px-3 rounded border border-outline-variant bg-surface text-sm"
            >
              <option value="">— None —</option>
              {(credsQuery.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.type})
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-center justify-between p-3.5 rounded bg-surface-low border border-surface-container cursor-pointer">
            <div>
              <div className="text-sm font-medium text-on-surface">
                Require Human Approval (HITL)
              </div>
              <div className="text-xs text-on-surface-variant">
                Pause in Playground for Approve / Reject before finalizing responses.
              </div>
            </div>
            <input
              type="checkbox"
              checked={requireHitl}
              onChange={(e) => setRequireHitl(e.target.checked)}
              className="rounded border-outline-variant text-primary"
            />
          </label>
        </section>
      )}
    </AppShell>
  );
}
