import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * MarkdownModal — full-width modal that renders a markdown attachment
 * using the MarkdownViewer shared component.
 *
 * Opened via useAppStore.openMarkdownModal(title, content, source?).
 * Triggered by AttachmentModal when the attachment name ends with ".md".
 *
 * Layout:
 *   ModalHeader  — filename + markdown icon
 *   ModalBody    — scrollable MarkdownViewer
 *   source banner (optional) — shows disk path for file-type attachments
 *   ModalFooter  — Copy raw | Close
 */
import { useCallback, useState } from 'react';
import { Modal, ModalHeader, ModalTitle, ModalBody, ModalFooter } from '@/components/shared/Modal';
import { Button } from '@/components/shared/Button';
import { MarkdownViewer } from '@/components/shared/MarkdownViewer';
import { useAppStore } from '@/stores/useAppStore';
const TITLE_ID = 'markdown-modal-title';
export function MarkdownModal() {
    const modal = useAppStore((s) => s.markdownModal);
    const closeMarkdownModal = useAppStore((s) => s.closeMarkdownModal);
    const [copied, setCopied] = useState(false);
    const isOpen = modal?.open ?? false;
    const handleCopy = useCallback(async () => {
        if (!modal)
            return;
        try {
            await navigator.clipboard.writeText(modal.content);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        }
        catch {
            // Clipboard API unavailable — silently ignore
        }
    }, [modal]);
    const handleClose = useCallback(() => {
        closeMarkdownModal();
        setCopied(false);
    }, [closeMarkdownModal]);
    if (!isOpen || !modal)
        return null;
    return (_jsxs(Modal, { open: isOpen, onClose: handleClose, labelId: TITLE_ID, maxWidth: "", className: "w-[92vw] max-w-[860px] mx-auto max-h-[90vh]", children: [_jsx(ModalHeader, { onClose: handleClose, children: _jsxs("div", { className: "flex items-center gap-2", children: [_jsx("span", { className: "material-symbols-outlined text-xl text-primary leading-none", "aria-hidden": "true", children: "description" }), _jsx(ModalTitle, { id: TITLE_ID, children: modal.title })] }) }), _jsx(ModalBody, { className: "overflow-y-auto", children: _jsxs("div", { className: "max-w-[70ch] mx-auto", children: [_jsx(MarkdownViewer, { content: modal.content, variant: "prose" }), modal.source && (_jsxs("div", { className: "flex items-start gap-2 px-3 py-2 mt-6 bg-primary-container border-l-2 border-primary rounded-r-md", children: [_jsx("span", { className: "material-symbols-outlined text-base text-primary mt-0.5 leading-none", "aria-hidden": "true", children: "info" }), _jsxs("div", { className: "flex flex-col gap-0.5", children: [_jsx("span", { className: "text-xs font-medium text-text-secondary", children: "Source File Path" }), _jsx("code", { className: "text-xs text-text-primary font-mono break-all", children: modal.source })] })] }))] }) }), _jsxs(ModalFooter, { children: [_jsx(Button, { variant: "ghost", onClick: handleClose, children: "Close" }), _jsxs(Button, { variant: "secondary", onClick: handleCopy, "aria-label": "Copy raw markdown", children: [_jsx("span", { className: "material-symbols-outlined text-base leading-none", "aria-hidden": "true", children: copied ? 'check' : 'content_copy' }), copied ? 'Copied!' : 'Copy raw'] })] })] }));
}
