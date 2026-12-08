import { jsx as _jsx } from "react/jsx-runtime";
import { useAnnouncer } from '@/stores/useAnnouncer';
export function Announcer() {
    const message = useAnnouncer((s) => s.message);
    const nonce = useAnnouncer((s) => s.nonce);
    return (_jsx("div", { role: "status", "aria-live": "polite", "aria-atomic": "true", className: "sr-only", "data-testid": "announcer", children: _jsx("span", { children: message }, nonce) }));
}
