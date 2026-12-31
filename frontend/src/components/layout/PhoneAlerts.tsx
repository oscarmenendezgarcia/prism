/**
 * The last line of the bell on an iPhone: to get what waits for you there with Prism closed, or what is
 * missing for that. Turned on it says so, and the next time it is not there.
 */

import { useState, type ReactNode, type RefObject } from 'react';
import { Button } from '@/components/shared/Button';
import { useAppStore } from '@/stores/useAppStore';
import { phoneAlertsStep, usePhoneAlerts, type PhoneAlertsStep } from '@/stores/usePhoneAlerts';
import { ACTION } from './NotificationRow';

const GUIDE = 'https://github.com/oscarmenendezgarcia/prism/blob/main/docs/installation.md#notifications-on-an-iphone';

/** An iPad says it is a Mac. */
const DEVICE = navigator.userAgent.includes('iPhone') ? 'iPhone' : 'iPad';

const ICONS: Record<PhoneAlertsStep, string> = { https: 'notifications_off', install: 'phone_iphone', unblock: 'notifications_off', 'turn-on': 'phone_iphone' };

function Guide({ children }: { children: string }) {
  return (
    <a href={GUIDE} target="_blank" rel="noopener noreferrer" className="inline-block pointer-coarse:touch-hit-y rounded-xs font-semibold text-text-primary underline underline-offset-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary">
      {children}
    </a>
  );
}

const TEXTS: Record<PhoneAlertsStep, ReactNode> = {
  https: <>Notifications need a secure address (https). <Guide>How to set it up</Guide></>,
  install: <>To get these with Prism closed, add it to your Home Screen. <Guide>How to add it</Guide></>,
  unblock: <>Notifications are off for Prism. Turn them on in your {DEVICE}: <b className="font-semibold text-text-primary">Settings › Notifications › Prism</b>.</>,
  'turn-on': `Get these on your ${DEVICE} with Prism closed.`,
};

/** @param props.panelRef - What gets the focus when the button that had it goes. */
export function PhoneAlerts({ panelRef }: { panelRef: RefObject<HTMLDivElement | null> }) {
  const { isOn, turnOn } = usePhoneAlerts();
  const [isPressed, setPressed] = useState(false);
  const [step, setStep] = useState(phoneAlertsStep);
  const isDone = step === 'turn-on' && isOn;
  if (!step || (isDone && !isPressed)) return null;

  const press = async () => {
    setPressed(true);
    try {
      await turnOn();
    } catch {
      useAppStore.getState().showToast('Notifications could not be turned on. Try again', 'error');
    }
    setStep(phoneAlertsStep());
    requestAnimationFrame(() => { if (document.activeElement === document.body) panelRef.current?.focus(); });
  };

  return (
    <div data-testid="phone-alerts" role="status" className="flex items-center gap-2.5 mx-2.5 mt-1 pt-2.5 pb-2 border-t border-border-subtle text-field pointer-coarse:text-sm text-text-secondary">
      <span className="w-6 flex-shrink-0 text-center material-symbols-outlined text-lg leading-none" aria-hidden="true">{isDone ? 'check' : ICONS[step]}</span>
      <p className="flex-1 min-w-0 text-pretty">{isDone ? `On. They will reach this ${DEVICE} with Prism closed.` : TEXTS[step]}</p>
      {step === 'turn-on' && !isDone && <Button variant="tonal" size="sm" className={ACTION} aria-label="Turn on notifications" onClick={() => void press()}>Turn on</Button>}
    </div>
  );
}
