import {
  DEFERRED_TOOL_CALL_NAME,
  LOCAL_TOOL_SEARCH_NAME,
  TOOL_SEARCH_NAME,
  type ResolvedToolSearchMode,
  type ToolSchemaLike,
} from './types.js';

function buildSearchDescription(opening: string, callingConvention: string, resultNote: string): string {
  return `${opening}

Deferred tools appear by name in <system-reminder> messages. Until fetched, only the name is known — there is no parameter schema, so the tool cannot be invoked. This tool takes a query, matches it against the deferred tool list, and returns the matched tools' complete JSONSchema definitions inside a <functions> block. ${callingConvention}

Result format: each matched tool appears as one <function>{"description": "...", "name": "...", "parameters": {...}}</function> line inside the <functions> block${resultNote}

Query forms:
Regular expressions are not supported. Use space-separated keywords for broad searches, or "select:<name>[,<name>...]" for exact tool names. Characters such as "|" and ".*" are treated literally. For example, use "shell terminal execute command".

- "select:schedule_create,mcp__github__create_issue" — fetch these exact deferred tools by name
- "terminal pty interactive" — keyword search, up to max_results best matches
- "+schedule cron" — require "schedule" to match, rank by remaining terms`;
}

export const NATIVE_TOOL_SEARCH_DESCRIPTION = buildSearchDescription(
  'Fetches full schema definitions for deferred tools and immediately unlocks them so they can be called.',
  'Once a tool\'s schema appears in that result, it is callable directly on the next step like any tool defined at the top of the prompt.',
  ' — the same encoding as the tool list at the top of this prompt.',
);

export const LOCAL_TOOL_SEARCH_DESCRIPTION = `${buildSearchDescription(
  'Fetches full schema definitions for deferred tools so they can be called using DeferredToolCall.',
  'Call deferred tools through DeferredToolCall with {name, input}. Call resident tools directly using their normal tool calls, even if their definitions were returned by direct selection.',
  '. For deferred tools, parameters describes the input object passed to DeferredToolCall.',
)}

Example (schedule_list is deferred and already loaded):
<example>
DeferredToolCall({"name":"schedule_list","input":{}})
</example>`;

export const DEFERRED_TOOL_CALL_DESCRIPTION =
  'Immediately call one deferred tool and return its result. Use LocalToolSearch to load its complete definition, then pass its exact name and input object. Only deferred tools can be called here; call resident tools directly using their normal tool calls.';

export const TOOL_SEARCH_QUERY_PARAM_DESCRIPTION =
  'Query to find deferred tools. Use "select:<tool_name>" for direct selection, or keywords to search. Regular expressions are not supported.';

export const TOOL_SEARCH_MAX_RESULTS_PARAM_DESCRIPTION =
  'Maximum number of results to return (default: 5).';

export const NO_MATCHING_TOOLS_MESSAGE =
  'No matching deferred tools found. Loaded tools are not searchable here and need no loading. Check your loaded tool list and query; try corrected spelling, alternative names, or broader keywords before concluding a tool is missing.';

export function renderToolDefinitionXml(tool: ToolSchemaLike): string {
  return `<function>${JSON.stringify({
    description: tool.description ?? '',
    name: tool.name,
    parameters: tool.parameters ?? { type: 'object', properties: {} },
  })}</function>`;
}

export function renderFunctionsBlock(tools: readonly ToolSchemaLike[]): string {
  if (tools.length === 0) return '';
  return `<functions>\n${tools.map(renderToolDefinitionXml).join('\n')}\n</functions>`;
}

export function wrapSystemReminder(body: string): string {
  return `<system-reminder>\n${body}\n</system-reminder>`;
}

export function renderNativeLoadedReminder(names: readonly string[]): string {
  const action = names.length === 1 ? 'Call it directly' : 'Call them directly';
  return wrapSystemReminder(
    `Loaded and unlocked: ${names.join(', ')}. ${action} using normal tool calls per the schema above. No additional ${TOOL_SEARCH_NAME} is needed for these tools.`,
  );
}

