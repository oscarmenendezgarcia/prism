import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * Labels as chips: type one and press Enter or a comma, remove with its ×.
 */
import { useState } from 'react';
const LABEL_MAX = 40;
const LABELS_MAX = 20;
export function LabelsInput({ labels, onChange, disabled, inputClassName = '', chipsClassName = '', id, label = 'Add a label' }) {
    const [draft, setDraft] = useState('');
    const commit = () => {
        const typed = draft.split(',').map((l) => l.trim().slice(0, LABEL_MAX)).filter(Boolean);
        setDraft('');
        const next = [...new Set([...labels, ...typed])].slice(0, LABELS_MAX);
        if (next.length !== labels.length)
            onChange(next);
    };
    return (_jsxs("div", { className: "flex flex-col gap-1.5", "data-testid": "labels-input", children: [labels.length > 0 && (_jsx("div", { className: `flex flex-wrap gap-1.5 ${chipsClassName}`, children: labels.map((label) => (_jsxs("span", { className: "inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-surface-variant text-text-secondary", children: [label, _jsx("button", { type: "button", disabled: disabled, "aria-label": `Remove label ${label}`, onClick: () => onChange(labels.filter((l) => l !== label)), className: "text-text-disabled hover:text-error disabled:opacity-40 transition-colors duration-fast", children: _jsx("span", { className: "material-symbols-outlined text-xs leading-none", "aria-hidden": "true", children: "close" }) })] }, label))) })), _jsx("input", { id: id, type: "text", value: draft, disabled: disabled, maxLength: LABEL_MAX, placeholder: `${label}…`, "aria-label": label, className: inputClassName, onChange: (e) => setDraft(e.target.value), onBlur: commit, onKeyDown: (e) => {
                    if (e.key === 'Enter' || e.key === ',') {
                        e.preventDefault();
                        commit();
                    }
                } })] }));
}
