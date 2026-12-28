import { apiClient } from '@/lib/axios';
import type { HomePinList, HomePinTarget } from './types';

export async function getPins(signal?: AbortSignal): Promise<HomePinList> {
  const { data } = await apiClient.get<HomePinList>('/home/pins', { signal });
  return data;
}

/** Reemplaza la lista completa y ordenada de fijados. */
export async function putPins(pins: HomePinTarget[]): Promise<HomePinList> {
  const { data } = await apiClient.put<HomePinList>('/home/pins', { pins });
  return data;
}

const LAST_PIN_KEY = 'home:lastPin';

export function readLastPin(): string | null {
  try {
    return localStorage.getItem(LAST_PIN_KEY);
  } catch {
    return null;
  }
}

export function writeLastPin(key: string): void {
  try {
    localStorage.setItem(LAST_PIN_KEY, key);
  } catch {
    // almacenamiento no disponible: la elección sólo dura la sesión
  }
}
