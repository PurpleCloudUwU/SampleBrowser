export type FileType = 'audio' | 'midi' | 'preset' | 'rack' | 'clip';
export type Kind = 'loop' | 'oneshot';

export interface LibraryItem {
  id: string;
  name: string;
  ext: string;
  type: FileType;
  format: string;
  root: string;
  dir: string;
  size: number;
  mtime: number;
  /** seconds, read from the WAV/AIFF header; null for other formats */
  duration: number | null;
  bpm: number | null;
  key: string | null;
  kind: Kind | null;
  category: string | null;
  tags: string[];
}

export interface LibraryRoot {
  id: string;
  label: string;
  path: string;
  exists: boolean;
}

export interface LibraryPayload {
  roots: LibraryRoot[];
  items: LibraryItem[];
  scannedAt: number;
  scanMs: number;
}
