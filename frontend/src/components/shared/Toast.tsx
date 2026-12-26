/**
 * Toast notification — renders via createPortal at the bottom of the screen.
 * Auto-hides after 3 seconds (managed by the store's showToast action).
 * ADR-002: replaces the #toast DOM element + showToast() in legacy app.js.
 * Redesign (Trend A): semantic container colors, Material icon prefix, slide-up animation.
 */

import React from 'react';
import { createPortal } from 'react-dom';
import { useToast, useToastLeaving } from '@/stores/useAppStore';

const TOAST_CONFIG = {
  success: {
    bgClass:   'bg-success',
    iconClass: 'text-surface',
    icon:      'check_circle',
    role:      'status' as const,
    ariaLive:  'polite' as const,
  },
  error: {
    bgClass:   'bg-error',
    iconClass: 'text-surface',
    icon:      'cancel',
    role:      'alert' as const,
    ariaLive:  'assertive' as const,
  },
  info: {
    bgClass:   'bg-primary',
    iconClass: 'text-surface',
    icon:      'info',
    role:      'status' as const,
    ariaLive:  'polite' as const,
  },
} as const;

export function Toast() {
  const toast   = useToast();
  const leaving = useToastLeaving();

  if (!toast) return null;

  const config = TOAST_CONFIG[toast.type ?? 'success'];

  // Centred by a row the width of the screen, not by a transform: a transform kept on it would
  // give it a layer of its own, where Chrome draws its text grey. It drops in and rises out by
  // transitions (from @starting-style), which a new toast arriving mid-exit simply reverses.
  return createPortal(
    <div className="fixed inset-x-0 top-4 z-[200] flex justify-center px-4 pointer-events-none">
    <div
      role={config.role}
      aria-live={config.ariaLive}
      data-leaving={leaving}
      data-testid="toast"
      className={`pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-2xl text-surface text-sm font-medium shadow-xl max-w-[400px] transition-[opacity,translate] ease-out starting:opacity-0 starting:-translate-y-2 ${
        config.bgClass
      } ${leaving ? 'opacity-0 -translate-y-2 duration-exit' : 'duration-base'}`}
    >
      <span
        className={`material-symbols-outlined text-lg leading-none flex-shrink-0 icon-filled ${config.iconClass}`}
        aria-hidden="true"
      >
        {config.icon}
      </span>
      <span className="flex-1">{toast.message}</span>
      {toast.action && (
        <button
          onClick={toast.action.onClick}
          className="shrink-0 px-2.5 py-1 rounded-full bg-surface/20 hover:bg-surface/30 press text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-surface"
        >
          {toast.action.label}
        </button>
      )}
    </div>
    </div>,
    document.body
  );
}
