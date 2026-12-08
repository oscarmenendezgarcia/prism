import { jsxs as _jsxs, jsx as _jsx } from "react/jsx-runtime";
/**
 * Someone else changed a field while this person was editing it. Nothing is lost until they
 * choose: only when two people touch the same field does it come to this.
 */
import { Button } from '@/components/shared/Button';
import { Modal } from '@/components/shared/Modal';
import { useAppStore } from '@/stores/useAppStore';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
const TEXT = 'p-3 rounded-lg border border-border text-sm text-text-primary whitespace-pre-wrap break-words';
export function EditConflictDialog() {
    const conflict = useAppStore((s) => s.editConflict);
    const resolve = useAppStore((s) => s.resolveConflict);
    if (!conflict)
        return null;
    const who = conflict.by ?? 'Someone';
    return (_jsx(Modal, { open: true, role: "alertdialog", onClose: () => resolve('keep-editing'), title: "Edit conflict", maxWidth: "max-w-3xl", children: _jsxs("div", { className: "p-5 flex flex-col max-h-[85dvh]", "data-testid": "edit-conflict", children: [_jsxs("h2", { className: "text-lg font-semibold text-text-primary", children: [who, " changed the ", conflict.field, " while you were editing"] }), _jsxs("p", { className: "mt-1 text-sm text-text-secondary", children: [conflict.key ?? 'This issue', conflict.at ? ` · ${formatRelativeTime(conflict.at)}` : '', ". Nothing is lost until you choose."] }), _jsxs("div", { className: "mt-4 flex-1 min-h-0 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-3", children: [_jsxs("div", { children: [_jsx("p", { className: "mb-1 text-xs font-semibold text-text-secondary", children: "Yours" }), _jsx("div", { className: TEXT, "data-testid": "conflict-mine", children: conflict.mine })] }), _jsxs("div", { children: [_jsx("p", { className: "mb-1 text-xs font-semibold text-text-secondary", children: conflict.by ? `${who}'s` : 'Theirs' }), _jsx("div", { className: TEXT, "data-testid": "conflict-theirs", children: conflict.theirs })] })] }), _jsxs("div", { className: "mt-4 flex-shrink-0 flex flex-wrap justify-end gap-2", children: [_jsx(Button, { variant: "ghost", size: "sm", onClick: () => resolve('keep-editing'), children: "Keep editing" }), _jsx(Button, { variant: "secondary", size: "sm", onClick: () => resolve('theirs'), children: "Use theirs" }), _jsx(Button, { variant: "primary", size: "sm", onClick: () => resolve('mine'), children: "Save mine" })] })] }) }));
}
