export const TOOL_SEARCH_NAME = 'ToolSearch';
export const LOCAL_TOOL_SEARCH_NAME = 'LocalToolSearch';
export const DEFERRED_TOOL_CALL_NAME = 'DeferredToolCall';
export const RESERVED_PTC_TOOL_NAME = 'run_code';

export const TOOL_SEARCH_DEFAULT_RESULTS = 5;
export const TOOL_SEARCH_MIN_RESULTS = 1;
export const TOOL_SEARCH_MAX_RESULTS = 30;

export type ToolSearchMode = 'auto' | 'native' | 'local' | 'off';
export type ResolvedToolSearchMode = Exclude<ToolSearchMode, 'auto'>;
export type DeferPolicy = 'core-resident' | 'defer-all' | 'mcp-and-extensions';
export type ToolCategory = 'control' | 'core' | 'builtin' | 'mcp' | 'extension';

export interface McpNameParts {
  readonly serverName: string;
  readonly toolName: string;
}

export interface ToolSchemaLike {
  readonly name: string;
  readonly description?: string;
  readonly parameters?: Record<string, unknown>;
  readonly deferLoading?: boolean;
}

export interface ToolSearchCandidate {
  readonly name: string;
  readonly aliases?: readonly string[];
  readonly description?: string;
  readonly searchHint?: string;
  readonly mcp?: McpNameParts;
  readonly deferred: boolean;
  readonly category?: ToolCategory;
  readonly parameters?: Record<string, unknown>;
  readonly estimatedTokens?: number;
}

export interface ScoredToolMatch {
  readonly name: string;
  readonly score: number;
  readonly reason: 'select' | 'exact' | 'mcp-prefix' | 'keyword';
}

export interface ToolSearchAnnouncementDelta {
  readonly addedNames: readonly string[];
  readonly removedNames: readonly string[];
  readonly readdedNames: readonly string[];
  readonly hiddenNames: readonly string[];
}

export function toolSearchNameForMode(mode: ResolvedToolSearchMode): string {
  return mode === 'local' ? LOCAL_TOOL_SEARCH_NAME : TOOL_SEARCH_NAME;
}

export function isToolSearchName(name: string | undefined): boolean {
  return name === TOOL_SEARCH_NAME || name === LOCAL_TOOL_SEARCH_NAME;
}

export function isControlToolName(name: string | undefined): boolean {
  return (
    name === TOOL_SEARCH_NAME ||
    name === LOCAL_TOOL_SEARCH_NAME ||
    name === DEFERRED_TOOL_CALL_NAME ||
    name === RESERVED_PTC_TOOL_NAME
  );
}

export function isMcpToolName(name: string): boolean {
  return name.startsWith('mcp__') && name.indexOf('__', 5) > 5;
}

export function parseMcpToolName(name: string): McpNameParts | undefined {
  const match = /^mcp__(.+?)__(.+)$/.exec(name);
  if (!match || !match[1] || !match[2]) return undefined;
  return { serverName: match[1], toolName: match[2] };
}

/** Normalize an MCP tool name part the same way ZCode exposes model-visible MCP identifiers. */
export function toModelVisibleMcpNamePart(raw: string): string {
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}
