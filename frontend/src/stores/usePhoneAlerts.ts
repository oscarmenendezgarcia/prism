/**
 * What waits for you, told on this iPhone while Prism is closed: whether it is on, and turning it on.
 */

import { create } from 'zustand';
import * as api from '@/api/client';

declare global {
  interface Navigator {
    /** Only of Safari: whether Prism was opened from the Home Screen. */
    readonly standalone?: boolean;
  }
  interface Window {
    /** From iOS 18.4, and there only for what is opened from the Home Screen. */
    readonly pushManager?: PushManager;
  }
}

/** What there is to do here for it. */
export type PhoneAlertsStep = 'https' | 'install' | 'unblock' | 'turn-on';

/** @returns `null` where it cannot be, as on a computer. */
export function phoneAlertsStep(): PhoneAlertsStep | null {
  // Safari on a Mac says whether it is standalone too, and has nothing to touch.
  if (navigator.standalone === undefined || !navigator.maxTouchPoints) return null;
  if (!window.isSecureContext) return 'https';
  if (!navigator.standalone) return 'install';
  if (!window.pushManager || !window.Notification) return null;
  return Notification.permission === 'denied' ? 'unblock' : 'turn-on';
}

/** The key a subscription trusts, as the server writes it. */
const keyOf = ({ options }: PushSubscription) => btoa(String.fromCharCode(...new Uint8Array(options.applicationServerKey!)))
  .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

/** Tells the server of this phone, for whoever is signed in. */
async function register() {
  const { key } = await api.getPushKey();
  const manager = window.pushManager!;
  const known = await manager.getSubscription();
  if (known && keyOf(known) !== key) await known.unsubscribe();
  const phone = await manager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await api.setPhone(phone.toJSON());
}

interface PhoneAlertsState {
  isOn: boolean;
  /** Only from a press, and at once: otherwise Safari does not ask, and says no. */
  turnOn: () => Promise<void>;
  /** When Prism opens: once allowed, it goes on with a new session, or a new key of the server. */
  resume: () => Promise<void>;
}

export const usePhoneAlerts = create<PhoneAlertsState>((set) => ({
  // Until `resume` finds out otherwise.
  isOn: window.Notification?.permission === 'granted',

  turnOn: async () => {
    if (await Notification.requestPermission() !== 'granted') return;
    await register();
    set({ isOn: true });
  },

  resume: async () => {
    if (phoneAlertsStep() !== 'turn-on' || Notification.permission !== 'granted') return;
    // Then the bell offers it.
    await register().catch(() => set({ isOn: false }));
  },
}));
