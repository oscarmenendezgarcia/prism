/**
 * Generic hook for reading and writing a value to localStorage.
 * ADR-002: replaces direct localStorage calls.
 */
import { useState, useCallback } from 'react';
export function useLocalStorage(key, initialValue) {
    const [storedValue, setStoredValue] = useState(() => {
        try {
            const item = window.localStorage.getItem(key);
            return item !== null ? JSON.parse(item) : initialValue;
        }
        catch {
            return initialValue;
        }
    });
    const setValue = useCallback((value) => {
        try {
            setStoredValue(value);
            if (value === null || value === undefined) {
                window.localStorage.removeItem(key);
            }
            else {
                window.localStorage.setItem(key, JSON.stringify(value));
            }
        }
        catch {
            // Silently ignore storage errors (e.g. private browsing quota exceeded)
        }
    }, [key]);
    return [storedValue, setValue];
}
