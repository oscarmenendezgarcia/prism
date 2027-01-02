/**
 * Button component with 8 variants for the Apple-inspired design system.
 * ADR-002: replaces .btn .btn-primary etc. CSS classes.
 * ADR-003 §8.6: bg-error token for danger, icon variant w-8 h-8, no hardcoded hex.
 * Every variant gives way when pressed (`press`: scale 0.97, 100ms ease-out), not only the filled ones.
 */

import React from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'ghost-danger' | 'icon' | 'tonal' | 'outlined';
type ButtonSize = 'sm' | 'md';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  ref?: React.Ref<HTMLButtonElement>;
  /**
   * 'md' (default) = h-control (36px) pill, text-sm.
   * 'sm' = compact h-8 px-2.5 text-xs for dense/contextual actions (panel
   * headers) that should align with the 32px icon buttons. Ignored by the
   * `icon` variant (already fixed at 32px).
   */
  size?: ButtonSize;
  children: React.ReactNode;
}

// Shape + behaviour shared by all non-icon variants. Size and colour are layered
// separately so a size override never collides with colour utilities.
// «B · Papel»: every button is a pill. The only filled one on a screen is the primary.
const base =
  'inline-flex items-center justify-center rounded-full whitespace-nowrap press disabled:cursor-not-allowed focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background';

const sizeClasses: Record<ButtonSize, string> = {
  md: 'gap-1 h-control px-4 text-sm',
  sm: 'gap-1.5 px-3 h-8 text-xs',
};

const variantClasses: Record<Exclude<ButtonVariant, 'icon'>, string> = {
  primary:
    'bg-primary text-on-primary font-bold hover:bg-primary-hover active:bg-primary-active disabled:bg-surface-variant disabled:text-text-disabled disabled:opacity-50',
  secondary:
    'font-semibold bg-surface-variant text-text-primary hover:bg-border disabled:bg-surface-variant disabled:text-text-disabled disabled:opacity-50',
  ghost:
    'font-semibold bg-transparent text-text-primary hover:bg-surface-variant disabled:bg-transparent disabled:text-text-disabled',
  tonal:
    'font-semibold bg-primary-container text-on-primary-container hover:bg-primary/[0.20] disabled:bg-surface-variant disabled:text-text-disabled disabled:opacity-50',
  outlined:
    'font-semibold bg-transparent text-text-primary border border-border hover:bg-surface-variant disabled:border-border disabled:text-text-disabled disabled:opacity-50',
  danger:
    'font-semibold bg-error text-surface hover:bg-error-hover disabled:bg-surface-variant disabled:text-text-disabled disabled:opacity-50',
  // What opens the question, where nothing is deleted yet.
  'ghost-danger':
    'font-semibold bg-transparent text-error hover:bg-error-container disabled:bg-transparent disabled:text-text-disabled',
};

// Icon variant is fixed-size (32px) and self-contained — size prop does not apply.
const iconClasses =
  'inline-flex items-center justify-center w-8 h-8 rounded-full text-text-secondary hover:bg-surface-variant hover:text-text-primary disabled:opacity-40 disabled:cursor-not-allowed press text-base leading-none focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary';

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...props
}: ButtonProps) {
  const classes =
    variant === 'icon'
      ? iconClasses
      : `${base} ${sizeClasses[size]} ${variantClasses[variant]}`;
  return (
    <button
      className={`${classes} ${className}`.trim()}
      {...props}
    >
      {children}
    </button>
  );
}
