import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { api } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import { getNodeBadgeClasses, getNodeIcon } from '../components/editor/nodeIcons';

export function NodesCatalogPage() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');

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
    <AppShell title="Nodes & Integrations" statusLabel={`${items.length} registered`} statusTone="success">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium capitalize border ${
                category === cat
                  ? 'bg-primary text-on-primary border-primary'
                  : 'bg-surface-lowest text-on-surface border-outline-variant hover:bg-surface-low'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="relative w-72">
          <Search className="w-4 h-4 text-outline absolute left-3 top-2.5" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search node SDK registry…"
            className="w-full h-9 pl-9 pr-3 rounded border border-outline-variant bg-surface-lowest text-sm focus:outline-none focus:border-primary"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((node) => {
          const Icon = getNodeIcon(node.icon);
          const badge = getNodeBadgeClasses(node.colorToken);
          return (
            <article
              key={node.type}
              className="bg-surface-lowest border border-surface-container rounded-md p-5 flex flex-col gap-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className={`w-9 h-9 rounded shrink-0 flex items-center justify-center ${badge}`}>
                    <Icon className="w-4 h-4" strokeWidth={2} />
                  </span>
                  <div className="min-w-0">
                    <h2 className="font-headline text-[15px] font-semibold text-on-surface truncate">
                      {node.name}
                    </h2>
                    <span className="font-mono text-[11px] text-outline">{node.type}</span>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-surface-container text-[11px] font-mono text-on-surface-variant">
                  v{node.version}
                </span>
              </div>
              <p className="text-xs text-on-surface-variant leading-relaxed flex-1">
                {node.description}
              </p>
              <div className="pt-2 border-t border-surface-container flex items-center justify-between text-[11px] font-mono text-outline">
                <span className="capitalize">{node.category}</span>
                <span>
                  {node.inputs.length} in · {node.outputs.length} out
                </span>
              </div>
            </article>
          );
        })}
      </div>
    </AppShell>
  );
}
