import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * App header — brand, search, theme, and New issue.
 */
import { Button } from '@/components/shared/Button';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { UserMenu } from '@/components/layout/UserMenu';
import { useAppStore } from '@/stores/useAppStore';
import { useCanEdit } from '@/stores/useAuthStore';
// The global-search shortcut binds metaKey || ctrlKey (App.tsx), so it fires on both
// platforms. Show the matching modifier label: ⌘K on macOS, Ctrl K elsewhere.
const IS_MAC = typeof navigator !== 'undefined' &&
    /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent || '');
const SEARCH_HINT = IS_MAC ? '⌘K' : 'Ctrl K';
const SEARCH_LABEL = `Search tasks (${SEARCH_HINT})`;
export function Header() {
    const openCreateModal = useAppStore((s) => s.openCreateModal);
    const openGlobalSearch = useAppStore((s) => s.openGlobalSearch);
    const canEdit = useCanEdit();
    return (_jsxs("header", { className: "flex items-center justify-between h-header px-6 bg-surface-elevated glass-heavy border-b border-border sticky top-0 z-[100]", children: [_jsxs("div", { className: "flex items-center gap-2 flex-shrink-0", children: [_jsx("div", { className: "w-7 h-7 flex items-center justify-center rounded-lg bg-primary/10", children: _jsx("span", { className: "text-primary text-sm font-bold leading-none select-none", children: "\u25C6" }) }), _jsx("h1", { className: "text-lg font-semibold text-text-primary tracking-tight", children: "Prism" })] }), _jsx("div", { className: "md:hidden w-px h-6 bg-border/60 mx-2 flex-shrink-0", "aria-hidden": "true" }), _jsx("button", { type: "button", onClick: openGlobalSearch, "aria-label": SEARCH_LABEL, className: "md:hidden w-9 h-9 flex items-center justify-center rounded-lg flex-shrink-0\n          text-text-secondary hover:text-text-primary hover:bg-surface-variant\n          active:scale-95 motion-reduce:active:scale-100\n          focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary\n          transition-[color,background-color,transform] duration-fast ease-default", children: _jsx("span", { className: "material-symbols-outlined text-[20px] leading-none", "aria-hidden": "true", children: "search" }) }), _jsx("div", { className: "flex flex-1 min-w-0 items-center justify-center gap-3 px-6 lg:px-8", children: _jsxs("button", { type: "button", onClick: openGlobalSearch, "aria-label": SEARCH_LABEL, className: "hidden md:flex flex-1 min-w-0 max-w-2xl items-center gap-2 px-3 h-9\n            bg-surface border border-border rounded-lg\n            hover:border-primary/40 hover:bg-surface-elevated\n            active:scale-[0.99] motion-reduce:active:scale-100\n            focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary\n            transition-[background-color,border-color,transform] duration-fast ease-default cursor-pointer group", children: [_jsx("span", { className: "material-symbols-outlined text-[20px] leading-none text-text-secondary group-hover:text-text-primary shrink-0\n              transition-colors duration-fast ease-default", "aria-hidden": "true", children: "search" }), _jsx("span", { className: "flex-1 text-[13px] text-text-disabled group-hover:text-text-secondary text-left select-none\n            transition-colors duration-fast ease-default", children: "Search\u2026" }), _jsx("kbd", { className: "inline-flex items-center px-1.5 py-0.5\n              text-[10px] font-mono text-text-disabled\n              border border-border rounded\n              bg-surface-variant shrink-0", "aria-hidden": "true", children: SEARCH_HINT })] }) }), _jsxs("div", { className: "flex items-center gap-2 flex-shrink-0", children: [_jsx(ThemeToggle, {}), canEdit && (_jsxs(Button, { variant: "primary", onClick: openCreateModal, "aria-label": "Add new issue", children: [_jsx("span", { className: "material-symbols-outlined text-lg leading-none", "aria-hidden": "true", children: "add" }), _jsx("span", { className: "hidden sm:inline", children: "New issue" })] })), _jsx(UserMenu, {})] })] }));
}
