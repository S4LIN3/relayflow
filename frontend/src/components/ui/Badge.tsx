import type { ReactNode } from 'react';

export type BadgeTone = 'neutral' | 'success' | 'danger' | 'warning' | 'info' | 'brand';

interface BadgeProps {
  tone?: BadgeTone;
  dot?: boolean;
  pulse?: boolean;
  className?: string;
  children: ReactNode;
}

const toneClasses: Record<BadgeTone, string> = {
  neutral: 'bg-neutral-bg text-neutral-text',
  success: 'bg-success-bg text-success-text',
  danger: 'bg-danger-bg text-danger-text',
  warning: 'bg-warning-bg text-warning-text',
  info: 'bg-info-bg text-info-text',
  brand: 'bg-brand-50 text-brand-700',
};

const dotClasses: Record<BadgeTone, string> = {
  neutral: 'bg-text-muted',
  success: 'bg-success-solid',
  danger: 'bg-danger-solid',
  warning: 'bg-warning-solid',
  info: 'bg-info-solid',
  brand: 'bg-brand-700',
};

export function Badge({
  tone = 'neutral',
  dot = true,
  pulse = false,
  className = '',
  children,
}: BadgeProps) {
  return (
    <span
      className={[
        'inline-flex items-center gap-1.5 h-[22px] px-2 rounded-full text-[12px] leading-4 font-medium whitespace-nowrap',
        toneClasses[tone],
        className,
      ].join(' ')}
    >
      {dot && (
        <span
          className={[
            'w-1.5 h-1.5 rounded-full shrink-0',
            dotClasses[tone],
            pulse ? 'motion-safe:animate-pulse' : '',
          ].join(' ')}
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  );
}
