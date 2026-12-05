import {
  isControlToolName,
  isMcpToolName,
  type DeferPolicy,
  type ToolCategory,
} from './types.js';

/**
 * Default resident core tools in `core-resident` mode, directly mirroring ZCode's
 * resident tool set (Read/Write/Edit/Glob/Grep/Bash/AskUserQuestion/TodoWrite/
 * Skill/WebSearch/WebFetch/submit_result) mapped to DeepSeek Harness tool names.
 */
export const CORE_RESIDENT_TOOL_NAMES: ReadonlySet<string> = new Set([
  'read',
  'write',
  'edit',
  'apply_patch',
  'str_replace_editor',
  'read_image',
  'glob',
  'grep',
  'bash',
  'pwsh',
  'ask_user_question',
  'todo_write',
  'skill',
  'web_search',
  'web_fetch',
  'submit_result',
]);

/** First-party built-in DSH tools (observed in DeepSeek Harness 0.2.2-rc.x). */
export const FIRST_PARTY_BUILTIN_TOOL_NAMES: ReadonlySet<string> = new Set([
  ...CORE_RESIDENT_TOOL_NAMES,
  'schedule_create',
  'schedule_list',
  'schedule_view',
  'schedule_edit',
  'job_output',
  'job_list',
  'job_kill',
  'terminal_open',
  'terminal_send',
  'terminal_read',
  'terminal_signal',
  'terminal_close',
  'terminal_list',
  'session_search',
  'session_event_search',
  'session_trace',
  'session_event_trace',
  'session_event_read',
  'get_goal',
  'create_goal',
  'update_goal',
  'ralph',
  'ralph-loop',
  'list_subagent_models',
  'list_agents',
  'wait_agent',
  'send_message',
  'interrupt_agent',
  'team_task_create',
  'team_task_list',
  'team_task_get',
  'team_task_update',
  'office_render',
  'office_convert',
  'office_recalculate',
  'present',
  'working_directory',
  'load_workspace_dependencies',
  'cordis_inspect_list',
  'cordis_inspect_query',
]);

export function wildcardMatches(pattern: string, target: string): boolean {
  const trimmed = pattern.trim();
  if (!trimmed) return false;
  if (!trimmed.includes('*')) return trimmed === target;
  const escaped = trimmed.replace(/[|\\{}()[\]^$+?.]/g, '\\$&').replaceAll('*', '.*');
  return new RegExp(`^${escaped}$`).test(target);
}

export function matchesAnyPattern(patterns: readonly string[], target: string): boolean {
  for (const pattern of patterns) {
    if (wildcardMatches(pattern, target)) return true;
  }
  return false;
}

export function classifyToolCategory(name: string): ToolCategory {
  if (isControlToolName(name)) return 'control';
  if (isMcpToolName(name)) return 'mcp';
  if (CORE_RESIDENT_TOOL_NAMES.has(name)) return 'core';
  if (FIRST_PARTY_BUILTIN_TOOL_NAMES.has(name)) return 'builtin';
  return 'extension';
}

export interface DeferClassificationOptions {
  readonly deferPolicy: DeferPolicy;
  readonly alwaysLoad: readonly string[];
  readonly alwaysDefer: readonly string[];
  readonly definitionDeferLoading?: boolean;
}

/**
 * Determine whether a tool starts deferred (name-only until discovered via ToolSearch).
 * Control tools are never deferred; explicit user `alwaysLoad` takes highest precedence,
 * followed by explicit `alwaysDefer`, then tool-level `deferLoading: true`, then preset policy.
 */
export function shouldDeferTool(name: string, options: DeferClassificationOptions): boolean {
  if (isControlToolName(name)) return false;
  if (matchesAnyPattern(options.alwaysLoad, name)) return false;
  if (matchesAnyPattern(options.alwaysDefer, name)) return true;
  if (options.definitionDeferLoading === true) return true;
  switch (options.deferPolicy) {
    case 'defer-all':
      return true;
    case 'mcp-and-extensions':
      return isMcpToolName(name) || !FIRST_PARTY_BUILTIN_TOOL_NAMES.has(name);
    case 'core-resident':
    default:
      return !CORE_RESIDENT_TOOL_NAMES.has(name);
  }
}
