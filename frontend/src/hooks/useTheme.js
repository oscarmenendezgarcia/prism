/**
 * useTheme — manages dark/light/system theme preference.
 * ADR-003: theme infrastructure for the Apple-inspired dual dark/light redesign.
 *
 * Behavior:
 *  - Reads 'prism-theme' from localStorage on mount. Defaults to 'system'.
 *  - 'system' follows prefers-color-scheme and responds to OS changes in real time.
 *  - 'dark' | 'light' are manual overrides that persist across reloads.
 *  - Applies/removes the 'dark' class on document.documentElement synchronously.
 *  - Cleans up matchMedia listener on unmount.
 *
 * Returns: { theme, resolvedTheme, setTheme }
 */
import { useState, useEffect, useCallback } from 'react';
const STORAGE_KEY = 'prism-theme';
function getMediaQuery() {
    return window.matchMedia('(prefers-color-scheme: dark)');
}
function applyTheme(resolved) {
    if (resolved === 'dark') {
        document.documentElement.classList.add('dark');
    }
    else {
        document.documentElement.classList.remove('dark');
    }
}
function resolveTheme(preference) {
    if (preference === 'dark')
        return 'dark';
    if (preference === 'light')
        return 'light';
    return getMediaQuery().matches ? 'dark' : 'light';
}
function readStoredTheme() {
    try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored === 'dark' || stored === 'light' || stored === 'system') {
            return stored;
        }
    }
    catch {
        // localStorage may be unavailable in restricted environments
    }
    return 'system';
}
const THEME_CHANGE_EVENT = 'prism-theme-change';
export function useTheme() {
    const [theme, setThemeState] = useState(readStoredTheme);
    const [resolvedTheme, setResolvedTheme] = useState(() => resolveTheme(readStoredTheme()));
    // Keep html class in sync whenever resolved theme changes
    useEffect(() => {
        applyTheme(resolvedTheme);
    }, [resolvedTheme]);
    // When theme is 'system', listen to OS preference changes
    useEffect(() => {
        if (theme !== 'system')
            return;
        const mq = getMediaQuery();
        function handleChange(e) {
            const next = e.matches ? 'dark' : 'light';
            setResolvedTheme(next);
        }
        mq.addEventListener('change', handleChange);
        // Re-sync immediately in case it changed while the component was unmounted
        setResolvedTheme(mq.matches ? 'dark' : 'light');
        return () => mq.removeEventListener('change', handleChange);
    }, [theme]);
    // Sync with other hook instances in the same document when
    // the user changes the theme via ThemeToggle while they are already mounted.
    useEffect(() => {
        function handleThemeChange(e) {
            const { theme: t, resolved } = e.detail;
            setThemeState(t);
            setResolvedTheme(resolved);
        }
        window.addEventListener(THEME_CHANGE_EVENT, handleThemeChange);
        return () => window.removeEventListener(THEME_CHANGE_EVENT, handleThemeChange);
    }, []);
    const setTheme = useCallback((t) => {
        try {
            if (t === 'system') {
                localStorage.removeItem(STORAGE_KEY);
            }
            else {
                localStorage.setItem(STORAGE_KEY, t);
            }
        }
        catch {
            // Ignore write failures (private browsing, quota exceeded, etc.)
        }
        const resolved = resolveTheme(t);
        setThemeState(t);
        setResolvedTheme(resolved);
        // Notify all other hook instances in the same document
        window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: { theme: t, resolved } }));
    }, []);
    return { theme, resolvedTheme, setTheme };
}
