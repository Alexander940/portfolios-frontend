import { useCallback, useEffect, useState } from 'react';
import { getErrorMessage } from '@/lib/apiErrors';

export type RequestState<T> =
  | { status: 'loading'; data: null; error: null }
  | { status: 'error'; data: null; error: string }
  | { status: 'ready'; data: T; error: null };

const LOADING = { status: 'loading', data: null, error: null } as const;

/**
 * Una petición por sección de la home: cada una carga y falla por separado.
 * `key` identifica lo pedido; al cambiar se aborta la anterior y se vuelve a
 * `loading` (nunca queda en pantalla el dato de otra clave).
 */
export function useRequest<T>(
  key: string,
  load: (signal: AbortSignal) => Promise<T>,
): RequestState<T> & { retry: () => void } {
  const [state, setState] = useState<RequestState<T>>(LOADING);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    setState(LOADING);
    load(ctrl.signal)
      .then((data) => {
        if (!ctrl.signal.aborted) setState({ status: 'ready', data, error: null });
      })
      .catch((err) => {
        if (ctrl.signal.aborted) return;
        setState({ status: 'error', data: null, error: getErrorMessage(err) });
      });
    return () => ctrl.abort();
    // `load` se recrea en cada render; la identidad de la petición es `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, retry };
}
