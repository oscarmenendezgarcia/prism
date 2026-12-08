import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * Delete space confirmation dialog.
 * Fetches task count and shows danger-styled confirmation.
 * ADR-002: replaces #space-delete-overlay in legacy spaces.js.
 */
import { useState, useEffect } from 'react';
import { Modal, ModalBody } from '@/components/shared/Modal';
import { Button } from '@/components/shared/Button';
import { useAppStore } from '@/stores/useAppStore';
import * as api from '@/api/client';
const TITLE_ID = 'space-delete-title';
export function DeleteSpaceDialog() {
    const dialog = useAppStore((s) => s.deleteSpaceDialog);
    const closeDialog = useAppStore((s) => s.closeDeleteSpaceDialog);
    const deleteSpace = useAppStore((s) => s.deleteSpace);
    const spaces = useAppStore((s) => s.spaces);
    const [taskCount, setTaskCount] = useState(null);
    const [submitting, setSubmitting] = useState(false);
    const isOpen = dialog?.open ?? false;
    const spaceId = dialog?.spaceId ?? '';
    const space = spaces.find((s) => s.id === spaceId);
    // Fetch task count whenever dialog opens
    useEffect(() => {
        if (!isOpen || !spaceId)
            return;
        setTaskCount(null);
        setSubmitting(false);
        api.getColumnTotals(spaceId).then((totals) => {
            setTaskCount(Object.values(totals).reduce((sum, n) => sum + n, 0));
        }).catch(() => setTaskCount(null));
    }, [isOpen, spaceId]);
    async function handleConfirm() {
        if (!spaceId)
            return;
        setSubmitting(true);
        try {
            await deleteSpace(spaceId);
            closeDialog();
        }
        catch {
            // Error toast shown by store
            setSubmitting(false);
        }
    }
    return (_jsx(Modal, { open: isOpen, onClose: closeDialog, labelId: TITLE_ID, role: "alertdialog", children: _jsxs(ModalBody, { className: "flex flex-col items-center text-center gap-4 py-8", children: [_jsx("span", { className: "material-symbols-outlined text-5xl text-error icon-filled", "aria-hidden": "true", children: "delete_forever" }), _jsxs("h2", { id: TITLE_ID, className: "text-lg font-semibold text-text-primary", children: ["Delete \u201C", space?.name ?? '', "\u201D?"] }), _jsx("p", { className: "text-sm text-text-secondary", children: "This will permanently delete the space and all its tasks. This action cannot be undone." }), taskCount !== null && taskCount > 0 && (_jsxs("div", { className: "flex items-center gap-2 text-sm text-info bg-info-container px-4 py-2 rounded-md w-full justify-center", children: [_jsx("span", { className: "material-symbols-outlined text-base leading-none", "aria-hidden": "true", children: "info" }), taskCount, " task", taskCount !== 1 ? 's' : '', " will be deleted."] })), _jsxs("div", { className: "flex items-center gap-3 w-full justify-center mt-2", children: [_jsx(Button, { variant: "ghost", onClick: closeDialog, disabled: submitting, children: "Cancel" }), _jsx(Button, { variant: "danger", onClick: handleConfirm, disabled: submitting, children: submitting ? 'Deleting...' : 'Delete' })] })] }) }));
}
