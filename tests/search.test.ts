import { describe, expect, test } from 'vitest';
import { scoreSearchTools, searchTools } from '../src/core/search.js';
import type { ToolSearchCandidate } from '../src/core/types.js';

const CATALOG: ToolSearchCandidate[] = [
  {
    name: 'read',
    description: 'Read a file from workspace disk',
    searchHint: 'read file contents lines',
    deferred: false,
  },
  {
    name: 'schedule_create',
    description: 'Create a scheduled cron job or one-shot timer',
    searchHint: 'schedule recurring cron timer automation',
    deferred: true,
  },
  {
    name: 'schedule_list',
    description: 'List active scheduled jobs',
    searchHint: 'list cron jobs',
    deferred: true,
  },
  {
    name: 'terminal_open',
    description: 'Open an interactive PTY terminal',
    searchHint: 'interactive shell pty session',
    deferred: true,
  },
  {
    name: 'CreateWorkflow',
    description: 'Compile and launch a multi-agent workflow',
    searchHint: 'dynamic workflow orchestration subagent',
    aliases: ['create_workflow'],
    deferred: true,
  },
  {
    name: 'mcp__github__create_issue',
    description: 'Create a GitHub issue in a repository',
    mcp: { serverName: 'github', toolName: 'create_issue' },
    deferred: true,
  },
  {
    name: 'mcp__gitlab__create_issue',
    description: 'Create a GitLab issue',
    mcp: { serverName: 'gitlab', toolName: 'create_issue' },
    deferred: true,
  },
  {
    name: 'mcp__slack__send_message',
    description: 'Send a Slack channel message',
    mcp: { serverName: 'slack', toolName: 'send_message' },
    deferred: true,
  },
  {
    name: 'mcp__browser__navigate',
    description: 'Navigate browser tab to a URL',
    mcp: { serverName: 'browser', toolName: 'navigate' },
    deferred: true,
  },
  {
    name: 'office_convert',
    description: '将 Word 和 Excel 文档转换为 PDF 文件',
    searchHint: 'office docx pdf 转换 文档',
    deferred: true,
  },
];

describe('searchTools (ZCode parity)', () => {
  test('select: returns exact tools without max_results truncation and deduplicates', () => {
    const matches = searchTools(
      'select:schedule_create,terminal_open,mcp__slack__send_message,schedule_create,CreateWorkflow,mcp__browser__navigate,office_convert',
      CATALOG,
      2,
    );
    expect(matches).toEqual([
      'schedule_create',
      'terminal_open',
      'mcp__slack__send_message',
      'CreateWorkflow',
      'mcp__browser__navigate',
      'office_convert',
    ]);
  });

  test('select: supports aliases, resident tools, and MCP short names across multiple servers', () => {
    expect(searchTools('select:create_workflow,read', CATALOG)).toEqual(['CreateWorkflow', 'read']);
    expect(searchTools('select:create_issue', CATALOG)).toEqual([
      'mcp__github__create_issue',
      'mcp__gitlab__create_issue',
    ]);
  });

  test('case-insensitive exact name matches immediately (including resident)', () => {
    expect(searchTools('createworkflow', CATALOG)).toEqual(['CreateWorkflow']);
    expect(searchTools('READ', CATALOG)).toEqual(['read']);
  });

  test('mcp__ prefix returns matching deferred MCP tools capped by max_results', () => {
    expect(searchTools('mcp__git', CATALOG, 1)).toEqual(['mcp__github__create_issue']);
    expect(searchTools('mcp__git', CATALOG, 5)).toEqual([
      'mcp__github__create_issue',
      'mcp__gitlab__create_issue',
    ]);
  });

  test('keyword search excludes resident tools and ranks MCP/name parts above descriptions', () => {
    expect(searchTools('read file disk', CATALOG)).toEqual([]);
    const matches = searchTools('slack send', CATALOG);
    expect(matches[0]).toBe('mcp__slack__send_message');
  });

  test('+required filters strictly to matching candidates and ranks by remaining terms', () => {
    expect(searchTools('+github issue', CATALOG)).toEqual(['mcp__github__create_issue']);
    expect(searchTools('+slack +nonexistent', CATALOG)).toEqual([]);
  });

  test('treats regex metacharacters literally instead of compiling regexes', () => {
    expect(searchTools('schedule|terminal', CATALOG)).toEqual([]);
    expect(searchTools('.*', CATALOG)).toEqual([]);
  });

  test('supports CJK keyword queries via unicode-safe matching', () => {
    expect(searchTools('文档 转换', CATALOG)).toEqual(['office_convert']);
  });

  test('scoreSearchTools returns deterministic reasons and scores', () => {
    const scored = scoreSearchTools('cron schedule', CATALOG, 3);
    expect(scored.length).toBeGreaterThan(0);
    expect(scored[0]?.name).toBe('schedule_create');
    expect(scored[0]?.reason).toBe('keyword');
    expect(scored[0]!.score).toBeGreaterThan(0);
  });
});
