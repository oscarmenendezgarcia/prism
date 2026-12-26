/**
 * The harnesses of this server, asked once: what an issue can be assigned to besides people,
 * and whether the server runs agents itself (the executor, off in 2.0 unless turned on).
 */

import * as api from '@/api/client';
import type { WorkerHarnessId } from '@/types';
import { HARNESS_NAMES } from '@/utils/workers';

export interface HarnessList {
  /** Without «Other»: it names nobody to take an issue. */
  harnesses: Array<{ id: WorkerHarnessId; label: string }>;
  executor: boolean;
}

/** Until the list of this server arrives: the ones every server knows. */
export const KNOWN_HARNESSES: HarnessList = {
  harnesses: (Object.entries(HARNESS_NAMES) as Array<[WorkerHarnessId, string]>)
    .filter(([id]) => id !== 'other').map(([id, label]) => ({ id, label })),
  executor: false,
};

let asked: Promise<HarnessList> | null = null;

export function loadHarnessList(): Promise<HarnessList> {
  asked ??= Promise.resolve()
    .then(() => api.getWorkerHarnesses())
    .then(({ harnesses, executor }) => ({ harnesses: harnesses.filter((h) => h.id !== 'other'), executor: executor === true }))
    .catch(() => { asked = null; return KNOWN_HARNESSES; });
  return asked;
}

/** For tests: ask the server again. */
export const forgetHarnessList = () => { asked = null; };

/** The harness an assignee names, by id or name in any case, as the server reads it. */
export function harnessNamed(list: HarnessList, assigned: string | undefined) {
  const clean = assigned?.trim().toLowerCase();
  if (!clean) return null;
  return list.harnesses.find((h) => h.id === clean || h.label.toLowerCase() === clean) ?? null;
}
