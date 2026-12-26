/** Whether another dialog is open over this one: the keys are for that one. */
export const isUnderDialog = (dialog: Element | null) =>
  [...document.querySelectorAll('[aria-modal="true"]')].some((el) => el !== dialog);
