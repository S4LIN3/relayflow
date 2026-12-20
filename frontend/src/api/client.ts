import { useAuthStore } from '../store/authStore';
import type {
  AgentModelProvider,
  AgentOrchestrationMode,
  AgentRecord,
  AgentToolRecord,
  AgentTopicRecord,
  AgentVersionRecord,
  AuditLog,
  AuthSessionResponse,
  CredentialRecord,
  ExecutionDetail,
  ExecutionSummary,
  Folder,
  InstructionHistoryRecord,
  KnowledgeChunkRecord,
  KnowledgeSearchHit,
  KnowledgeSourceRecord,
  NodeCatalogItem,
  PlaygroundChatResponse,
  PublishedDeploymentRecord,
  TokenResponse,
  User,
  WorkflowDefinition,
  WorkflowDetail,
  WorkflowExportPayload,
  WorkflowSummary,
  WorkflowVersion,
  Workspace,
  WorkspaceMember,
  WorkspaceRole,
  WorkspaceVariable,
} from '../types';

const API_BASE = import.meta.env.VITE_API_URL ?? '/api/v1';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}, auth = true): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const { accessToken } = useAuthStore.getState();
  if (auth && accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });

  if (!res.ok) {
    if (res.status === 401 && auth) {
      useAuthStore.getState().clearSession();
    }
    let detail = `Request failed (${res.status})`;
    const contentType = res.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      try {
        const body = (await res.json()) as { detail?: string };
        if (body.detail) detail = body.detail;
      } catch {
        // ignore malformed JSON
      }
    } else if (res.status >= 500) {
      detail =
        'Cannot reach the RelayFlow API (http://localhost:8000). Make sure the backend server is running.';
    }
    throw new ApiError(res.status, detail);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const api = {
  health: () => request<{ status: string; database: string }>('/health', {}, false),

  register: (payload: {
    email: string;
    password: string;
    full_name: string;
    workspace_name?: string;
  }) =>
    request<AuthSessionResponse>(
      '/auth/register',
      { method: 'POST', body: JSON.stringify(payload) },
      false,
    ),

  login: (payload: { email: string; password: string }) =>
    request<AuthSessionResponse>(
      '/auth/login',
      { method: 'POST', body: JSON.stringify(payload) },
      false,
    ),

  refresh: (refresh_token: string) =>
    request<TokenResponse>(
      '/auth/refresh',
      { method: 'POST', body: JSON.stringify({ refresh_token }) },
      false,
    ),

  getMe: () => request<User>('/auth/me'),

  updateMe: (full_name: string) =>
    request<User>('/auth/me', { method: 'PATCH', body: JSON.stringify({ full_name }) }),

  listWorkspaces: () => request<Workspace[]>('/workspaces'),

  createWorkspace: (name: string) =>
    request<Workspace>('/workspaces', { method: 'POST', body: JSON.stringify({ name }) }),

  updateWorkspace: (workspaceId: string, payload: { name?: string; settings?: Record<string, unknown> }) =>
    request<Workspace>(`/workspaces/${workspaceId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  listMembers: (workspaceId: string) =>
    request<WorkspaceMember[]>(`/workspaces/${workspaceId}/members`),

  addMember: (workspaceId: string, email: string, role: WorkspaceRole) =>
    request<WorkspaceMember>(`/workspaces/${workspaceId}/members`, {
      method: 'POST',
      body: JSON.stringify({ email, role }),
    }),

  updateMemberRole: (workspaceId: string, memberId: string, role: WorkspaceRole) =>
    request<WorkspaceMember>(`/workspaces/${workspaceId}/members/${memberId}`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),

  removeMember: (workspaceId: string, memberId: string) =>
    request<void>(`/workspaces/${workspaceId}/members/${memberId}`, {
      method: 'DELETE',
    }),

  listAuditLogs: (workspaceId: string, limit = 50) =>
    request<AuditLog[]>(`/workspaces/${workspaceId}/audit-logs?limit=${limit}`),

  getNodeCatalog: () => request<NodeCatalogItem[]>('/nodes/catalog'),

  listFolders: (workspaceId: string) => request<Folder[]>(`/workspaces/${workspaceId}/folders`),

  createFolder: (workspaceId: string, name: string) =>
    request<Folder>(`/workspaces/${workspaceId}/folders`, {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),

  deleteFolder: (workspaceId: string, folderId: string, deleteWorkflows = false) =>
    request<void>(
      `/workspaces/${workspaceId}/folders/${folderId}${deleteWorkflows ? '?delete_workflows=true' : ''}`,
      { method: 'DELETE' },
    ),

  listWorkflows: (
    workspaceId: string,
    params?: { q?: string; folder_id?: string; active?: boolean },
  ) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set('q', params.q);
    if (params?.folder_id) qs.set('folder_id', params.folder_id);
    if (params?.active !== undefined) qs.set('active', String(params.active));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<WorkflowSummary[]>(`/workspaces/${workspaceId}/workflows${suffix}`);
  },

  createWorkflow: (
    workspaceId: string,
    payload: {
      name: string;
      description?: string;
      folder_id?: string | null;
      definition?: WorkflowDefinition;
    },
  ) =>
    request<WorkflowDetail>(`/workspaces/${workspaceId}/workflows`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getWorkflow: (workspaceId: string, workflowId: string) =>
    request<WorkflowDetail>(`/workspaces/${workspaceId}/workflows/${workflowId}`),

  updateWorkflow: (
    workspaceId: string,
    workflowId: string,
    payload: {
      name?: string;
      description?: string;
      folder_id?: string | null;
      is_active?: boolean;
      definition?: WorkflowDefinition;
      save_version?: boolean;
      commit_note?: string;
    },
  ) =>
    request<WorkflowDetail>(`/workspaces/${workspaceId}/workflows/${workflowId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteWorkflow: (workspaceId: string, workflowId: string) =>
    request<void>(`/workspaces/${workspaceId}/workflows/${workflowId}`, { method: 'DELETE' }),

  duplicateWorkflow: (workspaceId: string, workflowId: string) =>
    request<WorkflowDetail>(`/workspaces/${workspaceId}/workflows/${workflowId}/duplicate`, {
      method: 'POST',
    }),

  listWorkflowVersions: (workspaceId: string, workflowId: string) =>
    request<WorkflowVersion[]>(`/workspaces/${workspaceId}/workflows/${workflowId}/versions`),

  restoreWorkflowVersion: (workspaceId: string, workflowId: string, versionNumber: number) =>
    request<WorkflowDetail>(
      `/workspaces/${workspaceId}/workflows/${workflowId}/versions/${versionNumber}/restore`,
      { method: 'POST' },
    ),

  exportWorkflow: (workspaceId: string, workflowId: string) =>
    request<WorkflowExportPayload>(`/workspaces/${workspaceId}/workflows/${workflowId}/export`),

  importWorkflow: (
    workspaceId: string,
    payload: {
      name: string;
      description?: string;
      folder_id?: string | null;
      definition?: WorkflowDefinition;
      nodes?: Record<string, unknown>[];
      connections?: Record<string, unknown>;
    },
  ) =>
    request<WorkflowDetail>(`/workspaces/${workspaceId}/workflows/import`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  executeWorkflow: (
    workspaceId: string,
    workflowId: string,
    payload?: { trigger_payload?: Record<string, unknown>; definition_override?: WorkflowDefinition },
  ) =>
    request<ExecutionDetail>(`/workspaces/${workspaceId}/workflows/${workflowId}/execute`, {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    }),

  listExecutions: (workspaceId: string, params?: { workflow_id?: string; status?: string }) => {
    const qs = new URLSearchParams();
    if (params?.workflow_id) qs.set('workflow_id', params.workflow_id);
    if (params?.status) qs.set('status', params.status);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<ExecutionSummary[]>(`/workspaces/${workspaceId}/executions${suffix}`);
  },

  getExecution: (workspaceId: string, executionId: string) =>
    request<ExecutionDetail>(`/workspaces/${workspaceId}/executions/${executionId}`),

  cancelExecution: (workspaceId: string, executionId: string) =>
    request<ExecutionDetail>(`/workspaces/${workspaceId}/executions/${executionId}/cancel`, {
      method: 'POST',
    }),

  retryExecution: (workspaceId: string, executionId: string) =>
    request<ExecutionDetail>(`/workspaces/${workspaceId}/executions/${executionId}/retry`, {
      method: 'POST',
    }),

  listCredentials: (workspaceId: string) =>
    request<CredentialRecord[]>(`/workspaces/${workspaceId}/credentials`),

  createCredential: (
    workspaceId: string,
    payload: {
      name: string;
      type: CredentialRecord['type'];
      payload: Record<string, unknown>;
    },
  ) =>
    request<CredentialRecord>(`/workspaces/${workspaceId}/credentials`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteCredential: (workspaceId: string, credentialId: string) =>
    request<void>(`/workspaces/${workspaceId}/credentials/${credentialId}`, {
      method: 'DELETE',
    }),

  listVariables: (workspaceId: string) =>
    request<WorkspaceVariable[]>(`/workspaces/${workspaceId}/variables`),

  createVariable: (
    workspaceId: string,
    payload: { key: string; value: string; description?: string },
  ) =>
    request<WorkspaceVariable>(`/workspaces/${workspaceId}/variables`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteVariable: (workspaceId: string, variableId: string) =>
    request<void>(`/workspaces/${workspaceId}/variables/${variableId}`, {
      method: 'DELETE',
    }),

  // ---------- Agent Studio ----------
  listAgents: (workspaceId: string, q?: string) =>
    request<AgentRecord[]>(
      `/workspaces/${workspaceId}/agents${q ? `?q=${encodeURIComponent(q)}` : ''}`,
    ),

  getAgent: (workspaceId: string, agentId: string) =>
    request<AgentRecord>(`/workspaces/${workspaceId}/agents/${agentId}`),

  createAgent: (
    workspaceId: string,
    payload: {
      name: string;
      description?: string;
      orchestration_mode: AgentOrchestrationMode;
      model_provider: AgentModelProvider;
      model_name?: string;
      temperature?: number;
      system_instructions?: string;
      credential_id?: string | null;
      require_human_approval?: boolean;
    },
  ) =>
    request<AgentRecord>(`/workspaces/${workspaceId}/agents`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateAgent: (workspaceId: string, agentId: string, payload: Record<string, unknown>) =>
    request<AgentRecord>(`/workspaces/${workspaceId}/agents/${agentId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteAgent: (workspaceId: string, agentId: string) =>
    request<void>(`/workspaces/${workspaceId}/agents/${agentId}`, { method: 'DELETE' }),

  duplicateAgent: (workspaceId: string, agentId: string) =>
    request<AgentRecord>(`/workspaces/${workspaceId}/agents/${agentId}/duplicate`, {
      method: 'POST',
    }),

  listAgentVersions: (workspaceId: string, agentId: string) =>
    request<AgentVersionRecord[]>(`/workspaces/${workspaceId}/agents/${agentId}/versions`),

  listInstructionHistory: (workspaceId: string, agentId: string) =>
    request<InstructionHistoryRecord[]>(
      `/workspaces/${workspaceId}/agents/${agentId}/instructions/history`,
    ),

  listTopics: (workspaceId: string, agentId: string) =>
    request<AgentTopicRecord[]>(`/workspaces/${workspaceId}/agents/${agentId}/topics`),

  createTopic: (
    workspaceId: string,
    agentId: string,
    payload: {
      name: string;
      description?: string;
      trigger_phrases: string[];
      workflow_definition?: Record<string, unknown>;
    },
  ) =>
    request<AgentTopicRecord>(`/workspaces/${workspaceId}/agents/${agentId}/topics`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteTopic: (workspaceId: string, agentId: string, topicId: string) =>
    request<void>(`/workspaces/${workspaceId}/agents/${agentId}/topics/${topicId}`, {
      method: 'DELETE',
    }),

  listTools: (workspaceId: string) =>
    request<AgentToolRecord[]>(`/workspaces/${workspaceId}/tools`),

  createTool: (
    workspaceId: string,
    payload: {
      name: string;
      description?: string;
      tool_type: AgentToolRecord['tool_type'];
      config?: Record<string, unknown>;
    },
  ) =>
    request<AgentToolRecord>(`/workspaces/${workspaceId}/tools`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteTool: (workspaceId: string, toolId: string) =>
    request<void>(`/workspaces/${workspaceId}/tools/${toolId}`, { method: 'DELETE' }),

  // ---------- Knowledge Base / RAG ----------
  listKnowledgeSources: (workspaceId: string) =>
    request<KnowledgeSourceRecord[]>(`/workspaces/${workspaceId}/knowledge`),

  createKnowledgeSource: (workspaceId: string, name: string, description = '') =>
    request<KnowledgeSourceRecord>(`/workspaces/${workspaceId}/knowledge`, {
      method: 'POST',
      body: JSON.stringify({ name, description }),
    }),

  deleteKnowledgeSource: (workspaceId: string, sourceId: string) =>
    request<void>(`/workspaces/${workspaceId}/knowledge/${sourceId}`, { method: 'DELETE' }),

  uploadKnowledgeDocument: async (workspaceId: string, sourceId: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    const { accessToken } = useAuthStore.getState();
    const res = await fetch(`${API_BASE}/workspaces/${workspaceId}/knowledge/${sourceId}/documents`, {
      method: 'POST',
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
      body: form,
    });
    if (!res.ok) {
      throw new ApiError(res.status, `Upload failed (${res.status})`);
    }
    return res.json();
  },

  deleteKnowledgeDocument: (workspaceId: string, sourceId: string, docId: string) =>
    request<void>(`/workspaces/${workspaceId}/knowledge/${sourceId}/documents/${docId}`, {
      method: 'DELETE',
    }),

  listChunks: (workspaceId: string, sourceId: string, docId: string) =>
    request<KnowledgeChunkRecord[]>(
      `/workspaces/${workspaceId}/knowledge/${sourceId}/documents/${docId}/chunks`,
    ),

  searchKnowledge: (workspaceId: string, sourceId: string, query: string, top_k = 4) =>
    request<KnowledgeSearchHit[]>(`/workspaces/${workspaceId}/knowledge/${sourceId}/search`, {
      method: 'POST',
      body: JSON.stringify({ query, top_k }),
    }),

  // ---------- Playground ----------
  playgroundChat: (
    workspaceId: string,
    payload: {
      agent_id: string;
      message: string;
      conversation_id?: string | null;
      approval_granted?: boolean;
    },
  ) =>
    request<PlaygroundChatResponse>(`/workspaces/${workspaceId}/playground/chat`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // ---------- Multi-Agent ----------
  routeMultiAgent: (
    workspaceId: string,
    payload: { supervisor_id: string; message: string; specialist_ids?: string[] },
  ) =>
    request<
      PlaygroundChatResponse & {
        delegated_agent: { id: string; name: string };
        candidates?: { id: string; name: string; score: number }[];
      }
    >(`/workspaces/${workspaceId}/multi-agent/route`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // ---------- Publish & Deploy ----------
  listDeployments: (workspaceId: string, agentId: string) =>
    request<PublishedDeploymentRecord[]>(
      `/workspaces/${workspaceId}/agents/${agentId}/deployments`,
    ),

  createDeployment: (
    workspaceId: string,
    agentId: string,
    payload: { label?: string; allowed_origins?: string[] },
  ) =>
    request<PublishedDeploymentRecord>(
      `/workspaces/${workspaceId}/agents/${agentId}/deployments`,
      { method: 'POST', body: JSON.stringify(payload) },
    ),

  deleteDeployment: (workspaceId: string, deploymentId: string) =>
    request<void>(`/workspaces/${workspaceId}/deployments/${deploymentId}`, {
      method: 'DELETE',
    }),
};
