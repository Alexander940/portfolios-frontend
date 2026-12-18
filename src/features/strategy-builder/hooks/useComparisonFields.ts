// The comparison-field catalog (`GET /strategies/comparison-fields`, #384/#387):
// which fields a comparison can put side by side (unit groups) and which only
// go against a number. It is static per backend deploy, so it is fetched once
// per page load and shared by every builder section through a module cache.
//
// Three states: 'loading' (not fetched yet / in flight), 'ready' (catalog
// present) and 'unavailable' (request failed or the payload is malformed —
// the form then offers no new comparisons, but the ones already in a strategy
// still show and save). After a failure, the next mount retries.
import { useEffect, useSyncExternalStore } from 'react';

import { getComparisonFields } from '../service';
import type { ComparisonFieldsCatalog } from '../types';

export type ComparisonFieldsStatus = 'loading' | 'ready' | 'unavailable';

export interface ComparisonFieldsState {
  status: ComparisonFieldsStatus;
  /** Non-null only when `status === 'ready'`. */
  catalog: ComparisonFieldsCatalog | null;
}

const INITIAL: ComparisonFieldsState = { status: 'loading', catalog: null };
let state: ComparisonFieldsState = INITIAL;
let inflight: Promise<ComparisonFieldsCatalog | null> | null = null;
const listeners = new Set<() => void>();

function setState(next: ComparisonFieldsState): void {
  state = next;
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const isStringList = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === 'string');

/** Shape check of the endpoint payload (an unexpected one → 'unavailable'). */
export function isComparisonFieldsCatalog(v: unknown): v is ComparisonFieldsCatalog {
  if (!v || typeof v !== 'object') return false;
  const c = v as Record<string, unknown>;
  return (
    Array.isArray(c.operators) &&
    c.operators.every(
      (o) => !!o && typeof (o as { key?: unknown }).key === 'string' && typeof (o as { symbol?: unknown }).symbol === 'string',
    ) &&
    Array.isArray(c.groups) &&
    c.groups.every(
      (g) => !!g && typeof (g as { key?: unknown }).key === 'string' && isStringList((g as { fields?: unknown }).fields),
    ) &&
    isStringList(c.number_only)
  );
}

/** Current cache state (outside React, e.g. in checks). */
export function comparisonFieldsSnapshot(): ComparisonFieldsState {
  return state;
}

/** Forget the cached catalog (tests / checks only). */
export function resetComparisonFieldsCache(): void {
  inflight = null;
  setState(INITIAL);
}

/** Fetch the catalog once: concurrent callers share one request and a ready
 *  catalog is returned without a request. Resolves to `null` when it is
 *  unavailable (never rejects). `fetcher` is injectable for checks. */
export function loadComparisonFields(
  fetcher: () => Promise<ComparisonFieldsCatalog> = getComparisonFields,
): Promise<ComparisonFieldsCatalog | null> {
  if (state.status === 'ready') return Promise.resolve(state.catalog);
  if (inflight) return inflight;
  if (state.status !== 'loading') setState(INITIAL);
  const p = fetcher()
    .then((data) => {
      if (!isComparisonFieldsCatalog(data)) {
        setState({ status: 'unavailable', catalog: null });
        return null;
      }
      setState({ status: 'ready', catalog: data });
      return data;
    })
    .catch(() => {
      setState({ status: 'unavailable', catalog: null });
      return null;
    })
    .finally(() => {
      if (inflight === p) inflight = null;
    });
  inflight = p;
  return p;
}

/** The comparison-field catalog for the builder form. Fetches on mount while
 *  `enabled` unless it is already cached. */
export function useComparisonFields(enabled = true): ComparisonFieldsState {
  const snap = useSyncExternalStore(subscribe, comparisonFieldsSnapshot, comparisonFieldsSnapshot);
  useEffect(() => {
    if (enabled && comparisonFieldsSnapshot().status !== 'ready') void loadComparisonFields();
  }, [enabled]);
  return snap;
}
