import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * Create task modal — form with title, type, assigned, description.
 * ADR-002: replaces the #modal-overlay static HTML + form logic in legacy app.js.
 */
import { useState, useEffect, useRef } from 'react';
import { Modal, ModalHeader, ModalTitle, ModalBody, ModalFooter } from '@/components/shared/Modal';
import { Button } from '@/components/shared/Button';
import { LabelsInput } from '@/components/shared/LabelsInput';
import { AssigneeSelect } from '@/components/shared/AssigneeSelect';
import { useAppStore } from '@/stores/useAppStore';
import { PRIORITIES, TYPES } from '@/utils/issues';
const TITLE_MAX = 200;
const TITLE_ID = 'create-task-modal-title';
const errorClass = 'text-xs text-error mt-1';
const hintClass = 'text-xs text-text-secondary mt-1';
const labelClass = 'block text-sm font-medium text-text-primary mb-1.5';
export function CreateTaskModal() {
    const open = useAppStore((s) => s.createModalOpen);
    const closeModal = useAppStore((s) => s.closeCreateModal);
    const createTask = useAppStore((s) => s.createTask);
    const epics = useAppStore((s) => s.epics);
    const [title, setTitle] = useState('');
    const [type, setType] = useState('');
    const [assigned, setAssigned] = useState('');
    const [priority, setPriority] = useState('medium');
    const [epicId, setEpicId] = useState('');
    const [labels, setLabels] = useState([]);
    const [dueDate, setDueDate] = useState('');
    const [description, setDescription] = useState('');
    const [titleError, setTitleError] = useState('');
    const [typeError, setTypeError] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const titleRef = useRef(null);
    // Reset form when modal reopens
    useEffect(() => {
        if (open) {
            setTitle('');
            setType('');
            setAssigned('');
            setPriority('medium');
            setEpicId('');
            setLabels([]);
            setDueDate('');
            setDescription('');
            setTitleError('');
            setTypeError('');
            setSubmitting(false);
            setTimeout(() => titleRef.current?.focus(), 50);
        }
    }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
    function validate() {
        let valid = true;
        const trimmed = title.trim();
        if (!trimmed) {
            setTitleError('Title is required');
            valid = false;
        }
        else if (trimmed.length > TITLE_MAX) {
            setTitleError(`Title must not exceed ${TITLE_MAX} characters`);
            valid = false;
        }
        else {
            setTitleError('');
        }
        if (!type) {
            setTypeError('Type is required');
            valid = false;
        }
        else {
            setTypeError('');
        }
        return valid;
    }
    async function handleSubmit(e) {
        e.preventDefault();
        if (!validate())
            return;
        const payload = {
            title: title.trim(),
            type: type,
            priority,
        };
        // Only include optional fields when non-empty (never send null)
        if (assigned.trim())
            payload.assigned = assigned.trim();
        const desc = description.trim();
        if (desc)
            payload.description = desc;
        if (epicId && type !== 'epic')
            payload.parentId = epicId;
        if (labels.length > 0)
            payload.labels = labels;
        if (dueDate)
            payload.dueDate = dueDate;
        setSubmitting(true);
        try {
            await createTask(payload);
            // Modal is closed by the store action on success
        }
        catch {
            // Error toast shown by store; just re-enable the submit button
            setSubmitting(false);
        }
    }
    const baseInputClass = 'w-full bg-surface border border-border rounded-lg px-3 py-2 text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary transition-ui duration-fast text-sm';
    return (_jsx(Modal, { open: open, onClose: closeModal, labelId: TITLE_ID, children: _jsxs("form", { onSubmit: handleSubmit, noValidate: true, children: [_jsx(ModalHeader, { onClose: closeModal, children: _jsx(ModalTitle, { id: TITLE_ID, children: "New issue" }) }), _jsxs(ModalBody, { className: "flex flex-col gap-4", children: [_jsxs("div", { children: [_jsxs("label", { htmlFor: "input-title", className: labelClass, children: ["Title ", _jsx("span", { className: "text-error", children: "*" })] }), _jsx("input", { id: "input-title", ref: titleRef, className: `${baseInputClass} ${titleError ? 'border-error ring-1 ring-error focus:ring-error/50' : ''}`, type: "text", maxLength: TITLE_MAX, placeholder: "What needs to be done?", value: title, onChange: (e) => setTitle(e.target.value), autoComplete: "off", required: true }), (titleError || title.length > TITLE_MAX - 50) && (_jsxs("div", { className: "flex justify-between mt-1", children: [_jsx("span", { className: titleError ? errorClass : hintClass, role: "alert", children: titleError || '\u00a0' }), _jsxs("span", { className: hintClass, children: [title.length, " / ", TITLE_MAX] })] }))] }), _jsxs("div", { children: [_jsx("label", { htmlFor: "input-description", className: labelClass, children: "Description" }), _jsx("textarea", { id: "input-description", className: `${baseInputClass} min-h-[72px] resize-none`, rows: 3, placeholder: "Add a description\u2026", value: description, onChange: (e) => setDescription(e.target.value) })] }), _jsxs("div", { children: [_jsxs("span", { className: labelClass, children: ["Type ", _jsx("span", { className: "text-error", children: "*" })] }), _jsx("div", { role: "group", "aria-label": "Issue type", className: "flex gap-2 flex-wrap mt-1.5", children: TYPES.map(({ id: t, label }) => (_jsx("button", { type: "button", role: "radio", "aria-checked": type === t, onClick: () => setType(t), className: `px-3 py-1.5 rounded-full border text-sm font-medium cursor-pointer transition-ui duration-fast focus:outline-none focus:ring-2 focus:ring-primary/50 capitalize ${type === t
                                            ? 'border-primary bg-primary/10 text-primary'
                                            : 'border-border text-text-secondary hover:border-primary/40 hover:text-text-primary'}`, children: label }, t))) }), typeError && (_jsx("span", { className: errorClass, role: "alert", children: typeError }))] }), _jsxs("div", { className: "grid grid-cols-1 sm:grid-cols-3 gap-3", children: [_jsxs("div", { children: [_jsx("label", { htmlFor: "input-priority", className: labelClass, children: "Priority" }), _jsx("select", { id: "input-priority", className: baseInputClass, value: priority, onChange: (e) => setPriority(e.target.value), children: PRIORITIES.map((p) => _jsx("option", { value: p.id, children: p.label }, p.id)) })] }), _jsxs("div", { children: [_jsx("label", { htmlFor: "input-epic", className: labelClass, children: "Epic" }), _jsxs("select", { id: "input-epic", className: baseInputClass, value: type === 'epic' ? '' : epicId, disabled: type === 'epic', onChange: (e) => setEpicId(e.target.value), children: [_jsx("option", { value: "", children: "None" }), epics.map((epic) => _jsx("option", { value: epic.id, children: epic.title }, epic.id))] })] }), _jsxs("div", { children: [_jsx("label", { htmlFor: "input-due", className: labelClass, children: "Due date" }), _jsx("input", { id: "input-due", className: baseInputClass, type: "date", value: dueDate, onChange: (e) => setDueDate(e.target.value) })] })] }), _jsxs("div", { className: "grid grid-cols-1 sm:grid-cols-2 gap-3 items-start", children: [_jsxs("div", { children: [_jsx("label", { htmlFor: "input-assigned", className: labelClass, children: "Assignee" }), _jsx(AssigneeSelect, { id: "input-assigned", className: baseInputClass, value: assigned, onChange: setAssigned })] }), _jsxs("div", { children: [_jsx("label", { htmlFor: "input-labels", className: labelClass, children: "Labels" }), _jsx(LabelsInput, { id: "input-labels", labels: labels, onChange: setLabels, inputClassName: baseInputClass })] })] })] }), _jsxs(ModalFooter, { children: [_jsx(Button, { type: "button", variant: "ghost", onClick: closeModal, children: "Cancel" }), _jsx(Button, { type: "submit", variant: "primary", disabled: submitting, "aria-busy": submitting, children: submitting ? (_jsxs("span", { className: "flex items-center gap-2", children: [_jsx("span", { className: "inline-block w-3.5 h-3.5 rounded-full border-2 border-white/30 border-t-white animate-spin", "aria-hidden": "true" }), "Creating..."] })) : ('Create issue') })] })] }) }));
}
