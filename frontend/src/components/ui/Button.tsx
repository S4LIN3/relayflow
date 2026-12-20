import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'link';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
}

const variantStyles: Record<ButtonVariant, string> = {
  primary:
    'bg-brand-700 text-text-on-brand hover:bg-brand-600 active:bg-brand-800 border border-transparent shadow-xs',
  secondary:
    'bg-surface text-text-primary border border-border-strong hover:bg-hover active:bg-subtle shadow-xs',
  ghost:
    'bg-transparent text-text-secondary border border-transparent hover:bg-subtle hover:text-text-primary',
  danger:
    'bg-danger-solid text-text-on-brand border border-transparent hover:opacity-95 active:opacity-90 shadow-xs',
  link: 'bg-transparent text-brand-700 border border-transparent hover:underline px-0 h-auto',
};

const sizeStyles: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-[13px] leading-5 gap-1.5 rounded-sm',
  md: 'h-[38px] px-4 text-[14px] leading-5 gap-2 rounded-md',
  lg: 'h-11 px-5 text-[14px] leading-5 gap-2 rounded-md',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'secondary',
    size = 'md',
    loading = false,
    disabled = false,
    icon,
    className = '',
    children,
    type = 'button',
    ...props
  },
  ref,
) {
  const isDisabled = disabled || loading;
  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      className={[
        'inline-flex items-center justify-center font-medium transition-colors duration-fast ease-standard whitespace-nowrap select-none',
        'disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none',
        variant === 'link' ? variantStyles.link : `${variantStyles[variant]} ${sizeStyles[size]}`,
        className,
      ].join(' ')}
      {...props}
    >
      {loading ? <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" /> : icon}
      {children}
    </button>
  );
});
