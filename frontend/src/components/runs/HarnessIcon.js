import { jsx as _jsx } from "react/jsx-runtime";
import { AGENT_NAMES } from '@/utils/agents';
import claudeLogo from '@/assets/harness/claude.svg';
import opencodeLogo from '@/assets/harness/opencode.svg';
import piLogo from '@/assets/harness/pi.svg';
import hermesLogo from '@/assets/harness/hermes.png';
export const HARNESS_NAMES = AGENT_NAMES;
const LOGOS = {
    claude: claudeLogo,
    opencode: opencodeLogo,
    pi: piLogo,
    hermes: hermesLogo,
};
export function HarnessIcon({ cliTool, className = 'w-4 h-4' }) {
    const logo = LOGOS[cliTool];
    if (!logo) {
        return (_jsx("span", { className: `material-symbols-outlined text-sm leading-none ${className}`, "aria-hidden": "true", children: "terminal" }));
    }
    return (_jsx("img", { src: logo, alt: "", title: HARNESS_NAMES[cliTool], 
        // pi's logo is black on transparent, invisible on the dark theme.
        className: `rounded-sm flex-shrink-0 ${cliTool === 'pi' ? 'dark:invert' : ''} ${className}` }));
}
