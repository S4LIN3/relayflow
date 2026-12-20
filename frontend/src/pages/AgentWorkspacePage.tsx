import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Copy,
  MessageSquare,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { api } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import {
  Button,
  EmptyState,
  Modal,
  formatDate,
  pluralize,
  useToast,
} from '../components/ui';
import { useAuthStore } from '../store/authStore';
import type { AgentModelProvider, AgentOrchestrationMode, AgentToolRecord } from '../types';

type Tab = 'overview' | 'instructions' | 'knowledge' | 'tools' | 'topics' | 'orchestration';

const TAB_LABELS: { id: Tab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'instructions', label: 'Instructions' },
  { id: 'knowledge', label: 'Knowledge' },
  { id: 'tools', label: 'Tools' },
  { id: 'topics', label: 'Topics' },
  { id: 'orchestration', label: 'Orchestration' },
];

export function AgentWorkspacePage() {
  const { agentId } = useParams<{ agentId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId);

  const [tab, setTab] = useState<Tab>('overview');
  const [dirty, setDirty] = useState(false);
  const [discardOpen, setDiscardOpen] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);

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
    setDirty(false);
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
        version_note: publishVersion ? 'Published from Agent Studio' : '',
      }),
    onSuccess: (updated, publishVersion) => {
      setDirty(false);
      showToast(
        publishVersion
          ? `Published version v${updated.current_version}.`
          : `Saved draft v${updated.current_version}.`,
      );
      queryClient.invalidateQueries({ queryKey: ['agent', activeWorkspaceId, agentId] });
      queryClient.invalidateQueries({ queryKey: ['agent-history', activeWorkspaceId, agentId] });
    },
    onError: () => showToast('Could not save agent changes.', 'error'),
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
      showToast('Topic added.');
      queryClient.invalidateQueries({ queryKey: ['agent-topics', activeWorkspaceId, agentId] });
    },
  });

  const deleteTopicMutation = useMutation({
    mutationFn: (topicId: string) => api.deleteTopic(activeWorkspaceId!, agentId!, topicId),
    onSuccess: () => {
      showToast('Topic removed.');
      queryClient.invalidateQueries({ queryKey: ['agent-topics', activeWorkspaceId, agentId] });
    },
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
      setDirty(true);
      showToast('Tool created and attached.');
      queryClient.invalidateQueries({ queryKey: ['agent-tools', activeWorkspaceId] });
    },
  });

  const agent = agentQuery.data;

  function guardedNavigate(path: string) {
    if (dirty) {
      setDiscardOpen(path);
      return;
    }
    navigate(path);
  }

  function markDirty<T>(setter: (val: T) => void, val: T) {
    setter(val);
    setDirty(true);
  }

  function toggleKb(id: string) {
    setLinkedKbs((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    setDirty(true);
  }

  function toggleTool(id: string) {
    setLinkedTools((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    setDirty(true);
  }

  async function copyAgentId() {
    if (!agentId) return;
    try {
      await navigator.clipboard.writeText(agentId);
      setCopiedId(true);
      showToast('Agent ID copied.');
      window.setTimeout(() => setCopiedId(false), 2000);
    } catch {
      // ignore
    }
  }

  const statusLabel = agent
    ? `v${agent.current_version} · ${agent.status === 'active' ? 'Active' : 'Draft'}`
    : undefined;

  return (
    <AppShell
      title={agent?.name ?? 'Agent workspace'}
      statusLabel={statusLabel}
      statusTone={agent?.status === 'active' ? 'success' : 'neutral'}
      headerLeft={
        <button
          type="button"
          onClick={() => guardedNavigate('/agents')}
          aria-label="Back to agents"
          title="Back to agents"
          className="w-8 h-8 rounded-md flex items-center justify-center text-text-secondary hover:bg-subtle hover:text-text-primary transition-colors duration-fast shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
      }
      headerAction={
        <>
          <Button
            variant="secondary"
            icon={<MessageSquare className="w-4 h-4" />}
            onClick={() => guardedNavigate(`/playground?agentId=${agentId}`)}
          >
            Playground
          </Button>
          <Button
            variant="secondary"
            loading={saveMutation.isPending && !saveMutation.variables}
            icon={<Save className="w-4 h-4" />}
            onClick={() => saveMutation.mutate(false)}
          >
            {dirty ? 'Save*' : 'Save'}
          </Button>
          <Button
            variant="primary"
            loading={saveMutation.isPending && saveMutation.variables === true}
            onClick={() => saveMutation.mutate(true)}
          >
            Publish version
          </Button>
        </>
      }
    >
      {/* Underline Tabs */}
      <div className="border-b border-border flex items-center gap-6 overflow-x-auto">
        {TAB_LABELS.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={[
                'pb-3 text-[14px] font-medium whitespace-nowrap border-b-2 -mb-px transition-colors duration-fast flex items-center gap-1.5',
                active
                  ? 'border-brand-700 text-text-primary'
                  : 'border-transparent text-text-secondary hover:text-text-primary',
              ].join(' ')}
            >
              {item.label}
              {dirty && active && (
                <span className="w-1.5 h-1.5 rounded-full bg-warning-solid" aria-label="Unsaved changes" />
              )}
            </button>
          );
        })}
      </div>

      {/* Centered 720px workspace column */}
      <div className="w-full space-y-6">
        {tab === 'overview' && (
          <section className="bg-surface border border-border rounded-lg p-6 space-y-5 shadow-xs">
            <div>
              <h2 className="text-[18px] leading-[26px] font-semibold text-text-primary">
                Overview
              </h2>
              <p className="text-[13px] text-text-muted mt-0.5">
                Configure basic metadata and reference this agent in workflows.
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="agent-name" className="block text-[14px] font-medium text-text-primary">
                Name
              </label>
              <input
                id="agent-name"
                type="text"
                value={name}
                onChange={(e) => markDirty(setName, e.target.value)}
                className="w-full h-[38px] px-3 rounded-md border border-border-strong bg-surface text-[14px] text-text-primary focus:border-brand-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="agent-desc" className="block text-[14px] font-medium text-text-primary">
                Description
              </label>
              <textarea
                id="agent-desc"
                rows={3}
                value={description}
                onChange={(e) => markDirty(setDescription, e.target.value)}
                className="w-full p-3 rounded-md border border-border-strong bg-surface text-[14px] text-text-primary focus:border-brand-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-[14px] font-medium text-text-primary">Agent ID</label>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  aria-readonly="true"
                  value={agentId ?? ''}
                  className="flex-1 h-[38px] px-3 rounded-md border border-border bg-subtle font-mono text-[13px] text-text-secondary"
                />
                <Button
                  variant="secondary"
                  icon={
                    copiedId ? (
                      <Check className="w-4 h-4 text-success-text" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )
                  }
                  onClick={() => void copyAgentId()}
                >
                  {copiedId ? 'Copied' : 'Copy'}
                </Button>
              </div>
              <p className="text-[13px] text-text-muted">
                Use this ID in the <code className="font-mono text-[12px]">ai.agent_run</code>{' '}
                workflow node.
              </p>
            </div>

            <div className="pt-4 border-t border-border grid grid-cols-2 sm:grid-cols-4 gap-4 text-[13px]">
              <div>
                <div className="text-text-muted">Type</div>
                <div className="font-medium text-text-primary capitalize mt-0.5">{mode}</div>
              </div>
              <div>
                <div className="text-text-muted">Version</div>
                <div className="font-medium text-text-primary tabular-nums mt-0.5">
                  v{agent?.current_version ?? 1}
                </div>
              </div>
              <div>
                <div className="text-text-muted">Knowledge</div>
                <div className="font-medium text-text-primary tabular-nums mt-0.5">
                  {pluralize(linkedKbs.length, 'source')}
                </div>
              </div>
              <div>
                <div className="text-text-muted">Tools</div>
                <div className="font-medium text-text-primary tabular-nums mt-0.5">
                  {pluralize(linkedTools.length, 'tool')}
                </div>
              </div>
            </div>
          </section>
        )}

        {tab === 'instructions' && (
          <div className="space-y-6">
            <section className="bg-surface border border-border rounded-lg p-6 space-y-5 shadow-xs">
              <div>
                <h2 className="text-[18px] leading-[26px] font-semibold text-text-primary">
                  System instructions
                </h2>
                <p className="text-[13px] text-text-muted mt-0.5">
                  Define how the agent should reason, respond, and use attached tools.
                </p>
              </div>

              <textarea
                rows={10}
                value={instructions}
                onChange={(e) => markDirty(setInstructions, e.target.value)}
                aria-label="System instructions"
                className="w-full p-3 rounded-md border border-border-strong bg-surface font-mono text-[13px] leading-5 text-text-primary focus:border-brand-500"
              />

              <div className="space-y-2">
                <div className="flex justify-between text-[14px]">
                  <label htmlFor="agent-temp" className="font-medium text-text-primary">
                    Temperature
                  </label>
                  <span className="font-mono text-[13px] text-text-secondary tabular-nums">
                    {temperature.toFixed(1)}
                  </span>
                </div>
                <input
                  id="agent-temp"
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.1}
                  value={temperature}
                  onChange={(e) => markDirty(setTemperature, Number(e.target.value))}
                  className="w-full accent-brand-700"
                />
              </div>
            </section>

            {(historyQuery.data ?? []).length > 0 && (
              <section className="bg-surface border border-border rounded-lg p-6 space-y-3 shadow-xs">
                <h3 className="text-[15px] font-semibold text-text-primary">Instruction history</h3>
                <div className="divide-y divide-border border border-border rounded-md overflow-hidden">
                  {(historyQuery.data ?? []).map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => markDirty(setInstructions, h.instructions)}
                      className="w-full text-left p-3 hover:bg-hover transition-colors duration-fast space-y-1"
                    >
                      <p className="text-[13px] font-mono text-text-primary line-clamp-2">
                        {h.instructions}
                      </p>
                      <p className="text-[12px] text-text-muted tabular-nums">
                        Temperature {h.temperature.toFixed(1)} · {formatDate(h.created_at)}
                      </p>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {tab === 'knowledge' && (
          <section className="bg-surface border border-border rounded-lg p-6 space-y-4 shadow-xs">
            <div>
              <h2 className="text-[18px] leading-[26px] font-semibold text-text-primary">
                Attached knowledge sources
              </h2>
              <p className="text-[13px] text-text-muted mt-0.5">
                Select knowledge bases this agent can retrieve from before answering.
              </p>
            </div>
            {(kbQuery.data ?? []).length === 0 ? (
              <EmptyState
                compact
                icon={<Plus className="w-5 h-5" />}
                title="No knowledge sources yet"
                description="Create a source in Knowledge Base to attach documents."
                action={
                  <Button variant="secondary" onClick={() => guardedNavigate('/knowledge')}>
                    Open knowledge base
                  </Button>
                }
              />
            ) : (
              <div className="space-y-2">
                {(kbQuery.data ?? []).map((src) => {
                  const checked = linkedKbs.includes(src.id);
                  return (
                    <label
                      key={src.id}
                      className={[
                        'flex items-center gap-3 p-3.5 rounded-md border cursor-pointer transition-colors duration-fast',
                        checked ? 'border-brand-500 bg-brand-50' : 'border-border hover:bg-hover',
                      ].join(' ')}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleKb(src.id)}
                        className="rounded-sm border-border-strong accent-brand-700"
                      />
                      <div>
                        <div className="text-[14px] font-medium text-text-primary">{src.name}</div>
                        <div className="text-[13px] text-text-muted tabular-nums">
                          {pluralize(src.document_count, 'doc')} ·{' '}
                          {pluralize(src.chunk_count, 'chunk')}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {tab === 'tools' && (
          <section className="bg-surface border border-border rounded-lg p-6 space-y-5 shadow-xs">
            <div>
              <h2 className="text-[18px] leading-[26px] font-semibold text-text-primary">Tools</h2>
              <p className="text-[13px] text-text-muted mt-0.5">
                Attach built-in or external REST tools this agent can invoke.
              </p>
            </div>

            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                if (!toolName.trim()) return;
                createToolMutation.mutate();
              }}
              className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end p-4 rounded-md bg-subtle border border-border"
            >
              <div className="sm:col-span-4 space-y-1">
                <label htmlFor="tool-name" className="block text-[13px] font-medium text-text-primary">
                  Tool name
                </label>
                <input
                  id="tool-name"
                  type="text"
                  required
                  value={toolName}
                  onChange={(e) => setToolName(e.target.value)}
                  placeholder="Calculator"
                  className="w-full h-[38px] px-3 rounded-md border border-border-strong bg-surface text-[14px]"
                />
              </div>
              <div className="sm:col-span-4 space-y-1">
                <label htmlFor="tool-type" className="block text-[13px] font-medium text-text-primary">
                  Type
                </label>
                <select
                  id="tool-type"
                  value={toolType}
                  onChange={(e) => setToolType(e.target.value as AgentToolRecord['tool_type'])}
                  className="w-full h-[38px] px-3 rounded-md border border-border-strong bg-surface text-[14px]"
                >
                  <option value="math">Math (AST safe)</option>
                  <option value="datetime">Date / time</option>
                  <option value="rest_api">REST API (SSRF-safe)</option>
                  <option value="custom">Custom</option>
                </select>
              </div>
              <div className="sm:col-span-4">
                <Button
                  type="submit"
                  variant="secondary"
                  loading={createToolMutation.isPending}
                  icon={<Plus className="w-4 h-4" />}
                  className="w-full"
                >
                  Add tool
                </Button>
              </div>
              {toolType === 'rest_api' && (
                <div className="sm:col-span-12 space-y-1">
                  <label htmlFor="tool-url" className="block text-[13px] font-medium text-text-primary">
                    Endpoint URL
                  </label>
                  <input
                    id="tool-url"
                    type="text"
                    value={toolUrl}
                    onChange={(e) => setToolUrl(e.target.value)}
                    placeholder="https://api.example.com/{id}"
                    className="w-full h-[38px] px-3 rounded-md border border-border-strong bg-surface font-mono text-[13px]"
                  />
                </div>
              )}
            </form>

            {(toolsQuery.data ?? []).length === 0 ? (
              <EmptyState
                compact
                icon={<Plus className="w-5 h-5" />}
                title="No tools created yet"
                description="Add a tool above to make it available to this agent."
              />
            ) : (
              <div className="space-y-2">
                {(toolsQuery.data ?? []).map((tool) => {
                  const checked = linkedTools.includes(tool.id);
                  return (
                    <label
                      key={tool.id}
                      className={[
                        'flex items-center gap-3 p-3.5 rounded-md border cursor-pointer transition-colors duration-fast',
                        checked ? 'border-brand-500 bg-brand-50' : 'border-border hover:bg-hover',
                      ].join(' ')}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleTool(tool.id)}
                        className="rounded-sm border-border-strong accent-brand-700"
                      />
                      <div>
                        <div className="text-[14px] font-medium text-text-primary">{tool.name}</div>
                        <div className="font-mono text-[12px] text-text-muted">{tool.tool_type}</div>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {tab === 'topics' && (
          <section className="bg-surface border border-border rounded-lg p-6 space-y-5 shadow-xs">
            <div>
              <h2 className="text-[18px] leading-[26px] font-semibold text-text-primary">
                Classic mode topics
              </h2>
              <p className="text-[13px] text-text-muted mt-0.5">
                Define deterministic phrase triggers and responses for Classic mode agents.
              </p>
            </div>

            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                if (!topicName.trim()) return;
                createTopicMutation.mutate();
              }}
              className="space-y-3 bg-subtle p-4 rounded-md border border-border"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="topic-name" className="block text-[13px] font-medium text-text-primary">
                    Topic name
                  </label>
                  <input
                    id="topic-name"
                    type="text"
                    required
                    value={topicName}
                    onChange={(e) => setTopicName(e.target.value)}
                    placeholder="Refund policy"
                    className="w-full h-[38px] px-3 rounded-md border border-border-strong bg-surface text-[14px]"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="topic-phrases" className="block text-[13px] font-medium text-text-primary">
                    Trigger phrases
                  </label>
                  <input
                    id="topic-phrases"
                    type="text"
                    value={topicPhrases}
                    onChange={(e) => setTopicPhrases(e.target.value)}
                    placeholder="refund, return order"
                    className="w-full h-[38px] px-3 rounded-md border border-border-strong bg-surface text-[14px]"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label htmlFor="topic-response" className="block text-[13px] font-medium text-text-primary">
                  Response
                </label>
                <textarea
                  id="topic-response"
                  rows={2}
                  value={topicResponse}
                  onChange={(e) => setTopicResponse(e.target.value)}
                  placeholder="Deterministic response when matched…"
                  className="w-full p-2.5 rounded-md border border-border-strong bg-surface text-[14px]"
                />
              </div>
              <Button
                type="submit"
                variant="secondary"
                size="sm"
                loading={createTopicMutation.isPending}
                icon={<Plus className="w-3.5 h-3.5" />}
              >
                Add topic
              </Button>
            </form>

            {(topicsQuery.data ?? []).length === 0 ? (
              <EmptyState
                compact
                icon={<Plus className="w-5 h-5" />}
                title="No topics configured"
                description="Add a topic above to define deterministic replies."
              />
            ) : (
              <div className="divide-y divide-border border border-border rounded-lg overflow-hidden">
                {(topicsQuery.data ?? []).map((topic) => (
                  <div
                    key={topic.id}
                    className="p-4 flex items-start justify-between gap-3 bg-surface"
                  >
                    <div className="min-w-0">
                      <div className="text-[14px] font-medium text-text-primary">{topic.name}</div>
                      <div className="text-[12px] text-brand-700 mt-0.5">
                        {(topic.trigger_phrases ?? []).join(', ')}
                      </div>
                      <p className="text-[13px] text-text-secondary mt-1">
                        {String(topic.workflow_definition?.response ?? '')}
                      </p>
                    </div>
                    <button
                      type="button"
                      title="Delete topic"
                      aria-label={`Delete ${topic.name}`}
                      onClick={() => deleteTopicMutation.mutate(topic.id)}
                      className="w-8 h-8 rounded-md flex items-center justify-center text-text-muted hover:bg-danger-bg hover:text-danger-text transition-colors duration-fast shrink-0"
                    >
                      <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {tab === 'orchestration' && (
          <section className="bg-surface border border-border rounded-lg p-6 space-y-5 shadow-xs">
            <div>
              <h2 className="text-[18px] leading-[26px] font-semibold text-text-primary">
                Orchestration &amp; guardrails
              </h2>
              <p className="text-[13px] text-text-muted mt-0.5">
                Control model provider, step limits, and human-in-the-loop approval.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="agent-mode" className="block text-[14px] font-medium text-text-primary">
                  Mode
                </label>
                <select
                  id="agent-mode"
                  value={mode}
                  onChange={(e) => markDirty(setMode, e.target.value as AgentOrchestrationMode)}
                  className="w-full h-[38px] px-3 rounded-md border border-border-strong bg-surface text-[14px]"
                >
                  <option value="generative">Generative (ReAct)</option>
                  <option value="classic">Classic (Topics)</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="agent-max-steps" className="block text-[14px] font-medium text-text-primary">
                  Max tool steps
                </label>
                <input
                  id="agent-max-steps"
                  type="number"
                  min={1}
                  max={20}
                  value={maxSteps}
                  onChange={(e) => markDirty(setMaxSteps, Number(e.target.value) || 1)}
                  className="w-full h-[38px] px-3 rounded-md border border-border-strong bg-surface font-mono text-[13px] tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="agent-provider" className="block text-[14px] font-medium text-text-primary">
                  Model provider
                </label>
                <select
                  id="agent-provider"
                  value={provider}
                  onChange={(e) => markDirty(setProvider, e.target.value as AgentModelProvider)}
                  className="w-full h-[38px] px-3 rounded-md border border-border-strong bg-surface text-[14px]"
                >
                  <option value="demo">Demo (offline)</option>
                  <option value="openai">OpenAI</option>
                  <option value="gemini">Google Gemini</option>
                  <option value="claude">Anthropic Claude</option>
                  <option value="ollama">Ollama</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="agent-model" className="block text-[14px] font-medium text-text-primary">
                  Model name
                </label>
                <input
                  id="agent-model"
                  type="text"
                  value={modelName}
                  onChange={(e) => markDirty(setModelName, e.target.value)}
                  className="w-full h-[38px] px-3 rounded-md border border-border-strong bg-surface font-mono text-[13px]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="agent-cred" className="block text-[14px] font-medium text-text-primary">
                Encrypted credential
              </label>
              <select
                id="agent-cred"
                value={credentialId ?? ''}
                onChange={(e) => markDirty(setCredentialId, e.target.value || null)}
                className="w-full h-[38px] px-3 rounded-md border border-border-strong bg-surface text-[14px]"
              >
                <option value="">None (demo / Ollama)</option>
                {(credsQuery.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.type})
                  </option>
                ))}
              </select>
            </div>

            <label className="flex items-start justify-between gap-4 p-4 rounded-md bg-subtle border border-border cursor-pointer">
              <div>
                <div className="text-[14px] font-medium text-text-primary">
                  Require human approval
                </div>
                <div className="text-[13px] text-text-muted mt-0.5">
                  Pause in Playground for approve or reject before finalizing responses.
                </div>
              </div>
              <input
                type="checkbox"
                checked={requireHitl}
                onChange={(e) => markDirty(setRequireHitl, e.target.checked)}
                className="mt-1 rounded-sm border-border-strong accent-brand-700"
              />
            </label>
          </section>
        )}
      </div>

      {/* Unsaved changes guard modal */}
      <Modal
        open={Boolean(discardOpen)}
        onClose={() => setDiscardOpen(null)}
        title="Discard unsaved changes?"
        description="You have unsaved edits in this agent workspace."
        footer={
          <>
            <Button variant="secondary" onClick={() => setDiscardOpen(null)}>
              Stay
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                const target = discardOpen;
                setDiscardOpen(null);
                setDirty(false);
                if (target) navigate(target);
              }}
            >
              Discard
            </Button>
          </>
        }
      >
        <p className="text-[14px] text-text-secondary">
          Leaving now will discard any edits you have not saved.
        </p>
      </Modal>
    </AppShell>
  );
}
