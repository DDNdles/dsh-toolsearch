import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import {
  DEFAULT_TOOLSEARCH_SETTINGS,
  ToolSearchSettingsStore,
  normalizeToolSearchSettings,
} from '../src/host/settings.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('ToolSearchSettingsStore', () => {
  test('returns defaults when no settings file exists and persists valid patches atomically', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-toolsearch-settings-'));
    tempDirs.push(dir);

    const store = new ToolSearchSettingsStore(dir);
    expect(store.get()).toEqual(DEFAULT_TOOLSEARCH_SETTINGS);

    const updated = store.update({
      mode: 'local',
      deferPolicy: 'defer-all',
      maxResults: 12,
      applyToSubagents: false,
      alwaysLoad: ['read', 'bash', 'read'],
      alwaysDefer: ['mcp__*'],
    });
    expect(updated.mode).toBe('local');
    expect(updated.deferPolicy).toBe('defer-all');
    expect(updated.maxResults).toBe(12);
    expect(updated.applyToSubagents).toBe(false);
    expect(updated.alwaysLoad).toEqual(['read', 'bash']);
    expect(updated.alwaysDefer).toEqual(['mcp__*']);

    // Reload from disk with a fresh instance.
    const reloaded = new ToolSearchSettingsStore(dir);
    expect(reloaded.get()).toEqual(updated);
  });

  test('rejects invalid enum values and clamps out-of-range maxResults', () => {
    const store = new ToolSearchSettingsStore(':memory:');
    expect(() => store.update({ mode: 'bogus' as any })).toThrow(/Invalid mode/);
    expect(() => store.update({ deferPolicy: 'bogus' as any })).toThrow(/Invalid deferPolicy/);
    expect(store.update({ maxResults: 999 }).maxResults).toBe(30);
    expect(store.update({ maxResults: -5 }).maxResults).toBe(1);
    expect(normalizeToolSearchSettings({ mode: 'invalid', maxResults: 0 }).mode).toBe('auto');
  });
});
