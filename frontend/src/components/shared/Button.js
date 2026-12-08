import { jsx as _jsx } from "react/jsx-runtime";
// Shape + behaviour shared by all non-icon variants. Size and colour are layered
// separately so a size override never collides with colour utilities.
const base = 'inline-flex items-center rounded-lg font-medium transition-ui duration-fast ease-default disabled:cursor-not-allowed';
const sizeClasses = {
    md: 'gap-2 px-4 py-2 text-sm',
    sm: 'gap-1.5 px-2.5 h-8 text-xs',
};
const variantClasses = {
    primary: 'bg-primary text-on-primary shadow-[0_2px_8px_-2px] shadow-primary/30 hover:bg-primary-hover hover:shadow-[0_4px_12px_-3px] hover:shadow-primary/40 active:bg-primary-active active:scale-[0.97] disabled:bg-surface-variant disabled:text-text-disabled disabled:opacity-50 disabled:shadow-none',
    secondary: 'bg-surface-variant text-text-secondary border border-border hover:bg-surface disabled:bg-surface-variant disabled:text-text-disabled disabled:opacity-50',
    ghost: 'bg-transparent text-primary hover:bg-primary/[0.10] disabled:bg-transparent disabled:text-slate-400',
    tonal: 'bg-primary/[0.12] text-primary hover:bg-primary/[0.20] disabled:bg-surface-variant disabled:text-text-disabled disabled:opacity-50',
    outlined: 'bg-transparent text-primary border border-border hover:bg-primary/[0.08] disabled:border-border disabled:text-text-disabled disabled:opacity-50',
    danger: 'bg-error text-white hover:bg-error-hover active:scale-[0.97] disabled:bg-surface-variant disabled:text-text-disabled disabled:opacity-50',
};
// Icon variant is fixed-size (32px) and self-contained — size prop does not apply.
const iconClasses = 'inline-flex items-center justify-center w-8 h-8 rounded-lg text-text-secondary hover:bg-surface-variant hover:text-primary disabled:opacity-40 disabled:cursor-not-allowed transition-ui duration-fast ease-default text-base leading-none';
export function Button({ variant = 'primary', size = 'md', className = '', children, ...props }) {
    const classes = variant === 'icon'
        ? iconClasses
        : `${base} ${sizeClasses[size]} ${variantClasses[variant]}`;
    return (_jsx("button", { className: `${classes} ${className}`.trim(), ...props, children: children }));
}
