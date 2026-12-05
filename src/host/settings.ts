import fs from 'node:fs';
import path from 'node:path';
import {
  TOOL_SEARCH_DEFAULT_RESULTS,
  TOOL_SEARCH_MAX_RESULTS,
  TOOL_SEARCH_MIN_RESULTS,
  type DeferPolicy,
  type ToolSearchMode,
} from '../core/types.js';

export interface ToolSearchSettings {
  mode: ToolSearchMode;
  deferPolicy: DeferPolicy;
  maxResults: number;
  applyToSubagents: boolean;
  announceInContext: boolean;
  alwaysLoad: string[];
  alwaysDefer: string[];
}

export type ToolSearchSettingsPatch = Partial<ToolSearchSettings>;

export const DEFAULT_TOOLSEARCH_SETTINGS: ToolSearchSettings = {
  mode: 'auto',
  deferPolicy: 'core-resident',
  maxResults: TOOL_SEARCH_DEFAULT_RESULTS,
  applyToSubagents: true,
  announceInContext: true,
  alwaysLoad: [],
  alwaysDefer: [],
};

const VALID_MODES = new Set<ToolSearchMode>(['auto', 'native', 'local', 'off']);
const VALID_POLICIES = new Set<DeferPolicy>(['core-resident', 'defer-all', 'mcp-and-extensions']);
const MAX_PATTERN_LIST = 200;
const MAX_PATTERN_LENGTH = 160;

export function normalizeMode(value: unknown): ToolSearchMode | undefined {
  if (typeof value !== 'string') return undefined;
  return VALID_MODES.has(value as ToolSearchMode) ? (value as ToolSearchMode) : undefined;
}

export function normalizeDeferPolicy(value: unknown): DeferPolicy | undefined {
  if (typeof value !== 'string') return undefined;
  return VALID_POLICIES.has(value as DeferPolicy) ? (value as DeferPolicy) : undefined;
}

export function normalizeMaxResults(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  const rounded = Math.round(value);
  return Math.min(TOOL_SEARCH_MAX_RESULTS, Math.max(TOOL_SEARCH_MIN_RESULTS, rounded));
}

export function normalizePatternList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    if (out.length >= MAX_PATTERN_LIST) break;
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, MAX_PATTERN_LENGTH);
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

export function normalizeToolSearchSettings(raw: unknown): ToolSearchSettings {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    mode: normalizeMode(input.mode) ?? DEFAULT_TOOLSEARCH_SETTINGS.mode,
    deferPolicy: normalizeDeferPolicy(input.deferPolicy) ?? DEFAULT_TOOLSEARCH_SETTINGS.deferPolicy,
    maxResults: normalizeMaxResults(input.maxResults) ?? DEFAULT_TOOLSEARCH_SETTINGS.maxResults,
    applyToSubagents:
      typeof input.applyToSubagents === 'boolean'
        ? input.applyToSubagents
        : DEFAULT_TOOLSEARCH_SETTINGS.applyToSubagents,
    announceInContext:
      typeof input.announceInContext === 'boolean'
        ? input.announceInContext
        : DEFAULT_TOOLSEARCH_SETTINGS.announceInContext,
    alwaysLoad: normalizePatternList(input.alwaysLoad),
    alwaysDefer: normalizePatternList(input.alwaysDefer),
  };
}

export class ToolSearchSettingsStore {
  readonly homeDir: string;
  readonly filePath: string | null;
  private loaded = false;
  private cache: ToolSearchSettings = cloneSettings(DEFAULT_TOOLSEARCH_SETTINGS);

  constructor(homeDir: string) {
    this.homeDir = homeDir;
    this.filePath = homeDir && homeDir !== ':memory:' ? path.join(homeDir, 'settings.json') : null;
  }

  private ensureLoaded(): void {
    if (this.loaded) return;
    this.loaded = true;
    if (!this.filePath) {
      this.cache = cloneSettings(DEFAULT_TOOLSEARCH_SETTINGS);
      return;
    }
    try {
      if (!fs.existsSync(this.filePath)) {
        this.cache = cloneSettings(DEFAULT_TOOLSEARCH_SETTINGS);
        return;
      }
      const raw = fs.readFileSync(this.filePath, 'utf8');
      this.cache = normalizeToolSearchSettings(JSON.parse(raw));
    } catch {
      this.cache = cloneSettings(DEFAULT_TOOLSEARCH_SETTINGS);
    }
  }

  private persist(): void {
    if (!this.filePath) return;
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    const serialized = `${JSON.stringify(this.cache, null, 2)}\n`;
    const tmpPath = `${this.filePath}.tmp-${process.pid}-${Date.now()}`;
    try {
      fs.writeFileSync(tmpPath, serialized, 'utf8');
      try {
        fs.renameSync(tmpPath, this.filePath);
      } catch {
        // Windows can reject atomic rename when destination is transiently locked.
        fs.writeFileSync(this.filePath, serialized, 'utf8');
      }
    } finally {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // Best-effort cleanup.
      }
    }
  }

  get(): ToolSearchSettings {
    this.ensureLoaded();
    return cloneSettings(this.cache);
  }

  update(patch: ToolSearchSettingsPatch): ToolSearchSettings {
    this.ensureLoaded();
    const next = cloneSettings(this.cache);
    if (patch.mode !== undefined) {
      const mode = normalizeMode(patch.mode);
      if (!mode) throw new Error(`Invalid mode: ${String(patch.mode)}`);
      next.mode = mode;
    }
    if (patch.deferPolicy !== undefined) {
      const policy = normalizeDeferPolicy(patch.deferPolicy);
      if (!policy) throw new Error(`Invalid deferPolicy: ${String(patch.deferPolicy)}`);
      next.deferPolicy = policy;
    }
    if (patch.maxResults !== undefined) {
      const maxResults = normalizeMaxResults(patch.maxResults);
      if (maxResults === undefined) throw new Error(`Invalid maxResults: ${String(patch.maxResults)}`);
      next.maxResults = maxResults;
    }
    if (patch.applyToSubagents !== undefined) {
      if (typeof patch.applyToSubagents !== 'boolean') {
        throw new Error('applyToSubagents must be a boolean');
      }
      next.applyToSubagents = patch.applyToSubagents;
    }
    if (patch.announceInContext !== undefined) {
      if (typeof patch.announceInContext !== 'boolean') {
        throw new Error('announceInContext must be a boolean');
      }
      next.announceInContext = patch.announceInContext;
    }
    if (patch.alwaysLoad !== undefined) {
      if (!Array.isArray(patch.alwaysLoad)) throw new Error('alwaysLoad must be a string array');
      next.alwaysLoad = normalizePatternList(patch.alwaysLoad);
    }
    if (patch.alwaysDefer !== undefined) {
      if (!Array.isArray(patch.alwaysDefer)) throw new Error('alwaysDefer must be a string array');
      next.alwaysDefer = normalizePatternList(patch.alwaysDefer);
    }
    this.cache = next;
    this.persist();
    return this.get();
  }
}

function cloneSettings(settings: ToolSearchSettings): ToolSearchSettings {
  return {
    ...settings,
    alwaysLoad: [...settings.alwaysLoad],
    alwaysDefer: [...settings.alwaysDefer],
  };
}
