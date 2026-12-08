import { jsx as _jsx } from "react/jsx-runtime";
import { useTheme } from '@/hooks/useTheme';
const CYCLE = ['system', 'light', 'dark'];
const ICON = {
    system: 'brightness_auto',
    light: 'light_mode',
    dark: 'dark_mode',
};
const LABEL = {
    system: 'Switch to light mode',
    light: 'Switch to dark mode',
    dark: 'Switch to system mode',
};
export function ThemeToggle() {
    const { theme, setTheme } = useTheme();
    function handleClick() {
        const currentIndex = CYCLE.indexOf(theme);
        const nextIndex = (currentIndex + 1) % CYCLE.length;
        setTheme(CYCLE[nextIndex]);
    }
    return (_jsx("button", { onClick: handleClick, "aria-label": LABEL[theme], title: LABEL[theme], className: "inline-flex items-center justify-center w-10 h-10 rounded-xl text-text-secondary hover:bg-surface-variant hover:text-text-primary disabled:opacity-40 disabled:cursor-not-allowed transition-ui duration-fast ease-default leading-none focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/50", children: _jsx("span", { className: "material-symbols-outlined text-lg leading-none transition-opacity duration-fast", "aria-hidden": "true", children: ICON[theme] }) }));
}
