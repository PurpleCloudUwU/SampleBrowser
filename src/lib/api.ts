import type { LibraryPayload } from '../../shared/types';

/** fetch with the header the dev server requires for anything that changes data. */
export function apiFetch(url: string, init: RequestInit = {}): Promise<Response> {
  return fetch(url, { ...init, headers: { ...init.headers, 'X-Sample-Browser': '1' } });
}

export async function fetchLibrary(rescan = false): Promise<LibraryPayload> {
  const res = await fetch('/api/library' + (rescan ? '?rescan=1' : ''));
  if (!res.ok) throw new Error(`Library scan failed (${res.status})`);
  return res.json();
}

export const fileUrl = (id: string) => `/api/file?id=${encodeURIComponent(id)}`;

export async function revealInExplorer(id: string): Promise<void> {
  await apiFetch(`/api/reveal?id=${encodeURIComponent(id)}`, { method: 'POST' });
}

export async function revealFolder(root: string, dir: string): Promise<void> {
  await apiFetch(`/api/reveal-folder?root=${encodeURIComponent(root)}&dir=${encodeURIComponent(dir)}`, { method: 'POST' });
}

export async function filePathOf(id: string): Promise<string> {
  const res = await fetch(`/api/path?id=${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error('unknown file');
  return res.text();
}

export async function idsForPaths(paths: string[]): Promise<string[]> {
  const res = await apiFetch('/api/ids', { method: 'POST', body: JSON.stringify(paths) });
  return res.ok ? res.json() : [];
}