export function renderNativeAlreadyLoadedReminder(names: readonly string[]): string {
  return wrapSystemReminder(
    `Tool definitions already loaded in this conversation: ${names.join(', ')}. Call them directly using their normal tool calls. Searching again does not execute them.`,
  );
}

export function renderLocalLoadedReminder(names: readonly string[]): string {
  const action = names.length === 1 ? 'Call it now' : 'Call them now';
  return wrapSystemReminder(
    `Loaded: ${names.join(', ')}. ${action} with ${DEFERRED_TOOL_CALL_NAME} {"name":"<tool name>","input":{...}}, using the exact tool name and filling input according to its schema above. No additional ${LOCAL_TOOL_SEARCH_NAME} is needed before calling these tools.`,
  );
}

export function renderLocalAlreadyLoadedReminder(names: readonly string[]): string {
  return wrapSystemReminder(
    `Tool definitions already available in this conversation: ${names.join(', ')}. Use ${DEFERRED_TOOL_CALL_NAME} with {name, input} to execute these tools. Searching again does not execute them.`,
  );
}

export function renderUnloadedDirectCallError(name: string, mode: ResolvedToolSearchMode): string {
  if (mode === 'local') {
    return `Tool "${name}" is a deferred tool whose schema is not loaded directly. Use ${LOCAL_TOOL_SEARCH_NAME} with {"query": "select:${name}"} to load its schema, then invoke it through ${DEFERRED_TOOL_CALL_NAME} with {"name": "${name}", "input": {...}}.`;
  }
  return `Tool "${name}" is a deferred tool whose schema has not been loaded yet. Call ${TOOL_SEARCH_NAME} with {"query": "select:${name}"} first to load and unlock its definition, then call ${name} directly.`;
}

export function renderValidationCorrectionHint(
  tool: ToolSchemaLike,
  mode: ResolvedToolSearchMode,
  baseError: string,
): string {
  const searchName = mode === 'local' ? LOCAL_TOOL_SEARCH_NAME : TOOL_SEARCH_NAME;
  const schemaJson = JSON.stringify(tool.parameters ?? { type: 'object', properties: {} });
  const lines = [
    baseError,
    '',
    `Tool "${tool.name}" was not yet fetched via ${searchName}. Parameter validation errors often occur when arrays, numbers, or booleans are passed as strings or required fields are omitted.`,
    `Use ${searchName} with {"query": "select:${tool.name}"} to load its schema before calling, or retry with valid arguments matching its input schema:`,
    schemaJson,
  ];
  if (mode === 'local') {
    lines.push(
      `Invoke this deferred tool via ${DEFERRED_TOOL_CALL_NAME} {"name":"${tool.name}","input":{...}}.`,
    );
  }
  return lines.join('\n');
}

export function renderStaticSystemPromptGuidance(mode: ResolvedToolSearchMode): string {
  if (mode === 'off') return '';
  if (mode === 'local') {
    return [
      '## On-Demand Tool Search (Local Mode)',
      `Deferred tools are listed by name in <system-reminder> notices without parameter schemas to keep context compact.`,
      `When you need a deferred tool, call \`${LOCAL_TOOL_SEARCH_NAME}\` with \`select:<name>\` or space-separated keywords, then execute it with \`${DEFERRED_TOOL_CALL_NAME}\` passing \`{"name": "<tool>", "input": {...}}\`.`,
      'Call resident tools directly using their normal tool calls.',
    ].join('\n');
  }
  return [
    '## On-Demand Tool Search',
    `Deferred tools are listed by name in <system-reminder> notices without parameter schemas to keep context compact.`,
    `When you need any deferred tool, call \`${TOOL_SEARCH_NAME}\` with \`select:<name>[,<name>...]\` or space-separated keywords to load and unlock its schema, then call the unlocked tool directly.`,
  ].join('\n');
}
