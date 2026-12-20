import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  compact?: boolean;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  compact = false,
  className = '',
}: EmptyStateProps) {
  return (
    <div
      className={[
        'flex flex-col items-center justify-center text-center',
        compact ? 'py-8 px-4' : 'py-12 px-6',
        className,
      ].join(' ')}
    >
      <div className="w-10 h-10 rounded-full bg-brand-50 text-brand-700 flex items-center justify-center mb-4 shrink-0">
        {icon}
      </div>
      <h3 className="text-[15px] leading-[22px] font-semibold text-text-primary">{title}</h3>
      <p className="mt-1 text-[13px] leading-5 text-text-muted max-w-[340px]">{description}</p>
      {action && <div className="mt-4 flex flex-wrap items-center justify-center gap-2">{action}</div>}
    </div>
  );
}
