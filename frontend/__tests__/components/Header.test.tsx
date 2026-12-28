import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Header } from '../../src/components/layout/Header';
import { useAppStore } from '../../src/stores/useAppStore';
import { useAuthStore } from '../../src/stores/useAuthStore';

vi.mock('../../src/api/client', () => ({
  getSpaces: vi.fn(), getTasks: vi.fn(), createTask: vi.fn(), moveTask: vi.fn(),
  deleteTask: vi.fn(), createSpace: vi.fn(), renameSpace: vi.fn(), deleteSpace: vi.fn(),
  getAttachmentContent: vi.fn(),
}));

beforeEach(() => {
  localStorage.clear();
  useAppStore.setState({ createModalOpen: false, isGlobalSearchOpen: false });
});

afterEach(() => {
  useAuthStore.setState(useAuthStore.getInitialState());
  vi.restoreAllMocks();
});

function renderHeader() {
  return render(<Header />);
}

describe('Header', () => {
  it('renders Prism title', () => {
    renderHeader();
    // «B · Papel» writes the name in lower case, beside a violet square.
    expect(screen.getByText('prism')).toBeInTheDocument();
  });

  it('renders New issue button', () => {
    renderHeader();
    expect(screen.getByText('New issue')).toBeInTheDocument();
  });

  it('opens create modal when New issue button clicked', () => {
    const mockOpen = vi.fn();
    useAppStore.setState({ openCreateModal: mockOpen } as any);
    renderHeader();
    fireEvent.click(screen.getByText('New issue'));
    expect(mockOpen).toHaveBeenCalled();
  });

  it('has no theme button: the theme is in Settings', () => {
    renderHeader();
    expect(screen.queryByLabelText(/switch to/i)).toBeNull();
  });

  it('goes from the main action to the account, with the bell just before it', () => {
    useAuthStore.setState({ status: { user: { id: 'u', name: 'Oscar', role: 'admin' } } } as never);
    renderHeader();
    const names = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'));
    // The first search is the pill of the desktop; the second, the icon of the phone.
    expect(names).toEqual([expect.stringMatching(/^Search/), 'Add new issue', expect.stringMatching(/^Search/), 'Notifications', 'Account: Oscar']);
  });

  it('every button is as tall as the others', () => {
    useAuthStore.setState({ status: { user: { id: 'u', name: 'Oscar', role: 'admin' } } } as never);
    renderHeader();
    for (const button of screen.getAllByRole('button')) expect(button).toHaveClass('h-control');
  });

  describe('Search pill (QOL-4)', () => {
    it('renders search pill with aria-label', () => {
      renderHeader();
      // There are two buttons with this label (desktop pill + mobile icon button — both in DOM)
      const pills = screen.getAllByLabelText(/search issues/i);
      expect(pills.length).toBeGreaterThanOrEqual(1);
    });

    it('search pill displays a platform-appropriate shortcut hint (⌘K or Ctrl K)', () => {
      renderHeader();
      // The kbd label is platform-aware: ⌘K on macOS, "Ctrl K" elsewhere (jsdom → Ctrl K).
      expect(screen.getByText(/⌘K|Ctrl\s*K/i)).toBeInTheDocument();
    });

    it('clicking the desktop search pill calls openGlobalSearch', () => {
      const mockOpenGlobalSearch = vi.fn();
      useAppStore.setState({ openGlobalSearch: mockOpenGlobalSearch } as any);
      renderHeader();
      // The desktop pill is the entry point carrying the "Search…" label text.
      const desktopPill = screen.getAllByLabelText(/search issues/i)
        .find((b) => b.textContent?.includes('Search…'))!;
      fireEvent.click(desktopPill);
      expect(mockOpenGlobalSearch).toHaveBeenCalledTimes(1);
    });

    it('clicking the mobile search icon button calls openGlobalSearch', () => {
      const mockOpenGlobalSearch = vi.fn();
      useAppStore.setState({ openGlobalSearch: mockOpenGlobalSearch } as any);
      renderHeader();
      // Mobile entry point is the compact icon-only button (md:hidden) on the left —
      // same aria-label but no "Search…" text. No hamburger needed.
      const mobileIcon = screen.getAllByLabelText(/search issues/i)
        .find((b) => !b.textContent?.includes('Search…'))!;
      fireEvent.click(mobileIcon);
      expect(mockOpenGlobalSearch).toHaveBeenCalledTimes(1);
    });

    it('renders both desktop pill and mobile icon search entry points', () => {
      renderHeader();
      // Two always-rendered entry points (CSS toggles visibility): desktop pill + mobile icon.
      const pills = screen.getAllByLabelText(/search issues/i);
      expect(pills.length).toBe(2);
    });

    it('search pill is keyboard-accessible (has accessible role button)', () => {
      renderHeader();
      const pills = screen.getAllByRole('button', { name: /search issues/i });
      expect(pills.length).toBeGreaterThanOrEqual(1);
    });
  });
});
