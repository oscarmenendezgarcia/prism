/**
 * Tests for ThemeToggle component.
 * Cycles light -> dark -> system -> light (light is the default, «B · Papel»), correct icons,
 * accessible aria-label, pure UI component.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ThemeToggle } from '../../src/components/layout/ThemeToggle';

// ── matchMedia mock ───────────────────────────────────────────────────────────

function mockMatchMedia(matches = false) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn(() => ({
      matches,
      media: '(prefers-color-scheme: dark)',
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    })),
  });
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.classList.remove('dark');
  mockMatchMedia(false);
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('ThemeToggle', () => {
  it('starts light, the default of «B · Papel»', () => {
    render(<ThemeToggle />);
    expect(screen.getByText('light_mode')).toBeInTheDocument();
    expect(screen.getByRole('button')).toHaveAttribute('aria-label', 'Switch to dark mode');
    expect(screen.getByRole('button')).toHaveAttribute('type', 'button');
  });

  it('cycles from light to dark on first click', () => {
    render(<ThemeToggle />);
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByText('dark_mode')).toBeInTheDocument();
    expect(screen.getByRole('button')).toHaveAttribute('aria-label', 'Switch to system mode');
  });

  it('cycles from dark to system on second click', () => {
    render(<ThemeToggle />);
    fireEvent.click(screen.getByRole('button')); // light -> dark
    fireEvent.click(screen.getByRole('button')); // dark -> system
    expect(screen.getByText('brightness_auto')).toBeInTheDocument();
    expect(screen.getByRole('button')).toHaveAttribute('aria-label', 'Switch to light mode');
  });

  it('cycles from system back to light on third click', () => {
    render(<ThemeToggle />);
    fireEvent.click(screen.getByRole('button'));
    fireEvent.click(screen.getByRole('button'));
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByText('light_mode')).toBeInTheDocument();
  });

  it('persists theme to localStorage on click, system too', () => {
    render(<ThemeToggle />);
    fireEvent.click(screen.getByRole('button')); // light -> dark
    expect(localStorage.getItem('prism-theme')).toBe('dark');
    fireEvent.click(screen.getByRole('button')); // dark -> system
    expect(localStorage.getItem('prism-theme')).toBe('system');
  });

  it('applies dark class to html element when cycling to dark', () => {
    render(<ThemeToggle />);
    fireEvent.click(screen.getByRole('button'));
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('removes dark class from html element when cycling to system with a light OS', () => {
    document.documentElement.classList.add('dark');
    localStorage.setItem('prism-theme', 'dark');
    render(<ThemeToggle />);
    fireEvent.click(screen.getByRole('button')); // dark -> system (light OS)
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });
});
