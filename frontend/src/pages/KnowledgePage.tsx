import {
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  Check,
  Copy,
  FileText,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { api } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import {
  Badge,
  Button,
  EmptyState,
  Modal,
  formatDate,
  pluralize,
  shortenMiddle,
  useToast,
} from '../components/ui';
import { useAuthStore } from '../store/authStore';
import type { KnowledgeSearchHit } from '../types';

export function KnowledgePage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId);
  const fileRef = useRef<HTMLInputElement>(null);

  const [newSourceOpen, setNewSourceOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchedOnce, setSearchedOnce] = useState(false);
  const [hits, setHits] = useState<KnowledgeSearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [deleteSourceTarget, setDeleteSourceTarget] = useState<{ id: string; name: string } | null>(
    null,
  );

  const sourcesQuery = useQuery({
    queryKey: ['knowledge-sources', activeWorkspaceId],
    queryFn: () => api.listKnowledgeSources(activeWorkspaceId!),
    enabled: Boolean(activeWorkspaceId),
  });

  const sources = sourcesQuery.data ?? [];
  const activeSource = sources.find((s) => s.id === selectedSourceId) ?? sources[0] ?? null;

  const chunksQuery = useQuery({
    queryKey: ['kb-chunks', activeWorkspaceId, activeSource?.id, selectedDocId],
    queryFn: () => api.listChunks(activeWorkspaceId!, activeSource!.id, selectedDocId!),
    enabled: Boolean(activeWorkspaceId && activeSource?.id && selectedDocId),
  });

  const createSourceMutation = useMutation({
    mutationFn: (name: string) => api.createKnowledgeSource(activeWorkspaceId!, name),
    onSuccess: (src) => {
      setNewName('');
      setNewSourceOpen(false);
      setSelectedSourceId(src.id);
      showToast(`Created knowledge source "${src.name}".`);
      queryClient.invalidateQueries({ queryKey: ['knowledge-sources', activeWorkspaceId] });
    },
    onError: () => showToast('Could not create knowledge source.', 'error'),
  });

  const deleteSourceMutation = useMutation({
    mutationFn: (id: string) => api.deleteKnowledgeSource(activeWorkspaceId!, id),
    onSuccess: () => {
      setDeleteSourceTarget(null);
      setSelectedSourceId(null);
      setSelectedDocId(null);
      showToast('Knowledge source deleted.');
      queryClient.invalidateQueries({ queryKey: ['knowledge-sources', activeWorkspaceId] });
    },
    onError: () => showToast('Could not delete knowledge source.', 'error'),
  });

  const deleteDocMutation = useMutation({
    mutationFn: (docId: string) =>
      api.deleteKnowledgeDocument(activeWorkspaceId!, activeSource!.id, docId),
    onSuccess: () => {
      setSelectedDocId(null);
      showToast('Document removed.');
      queryClient.invalidateQueries({ queryKey: ['knowledge-sources', activeWorkspaceId] });
    },
    onError: () => showToast('Could not delete document.', 'error'),
  });

  async function uploadFile(file: File) {
    if (!activeWorkspaceId || !activeSource) return;
    setUploading(true);
    try {
      await api.uploadKnowledgeDocument(activeWorkspaceId, activeSource.id, file);
      showToast(`Indexed "${file.name}".`);
      queryClient.invalidateQueries({ queryKey: ['knowledge-sources', activeWorkspaceId] });
    } catch {
      showToast(`Could not index "${file.name}".`, 'error');
    } finally {
      setUploading(false);
    }
  }

  async function handleUploadChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) await uploadFile(file);
    e.target.value = '';
  }

  async function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) await uploadFile(file);
  }

  async function handleSearch(e: FormEvent) {
    e.preventDefault();
    if (!activeWorkspaceId || !activeSource || !searchQuery.trim()) return;
    setSearching(true);
    try {
      const res = await api.searchKnowledge(activeWorkspaceId, activeSource.id, searchQuery.trim());
      setHits(res);
      setSearchedOnce(true);
    } catch {
      showToast('Search failed. Please try again.', 'error');
    } finally {
      setSearching(false);
    }
  }

  async function copySourceId(id: string) {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(true);
      showToast('Source ID copied.');
      window.setTimeout(() => setCopiedId(false), 2000);
    } catch {
      // ignore
    }
  }

  return (
    <AppShell
      title="Knowledge base"
      statusLabel={pluralize(sources.length, 'source')}
      statusTone="neutral"
      headerAction={
        <Button
          variant={activeSource ? 'secondary' : 'primary'}
          icon={<Plus className="w-4 h-4" />}
          onClick={() => setNewSourceOpen(true)}
        >
          New source
        </Button>
      }
    >
      {sources.length === 0 && !sourcesQuery.isLoading ? (
        <div className="bg-surface border border-border rounded-lg">
          <EmptyState
            icon={<BookOpen className="w-5 h-5" />}
            title="No knowledge sources yet"
            description="Create a source to upload documents for semantic search and RAG."
            action={
              <Button
                variant="primary"
                icon={<Plus className="w-4 h-4" />}
                onClick={() => setNewSourceOpen(true)}
              >
                New source
              </Button>
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Sources list */}
          <section className="lg:col-span-4 bg-surface border border-border rounded-lg overflow-hidden shadow-xs">
            <div className="px-5 py-4 border-b border-border flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-text-primary">Knowledge sources</h2>
              <span className="text-[13px] text-text-muted tabular-nums">{sources.length}</span>
            </div>
            <div className="divide-y divide-border">
              {sources.map((src) => {
                const selected = activeSource?.id === src.id;
                return (
                  <div
                    key={src.id}
                    onClick={() => {
                      setSelectedSourceId(src.id);
                      setSelectedDocId(null);
                      setHits([]);
                      setSearchedOnce(false);
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedSourceId(src.id);
                        setSelectedDocId(null);
                        setHits([]);
                        setSearchedOnce(false);
                      }
                    }}
                    className={[
                      'px-5 py-3.5 flex items-center justify-between gap-2 cursor-pointer transition-colors duration-fast relative group',
                      selected ? 'bg-brand-50' : 'hover:bg-hover',
                    ].join(' ')}
                  >
                    {selected && (
                      <span
                        className="absolute left-0 top-0 bottom-0 w-[3px] bg-brand-700"
                        aria-hidden="true"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="text-[14px] font-medium text-text-primary truncate">
                        {src.name}
                      </div>
                      <div className="text-[13px] text-text-muted tabular-nums mt-0.5">
                        {pluralize(src.document_count, 'doc')} · {pluralize(src.chunk_count, 'chunk')}
                      </div>
                    </div>
                    <button
                      type="button"
                      title="Delete source"
                      aria-label={`Delete ${src.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteSourceTarget({ id: src.id, name: src.name });
                      }}
                      className="w-8 h-8 rounded-md flex items-center justify-center text-text-muted hover:bg-danger-bg hover:text-danger-text opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all duration-fast"
                    >
                      <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Right: Source detail + Documents + Semantic search */}
          <section className="lg:col-span-8 flex flex-col gap-6 min-w-0">
            {activeSource && (
              <>
                <div className="bg-surface border border-border rounded-lg p-6 flex flex-col gap-5 shadow-xs">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                      <h2 className="text-[18px] leading-[26px] font-semibold text-text-primary">
                        {activeSource.name}
                      </h2>
                      <div className="mt-1 flex items-center gap-2 text-[13px] text-text-muted">
                        <span>Source ID</span>
                        <code className="font-mono text-[12px] px-1.5 py-0.5 rounded-sm bg-subtle text-text-secondary">
                          {shortenMiddle(activeSource.id, 8, 6)}
                        </code>
                        <button
                          type="button"
                          onClick={() => void copySourceId(activeSource.id)}
                          aria-label="Copy source ID"
                          title="Copy full source ID"
                          className="w-6 h-6 rounded-sm flex items-center justify-center text-text-muted hover:bg-subtle hover:text-text-primary transition-colors duration-fast"
                        >
                          {copiedId ? (
                            <Check className="w-3.5 h-3.5 text-success-text" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div>
                      <input
                        ref={fileRef}
                        type="file"
                        accept=".pdf,.docx,.txt,.md,.csv"
                        onChange={(e) => void handleUploadChange(e)}
                        className="hidden"
                      />
                      <Button
                        variant="primary"
                        loading={uploading}
                        icon={<Upload className="w-4 h-4" />}
                        onClick={() => fileRef.current?.click()}
                      >
                        {uploading ? 'Indexing…' : 'Upload file'}
                      </Button>
                    </div>
                  </div>

                  {/* Drop zone */}
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragActive(true);
                    }}
                    onDragLeave={() => setDragActive(false)}
                    onDrop={(e) => void handleDrop(e)}
                    className={[
                      'rounded-lg border border-dashed p-6 text-center transition-colors duration-fast',
                      dragActive
                        ? 'border-brand-500 bg-brand-50'
                        : 'border-border-strong bg-hover',
                    ].join(' ')}
                  >
                    <div className="w-10 h-10 rounded-full bg-brand-50 text-brand-700 flex items-center justify-center mx-auto mb-3">
                      <Upload className="w-5 h-5" strokeWidth={1.75} />
                    </div>
                    <p className="text-[14px] font-medium text-text-primary">
                      Upload PDF, DOCX, TXT, MD, or CSV
                    </p>
                    <p className="text-[13px] text-text-muted mt-1">
                      Files are chunked and embedded automatically.
                    </p>
                    <div className="mt-3">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={uploading}
                        onClick={() => fileRef.current?.click()}
                      >
                        Choose file
                      </Button>
                    </div>
                  </div>

                  {/* Documents table */}
                  {activeSource.documents.length > 0 && (
                    <div className="overflow-x-auto border border-border rounded-lg">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-subtle border-b border-border text-[12px] font-medium text-text-muted">
                            <th className="py-3 px-4">Document</th>
                            <th className="py-3 px-4 text-right">Chunks</th>
                            <th className="py-3 px-4">Added</th>
                            <th className="py-3 px-4">Status</th>
                            <th className="py-3 px-4 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border text-[13px]">
                          {activeSource.documents.map((doc) => (
                            <tr key={doc.id} className="hover:bg-hover transition-colors duration-fast">
                              <td className="py-3 px-4">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSelectedDocId((prev) => (prev === doc.id ? null : doc.id))
                                  }
                                  className="flex items-center gap-2 text-left text-text-primary font-medium hover:text-brand-700"
                                >
                                  <FileText className="w-4 h-4 text-text-muted shrink-0" />
                                  <span className="truncate max-w-[260px]">{doc.filename}</span>
                                </button>
                              </td>
                              <td className="py-3 px-4 text-right text-text-secondary tabular-nums">
                                {doc.chunk_count}
                              </td>
                              <td className="py-3 px-4 text-text-muted whitespace-nowrap">
                                {formatDate(doc.created_at)}
                              </td>
                              <td className="py-3 px-4">
                                <Badge tone="success">Indexed</Badge>
                              </td>
                              <td className="py-3 px-4 text-right">
                                <button
                                  type="button"
                                  title="Delete document"
                                  aria-label={`Delete ${doc.filename}`}
                                  onClick={() => deleteDocMutation.mutate(doc.id)}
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

                  {/* Chunk explorer */}
                  {selectedDocId && (chunksQuery.data ?? []).length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-border">
                      <h3 className="text-[13px] font-medium text-text-secondary">
                        Document chunks ({chunksQuery.data!.length})
                      </h3>
                      <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
                        {(chunksQuery.data ?? []).map((c) => (
                          <div
                            key={c.id}
                            className="p-3 rounded-md bg-subtle border border-border text-[13px]"
                          >
                            <div className="text-[12px] text-text-muted mb-1 tabular-nums">
                              Chunk #{c.chunk_index + 1} · {pluralize(c.token_count, 'token')}
                            </div>
                            <p className="whitespace-pre-wrap text-text-primary leading-5">
                              {c.content}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Semantic Search Tester */}
                <div className="bg-surface border border-border rounded-lg p-6 flex flex-col gap-4 shadow-xs">
                  <div>
                    <h3 className="text-[18px] leading-[26px] font-semibold text-text-primary">
                      Semantic search tester
                    </h3>
                    <p className="text-[13px] text-text-muted mt-0.5">
                      Query this source to inspect retrieved chunks and similarity scores.
                    </p>
                  </div>
                  <form onSubmit={(e) => void handleSearch(e)} className="flex gap-2">
                    <div className="relative flex-1">
                      <Search
                        className="w-4 h-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Ask a question to rank matching chunks…"
                        aria-label="Search query"
                        className="w-full h-[38px] pl-9 pr-3 rounded-md border border-border-strong bg-surface text-[14px] text-text-primary placeholder:text-text-disabled focus:border-brand-500 transition-colors duration-fast"
                      />
                    </div>
                    <Button type="submit" variant="secondary" loading={searching}>
                      Search
                    </Button>
                  </form>

                  {hits.length > 0 ? (
                    <div className="divide-y divide-border border border-border rounded-lg overflow-hidden">
                      {hits.map((hit) => (
                        <div key={hit.chunk_id} className="p-4 bg-surface space-y-1.5">
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-[13px] font-medium text-brand-700 truncate">
                              {hit.filename}
                            </span>
                            <span className="text-[13px] font-medium text-success-text bg-success-bg px-2 py-0.5 rounded-full tabular-nums">
                              {hit.score.toFixed(2)}
                            </span>
                          </div>
                          <p className="text-[13px] leading-5 text-text-secondary line-clamp-3">
                            {hit.content}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : searchedOnce ? (
                    <EmptyState
                      compact
                      icon={<Search className="w-5 h-5" />}
                      title="No matching chunks"
                      description="Upload documents or try a broader question."
                    />
                  ) : null}
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {/* New source modal */}
      <Modal
        open={newSourceOpen}
        onClose={() => setNewSourceOpen(false)}
        title="New knowledge source"
        description="Group related documents for retrieval inside agents and workflows."
        footer={
          <>
            <Button variant="secondary" onClick={() => setNewSourceOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={createSourceMutation.isPending}
              disabled={!newName.trim()}
              onClick={() => createSourceMutation.mutate(newName.trim())}
            >
              Create source
            </Button>
          </>
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (newName.trim()) createSourceMutation.mutate(newName.trim());
          }}
          className="space-y-2"
        >
          <label
            htmlFor="new-source-name"
            className="block text-[14px] font-medium text-text-primary"
          >
            Source name
          </label>
          <input
            id="new-source-name"
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="e.g. Product documentation"
            className="w-full h-[38px] px-3 rounded-md border border-border-strong bg-surface text-[14px] text-text-primary placeholder:text-text-disabled focus:border-brand-500"
          />
        </form>
      </Modal>

      {/* Delete source confirmation modal */}
      <Modal
        open={Boolean(deleteSourceTarget)}
        onClose={() => setDeleteSourceTarget(null)}
        title={`Delete "${deleteSourceTarget?.name ?? ''}"?`}
        description="All uploaded documents and indexed chunks in this source will be permanently deleted."
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteSourceTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={deleteSourceMutation.isPending}
              onClick={() =>
                deleteSourceTarget && deleteSourceMutation.mutate(deleteSourceTarget.id)
              }
            >
              Delete source
            </Button>
          </>
        }
      >
        <p className="text-[14px] text-text-secondary">
          Agents linked to this knowledge source will no longer retrieve answers from it.
        </p>
      </Modal>
    </AppShell>
  );
}
