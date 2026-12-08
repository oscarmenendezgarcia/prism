import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { createPortal } from 'react-dom';
import { useToast, useToastLeaving } from '@/stores/useAppStore';
const TOAST_CONFIG = {
    success: {
        bgClass: 'bg-success',
        iconClass: 'text-white',
        icon: 'check_circle',
        role: 'status',
        ariaLive: 'polite',
    },
    error: {
        bgClass: 'bg-error',
        iconClass: 'text-white',
        icon: 'cancel',
        role: 'alert',
        ariaLive: 'assertive',
    },
    info: {
        bgClass: 'bg-primary',
        iconClass: 'text-white',
        icon: 'info',
        role: 'status',
        ariaLive: 'polite',
    },
};
export function Toast() {
    const toast = useToast();
    const leaving = useToastLeaving();
    if (!toast)
        return null;
    const config = TOAST_CONFIG[toast.type ?? 'success'];
    return createPortal(_jsxs("div", { role: config.role, "aria-live": config.ariaLive, "data-leaving": leaving, className: `fixed top-4 left-1/2 z-[200] flex items-center gap-3 px-4 py-3 rounded-lg text-white text-sm font-medium shadow-xl max-w-[400px] ${config.bgClass} ${leaving ? 'animate-toast-out' : 'animate-toast-in'}`, children: [_jsx("span", { className: `material-symbols-outlined text-lg leading-none flex-shrink-0 icon-filled ${config.iconClass}`, "aria-hidden": "true", children: config.icon }), _jsx("span", { className: "flex-1", children: toast.message }), toast.action && (_jsx("button", { onClick: toast.action.onClick, className: "shrink-0 px-2.5 py-1 rounded bg-white/20 hover:bg-white/30 transition-colors text-xs font-semibold", children: toast.action.label }))] }), document.body);
}
