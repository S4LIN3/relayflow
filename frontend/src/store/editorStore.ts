import { create } from 'zustand';
import {
  addEdge,
  type Connection,
  type Edge,
  type EdgeChangeset,
  type Node,
  type NodeChangeset,
} from '@xyflow/react';
import type {
  ExecutionDetail,
  ExecutionNodeResult,
  NodeCatalogItem,
  WorkflowDefinition,
  WorkflowNodeData,
} from '../types';

export interface RFNodeData extends Record<string, unknown> {
  nodeType: string;
  typeVersion: number;
  label: string;
  config: Record<string, unknown>;
  credentialRef?: string | null;
  onError: 'stop' | 'continue' | 'branch';
  retry: {
    maxAttempts: number;
    backoffMs: number;
    strategy: 'fixed' | 'exponential';
  };
  catalog?: NodeCatalogItem;
  executionStatus?: 'idle' | 'running' | 'succeeded' | 'failed';
  lastDurationMs?: number;
}

interface Snapshot {
  nodes: Node<RFNodeData>[];
  edges: Edge[];
}

interface EditorState {
  workflowId: string | null;
  workflowName: string;
  workflowDescription: string;
  isActive: boolean;
  currentVersion: number;
  settings: WorkflowDefinition['settings'];

  nodes: Node<RFNodeData>[];
  edges: Edge[];
  selectedNodeId: string | null;
  clipboardNode: Node<RFNodeData> | null;

  past: Snapshot[];
  future: Snapshot[];

  isDirty: boolean;
  saveState: 'idle' | 'saving' | 'saved' | 'error';
  lastSavedAt: string | null;
  lastExecution: ExecutionDetail | null;
  nodeResultsById: Record<string, ExecutionNodeResult>;

  applyExecution: (execution: ExecutionDetail) => void;

  loadWorkflow: (
    payload: {
      id: string;
      name: string;
      description: string;
      is_active: boolean;
      current_version: number;
      draft_definition: WorkflowDefinition;
    },
    catalog: NodeCatalogItem[],
  ) => void;
  setMeta: (meta: Partial<{ name: string; description: string; isActive: boolean; currentVersion: number }>) => void;
  onNodesChange: (changes: NodeChangeset<Node<RFNodeData>>) => void;
  onEdgesChange: (changes: EdgeChangeset<Edge>) => void;
  onConnect: (connection: Connection) => void;
  addNode: (item: NodeCatalogItem, position: { x: number; y: number }) => void;
  selectNode: (id: string | null) => void;
  updateNodeData: (id: string, patch: Partial<RFNodeData>) => void;
  deleteNode: (id: string) => void;
  duplicateNode: (id: string) => void;
  copySelectedNode: () => void;
  pasteNode: () => void;
  undo: () => void;
  redo: () => void;
  markSaving: () => void;
  markSaved: (isoTime: string, version?: number) => void;
  markSaveError: () => void;
  toDefinition: () => WorkflowDefinition;
}

const MAX_HISTORY = 40;

function makeSnapshot(nodes: Node<RFNodeData>[], edges: Edge[]): Snapshot {
  return {
    nodes: nodes.map((n) => ({ ...n, position: { ...n.position }, data: { ...n.data, config: { ...n.data.config } } })),
    edges: edges.map((e) => ({ ...e })),
  };
}

function makeNodeId(nodeType: string): string {
  const short = nodeType.split('.').pop() ?? 'node';
  return `${short}_${Math.random().toString(36).slice(2, 7)}`;
}

const DEFAULT_SETTINGS: WorkflowDefinition['settings'] = {
  timezone: 'UTC',
  timeoutSeconds: 300,
  errorWorkflowId: null,
  saveExecutionMode: 'all',
};

