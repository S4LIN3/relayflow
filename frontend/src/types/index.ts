export type WorkspaceRole = 'owner' | 'admin' | 'editor' | 'viewer';

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
}

export interface User {
  id: string;
  email: string;
  full_name: string;
  is_active: boolean;
  created_at: string;
}

export interface AuthSessionResponse {
  tokens: TokenResponse;
  user: User;
  default_workspace_id: string | null;
}

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  owner_id: string;
  settings: Record<string, unknown>;
  created_at: string;
  role: WorkspaceRole | null;
}

export interface WorkspaceMember {
  id: string;
  user_id: string;
  email: string;
  full_name: string;
  role: WorkspaceRole;
  joined_at: string;
}

export interface AuditLog {
  id: string;
  workspace_id: string | null;
  actor_id: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export type NodeCategory =
  | 'trigger'
  | 'integration'
  | 'transform'
  | 'logic'
  | 'code'
  | 'database'
  | 'ai';

export interface NodePortDef {
  name: string;
  label: string;
}

export interface NodeConfigFieldDef {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'select' | 'json' | 'boolean' | 'number';
  options?: string[];
  placeholder?: string;
}

export interface NodeCatalogItem {
  type: string;
  version: number;
  name: string;
  description: string;
  category: NodeCategory;
  icon: string;
  colorToken: 'emerald' | 'amber' | 'rose' | 'slate';
  inputs: NodePortDef[];
  outputs: NodePortDef[];
  credentialTypes: string[];
  defaultConfig: Record<string, unknown>;
  configFields: NodeConfigFieldDef[];
}

export interface WorkflowNodeData {
  id: string;
  type: string;
  typeVersion: number;
  name: string;
  position: { x: number; y: number };
  config: Record<string, unknown>;
  credentialRef?: string | null;
  onError: 'stop' | 'continue' | 'branch';
  retry: {
    maxAttempts: number;
    backoffMs: number;
    strategy: 'fixed' | 'exponential';
  };
}

export interface WorkflowEdgeData {
  id: string;
  source: string;
  sourceHandle?: string | null;
  target: string;
  targetHandle?: string | null;
}

export interface WorkflowDefinition {
  schemaVersion: string;
  settings: {
    timezone: string;
    timeoutSeconds: number;
    errorWorkflowId?: string | null;
    saveExecutionMode: 'all' | 'errors' | 'none';
  };
  nodes: WorkflowNodeData[];
  edges: WorkflowEdgeData[];
  groups: Record<string, unknown>[];
}

export interface Folder {
  id: string;
  workspace_id: string;
  name: string;
  created_at: string;
}

export interface WorkflowSummary {
  id: string;
  workspace_id: string;
  folder_id: string | null;
  name: string;
  description: string;
  is_active: boolean;
  current_version: number;
  node_count: number;
  created_at: string;
  updated_at: string;
}

export interface WorkflowDetail extends WorkflowSummary {
  draft_definition: WorkflowDefinition;
}

export interface WorkflowVersion {
  id: string;
  workflow_id: string;
  version_number: number;
  commit_note: string;
  created_by: string | null;
  created_at: string;
  definition: WorkflowDefinition;
}

export interface WorkflowExportPayload {
  schemaVersion: string;
  name: string;
  description: string;
  definition: WorkflowDefinition;
  exportedAt: string;
}

export interface ExecutionNodeResult {
  id: string;
  execution_id: string;
  node_id: string;
  node_name: string;
  node_type: string;
  status: 'queued' | 'running' | 'waiting' | 'succeeded' | 'failed' | 'skipped';
  attempt: number;
  input_data: Record<string, unknown>[];
  output_data: Record<string, Record<string, unknown>[]>;
  error_detail: { type?: string; message: string } | null;
  started_at: string;
  finished_at: string | null;
  duration_ms: number;
}

export interface ExecutionSummary {
  id: string;
  workspace_id: string;
  workflow_id: string;
  workflow_version: number;
  trigger_type: string;
  status: 'queued' | 'running' | 'waiting' | 'succeeded' | 'failed' | 'cancelled';
  failed_node_id: string | null;
  error_message: string | null;
  started_at: string;
  finished_at: string | null;
  duration_ms: number | null;
}

export interface ExecutionDetail extends ExecutionSummary {
  trigger_payload: Record<string, unknown>;
  node_results: ExecutionNodeResult[];
}

export interface CredentialRecord {
  id: string;
  workspace_id: string;
  name: string;
  type: 'api_key' | 'bearer' | 'basic' | 'oauth2' | 'database' | 'custom';
  key_version: string;
  metadata_preview: Record<string, unknown>;
  rotated_at: string | null;
  created_at: string;
}

export interface WorkspaceVariable {
  id: string;
  workspace_id: string;
  key: string;
  value: string;
  description: string;
  created_at: string;
}

export type AgentStatus = 'draft' | 'active' | 'disabled';
export type AgentOrchestrationMode = 'classic' | 'generative';
export type AgentModelProvider = 'demo' | 'openai' | 'gemini' | 'claude' | 'ollama';

export interface AgentRecord {
  id: string;
  workspace_id: string;
  name: string;
  description: string;
  status: AgentStatus;
  orchestration_mode: AgentOrchestrationMode;
  model_provider: AgentModelProvider;
  model_name: string;
  temperature: number;
  system_instructions: string;
  credential_id: string | null;
  max_steps: number;
  require_human_approval: boolean;
  linked_knowledge_ids: string[];
  linked_tool_ids: string[];
  specialist_agent_ids: string[];
  variables_schema: Record<string, unknown>[];
  current_version: number;
  created_at: string;
  updated_at: string;
}

export interface AgentVersionRecord {
  id: string;
  version_number: number;
  note: string;
  snapshot: Record<string, unknown>;
  created_at: string;
}

export interface InstructionHistoryRecord {
  id: string;
  instructions: string;
  temperature: number;
  created_at: string;
}

export interface AgentTopicRecord {
  id: string;
  agent_id: string;
  name: string;
  description: string;
  trigger_phrases: string[];
  workflow_definition: Record<string, unknown>;
  is_active: boolean;
}

export interface AgentToolRecord {
  id: string;
  workspace_id: string;
  name: string;
  description: string;
  tool_type: 'math' | 'datetime' | 'rest_api' | 'custom';
  config: Record<string, unknown>;
  parameters_schema: Record<string, unknown>;
}

export interface KnowledgeDocumentRecord {
  id: string;
  filename: string;
  size_bytes: number;
  chunk_count: number;
  created_at: string;
}

export interface KnowledgeSourceRecord {
  id: string;
  workspace_id: string;
  name: string;
  description: string;
  document_count: number;
  chunk_count: number;
  documents: KnowledgeDocumentRecord[];
  created_at: string;
}

export interface KnowledgeChunkRecord {
  id: string;
  chunk_index: number;
  content: string;
  token_count: number;
}

export interface KnowledgeSearchHit {
  chunk_id: string;
  source_id: string;
  document_id: string;
  filename: string;
  chunk_index: number;
  content: string;
  score: number;
}

export interface TraceStep {
  type: string;
  name: string;
  status: string;
  detail: string;
  duration_ms: number;
  hits?: KnowledgeSearchHit[];
}

export interface ExecutionTraceRecord {
  id: string;
  status: string;
  steps: TraceStep[];
  duration_ms: number;
  created_at?: string;
}

export interface ChatMessageRecord {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  created_at: string;
}

export interface PlaygroundChatResponse {
  conversation_id: string;
  reply: string;
  pending_approval: { reason: string; draft_reply: string } | null;
  session_variables: Record<string, unknown>;
  trace: ExecutionTraceRecord;
}

export interface PublishedDeploymentRecord {
  id: string;
  agent_id: string;
  version_number: number;
  label: string;
  api_key?: string;
  api_key_prefix: string;
  is_active: boolean;
  allowed_origins: string[];
  created_at: string;
}
