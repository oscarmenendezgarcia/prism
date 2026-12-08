import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
/**
 * Filters kept for later: choose one to apply it, and save, rename or delete them.
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import * as api from '@/api/client';
import { Button } from '@/components/shared/Button';
import { Modal, ModalTitle } from '@/components/shared/Modal';
import { useAppStore } from '@/stores/useAppStore';
import { useCanEdit } from '@/stores/useAuthStore';
import { cleanFilters, hasFilters } from '@/utils/issueFilters';
const NAME_MAX = 80;
/** The same filters, whatever order their values were chosen in. */
function sameFilters(a, b) {
    const canonical = (filters) => JSON.stringify(Object.entries(cleanFilters(filters))
        .map(([field, value]) => [field, Array.isArray(value) ? [...value].sort() : value])
        .sort(([x], [y]) => String(x).localeCompare(String(y))));
    return canonical(a) === canonical(b);
}
/** A name, and for a new one who can see it. */
function SaveDialog({ title, initialName, initialShared, showShared, busy, error, onSave, onClose }) {
    const [name, setName] = useState(initialName);
    const [shared, setShared] = useState(initialShared);
    const labelId = useId();
    return (_jsxs(Modal, { open: true, onClose: onClose, labelId: labelId, maxWidth: "max-w-sm", children: [_jsx("div", { className: "px-4 pt-4", children: _jsx(ModalTitle, { id: labelId, children: title }) }), _jsxs("form", { className: "flex flex-col gap-3 p-4", onSubmit: (e) => {
                    e.preventDefault();
                    if (name.trim())
                        onSave(name.trim(), shared);
                }, children: [_jsxs("label", { className: "flex flex-col gap-1 text-xs font-medium text-text-secondary", children: ["Name", _jsx("input", { autoFocus: true, value: name, maxLength: NAME_MAX, onChange: (e) => setName(e.target.value), "data-testid": "saved-filter-name", className: "h-9 px-2 rounded-md border border-border bg-surface text-sm font-normal text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/50" })] }), showShared && (_jsxs("fieldset", { className: "flex flex-col gap-1", children: [_jsx("legend", { className: "mb-1 text-xs font-medium text-text-secondary", children: "Who can see it" }), _jsxs("label", { className: "flex items-center gap-2 text-sm text-text-primary cursor-pointer", children: [_jsx("input", { type: "radio", name: "saved-filter-who", checked: !shared, onChange: () => setShared(false), className: "accent-primary" }), "Only me"] }), _jsxs("label", { className: "flex items-center gap-2 text-sm text-text-primary cursor-pointer", children: [_jsx("input", { type: "radio", name: "saved-filter-who", checked: shared, onChange: () => setShared(true), "data-testid": "saved-filter-team", className: "accent-primary" }), "The whole team"] }), shared && _jsx("p", { className: "text-xs text-text-secondary", children: "Only you or an admin can change it." })] })), error && _jsx("p", { role: "alert", className: "text-xs text-error", children: error }), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { type: "button", variant: "ghost", size: "sm", onClick: onClose, children: "Cancel" }), _jsx(Button, { type: "submit", variant: "primary", size: "sm", disabled: busy || !name.trim(), children: "Save" })] })] })] }));
}
export function SavedFilters({ open, onOpenChange }) {
    const activeSpaceId = useAppStore((s) => s.activeSpaceId);
    const filters = useAppStore((s) => s.filters);
    const setFilters = useAppStore((s) => s.setFilters);
    const showToast = useAppStore((s) => s.showToast);
    const canEdit = useCanEdit();
    const [saved, setSaved] = useState([]);
    const [loadState, setLoadState] = useState('loading');
    const [appliedId, setAppliedId] = useState(null);
    const [dialog, setDialog] = useState(null);
    const [deleting, setDeleting] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const rootRef = useRef(null);
    const buttonRef = useRef(null);
    const spaceRef = useRef(activeSpaceId);
    spaceRef.current = activeSpaceId;
    const requests = useRef(0);
    const load = useCallback(async () => {
        const request = ++requests.current;
        const asked = spaceRef.current;
        try {
            const found = await api.getSavedFilters(asked);
            // Only the last one asked: an earlier answer could bring back what was just deleted.
            if (request !== requests.current)
                return;
            setSaved(found);
            setLoadState('loaded');
        }
        catch {
            if (request === requests.current)
                setLoadState('failed');
        }
    }, []);
    useEffect(() => { setSaved([]); setLoadState('loading'); setAppliedId(null); void load(); }, [activeSpaceId, load]);
    useEffect(() => {
        if (!open)
            return;
        void load();
        const onPointer = (e) => {
            if (!rootRef.current?.contains(e.target))
                onOpenChange(false);
        };
        const onKey = (e) => {
            if (e.key !== 'Escape')
                return;
            onOpenChange(false);
            buttonRef.current?.focus();
        };
        document.addEventListener('pointerdown', onPointer);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('pointerdown', onPointer);
            document.removeEventListener('keydown', onKey);
        };
    }, [open, load, onOpenChange]);
    const closeDialog = () => {
        setDialog(null);
        setError(null);
        buttonRef.current?.focus();
    };
    const onSave = async (name, shared) => {
        setBusy(true);
        setError(null);
        try {
            const { renaming } = dialog ?? {};
            if (renaming)
                await api.updateSavedFilter(activeSpaceId, renaming.id, renaming.mine ? { name, shared } : { name });
            else
                await api.createSavedFilter(activeSpaceId, { name, shared, filters });
            closeDialog();
            showToast(dialog?.renaming ? 'Filter renamed' : 'Filter saved');
            await load();
        }
        catch (err) {
            // In the dialog, which stays open with what was typed.
            setError(err.message);
            void load();
        }
        finally {
            setBusy(false);
        }
    };
    const onDelete = async (one) => {
        setBusy(true);
        try {
            await api.deleteSavedFilter(activeSpaceId, one.id);
            showToast('Filter deleted');
            setDeleting(null);
            buttonRef.current?.focus();
            await load();
        }
        catch (err) {
            showToast(err.message, 'error');
            await load();
        }
        finally {
            setBusy(false);
        }
    };
    // Which one was chosen, if two say the same. Otherwise the first that says this.
    const matching = saved.filter((one) => sameFilters(one.filters, filters));
    const current = matching.find((one) => one.id === appliedId) ?? matching[0];
    const filtering = hasFilters(filters);
    return (_jsxs("div", { ref: rootRef, className: "relative flex-shrink-0", children: [_jsxs("button", { ref: buttonRef, type: "button", onClick: () => { onOpenChange(!open); setDeleting(null); }, "aria-expanded": open, "aria-haspopup": "dialog", "aria-label": current ? `Saved filters: ${current.name}` : 'Saved filters', "data-testid": "saved-filters-button", className: `flex items-center gap-1 h-7 px-2 rounded-md border text-xs font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 transition-colors duration-fast ${current
                    ? 'bg-primary/15 border-primary/40 text-primary'
                    : 'bg-surface border-border text-text-secondary hover:border-primary/30 hover:text-text-primary'}`, children: [_jsx("span", { className: "material-symbols-outlined text-base leading-none", "aria-hidden": "true", children: "bookmark" }), _jsx("span", { className: "hidden sm:inline max-w-[9rem] truncate", children: current?.name ?? 'Saved' })] }), open && (_jsxs("div", { role: "dialog", "aria-label": "Saved filters", "data-testid": "saved-filters-panel", className: "fixed sm:absolute inset-x-2 sm:inset-x-auto top-[9.5rem] sm:top-9 sm:left-0 z-40 sm:w-72 max-h-[calc(100vh-10rem)] sm:max-h-[70vh] overflow-y-auto p-1 rounded-lg border border-border bg-surface-elevated shadow-lg", children: [saved.length === 0 && loadState !== 'loading' && (_jsx("p", { className: "px-2 py-3 text-xs text-text-secondary", children: loadState === 'failed'
                            ? 'They could not be loaded.'
                            : filtering ? 'None yet. Save the filters you have on.' : 'None yet. Choose some filters, then save them here.' })), _jsx("ul", { children: saved.map((one) => (_jsx("li", { "data-testid": "saved-filter", className: "flex items-center gap-1 min-h-8 rounded hover:bg-surface-variant", children: deleting === one.id ? (_jsxs("div", { className: "flex flex-1 min-w-0 items-center gap-1 pl-2 py-1", "data-testid": "saved-filter-confirm", children: [_jsxs("span", { className: "flex-1 min-w-0 text-xs text-text-primary", children: ["Delete \u201C", one.name, "\u201D", one.shared ? ' for the whole team' : '', "?"] }), _jsx(Button, { autoFocus: true, variant: "ghost", size: "sm", onClick: () => { setDeleting(null); buttonRef.current?.focus(); }, children: "Keep" }), _jsx(Button, { variant: "danger", size: "sm", disabled: busy, onClick: () => void onDelete(one), children: "Delete" })] })) : (_jsxs(_Fragment, { children: [_jsxs("button", { type: "button", onClick: () => { setFilters(one.filters); setAppliedId(one.id); onOpenChange(false); buttonRef.current?.focus(); }, className: `flex flex-1 min-w-0 items-center gap-1.5 h-8 pl-2 text-left text-xs rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${one === current ? 'font-medium text-primary' : 'text-text-primary'}`, children: [_jsx("span", { className: "truncate", children: one.name }), one.shared && _jsx("span", { className: "flex-shrink-0 text-[11px] text-text-secondary", children: "Team" })] }), one.canChange && (_jsxs(_Fragment, { children: [_jsx("button", { type: "button", "aria-label": `Rename ${one.name}`, onClick: () => { onOpenChange(false); setError(null); setDialog({ renaming: one }); }, className: "flex items-center justify-center w-7 h-7 flex-shrink-0 rounded text-text-secondary hover:text-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50", children: _jsx("span", { className: "material-symbols-outlined text-base leading-none", "aria-hidden": "true", children: "edit" }) }), _jsx("button", { type: "button", "aria-label": `Delete ${one.name}`, onClick: () => setDeleting(one.id), className: "flex items-center justify-center w-7 h-7 flex-shrink-0 rounded text-text-secondary hover:text-error focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50", children: _jsx("span", { className: "material-symbols-outlined text-base leading-none", "aria-hidden": "true", children: "delete" }) })] }))] })) }, one.id))) }), filtering && (_jsxs("button", { type: "button", onClick: () => { onOpenChange(false); setError(null); setDialog({}); }, "data-testid": "save-filter", className: "flex items-center gap-1.5 w-full h-8 mt-1 px-2 rounded border-t border-border-subtle text-left text-xs font-medium text-primary hover:bg-surface-variant focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50", children: [_jsx("span", { className: "material-symbols-outlined text-base leading-none", "aria-hidden": "true", children: "add" }), "Save current filters"] }))] })), dialog && (_jsx(SaveDialog, { title: dialog.renaming ? 'Edit filter' : 'Save filter', initialName: dialog.renaming?.name ?? '', initialShared: dialog.renaming?.shared ?? false, showShared: canEdit && (!dialog.renaming || dialog.renaming.mine), busy: busy, error: error, onSave: (name, shared) => void onSave(name, shared), onClose: closeDialog }))] }));
}