export const useEditorStore = create<EditorState>((set, get) => ({
  workflowId: null,
  workflowName: 'Untitled Workflow',
  workflowDescription: '',
  isActive: false,
  currentVersion: 1,
  settings: DEFAULT_SETTINGS,

  nodes: [],
  edges: [],
  selectedNodeId: null,
  clipboardNode: null,
  past: [],
  future: [],
  isDirty: false,
  saveState: 'idle',
  lastSavedAt: null,
  lastExecution: null,
  nodeResultsById: {},

  applyExecution: (execution) => {
    const byId: Record<string, ExecutionNodeResult> = {};
    for (const res of execution.node_results ?? []) {
      byId[res.node_id] = res;
    }
    set((state) => ({
      lastExecution: execution,
      nodeResultsById: byId,
      nodes: state.nodes.map((n) => {
        const res = byId[n.id];
        if (!res) {
          return { ...n, data: { ...n.data, executionStatus: 'idle', lastDurationMs: undefined } };
        }
        return {
          ...n,
          data: {
            ...n.data,
            executionStatus:
              res.status === 'succeeded' || res.status === 'failed' || res.status === 'running'
                ? res.status
                : 'idle',
            lastDurationMs: res.duration_ms,
          },
        };
      }),
    }));
  },

  loadWorkflow: (wf, catalog) => {
    const byType = new Map(catalog.map((c) => [c.type, c]));
    const def = wf.draft_definition ?? {
      schemaVersion: '1.0',
      settings: DEFAULT_SETTINGS,
      nodes: [],
      edges: [],
      groups: [],
    };
    const nodes: Node<RFNodeData>[] = (def.nodes ?? []).map((n: WorkflowNodeData) => ({
      id: n.id,
      type: 'relayNode',
      position: n.position ?? { x: 100, y: 120 },
      data: {
        nodeType: n.type,
        typeVersion: n.typeVersion ?? 1,
        label: n.name,
        config: n.config ?? {},
        credentialRef: n.credentialRef ?? null,
        onError: n.onError ?? 'stop',
        retry: n.retry ?? { maxAttempts: 1, backoffMs: 0, strategy: 'fixed' },
        catalog: byType.get(n.type),
        executionStatus: 'idle',
      },
    }));
    const edges: Edge[] = (def.edges ?? []).map((e) => ({
      id: e.id,
      source: e.source,
      sourceHandle: e.sourceHandle ?? 'out',
      target: e.target,
      targetHandle: e.targetHandle ?? 'in',
      type: 'smoothstep',
      style: { stroke: '#1B6B4A', strokeWidth: 2 },
    }));

    set({
      workflowId: wf.id,
      workflowName: wf.name,
      workflowDescription: wf.description,
      isActive: wf.is_active,
      currentVersion: wf.current_version,
      settings: def.settings ?? DEFAULT_SETTINGS,
      nodes,
      edges,
      selectedNodeId: nodes[0]?.id ?? null,
      past: [],
      future: [],
      isDirty: false,
      saveState: 'saved',
      lastSavedAt: new Date().toISOString(),
      lastExecution: null,
      nodeResultsById: {},
    });
  },

  setMeta: (meta) =>
    set((state) => ({
      workflowName: meta.name ?? state.workflowName,
      workflowDescription: meta.description ?? state.workflowDescription,
      isActive: meta.isActive ?? state.isActive,
      currentVersion: meta.currentVersion ?? state.currentVersion,
      isDirty: meta.name !== undefined || meta.description !== undefined ? true : state.isDirty,
    })),

  onNodesChange: (changes) => {
    const list = changes.toArray();
    const meaningful = list.some(
      (c) => c.type === 'remove' || (c.type === 'position' && c.dragging === false),
    );
    set((state) => {
      const nextNodes = changes.applyTo(state.nodes);
      const nextSelected = list.some((c) => c.type === 'remove' && c.id === state.selectedNodeId)
        ? null
        : state.selectedNodeId;
      return {
        nodes: nextNodes,
        selectedNodeId: nextSelected,
        past: meaningful ? [...state.past.slice(-MAX_HISTORY + 1), makeSnapshot(state.nodes, state.edges)] : state.past,
        future: meaningful ? [] : state.future,
        isDirty: meaningful ? true : state.isDirty,
      };
    });
  },

  onEdgesChange: (changes) => {
    const list = changes.toArray();
    const meaningful = list.some((c) => c.type === 'remove');
    set((state) => ({
      edges: changes.applyTo(state.edges),
      past: meaningful ? [...state.past.slice(-MAX_HISTORY + 1), makeSnapshot(state.nodes, state.edges)] : state.past,
      future: meaningful ? [] : state.future,
      isDirty: meaningful ? true : state.isDirty,
    }));
  },

  onConnect: (connection) => {
    set((state) => {
      const edge: Edge = {
        id: `edge_${Math.random().toString(36).slice(2, 8)}`,
        source: connection.source ?? '',
        sourceHandle: connection.sourceHandle ?? 'out',
        target: connection.target ?? '',
        targetHandle: connection.targetHandle ?? 'in',
        type: 'smoothstep',
        style: { stroke: '#1B6B4A', strokeWidth: 2 },
      };
      return {
        past: [...state.past.slice(-MAX_HISTORY + 1), makeSnapshot(state.nodes, state.edges)],
        future: [],
        edges: addEdge(edge, state.edges),
        isDirty: true,
      };
    });
  },

  addNode: (item, position) => {
    const id = makeNodeId(item.type);
    const newNode: Node<RFNodeData> = {
      id,
      type: 'relayNode',
      position,
      data: {
        nodeType: item.type,
        typeVersion: item.version,
        label: item.name,
        config: structuredClone(item.defaultConfig ?? {}),
        credentialRef: null,
        onError: 'stop',
        retry: { maxAttempts: 1, backoffMs: 0, strategy: 'fixed' },
        catalog: item,
        executionStatus: 'idle',
      },
    };
    set((state) => ({
      past: [...state.past.slice(-MAX_HISTORY + 1), makeSnapshot(state.nodes, state.edges)],
      future: [],
      nodes: [...state.nodes, newNode],
      selectedNodeId: id,
      isDirty: true,
    }));
  },

  selectNode: (id) => set({ selectedNodeId: id }),

  updateNodeData: (id, patch) => {
    set((state) => ({
      nodes: state.nodes.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...patch } } : n)),
      isDirty: true,
    }));
  },

  deleteNode: (id) => {
    set((state) => ({
      past: [...state.past.slice(-MAX_HISTORY + 1), makeSnapshot(state.nodes, state.edges)],
      future: [],
      nodes: state.nodes.filter((n) => n.id !== id),
      edges: state.edges.filter((e) => e.source !== id && e.target !== id),
      selectedNodeId: state.selectedNodeId === id ? null : state.selectedNodeId,
      isDirty: true,
    }));
  },

  duplicateNode: (id) => {
    const state = get();
    const target = state.nodes.find((n) => n.id === id);
    if (!target) return;
    const copyId = makeNodeId(target.data.nodeType);
    const copy: Node<RFNodeData> = {
      ...target,
      id: copyId,
      position: { x: target.position.x + 48, y: target.position.y + 48 },
      selected: false,
      data: {
        ...target.data,
        label: `${target.data.label} Copy`,
        config: structuredClone(target.data.config),
      },
    };
    set({
      past: [...state.past.slice(-MAX_HISTORY + 1), makeSnapshot(state.nodes, state.edges)],
      future: [],
      nodes: [...state.nodes, copy],
      selectedNodeId: copyId,
      isDirty: true,
    });
  },

  copySelectedNode: () => {
    const state = get();
    const target = state.nodes.find((n) => n.id === state.selectedNodeId);
    if (target) set({ clipboardNode: target });
  },

  pasteNode: () => {
    const state = get();
    if (!state.clipboardNode) return;
    const src = state.clipboardNode;
    const copyId = makeNodeId(src.data.nodeType);
    const copy: Node<RFNodeData> = {
      ...src,
      id: copyId,
      position: { x: src.position.x + 60, y: src.position.y + 60 },
      selected: false,
      data: {
        ...src.data,
        config: structuredClone(src.data.config),
      },
    };
    set({
      past: [...state.past.slice(-MAX_HISTORY + 1), makeSnapshot(state.nodes, state.edges)],
      future: [],
      nodes: [...state.nodes, copy],
      selectedNodeId: copyId,
      isDirty: true,
    });
  },

  undo: () => {
    const state = get();
    if (state.past.length === 0) return;
    const prev = state.past[state.past.length - 1];
    set({
      past: state.past.slice(0, -1),
      future: [makeSnapshot(state.nodes, state.edges), ...state.future.slice(0, MAX_HISTORY - 1)],
      nodes: prev.nodes,
      edges: prev.edges,
      isDirty: true,
    });
  },

  redo: () => {
    const state = get();
    if (state.future.length === 0) return;
    const next = state.future[0];
    set({
      past: [...state.past.slice(-MAX_HISTORY + 1), makeSnapshot(state.nodes, state.edges)],
      future: state.future.slice(1),
      nodes: next.nodes,
      edges: next.edges,
      isDirty: true,
    });
  },

  markSaving: () => set({ saveState: 'saving' }),
  markSaved: (isoTime, version) =>
    set((state) => ({
      isDirty: false,
      saveState: 'saved',
      lastSavedAt: isoTime,
      currentVersion: version ?? state.currentVersion,
    })),
  markSaveError: () => set({ saveState: 'error' }),

  toDefinition: () => {
    const state = get();
    return {
      schemaVersion: '1.0',
      settings: state.settings,
      nodes: state.nodes.map((n) => ({
        id: n.id,
        type: n.data.nodeType,
        typeVersion: n.data.typeVersion ?? 1,
        name: n.data.label,
        position: { x: Math.round(n.position.x), y: Math.round(n.position.y) },
        config: n.data.config ?? {},
        credentialRef: n.data.credentialRef ?? null,
        onError: n.data.onError ?? 'stop',
        retry: n.data.retry ?? { maxAttempts: 1, backoffMs: 0, strategy: 'fixed' },
      })),
      edges: state.edges.map((e) => ({
        id: e.id,
        source: e.source,
        sourceHandle: e.sourceHandle ?? 'out',
        target: e.target,
        targetHandle: e.targetHandle ?? 'in',
      })),
      groups: [],
    };
  },
}));
