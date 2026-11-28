export type PluginKind = 'instrument' | 'effect' | 'midi';

export interface PluginInfo {
  /** Live's device identifier, stable across rescans (e.g. "device:vst3:instr:…") */
  id: string;
  name: string;
  vendor: string;
  version: string;
  format: string;
  kind: PluginKind;
  categories: string[];
  path: string;
}

export interface PluginsPayload {
  source: 'live' | 'none';
  /** when Live last updated its plugin database */
  updated: number | null;
  plugins: PluginInfo[];
  error?: string;
}
