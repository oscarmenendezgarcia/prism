import '@testing-library/jest-dom';
// ---------------------------------------------------------------------------
// Global browser API stubs for jsdom
// ---------------------------------------------------------------------------
// window.matchMedia is not implemented in jsdom.
// This stub lets tests mock specific breakpoints via Object.defineProperty overrides.
Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => { },
        removeListener: () => { },
        addEventListener: () => { },
        removeEventListener: () => { },
        dispatchEvent: () => false,
    }),
});
// ResizeObserver is not implemented in jsdom.
// CardGrid and any other component that creates a ResizeObserver will use this.
globalThis.ResizeObserver =
    class ResizeObserver {
        observe() { }
        unobserve() { }
        disconnect() { }
    };
// scrollIntoView is not implemented in jsdom.
// GlobalSearchModal uses it to keep the selected result visible.
Element.prototype.scrollIntoView = () => { };
// IntersectionObserver is not implemented in jsdom.
globalThis.IntersectionObserver =
    class MockIntersectionObserver {
        observe() { }
        unobserve() { }
        disconnect() { }
        constructor(_cb, _opts) { }
        root = null;
        rootMargin = '';
        thresholds = [];
        takeRecords() { return []; }
    };
