import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import type { RFNodeData } from '../../store/editorStore';
import { getNodeBadgeClasses, getNodeIcon } from './nodeIcons';

function summarizeConfig(data: RFNodeData): string {
  const cfg = data.config ?? {};
  if (data.nodeType === 'trigger.webhook') {
    return `${String(cfg.method ?? 'POST')} /hooks/${String(cfg.path ?? 'inbound')}`;
  }
  if (data.nodeType === 'trigger.schedule') {
    return `${String(cfg.expression ?? '0 * * * *')} (${String(cfg.timezone ?? 'UTC')})`;
  }
  if (data.nodeType === 'action.http_request') {
    return `${String(cfg.method ?? 'GET')} ${String(cfg.url ?? '')}`;
  }
  if (data.nodeType === 'logic.if') {
    return `${String(cfg.left ?? '')} ${String(cfg.operator ?? 'eq')} ${String(cfg.right ?? '')}`;
  }
  if (data.nodeType === 'logic.wait') {
    return `Delay ${String(cfg.seconds ?? 5)}s`;
  }
  if (data.nodeType === 'db.postgresql') {
    return String(cfg.query ?? 'SQL query').slice(0, 36);
  }
  return data.catalog?.description ?? data.nodeType;
}

export function RelayNodeCard({ data, selected }: NodeProps<Node<RFNodeData>>) {
  const Icon = getNodeIcon(data.catalog?.icon ?? 'circle-dot');
  const badgeClasses = getNodeBadgeClasses(data.catalog?.colorToken ?? 'slate');
  const inputs = data.catalog?.inputs ?? (data.nodeType.startsWith('trigger.') ? [] : [{ name: 'in', label: 'In' }]);
  const outputs = data.catalog?.outputs ?? [{ name: 'out', label: 'Out' }];

  const statusDot =
    data.executionStatus === 'succeeded'
      ? 'bg-success'
      : data.executionStatus === 'failed'
        ? 'bg-error'
        : data.executionStatus === 'running'
          ? 'bg-secondary-container animate-pulse'
          : 'bg-outline-variant';

  return (
    <div
      className={[
        'w-60 bg-surface-lowest rounded-md p-3.5 transition-shadow duration-100 select-none',
        selected
          ? 'ring-2 ring-primary shadow-lg'
          : 'border border-outline-variant shadow-sm hover:shadow-md',
      ].join(' ')}
    >
      {/* Input handles */}
      {inputs.map((port, idx) => {
        const topPct = inputs.length === 1 ? 50 : ((idx + 1) / (inputs.length + 1)) * 100;
        return (
          <Handle
            key={port.name}
            type="target"
            position={Position.Left}
            id={port.name}
            style={{
              top: `${topPct}%`,
              width: 10,
              height: 10,
              background: '#FFFFFF',
              border: '2px solid #005235',
            }}
          />
        );
      })}

      {/* Header */}
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`w-7 h-7 rounded shrink-0 flex items-center justify-center ${badgeClasses}`}>
            <Icon className="w-4 h-4" strokeWidth={2} />
          </span>
          <span className="font-headline text-[14px] font-semibold text-on-surface truncate">
            {data.label}
          </span>
        </div>
        {selected ? (
          <span className="px-1.5 py-0.5 rounded bg-success-container text-on-success-container text-[11px] font-medium shrink-0">
            Selected
          </span>
        ) : (
          <span className={`w-2 h-2 rounded-full shrink-0 ${statusDot}`} />
        )}
      </div>

      {/* Summary */}
      <p className="font-mono text-[11px] text-on-surface-variant truncate mb-2.5">
        {summarizeConfig(data)}
      </p>

      {/* Bottom metadata bar */}
      <div className="pt-2 border-t border-surface-container flex items-center justify-between gap-2 font-mono text-[11px] text-outline">
        <span className="capitalize truncate">{data.catalog?.category ?? 'node'}</span>
        {data.lastDurationMs !== undefined ? (
          <span className="tabular-nums text-success">{data.lastDurationMs}ms</span>
        ) : (
          <span>v{data.typeVersion}</span>
        )}
      </div>

      {/* Output handles */}
      {outputs.map((port, idx) => {
        const topPct = outputs.length === 1 ? 50 : ((idx + 1) / (outputs.length + 1)) * 100;
        return (
          <div key={port.name}>
            {outputs.length > 1 && (
              <span
                className="pointer-events-none font-mono text-[10px] text-outline bg-surface-lowest px-1 rounded"
                style={{
                  position: 'absolute',
                  right: 12,
                  top: `${topPct}%`,
                  transform: 'translateY(-50%)',
                }}
              >
                {port.label}
              </span>
            )}
            <Handle
              type="source"
              position={Position.Right}
              id={port.name}
              style={{
                top: `${topPct}%`,
                width: 10,
                height: 10,
                background: '#005235',
                border: '2px solid #FFFFFF',
              }}
            />
          </div>
        );
      })}
    </div>
  );
}
