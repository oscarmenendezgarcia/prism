import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * Attachment viewer modal with 4 states: loading, text content, file content, error.
 * ADR-002: replaces openAttachmentModal() in legacy app.js.
 * Stitch screens S-02 (loading) / S-03 (text) / S-04 (file) / S-05 (error).
 *
 * Navigation: when the task has multiple attachments, prev/next buttons allow
 * cycling through them without closing the modal.
 */
import { useState, useEffect, useCallback } from 'react';
import { Modal, ModalHeader, ModalTitle } from '@/components/shared/Modal';
import { Button } from '@/components/shared/Button';
import { MarkdownViewer } from '@/components/shared/MarkdownViewer';
import { useAppStore } from '@/stores/useAppStore';
import * as api from '@/api/client';
const TITLE_ID = 'attachment-modal-title';
function mapError(message) {
    if (message.includes('not found') || message === 'HTTP 404') {
        return { userMessage: 'Attachment not found', errorCode: 'Error 404' };
    }
    if (message.includes('does not exist on disk')) {
        return { userMessage: 'File not found on disk', errorCode: 'Error 422' };
    }
    if (message.includes('exceeds the 5 MB')) {
        return { userMessage: 'File is too large to display', errorCode: 'Error 413' };
    }
    return { userMessage: message || 'Failed to load attachment', errorCode: 'Error' };
}
/** Returns true when the attachment filename has a .md extension. */
function isMarkdownFile(name) {
    return name.toLowerCase().endsWith('.md');
}
export function AttachmentModal() {
    const modal = useAppStore((s) => s.attachmentModal);
    const closeModal = useAppStore((s) => s.closeAttachmentModal);
    const openAttachmentModal = useAppStore((s) => s.openAttachmentModal);
    const openMarkdownModal = useAppStore((s) => s.openMarkdownModal);
    const [viewState, setViewState] = useState({ kind: 'loading' });
    const isOpen = modal?.open ?? false;
    const attachments = modal?.attachments ?? [];
    const total = attachments.length;
    const currentIndex = modal?.index ?? 0;
    const hasMultiple = total > 1;
    // Load content whenever the modal opens or the current index changes
    useEffect(() => {
        if (!isOpen || !modal)
            return;
        setViewState({ kind: 'loading' });
        api.getAttachmentContent(modal.spaceId, modal.taskId, modal.index)
            .then((data) => setViewState({ kind: 'content', data }))
            .catch((err) => {
            const mapped = mapError(err.message);
            setViewState({ kind: 'error', ...mapped });
        });
    }, [isOpen, modal?.spaceId, modal?.taskId, modal?.index]);
    const navigateTo = useCallback((nextIndex) => {
        if (!modal)
            return;
        const target = attachments[nextIndex];
        if (!target)
            return;
        openAttachmentModal(modal.spaceId, modal.taskId, nextIndex, target.name, attachments);
    }, [modal, attachments, openAttachmentModal]);
    const goToPrev = useCallback(() => navigateTo(currentIndex - 1), [navigateTo, currentIndex]);
    const goToNext = useCallback(() => navigateTo(currentIndex + 1), [navigateTo, currentIndex]);
    if (!isOpen)
        return null;
    const isFileType = viewState.kind === 'content' && viewState.data.type === 'file';
    const isLinkType = viewState.kind === 'content' && viewState.data.type === 'link';
    const headerIcon = isFileType ? 'folder' : isLinkType ? 'link' : 'attach_file';
    return (_jsxs(Modal, { open: isOpen, onClose: closeModal, labelId: TITLE_ID, className: "max-w-2xl", children: [_jsx(ModalHeader, { onClose: closeModal, children: _jsxs("div", { className: "flex items-center gap-2 min-w-0", children: [_jsx("span", { className: "material-symbols-outlined text-xl text-text-secondary shrink-0", "aria-hidden": "true", children: headerIcon }), _jsx(ModalTitle, { id: TITLE_ID, className: "truncate", children: modal?.name ?? 'Attachment' }), hasMultiple && (_jsxs("span", { className: "ml-1 shrink-0 text-xs text-text-secondary tabular-nums", children: [currentIndex + 1, " / ", total] }))] }) }), _jsxs("div", { className: "px-6 py-4 min-h-[200px]", children: [viewState.kind === 'loading' && (_jsxs("div", { className: "flex flex-col items-center justify-center gap-3 py-10", children: [_jsxs("div", { className: "relative w-10 h-10", children: [_jsx("div", { className: "absolute inset-0 rounded-full border-4 border-primary/20" }), _jsx("div", { className: "absolute inset-0 rounded-full border-4 border-transparent border-t-primary animate-spin" })] }), _jsx("p", { className: "text-sm text-text-secondary", children: "Loading content..." })] })), viewState.kind === 'content' && isLinkType && (_jsxs("div", { className: "flex flex-col gap-4 py-4", children: [_jsx("p", { className: "text-sm text-text-secondary break-all font-mono", children: viewState.data.content }), _jsxs("div", { className: "flex items-center justify-between gap-3 pt-2 border-t border-border", children: [_jsx("div", {}), _jsxs("div", { className: "flex items-center gap-3", children: [_jsx(Button, { variant: "ghost", onClick: closeModal, children: "Close" }), _jsxs("a", { href: viewState.data.content, target: "_blank", rel: "noopener noreferrer", className: "inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary text-on-primary text-sm font-medium hover:bg-primary/90 transition-colors focus:outline-hidden focus:ring-2 focus:ring-primary", children: [_jsx("span", { className: "material-symbols-outlined text-base leading-none", "aria-hidden": "true", children: "open_in_new" }), "Open in new tab"] })] })] })] })), viewState.kind === 'content' && !isLinkType && (_jsxs("div", { className: "flex flex-col gap-3", children: [isMarkdownFile(modal?.name ?? '') ? (_jsx("div", { className: "border border-border rounded-md overflow-hidden", children: _jsx("div", { className: "p-4 overflow-auto max-h-96 bg-surface", children: _jsx(MarkdownViewer, { content: viewState.data.content }) }) })) : (_jsx("div", { className: "border border-border rounded-md overflow-hidden", children: _jsx("pre", { className: "p-4 text-xs font-mono text-text-primary overflow-auto max-h-96 whitespace-pre-wrap break-words bg-surface", children: viewState.data.content }) })), viewState.data.type === 'file' && viewState.data.source && (_jsxs("div", { className: "flex items-start gap-2 px-3 py-2 bg-primary-container border-l-2 border-primary rounded-r-md", children: [_jsx("span", { className: "material-symbols-outlined text-base text-primary mt-0.5 leading-none", "aria-hidden": "true", children: "info" }), _jsxs("div", { className: "flex flex-col gap-0.5", children: [_jsx("span", { className: "text-xs font-medium text-text-secondary", children: "Source File Path" }), _jsx("code", { className: "text-xs text-text-primary font-mono break-all", children: viewState.data.source })] })] })), _jsxs("div", { className: "flex items-center justify-between gap-3 pt-2 border-t border-border", children: [hasMultiple ? (_jsxs("div", { className: "flex items-center gap-1", children: [_jsx(Button, { variant: "icon", onClick: goToPrev, disabled: currentIndex === 0, "aria-label": "Previous attachment", title: "Previous attachment", children: _jsx("span", { className: "material-symbols-outlined text-base leading-none", "aria-hidden": "true", children: "chevron_left" }) }), _jsx(Button, { variant: "icon", onClick: goToNext, disabled: currentIndex === total - 1, "aria-label": "Next attachment", title: "Next attachment", children: _jsx("span", { className: "material-symbols-outlined text-base leading-none", "aria-hidden": "true", children: "chevron_right" }) })] })) : (_jsx("div", {})), _jsxs("div", { className: "flex items-center gap-3", children: [_jsx(Button, { variant: "ghost", onClick: closeModal, children: "Close" }), isMarkdownFile(modal?.name ?? '') ? (_jsxs(Button, { variant: "primary", onClick: () => {
                                                    if (viewState.kind === 'content') {
                                                        openMarkdownModal(modal?.name ?? 'Document', viewState.data.content, viewState.data.source);
                                                        closeModal();
                                                    }
                                                }, children: [_jsx("span", { className: "material-symbols-outlined text-base leading-none", "aria-hidden": "true", children: "open_in_full" }), "View full"] })) : (_jsx(Button, { variant: "primary", onClick: () => {
                                                    if (viewState.kind === 'content') {
                                                        navigator.clipboard.writeText(viewState.data.content).catch(() => { });
                                                    }
                                                }, children: "Copy" }))] })] })] })), viewState.kind === 'error' && (_jsxs("div", { className: "flex flex-col items-center text-center gap-3 py-6", children: [_jsx("span", { className: "material-symbols-outlined text-4xl text-error icon-filled", "aria-hidden": "true", children: "warning" }), _jsx("h4", { className: "text-sm font-semibold text-text-primary", children: viewState.userMessage }), _jsx("span", { className: "px-2 py-0.5 text-xs font-medium text-error bg-error-container border border-error/30 rounded-xs", children: viewState.errorCode }), _jsx("p", { className: "text-sm text-text-secondary", children: "The file referenced by this attachment could not be loaded from the server." }), _jsx("hr", { className: "w-full border-border" }), _jsx("p", { className: "text-sm text-text-secondary", children: "Contact the agent that created this attachment to re-upload it." }), _jsx(Button, { variant: "ghost", onClick: closeModal, children: "Close" })] }))] })] }));
}
