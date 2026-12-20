import { useState } from 'react';
import { Check, ChevronDown, ChevronRight, Copy } from 'lucide-react';

interface JsonViewerProps {
  data: unknown;
  className?: string;
  maxHeight?: string;
}

function renderPrimitive(value: unknown) {
  if (value === null) return <span style={{ color: 'var(--code-null)' }}>null</span>;
  if (typeof value === 'boolean') {
    return <span style={{ color: 'var(--code-bool)' }}>{String(value)}</span>;
  }
  if (typeof value === 'number') {
    return <span style={{ color: 'var(--code-number)' }}>{String(value)}</span>;
  }
  if (typeof value === 'string') {
    return <span style={{ color: 'var(--code-string)' }}>{JSON.stringify(value)}</span>;
  }
  return <span>{String(value)}</span>;
}

function JsonNode({
  label,
  value,
  depth = 0,
}: {
  label?: string;
  value: unknown;
  depth?: number;
}) {
  const isObject = typeof value === 'object' && value !== null;
  const isArray = Array.isArray(value);
  const [expanded, setExpanded] = useState(depth < 2);

  if (!isObject) {
    return (
      <div className="flex items-start gap-1 leading-5">
        {label !== undefined && (
          <>
            <span style={{ color: 'var(--code-key)' }}>&quot;{label}&quot;</span>
            <span style={{ color: 'var(--code-punct)' }}>:</span>
          </>
        )}
        <span className="break-all">{renderPrimitive(value)}</span>
      </div>
    );
  }

  const entries = isArray
    ? value.map((item, idx) => [String(idx), item] as const)
    : Object.entries(value as Record<string, unknown>);
  const openChar = isArray ? '[' : '{';
  const closeChar = isArray ? ']' : '}';

  if (entries.length === 0) {
    return (
      <div className="flex items-center gap-1 leading-5">
        {label !== undefined && (
          <>
            <span style={{ color: 'var(--code-key)' }}>&quot;{label}&quot;</span>
            <span style={{ color: 'var(--code-punct)' }}>:</span>
          </>
        )}
        <span style={{ color: 'var(--code-punct)' }}>
          {openChar}
          {closeChar}
        </span>
      </div>
    );
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="inline-flex items-center gap-1 text-left hover:bg-hover rounded-sm px-0.5 -ml-0.5 leading-5"
      >
        {expanded ? (
          <ChevronDown className="w-3.5 h-3.5 text-text-muted shrink-0" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 text-text-muted shrink-0" />
        )}
        {label !== undefined && (
          <>
            <span style={{ color: 'var(--code-key)' }}>&quot;{label}&quot;</span>
            <span style={{ color: 'var(--code-punct)' }}>:</span>
          </>
        )}
        <span style={{ color: 'var(--code-punct)' }}>
          {openChar}
          {!expanded ? ` ${entries.length} ${entries.length === 1 ? 'item' : 'items'} ${closeChar}` : ''}
        </span>
      </button>
      {expanded && (
        <div className="pl-4 border-l border-border ml-1.5 space-y-0.5">
          {entries.map(([k, v]) => (
            <JsonNode key={k} label={isArray ? undefined : k} value={v} depth={depth + 1} />
          ))}
          <div style={{ color: 'var(--code-punct)' }} className="leading-5">
            {closeChar}
          </div>
        </div>
      )}
    </div>
  );
}

export function JsonViewer({ data, className = '', maxHeight = '280px' }: JsonViewerProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(data, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <div className={['rounded-lg bg-subtle border border-border overflow-hidden', className].join(' ')}>
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-border">
        <span className="text-[12px] font-medium text-text-muted uppercase tracking-[0.03em]">
          JSON
        </span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-label="Copy JSON"
          className="inline-flex items-center gap-1 h-7 px-2 rounded-sm text-[12px] font-medium text-text-secondary hover:bg-hover hover:text-text-primary transition-colors duration-fast"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-success-text" />
              <span className="text-success-text">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <div
        style={{ maxHeight }}
        className="p-3 font-mono text-[13px] overflow-auto"
      >
        <JsonNode value={data} depth={0} />
      </div>
    </div>
  );
}
