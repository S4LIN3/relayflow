import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, X } from 'lucide-react';
import { api } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import { getNodeIcon } from '../components/editor/nodeIcons';
import { Button, EmptyState, pluralize } from '../components/ui';
import type { NodeCatalogItem } from '../types';

function categoryTileClasses(category: string): string {
  switch (category.toLowerCase()) {
    case 'trigger':
      return 'bg-brand-100 text-brand-700';
    case 'integration':
      return 'bg-[#FFEDD5] text-[#9A3412]';
    case 'logic':
      return 'bg-danger-bg text-danger-text';
    case 'code':
      return 'bg-[#F3E8FF] text-[#6B21A8]';
    case 'database':
      return 'bg-info-bg text-info-text';
    case 'ai':
      return 'bg-[#CCFBF1] text-[#0F766E]';
    default:
      return 'bg-neutral-bg text-neutral-text';
  }
}

export function NodesCatalogPage() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [selectedNode, setSelectedNode] = useState<NodeCatalogItem | null>(null);

  const catalogQuery = useQuery({
    queryKey: ['node-catalog'],
    queryFn: api.getNodeCatalog,
  });

  const items = catalogQuery.data ?? [];
  const categories = useMemo(
    () => ['all', ...Array.from(new Set(items.map((i) => i.category)))],
    [items],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      const catOk = category === 'all' || item.category === category;
      const qOk =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.type.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [items, query, category]);

  return (
    <AppShell
      title="Nodes & integrations"
      statusLabel={`${items.length} registered`}
      statusTone="neutral"
    >
      {/* Filter & search row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {categories.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={[
                  'h-8 px-3 rounded-full text-[13px] font-medium capitalize border transition-colors duration-fast',
                  active
                    ? 'bg-brand-700 text-text-on-brand border-brand-700'
                    : 'bg-surface text-text-secondary border-border hover:bg-hover hover:text-text-primary',
                ].join(' ')}
              >
                {cat === 'ai' ? 'AI' : cat}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-[320px]">
          <Search
            className="w-4 h-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search nodes…"
            aria-label="Search nodes"
            className="w-full h-[38px] pl-9 pr-3 rounded-md border border-border-strong bg-surface text-[14px] placeholder:text-text-disabled focus:border-brand-500"
          />
        </div>
      </div>

      {/* Grid */}
      {catalogQuery.isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-44 rounded-lg bg-surface border border-border animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-surface border border-border rounded-lg">
          <EmptyState
            icon={<Search className="w-5 h-5" />}
            title={`No nodes match "${query || category}"`}
            description="Try a different keyword or clear the active filters."
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  setQuery('');
                  setCategory('all');
                }}
              >
                Clear search
              </Button>
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((node) => {
            const Icon = getNodeIcon(node.icon);
            const tile = categoryTileClasses(node.category);
            return (
              <button
                key={node.type}
                type="button"
                onClick={() => setSelectedNode(node)}
                className="text-left bg-surface border border-border rounded-lg p-5 flex flex-col gap-3 hover:border-border-strong transition-colors duration-fast shadow-xs"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    className={`w-10 h-10 rounded-md shrink-0 flex items-center justify-center ${tile}`}
                  >
                    <Icon className="w-[18px] h-[18px]" strokeWidth={1.75} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-[15px] leading-[22px] font-semibold text-text-primary truncate">
                      {node.name}
                    </h2>
                    <span className="font-mono text-[12px] text-text-muted block truncate">
                      {node.type}
                    </span>
                  </div>
                </div>
                <p className="text-[13px] leading-5 text-text-secondary line-clamp-2 flex-1">
                  {node.description}
                </p>
                <div className="pt-3 border-t border-border flex items-center justify-between text-[13px] text-text-muted tabular-nums">
                  <span className="capitalize">
                    {node.category === 'ai' ? 'AI' : node.category}
                  </span>
                  <span>
                    {node.inputs.length} in · {node.outputs.length} out
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* 400px Side detail drawer */}
      {selectedNode && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-text-primary/30"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSelectedNode(null);
          }}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={selectedNode.name}
            className="w-full max-w-[400px] bg-surface border-l border-border h-full shadow-lg flex flex-col"
          >
            <div className="px-6 py-5 border-b border-border flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={`w-10 h-10 rounded-md shrink-0 flex items-center justify-center ${categoryTileClasses(selectedNode.category)}`}
                >
                  {(() => {
                    const Icon = getNodeIcon(selectedNode.icon);
                    return <Icon className="w-5 h-5" strokeWidth={1.75} />;
                  })()}
                </span>
                <div className="min-w-0">
                  <h2 className="text-[18px] leading-[26px] font-semibold text-text-primary truncate">
                    {selectedNode.name}
                  </h2>
                  <span className="font-mono text-[12px] text-text-muted">{selectedNode.type}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedNode(null)}
                aria-label="Close drawer"
                className="w-8 h-8 rounded-md flex items-center justify-center text-text-muted hover:bg-subtle hover:text-text-primary"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5 overflow-y-auto flex-1">
              <div>
                <h3 className="text-[12px] font-medium text-text-muted uppercase tracking-[0.03em] mb-1.5">
                  Description
                </h3>
                <p className="text-[14px] leading-6 text-text-secondary">
                  {selectedNode.description}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4 pt-4 border-t border-border text-[13px]">
                <div>
                  <div className="text-text-muted">Category</div>
                  <div className="font-medium text-text-primary capitalize mt-0.5">
                    {selectedNode.category === 'ai' ? 'AI' : selectedNode.category}
                  </div>
                </div>
                <div>
                  <div className="text-text-muted">Version</div>
                  <div className="font-medium text-text-primary tabular-nums mt-0.5">
                    v{selectedNode.version}
                  </div>
                </div>
                <div>
                  <div className="text-text-muted">Inputs</div>
                  <div className="font-medium text-text-primary tabular-nums mt-0.5">
                    {pluralize(selectedNode.inputs.length, 'port')}
                  </div>
                </div>
                <div>
                  <div className="text-text-muted">Outputs</div>
                  <div className="font-medium text-text-primary tabular-nums mt-0.5">
                    {pluralize(selectedNode.outputs.length, 'port')}
                  </div>
                </div>
              </div>

              {selectedNode.outputs.length > 0 && (
                <div className="pt-4 border-t border-border">
                  <h3 className="text-[12px] font-medium text-text-muted uppercase tracking-[0.03em] mb-2">
                    Output handles
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedNode.outputs.map((out) => (
                      <span
                        key={out.name}
                        className="px-2 py-1 rounded-sm bg-subtle font-mono text-[12px] text-text-secondary"
                      >
                        {out.label || out.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </aside>
        </div>
      )}
    </AppShell>
  );
}
