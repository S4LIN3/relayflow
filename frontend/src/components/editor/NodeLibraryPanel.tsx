import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Plus, Search, X } from 'lucide-react';
import type { NodeCatalogItem, NodeCategory } from '../../types';
import { getNodeBadgeClasses, getNodeIcon } from './nodeIcons';

interface NodeLibraryPanelProps {
  catalog: NodeCatalogItem[];
  onAddNode: (item: NodeCatalogItem) => void;
  onClose?: () => void;
}

const CATEGORY_ORDER: NodeCategory[] = [
  'trigger',
  'integration',
  'transform',
  'logic',
  'code',
  'database',
  'ai',
];

const CATEGORY_LABELS: Record<NodeCategory, string> = {
  trigger: 'Triggers',
  integration: 'Integrations',
  transform: 'Data Transform',
  logic: 'Logic & Flow',
  code: 'Code',
  database: 'Databases',
  ai: 'AI & ML',
};

export function NodeLibraryPanel({ catalog, onAddNode, onClose }: NodeLibraryPanelProps) {
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Partial<Record<NodeCategory, boolean>>>({});

  const hasQuery = query.trim().length > 0;

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? catalog.filter(
          (item) =>
            item.name.toLowerCase().includes(q) ||
            item.description.toLowerCase().includes(q) ||
            item.category.toLowerCase().includes(q) ||
            item.type.toLowerCase().includes(q),
        )
      : catalog;

    return CATEGORY_ORDER.map((cat) => ({
      category: cat,
      label: CATEGORY_LABELS[cat],
      items: filtered.filter((i) => i.category === cat),
    })).filter((g) => g.items.length > 0);
  }, [catalog, query]);

  const toggleCategory = (cat: NodeCategory) => {
    setCollapsed((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  return (
    <aside
      aria-label="Node Library"
      className="w-64 shrink-0 h-full bg-surface-lowest border-r border-surface-container flex flex-col min-h-0 overflow-hidden"
    >
      <div className="p-3 border-b border-surface-container flex items-center justify-between gap-2 shrink-0">
        <span className="font-headline text-[14px] font-semibold text-on-surface">
          Node Library
        </span>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close node library"
            className="w-7 h-7 rounded flex items-center justify-center text-on-surface-variant hover:bg-surface-low"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="p-3 border-b border-surface-container shrink-0">
        <div className="relative">
          <Search className="w-4 h-4 text-outline absolute left-2.5 top-2.5" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search nodes…"
            className="w-full h-9 pl-8 pr-2.5 rounded border border-outline-variant bg-surface text-xs text-on-surface focus:outline-none focus:border-primary"
          />
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 space-y-2">
        {grouped.length === 0 ? (
          <p className="text-xs text-outline text-center py-6">No nodes match "{query}".</p>
        ) : (
          grouped.map((group) => {
            const isOpen = hasQuery || !collapsed[group.category];
            return (
              <div key={group.category} className="space-y-1">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => toggleCategory(group.category)}
                  className="w-full flex items-center justify-between gap-2 px-1.5 py-1.5 rounded hover:bg-surface-low transition-colors duration-100"
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    {isOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 text-outline shrink-0" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-outline shrink-0" />
                    )}
                    <span className="font-mono text-[11px] uppercase tracking-wider text-on-surface-variant truncate">
                      {group.label}
                    </span>
                  </span>
                  <span className="font-mono text-[10px] text-outline tabular-nums shrink-0">
                    {group.items.length}
                  </span>
                </button>

                {isOpen && (
                  <div className="space-y-1 pl-1">
                    {group.items.map((item) => {
                      const Icon = getNodeIcon(item.icon);
                      const badgeClasses = getNodeBadgeClasses(item.colorToken);
                      return (
                        <button
                          key={item.type}
                          type="button"
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData('application/relayflow-node', item.type);
                            e.dataTransfer.effectAllowed = 'move';
                          }}
                          onClick={() => onAddNode(item)}
                          className="w-full text-left flex items-start gap-2.5 p-2 rounded border border-transparent hover:border-outline-variant hover:bg-surface-low transition-colors duration-100 group"
                        >
                          <span
                            className={`w-7 h-7 rounded shrink-0 flex items-center justify-center mt-0.5 ${badgeClasses}`}
                          >
                            <Icon className="w-3.5 h-3.5" strokeWidth={2} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-between gap-1">
                              <span className="text-xs font-medium text-on-surface truncate">
                                {item.name}
                              </span>
                              <Plus className="w-3.5 h-3.5 text-outline opacity-0 group-hover:opacity-100 shrink-0" />
                            </span>
                            <span className="block text-[11px] text-outline truncate">
                              {item.description}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
