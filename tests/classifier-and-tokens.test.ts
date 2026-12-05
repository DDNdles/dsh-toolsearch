import { describe, expect, test } from 'vitest';
import { classifyToolCategory, shouldDeferTool, wildcardMatches } from '../src/core/classifier.js';
import { computeTokenSavings, estimateToolSchemaTokens } from '../src/core/tokens.js';
import {
  DEFERRED_TOOL_CALL_NAME,
  LOCAL_TOOL_SEARCH_NAME,
  TOOL_SEARCH_NAME,
} from '../src/core/types.js';

describe('classifier & deferral policies', () => {
  test('control tools are never deferred under any policy or alwaysDefer override', () => {
    for (const control of [TOOL_SEARCH_NAME, LOCAL_TOOL_SEARCH_NAME, DEFERRED_TOOL_CALL_NAME, 'run_code']) {
      expect(
        shouldDeferTool(control, {
          deferPolicy: 'defer-all',
          alwaysLoad: [],
          alwaysDefer: ['*'],
          definitionDeferLoading: true,
        }),
      ).toBe(false);
    }
  });

  test('core-resident keeps core tools loaded and defers secondary, MCP, and plugin tools', () => {
    const opts = { deferPolicy: 'core-resident' as const, alwaysLoad: [], alwaysDefer: [] };
    expect(shouldDeferTool('read', opts)).toBe(false);
    expect(shouldDeferTool('bash', opts)).toBe(false);
    expect(shouldDeferTool('grep', opts)).toBe(false);
    expect(shouldDeferTool('schedule_create', opts)).toBe(true);
    expect(shouldDeferTool('mcp__github__create_issue', opts)).toBe(true);
    expect(shouldDeferTool('CreateWorkflow', opts)).toBe(true);
  });

  test('defer-all defers even core tools unless explicitly pinned in alwaysLoad', () => {
    expect(shouldDeferTool('read', { deferPolicy: 'defer-all', alwaysLoad: [], alwaysDefer: [] })).toBe(true);
    expect(shouldDeferTool('bash', { deferPolicy: 'defer-all', alwaysLoad: ['bash'], alwaysDefer: [] })).toBe(false);
  });

  test('mcp-and-extensions keeps all built-in tools resident and defers MCP/extensions', () => {
    const opts = { deferPolicy: 'mcp-and-extensions' as const, alwaysLoad: [], alwaysDefer: [] };
    expect(shouldDeferTool('schedule_create', opts)).toBe(false);
    expect(shouldDeferTool('terminal_open', opts)).toBe(false);
    expect(shouldDeferTool('mcp__slack__post', opts)).toBe(true);
    expect(shouldDeferTool('CreateWorkflow', opts)).toBe(true);
  });

  test('wildcards and override precedence work cleanly', () => {
    expect(wildcardMatches('mcp__github__*', 'mcp__github__list_prs')).toBe(true);
    expect(wildcardMatches('mcp__github__*', 'mcp__gitlab__list_prs')).toBe(false);
    expect(
      shouldDeferTool('mcp__github__list_prs', {
        deferPolicy: 'defer-all',
        alwaysLoad: ['mcp__github__*'],
        alwaysDefer: ['mcp__*'],
      }),
    ).toBe(false);
    expect(
      shouldDeferTool('read', {
        deferPolicy: 'core-resident',
        alwaysLoad: [],
        alwaysDefer: ['read'],
      }),
    ).toBe(true);
  });

  test('classifyToolCategory distinguishes control, core, builtin, mcp, and extension', () => {
    expect(classifyToolCategory('ToolSearch')).toBe('control');
    expect(classifyToolCategory('read')).toBe('core');
    expect(classifyToolCategory('schedule_create')).toBe('builtin');
    expect(classifyToolCategory('mcp__demo__ping')).toBe('mcp');
    expect(classifyToolCategory('CreateWorkflow')).toBe('extension');
  });

  test('computeTokenSavings quantifies realistic schema token reduction', () => {
    const allTools = Array.from({ length: 30 }, (_, index) => ({
      name: index < 5 ? ['read', 'write', 'edit', 'glob', 'bash'][index]! : `mcp__srv__tool_${index}`,
      description: 'Detailed tool description explaining usage rules, flags, and edge cases. '.repeat(4),
      parameters: {
        type: 'object',
        properties: {
          target: { type: 'string', description: 'Primary target identifier or path' },
          options: { type: 'object', additionalProperties: true },
        },
        required: ['target'],
      },
    }));
    const deferred = new Set(allTools.slice(5).map((t) => t.name));
    const control = [
      {
        name: 'ToolSearch',
        description: 'Search deferred tools',
        parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
      },
    ];
    expect(estimateToolSchemaTokens(allTools[0]!)).toBeGreaterThan(20);
    const savings = computeTokenSavings({ allTools, deferredNames: deferred, controlTools: control });
    expect(savings.totalTools).toBe(30);
    expect(savings.deferredCount).toBe(25);
    expect(savings.residentCount).toBe(5);
    expect(savings.savedTokens).toBeGreaterThan(0);
    expect(savings.savedPercent).toBeGreaterThan(60);
  });
});
