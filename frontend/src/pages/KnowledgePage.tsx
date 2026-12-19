import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, FileText, Plus, Search, Trash2, Upload } from 'lucide-react';
import { api } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import { useAuthStore } from '../store/authStore';
import type { KnowledgeSearchHit } from '../types';

export function KnowledgePage() {
  const queryClient = useQueryClient();
  const activeWorkspaceId = useAuthStore((s) => s.activeWorkspaceId);
  const fileRef = useRef<HTMLInputElement>(null);

  const [newName, setNewName] = useState('');
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [hits, setHits] = useState<KnowledgeSearchHit[]>([]);
  const [uploading, setUploading] = useState(false);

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
      setSelectedSourceId(src.id);
      queryClient.invalidateQueries({ queryKey: ['knowledge-sources', activeWorkspaceId] });
    },
  });

  const deleteSourceMutation = useMutation({
    mutationFn: (id: string) => api.deleteKnowledgeSource(activeWorkspaceId!, id),
    onSuccess: () => {
      setSelectedSourceId(null);
      setSelectedDocId(null);
      queryClient.invalidateQueries({ queryKey: ['knowledge-sources', activeWorkspaceId] });
    },
  });

  const deleteDocMutation = useMutation({
    mutationFn: (docId: string) =>
      api.deleteKnowledgeDocument(activeWorkspaceId!, activeSource!.id, docId),
    onSuccess: () => {
      setSelectedDocId(null);
      queryClient.invalidateQueries({ queryKey: ['knowledge-sources', activeWorkspaceId] });
    },
  });

  async function handleUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !activeWorkspaceId || !activeSource) return;
    setUploading(true);
    try {
      await api.uploadKnowledgeDocument(activeWorkspaceId, activeSource.id, file);
      queryClient.invalidateQueries({ queryKey: ['knowledge-sources', activeWorkspaceId] });
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleSearch(e: FormEvent) {
    e.preventDefault();
    if (!activeWorkspaceId || !activeSource || !searchQuery.trim()) return;
    const res = await api.searchKnowledge(activeWorkspaceId, activeSource.id, searchQuery.trim());
    setHits(res);
  }

  return (
    <AppShell
      title="Knowledge Base (RAG)"
      statusLabel={`${sources.length} sources`}
      statusTone="success"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Sources */}
        <section className="lg:col-span-4 bg-surface-lowest border border-surface-container rounded-md overflow-hidden">
          <div className="p-4 border-b border-surface-container">
            <h2 className="font-headline text-[15px] font-semibold">Knowledge Sources</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newName.trim()) return;
                createSourceMutation.mutate(newName.trim());
              }}
              className="mt-3 flex gap-2"
            >
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="New source name…"
                className="flex-1 h-9 px-3 rounded border border-outline-variant bg-surface text-xs focus:outline-none focus:border-primary"
              />
              <button
                type="submit"
                className="h-9 px-3 rounded bg-primary text-on-primary text-xs font-medium inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </form>
          </div>
          <div className="divide-y divide-surface-container">
            {sources.length === 0 ? (
              <div className="p-6 text-center text-xs text-outline">
                <BookOpen className="w-5 h-5 mx-auto mb-1" />
                Create a source to upload documents.
              </div>
            ) : (
              sources.map((src) => (
                <div
                  key={src.id}
                  className={`px-4 py-3 flex items-center justify-between gap-2 cursor-pointer ${
                    activeSource?.id === src.id ? 'bg-surface-variant/60' : 'hover:bg-surface-low'
                  }`}
                  onClick={() => {
                    setSelectedSourceId(src.id);
                    setSelectedDocId(null);
                    setHits([]);
                  }}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{src.name}</div>
                    <div className="font-mono text-[11px] text-outline tabular-nums">
                      {src.document_count} docs · {src.chunk_count} chunks
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteSourceMutation.mutate(src.id);
                    }}
                    className="w-7 h-7 rounded flex items-center justify-center text-on-surface-variant hover:bg-error-container hover:text-error"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Right: Documents + Semantic Search */}
        <section className="lg:col-span-8 space-y-6">
          {!activeSource ? (
            <div className="bg-surface-lowest border border-surface-container rounded-md p-10 text-center text-sm text-outline">
              Select or create a knowledge source to upload files and test semantic search.
            </div>
          ) : (
            <>
              <div className="bg-surface-lowest border border-surface-container rounded-md p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-headline text-[16px] font-semibold">{activeSource.name}</h2>
                    <p className="font-mono text-[11px] text-outline">
                      Source ID: {activeSource.id}
                    </p>
                  </div>
                  <div>
                    <input
                      ref={fileRef}
                      type="file"
                      accept=".pdf,.docx,.txt,.md,.csv"
                      onChange={handleUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => fileRef.current?.click()}
                      className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded bg-primary text-on-primary text-xs font-medium hover:bg-primary-container"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      {uploading ? 'Indexing…' : 'Upload File'}
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-surface-container border border-surface-container rounded">
                  {activeSource.documents.length === 0 ? (
                    <div className="p-6 text-center text-xs text-outline">
                      Upload PDF, DOCX, TXT, MD, or CSV files to chunk &amp; embed.
                    </div>
                  ) : (
                    activeSource.documents.map((doc) => (
                      <div
                        key={doc.id}
                        className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-surface-low"
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedDocId(doc.id)}
                          className="flex items-center gap-2 text-left min-w-0 flex-1"
                        >
                          <FileText className="w-4 h-4 text-primary shrink-0" />
                          <span className="text-sm font-medium truncate">{doc.filename}</span>
                          <span className="font-mono text-[11px] text-outline tabular-nums">
                            {doc.chunk_count} chunks
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteDocMutation.mutate(doc.id)}
                          className="w-7 h-7 rounded flex items-center justify-center text-on-surface-variant hover:bg-error-container hover:text-error"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>

                {selectedDocId && (chunksQuery.data ?? []).length > 0 && (
                  <div className="space-y-2 pt-2">
                    <h3 className="text-xs font-medium text-on-surface-variant">
                      Chunk Explorer
                    </h3>
                    <div className="max-h-56 overflow-y-auto space-y-2">
                      {(chunksQuery.data ?? []).map((c) => (
                        <div
                          key={c.id}
                          className="p-2.5 rounded bg-surface-low border border-surface-container text-xs font-mono"
                        >
                          <div className="text-[10px] text-outline mb-1">
                            #{c.chunk_index} · {c.token_count} tokens
                          </div>
                          <div className="whitespace-pre-wrap text-on-surface">{c.content}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Semantic Search Tester */}
              <div className="bg-surface-lowest border border-surface-container rounded-md p-5 space-y-4">
                <h3 className="font-headline text-[15px] font-semibold">Semantic Search Tester</h3>
                <form onSubmit={handleSearch} className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-outline absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Ask a question to rank matching chunks…"
                      className="w-full h-9 pl-9 pr-3 rounded border border-outline-variant bg-surface text-sm focus:outline-none focus:border-primary"
                    />
                  </div>
                  <button
                    type="submit"
                    className="h-9 px-4 rounded bg-primary text-on-primary text-xs font-medium"
                  >
                    Search
                  </button>
                </form>

                {hits.length > 0 && (
                  <div className="space-y-2">
                    {hits.map((hit) => (
                      <div
                        key={hit.chunk_id}
                        className="p-3 rounded border border-surface-container bg-surface-low space-y-1"
                      >
                        <div className="flex items-center justify-between font-mono text-[11px]">
                          <span className="text-primary">{hit.filename}</span>
                          <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container tabular-nums">
                            score {hit.score.toFixed(3)}
                          </span>
                        </div>
                        <p className="text-xs text-on-surface">{hit.content}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </AppShell>
  );
}
