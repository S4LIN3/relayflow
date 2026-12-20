import { useState } from 'react';
import { Check, Copy, WrapText } from 'lucide-react';

interface CodeBlockProps {
  code: string;
  language?: string;
  className?: string;
  showWrapToggle?: boolean;
  defaultWrap?: boolean;
  maxHeight?: string;
}

export function CodeBlock({
  code,
  language = 'text',
  className = '',
  showWrapToggle = false,
  defaultWrap = true,
  maxHeight,
}: CodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const [wrapped, setWrapped] = useState(defaultWrap);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard failures
    }
  }

  return (
    <div
      className={[
        'rounded-lg bg-subtle border border-border overflow-hidden',
        className,
      ].join(' ')}
    >
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-border bg-subtle">
        <span className="text-[12px] font-medium text-text-muted uppercase tracking-[0.03em]">
          {language}
        </span>
        <div className="flex items-center gap-1">
          {showWrapToggle && (
            <button
              type="button"
              onClick={() => setWrapped((w) => !w)}
              aria-label={wrapped ? 'Switch to horizontal scroll' : 'Wrap lines'}
              title={wrapped ? 'Scroll horizontally' : 'Wrap lines'}
              className="inline-flex items-center gap-1 h-7 px-2 rounded-sm text-[12px] font-medium text-text-secondary hover:bg-hover hover:text-text-primary transition-colors duration-fast"
            >
              <WrapText className="w-3.5 h-3.5" />
              <span>{wrapped ? 'Wrap' : 'Scroll'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleCopy()}
            aria-label="Copy code"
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
      </div>
      <pre
        style={maxHeight ? { maxHeight } : undefined}
        className={[
          'p-4 font-mono text-[13px] leading-5 text-text-primary overflow-auto',
          wrapped ? 'whitespace-pre-wrap break-all' : 'whitespace-pre',
        ].join(' ')}
      >
        <code>{code}</code>
      </pre>
    </div>
  );
}
