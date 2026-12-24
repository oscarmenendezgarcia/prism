import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { copyText } from '@/utils/clipboard';
import { useAppStore } from '@/stores/useAppStore';

const clipboard = (value: unknown) => Object.defineProperty(navigator, 'clipboard', { value, configurable: true });

/** The old command as a browser runs it: a copy event, whose data is what ends up copied. */
function browserThatCopies() {
  const setData = vi.fn();
  document.execCommand = vi.fn(() => {
    const event = Object.assign(new Event('copy', { bubbles: true, cancelable: true }), { clipboardData: { setData } });
    document.body.dispatchEvent(event);
    return event.defaultPrevented;
  });
  return setData;
}

beforeEach(() => useAppStore.setState({ manualCopy: null }));
afterEach(() => {
  clipboard(undefined);
  Reflect.deleteProperty(document, 'execCommand');
});

describe('copyText', () => {
  it('uses the clipboard of the browser where there is one', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    clipboard({ writeText });
    expect(await copyText('PB-1')).toBe(true);
    expect(writeText).toHaveBeenCalledWith('PB-1');
  });

  it.each([
    ['over http, where there is none', undefined],
    ['when it is refused', { writeText: () => Promise.reject(new Error('denied')) }],
  ])('copies the exact text with the old command %s', async (_, value) => {
    clipboard(value);
    const setData = browserThatCopies();
    const button = document.body.appendChild(document.createElement('button'));
    button.focus();
    expect(await copyText('# Plan\n\n  two\n')).toBe(true);
    expect(setData).toHaveBeenCalledWith('text/plain', '# Plan\n\n  two\n');
    expect(button).toHaveFocus();
    button.remove();
    expect(document.body).toBeEmptyDOMElement();
    expect(useAppStore.getState().manualCopy).toBeNull();
  });

  it.each([
    ['refuses the command', () => { document.execCommand = vi.fn(() => false); }],
    ['says yes and copies nothing', () => { document.execCommand = vi.fn(() => true); }],
    ['no longer has the command', () => {}],
  ])('hands the text over to copy by hand when the browser %s', async (_, prepare) => {
    clipboard(undefined);
    prepare();
    expect(await copyText('secret')).toBe(false);
    expect(useAppStore.getState().manualCopy).toBe('secret');
    expect(document.body).toBeEmptyDOMElement();
  });
});
