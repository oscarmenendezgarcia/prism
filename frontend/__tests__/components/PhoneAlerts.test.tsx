/**
 * The last line of the bell on an iPhone, and what turning it on does with its browser, played here.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Notifications } from '../../src/components/layout/Notifications';
import { useAppStore } from '../../src/stores/useAppStore';
import { usePhoneAlerts } from '../../src/stores/usePhoneAlerts';
import * as api from '../../src/api/client';

vi.mock('../../src/api/client', async (original) => ({ ...(await original<typeof api>()), getPushKey: vi.fn(), setPhone: vi.fn(), getWaiting: vi.fn() }));

/** As the server writes a key, with the characters of base64url. */
const KEY = 'BP-_4z9K';
const bytesOf = (key: string) => Uint8Array.from(atob(key.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0)).buffer;

let permission: NotificationPermission;
/** What the person says when the iPhone asks. */
let answer: NotificationPermission;
/** Safari only asks right after a press, and otherwise says that it is denied, also when it is not. */
let hasPressed: boolean;
window.addEventListener('click', () => { hasPressed = true; }, { capture: true });
let subscription: ReturnType<typeof subscribed> | null;
const showToast = vi.fn();

const subscribed = (key: string) => ({
  options: { applicationServerKey: bytesOf(key) },
  toJSON: () => ({ endpoint: `https://web.push.apple.com/${key}` }),
  unsubscribe: vi.fn(async () => { subscription = null; return true; }),
});

/** An iPhone with Prism opened from the Home Screen over https, except for what is said. */
async function onPhone(where: { standalone?: boolean; touches?: number; isSecure?: boolean; hasPush?: boolean; hasNotification?: boolean } = {}) {
  const { standalone, touches, isSecure, hasPush, hasNotification } = { standalone: true, touches: 5, isSecure: true, hasPush: true, hasNotification: true, ...where };
  vi.stubGlobal('isSecureContext', isSecure);
  vi.stubGlobal('Notification', hasNotification ? { get permission() { return permission; }, requestPermission: async () => { if (!hasPressed) return 'denied'; if (permission === 'default') permission = answer; return permission; } } : undefined);
  vi.stubGlobal('pushManager', hasPush ? {
    getSubscription: async () => subscription,
    subscribe: async ({ applicationServerKey }: { applicationServerKey: string }) => (subscription ??= subscribed(applicationServerKey)),
  } : undefined);
  Object.defineProperty(navigator, 'standalone', { configurable: true, value: standalone });
  Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: touches });
  usePhoneAlerts.setState({ isOn: permission === 'granted' });
  await act(async () => { render(<Notifications />); });
}
const bell = () => screen.getByTestId('notifications-button');
const line = () => screen.queryByTestId('phone-alerts');
const turnOn = () => screen.queryByRole('button', { name: 'Turn on notifications' });

beforeEach(() => {
  vi.clearAllMocks();
  [permission, answer, subscription, hasPressed] = ['default', 'granted', null, false];
  vi.mocked(api.getPushKey).mockResolvedValue({ key: KEY });
  vi.mocked(api.setPhone).mockResolvedValue({ on: true });
  useAppStore.setState({ showToast } as never);
});
afterEach(() => {
  vi.unstubAllGlobals();
  for (const name of ['standalone', 'maxTouchPoints']) Reflect.deleteProperty(navigator, name);
});

describe('PhoneAlerts', () => {
  it('turns them on for this phone and says so; the next time it is not there', async () => {
    await onPhone();
    expect(api.setPhone).not.toHaveBeenCalled();
    fireEvent.click(bell());
    expect(line()).toHaveTextContent('Get these on your phone with Prism closed.');
    await act(async () => fireEvent.click(turnOn()!));
    expect(api.setPhone).toHaveBeenCalledWith({ endpoint: `https://web.push.apple.com/${KEY}` });
    expect(line()).toHaveTextContent('On. They will reach this phone with Prism closed.');
    expect(turnOn()).toBeNull();
    fireEvent.click(bell());
    fireEvent.click(bell());
    expect(line()).toBeNull();
  });

  it('leaves the keyboard in the bell when its button goes', async () => {
    await onPhone();
    fireEvent.click(bell());
    turnOn()!.focus();
    fireEvent.click(turnOn()!);
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'For you' })).toHaveFocus());
  });

  it('says where to turn them on once they were refused', async () => {
    answer = 'denied';
    await onPhone();
    fireEvent.click(bell());
    await act(async () => fireEvent.click(turnOn()!));
    expect(line()).toHaveTextContent('Turn them on in your phone: Settings › Notifications › Prism');
    expect(turnOn()).toBeNull();
    expect(api.setPhone).not.toHaveBeenCalled();
  });

  it('can be pressed again when the iPhone was not answered, or it failed', async () => {
    answer = 'default';
    await onPhone();
    fireEvent.click(bell());
    await act(async () => fireEvent.click(turnOn()!));
    expect(showToast).not.toHaveBeenCalled();
    answer = 'granted';
    vi.mocked(api.setPhone).mockRejectedValueOnce(new Error('Failed to fetch'));
    await act(async () => fireEvent.click(turnOn()!));
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('could not be turned on'), 'error');
    await act(async () => fireEvent.click(turnOn()!));
    expect(line()).toHaveTextContent('On.');
  });

  it.each([
    ['over http', { isSecure: false, hasPush: false }, 'secure address', 'How to set it up'],
    ['in the browser', { standalone: false, hasPush: false }, 'add it to your Home Screen', 'How to add it'],
  ])('%s, says what is missing and how to get it', async (_, where, text, link) => {
    await onPhone(where);
    fireEvent.click(bell());
    expect(line()).toHaveTextContent(text);
    expect(screen.getByRole('link', { name: link })).toHaveAttribute('href', expect.stringContaining('#notifications-on-an-iphone'));
    expect(turnOn()).toBeNull();
  });

  it.each([
    ['another browser', { standalone: undefined, hasPush: false }],
    ['Safari on a Mac', { standalone: false, touches: 0 }],
    ['an iPhone that cannot', { hasPush: false }],
    ['an iPhone without the permission to ask for', { hasNotification: false }],
  ])('is not there in %s', async (_, where) => {
    await onPhone(where);
    fireEvent.click(bell());
    expect(line()).toBeNull();
  });

  it('once allowed goes on by itself when Prism opens, with the new key if the server has another', async () => {
    permission = 'granted';
    const old = subscribed('BAAAAAAA');
    subscription = old;
    await onPhone();
    expect(old.unsubscribe).toHaveBeenCalled();
    expect(api.setPhone).toHaveBeenCalledWith({ endpoint: `https://web.push.apple.com/${KEY}` });
    fireEvent.click(bell());
    expect(line()).toBeNull();
  });

  it('keeps the subscription while the key is the same', async () => {
    permission = 'granted';
    const known = subscribed(KEY);
    subscription = known;
    await onPhone();
    expect(known.unsubscribe).not.toHaveBeenCalled();
    expect(api.setPhone).toHaveBeenCalledTimes(1);
  });

  it('is offered again if it could not go on by itself, and says so once it is on', async () => {
    permission = 'granted';
    vi.mocked(api.setPhone).mockRejectedValueOnce(new Error('Failed to fetch'));
    await onPhone();
    fireEvent.click(bell());
    expect(showToast).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(turnOn()!));
    expect(line()).toHaveTextContent('On.');
  });
});
