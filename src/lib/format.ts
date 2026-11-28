export function fmtDuration(s: number | null | undefined): string {
  if (s == null || !isFinite(s)) return '';
  if (s < 10) return `${s.toFixed(s < 1 ? 2 : 1)}s`;
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${String(sec).padStart(2, '0')}`;
}

export function fmtSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export const fmtBpm = (b: number | null) => (b == null ? '' : Number.isInteger(b) ? String(b) : b.toFixed(1));

export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const uid = () => Math.random().toString(36).slice(2, 10);
