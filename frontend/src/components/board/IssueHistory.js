import { jsx as _jsx, Fragment as _Fragment, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * What has changed in an issue, newest first.
 */
import { useEffect, useState } from 'react';
import { getTaskHistory } from '@/api/client';
import { formatRelativeTime } from '@/utils/formatRelativeTime';
import { formatTimestamp } from '@/utils/formatTimestamp';
import { formatDueDate, priorityOf } from '@/utils/issues';
import { assigneeLabel } from '@/utils/agents';
import { WorkerChip } from '@/components/shared/WorkerChip';
import { useAuthStore } from '@/stores/useAuthStore';
/** The name for a field in "changed the …". */
const FIELD_NAMES = {
    status: 'status',
    category: 'category of its status',
    priority: 'priority',
    type: 'type',
    title: 'title',
    labels: 'labels',
    estimate: 'estimate',
    dueDate: 'due date',
    parentId: 'parent',
    dependsOn: 'dependencies',
};
function readable(field, value) {
    if (value === null)
        return null;
    if (field === 'priority')
        return priorityOf(value).label;
    if (field === 'dueDate')
        return formatDueDate(value);
    if (field === 'category')
        return { todo: 'To do', 'in-progress': 'In progress', done: 'Done' }[value] ?? value;
    return value;
}
/** What an agent says, between quotes. */
const said = (text) => (text ? _jsxs(_Fragment, { children: [" ", _jsx("q", { className: "text-text-primary", children: text })] }) : null);
/** What happens to the claim of an agent, in the words of the events the server records. */
function ClaimLine({ entry }) {
    const { field, oldValue, newValue, actorMeta } = entry;
    switch (field) {
        case 'claimed': return _jsxs(_Fragment, { children: ["took it", actorMeta?.model && _jsxs(_Fragment, { children: [" with ", _jsx("span", { className: "font-mono text-xs", children: actorMeta.model })] })] });
        case 'progress': return _jsxs(_Fragment, { children: ["reported", said(newValue)] });
        case 'blocked': return _jsxs(_Fragment, { children: ["is blocked", newValue && _jsxs(_Fragment, { children: [": ", newValue] })] });
        case 'released': {
            // A claim ends by a move of the issue, or with the reason of whoever ended it.
            const why = newValue === 'moved' ? _jsx(_Fragment, { children: " by moving it" }) : said(newValue);
            return !actorMeta && oldValue
                ? _jsxs(_Fragment, { children: ["ended the claim of ", _jsx("b", { className: "font-medium text-text-primary", children: oldValue }), why] })
                : _jsxs(_Fragment, { children: ["released it", why] });
        }
        case 'expired': return _jsxs(_Fragment, { children: ["lost the issue: no signal for too long", oldValue && _jsxs(_Fragment, { children: [" (", oldValue, ")"] })] });
        case 'submitted': return _jsxs(_Fragment, { children: ["delivered it", newValue && _jsxs(_Fragment, { children: [" ", _jsx("a", { href: newValue, target: "_blank", rel: "noopener noreferrer", className: "text-primary hover:underline", children: "pull request" })] })] });
        default: return null;
    }
}
const CLAIM_EVENTS = ['claimed', 'progress', 'blocked', 'released', 'expired', 'submitted'];
function HistoryLine({ entry }) {
    const { field, oldValue, newValue } = entry;
    if (CLAIM_EVENTS.includes(field))
        return _jsx(ClaimLine, { entry: entry });
    if (field === 'created')
        return _jsx(_Fragment, { children: "created it" });
    if (field === 'description')
        return _jsx(_Fragment, { children: "changed the description" });
    if (field === 'assigned')
        return _jsx(_Fragment, { children: newValue ? _jsxs(_Fragment, { children: ["assigned it to ", _jsx("b", { className: "font-medium text-text-primary", children: assigneeLabel(newValue) })] }) : 'unassigned it' });
    const before = readable(field, oldValue);
    const after = readable(field, newValue);
    return (_jsxs(_Fragment, { children: ["changed ", FIELD_NAMES[field] ?? field, before && _jsxs(_Fragment, { children: [" ", _jsx("span", { className: "line-through text-text-disabled", children: before })] }), before && after && ' →', after ? _jsxs(_Fragment, { children: [" ", _jsx("b", { className: "font-medium text-text-primary", children: after })] }) : _jsx(_Fragment, { children: " to none" })] }));
}
export function IssueHistory({ spaceId, taskId, version }) {
    const me = useAuthStore((a) => a.status?.user?.name);
    const [history, setHistory] = useState(null);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        let current = true;
        getTaskHistory(spaceId, taskId)
            .then((data) => { if (current) {
            setHistory(data.history);
            setFailed(false);
        } })
            .catch(() => { if (current)
            setFailed(true); });
        return () => { current = false; };
    }, [spaceId, taskId, version]);
    if (failed)
        return _jsx("p", { className: "text-sm text-error", children: "Could not load the history." });
    if (!history)
        return _jsx("p", { className: "text-sm text-text-disabled", children: "Loading\u2026" });
    if (history.length === 0) {
        return _jsx("p", { className: "text-sm text-text-disabled", children: "Nothing recorded yet. Changes appear here from now on." });
    }
    return (_jsx("ul", { className: "flex flex-col", "data-testid": "issue-history", children: history.map((entry) => (_jsxs("li", { className: "flex items-baseline gap-2 py-2 border-b border-border/30 last:border-b-0 text-sm text-text-secondary", "data-testid": "history-entry", children: [_jsxs("span", { className: "min-w-0", children: [entry.actorMeta
                            ? _jsx(WorkerChip, { worker: entry.actorMeta, compact: true, className: "align-middle" })
                            : _jsx("b", { className: "font-medium text-text-primary", children: entry.actor === me ? 'You' : entry.actor }), ' ', _jsx(HistoryLine, { entry: entry })] }), _jsx("time", { dateTime: entry.createdAt, title: formatTimestamp(entry.createdAt), className: "ml-auto flex-shrink-0 text-xs text-text-tertiary", children: formatRelativeTime(entry.createdAt) })] }, entry.id))) }));
}
