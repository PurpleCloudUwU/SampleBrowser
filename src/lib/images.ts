import { useSyncExternalStore } from 'react';
import { downscale, idbGet, idbKeys } from './idb';
import { apiFetch } from './api';

/**
 * Background image ("bg"), category tile images ("cat:<name>") and theme images ("theme:<id>").
 * Stored as files by the server; values here are URLs with a version for cache busting.
 */
let urls: Record<string, string> = {};
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};
const emit = () => listeners.forEach((l) => l());

export const useImages = () => useSyncExternalStore(subscribe, () => urls);

const urlFor = (key: string, v: number) => `/api/image?key=${encodeURIComponent(key)}&v=${v}`;

async function listServer(): Promise<{ key: string; v: number }[]> {
  const res = await fetch('/api/images', { cache: 'no-store' });
  return res.ok ? res.json() : [];
}

export async function loadImages(): Promise<void> {
  let list = await listServer();
  if (!list.length) list = await migrateFromIndexedDb();
  urls = Object.fromEntries(list.map(({ key, v }) => [key, urlFor(key, v)]));
  emit();
}

/** v0.1/v0.2 kept images in this browser's IndexedDB: copy them to the server once. */
async function migrateFromIndexedDb(): Promise<{ key: string; v: number }[]> {
  try {
    const keys = (await idbKeys()).map(String);
    for (const k of keys) {
      const blob = await idbGet(k);
      if (blob) await apiFetch(`/api/image?key=${encodeURIComponent(k)}`, { method: 'PUT', body: blob });
    }
    return keys.length ? listServer() : [];
  } catch {
    return [];
  }
}

export async function setImage(key: string, file: Blob | null, maxSize?: number): Promise<void> {
  const next = { ...urls };
  if (file) {
    const small = await downscale(file, maxSize ?? (key === 'bg' ? 1600 : 160));
    const res = await apiFetch(`/api/image?key=${encodeURIComponent(key)}`, { method: 'PUT', body: small });
    if (!res.ok) throw new Error('Could not save image');
    next[key] = urlFor(key, Date.now());
  } else {
    await apiFetch(`/api/image?key=${encodeURIComponent(key)}`, { method: 'DELETE' });
    delete next[key];
  }
  urls = next;
  emit();
}

export async function getImageBlob(key: string): Promise<Blob | null> {
  if (!urls[key]) return null;
  const res = await fetch(urls[key]);
  return res.ok ? res.blob() : null;
}

/** Opens the OS file picker for one image. */
export function pickImage(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}
