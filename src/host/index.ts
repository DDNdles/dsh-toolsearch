import path from 'node:path';
import Schema from '@deepseek-ai/schemastery';
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths';
import {
  DEFERRED_TOOL_CALL_DESCRIPTION,
  LOCAL_TOOL_SEARCH_DESCRIPTION,
  NATIVE_TOOL_SEARCH_DESCRIPTION,
  TOOL_SEARCH_MAX_RESULTS_PARAM_DESCRIPTION,
  TOOL_SEARCH_QUERY_PARAM_DESCRIPTION,
  renderStaticSystemPromptGuidance,
} from '../core/description.js';
import {
  DEFERRED_TOOL_CALL_NAME,
  LOCAL_TOOL_SEARCH_NAME,
  TOOL_SEARCH_DEFAULT_RESULTS,
  TOOL_SEARCH_NAME,
  type ToolSchemaLike,
} from '../core/types.js';
import { registerToolSearchCommand } from './command.js';
import { ToolSearchRpcService } from './rpc.js';
import { ToolSearchService, type SearchExecutionResult } from './service.js';

export const name = 'dsh-toolsearch';
export const inject = ['tools', 'systemPrompt', 'llm', 'typertGateway'];
export const Config = Schema.object({
  dataDir: Schema.string().default(''),
});

const TOOL_SEARCH_PARAMETERS = {
  type: 'object',
  additionalProperties: false,
  required: ['query', 'max_results'],
  properties: {
    query: {
      type: 'string',
      description: TOOL_SEARCH_QUERY_PARAM_DESCRIPTION,
    },
    max_results: {
      type: 'number',
      default: TOOL_SEARCH_DEFAULT_RESULTS,
      description: TOOL_SEARCH_MAX_RESULTS_PARAM_DESCRIPTION,
    },
  },
} as const;

const TOOL_SEARCH_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['query', 'mode', 'matches', 'loaded', 'already_loaded', 'total_deferred_tools', 'renderedText'],
  properties: {
    query: { type: 'string' },
    mode: { type: 'string' },
    matches: { type: 'array', items: { type: 'string' } },
    loaded: { type: 'array', items: { type: 'string' } },
    already_loaded: { type: 'array', items: { type: 'string' } },
    total_deferred_tools: { type: 'number' },
    renderedText: { type: 'string' },
  },
} as const;

const DEFERRED_TOOL_CALL_PARAMETERS = {
  type: 'object',
  additionalProperties: false,
  required: ['name', 'input'],
  properties: {
    name: {
      type: 'string',
      description: 'Exact canonical name of the deferred tool to call.',
    },
    input: {
      type: 'object',
      additionalProperties: true,
      description: 'Arguments object matching the deferred tool schema returned by LocalToolSearch.',
    },
  },
} as const;

const DEFERRED_TOOL_CALL_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['target', 'blocks'],
  properties: {
    target: { type: 'string' },
    blocks: { type: 'array' },
  },
} as const;

function buildSearchToolDefinition(
  toolName: typeof TOOL_SEARCH_NAME | typeof LOCAL_TOOL_SEARCH_NAME,
  mode: 'native' | 'local',
  description: string,
  service: ToolSearchService,
) {
  return {
    name: toolName,
    description,
    parameters: TOOL_SEARCH_PARAMETERS,
    output: {
      schema: TOOL_SEARCH_OUTPUT_SCHEMA,
      render(_args: unknown, value: SearchExecutionResult) {
        return [{ type: 'text', text: value.renderedText }];
      },
      presentationMeta(_args: unknown, value: SearchExecutionResult) {
        return {
          dshToolsearch: {
            mode: value.mode,
            query: value.query,
            matches: value.matches,
            loaded: value.loaded,
            alreadyLoaded: value.already_loaded,
          },
        };
      },
    },
    isConcurrencySafe() {
      return true;
    },
    presentCall(args: { query?: unknown }) {
      const query = typeof args?.query === 'string' ? args.query : '';
      return {
        card: 'generic',
        title: query ? `${TOOL_SEARCH_NAME} ${query}` : TOOL_SEARCH_NAME,
        kind: 'search',
        rawInput: query,
      };
    },
    async execute(args: { query?: unknown; max_results?: unknown }, exec: any): Promise<SearchExecutionResult> {
      if (exec?.signal?.aborted) throw new Error('ToolSearch was cancelled.');
      const query = typeof args?.query === 'string' ? args.query : '';
      const maxResults =
        typeof args?.max_results === 'number' && Number.isFinite(args.max_results)
          ? args.max_results
          : undefined;
      return service.executeSearch(mode, { query, max_results: maxResults }, exec);
    },
  };
}

function buildDeferredCallToolDefinition(service: ToolSearchService) {
  return {
    name: DEFERRED_TOOL_CALL_NAME,
    description: DEFERRED_TOOL_CALL_DESCRIPTION,
    parameters: DEFERRED_TOOL_CALL_PARAMETERS,
    output: {
      schema: DEFERRED_TOOL_CALL_OUTPUT_SCHEMA,
      render(_args: unknown, value: { blocks: Record<string, unknown>[] }) {
        return value.blocks;
      },
    },
    presentCall(args: { name?: unknown }) {
      const target = typeof args?.name === 'string' ? args.name : '';
      return {
        card: 'generic',
        title: target ? `${DEFERRED_TOOL_CALL_NAME} · ${target}` : DEFERRED_TOOL_CALL_NAME,
        kind: 'execute',
        rawInput: target,
      };
    },
    async execute(args: { name?: unknown; input?: unknown }, exec: any) {
      const result = await service.executeDeferredCall(
        {
          name: typeof args?.name === 'string' ? args.name : '',
          input: (args?.input ?? undefined) as Record<string, unknown>,
        },
        exec,
      );
      if (Array.isArray(result.additionalContexts) && typeof exec?.deferContext === 'function') {
        for (const extra of result.additionalContexts) exec.deferContext(extra);
      }
      if (result.concludesTurn === true && typeof exec?.concludeTurn === 'function') {
        exec.concludeTurn();
      }
      if (result.isError) {
        throw new Error(result.errorMessage ?? `Deferred tool "${String(args?.name ?? '')}" failed.`);
      }
      return {
        target: String(args?.name ?? ''),
        blocks: [...result.content],
      };
    },
  };
}

function resolveDataDir(config: { dataDir?: string }): string {
  const configured = typeof config?.dataDir === 'string' ? config.dataDir.trim() : '';
  if (configured) return configured;
  try {
    return path.join(resolveDshHome(), 'dsh-toolsearch');
  } catch {
    return ':memory:';
  }
}

export function apply(ctx: any, config: { dataDir?: string } = {}) {
  const homeDir = resolveDataDir(config);
  const service = new ToolSearchService(ctx, homeDir);

  const nativeSearchTool = buildSearchToolDefinition(
    TOOL_SEARCH_NAME,
    'native',
    NATIVE_TOOL_SEARCH_DESCRIPTION,
    service,
  );
  const localSearchTool = buildSearchToolDefinition(
    LOCAL_TOOL_SEARCH_NAME,
    'local',
    LOCAL_TOOL_SEARCH_DESCRIPTION,
    service,
  );
  const deferredCallTool = buildDeferredCallToolDefinition(service);

  const controlSchemas: ToolSchemaLike[] = [
    { name: nativeSearchTool.name, description: nativeSearchTool.description, parameters: nativeSearchTool.parameters },
    { name: localSearchTool.name, description: localSearchTool.description, parameters: localSearchTool.parameters },
    { name: deferredCallTool.name, description: deferredCallTool.description, parameters: deferredCallTool.parameters },
  ];
  service.setControlToolSchemas(controlSchemas);

  // Clean up all scoped agent restrictions when the plugin unloads.
  ctx.effect(() => () => service.disposeAll(), 'dsh-toolsearch: release scoped restrictions');

  // Register ToolSearch, LocalToolSearch, and DeferredToolCall with step-time admission gating.
  ctx.effect(
    () =>
      ctx.tools.register(nativeSearchTool, {
        when: (context: any) => service.shouldAdmitControlTool(TOOL_SEARCH_NAME, context),
      }),
    'dsh-toolsearch: ToolSearch tool',
  );
  ctx.effect(
    () =>
      ctx.tools.register(localSearchTool, {
        when: (context: any) => service.shouldAdmitControlTool(LOCAL_TOOL_SEARCH_NAME, context),
      }),
    'dsh-toolsearch: LocalToolSearch tool',
  );
  ctx.effect(
    () =>
      ctx.tools.register(deferredCallTool, {
        when: (context: any) => service.shouldAdmitControlTool(DEFERRED_TOOL_CALL_NAME, context),
      }),
    'dsh-toolsearch: DeferredToolCall tool',
  );

  // Static system prompt guidance — only included when a search control tool is admitted in the step.
  const promptOrder =
    typeof ctx.systemPrompt?.getSectionOrder === 'function'
      ? (ctx.systemPrompt.getSectionOrder('MCP_SERVERS') ?? 3100) + 50
      : 3150;
  ctx.effect(
    () =>
      ctx.systemPrompt.section({
        name: 'tool:dsh-toolsearch',
        order: promptOrder,
        interpolate: false,
        text: ({ scope, toolSet }: { scope?: any; toolSet?: any }) => {
          if (ctx.tools.get(LOCAL_TOOL_SEARCH_NAME, scope, toolSet) !== undefined) {
            return renderStaticSystemPromptGuidance('local');
          }
          if (ctx.tools.get(TOOL_SEARCH_NAME, scope, toolSet) !== undefined) {
            return renderStaticSystemPromptGuidance('native');
          }
          return '';
        },
      }),
    'dsh-toolsearch: system prompt guidance',
  );

  // Attach to newly created agents so step 1 immediately defers non-resident tools.
  ctx.on('agent/created', ({ agent }: { agent?: any }) => {
    if (agent) service.attachAgent(agent);
  });
  ctx.on('agent/disposed', ({ agent, id }: { agent?: any; id?: string }) => {
    const targetId = typeof agent?.id === 'string' ? agent.id : typeof id === 'string' ? id : '';
    if (targetId) service.detachAgent(targetId);
  });

  // Keep per-agent deferred restrictions synchronized as MCP or plugin tools appear/disappear.
  ctx.on('tools/change', () => {
    service.onToolsChanged();
  });

  // Track model switches and compaction boundaries for cache-safe mode updates & re-announcements.
  ctx.on('session/event', (session: any, event: any) => {
    service.onSessionEvent(session, event);
  });

  // Emit incremental `<system-reminder>` deferred tool-name notices only when the catalog changes.
  ctx.on('agent/pre-step', async (payload: any, next: () => Promise<any>) => {
    const decision = await next();
    if (!decision || decision.kind === 'reject') return decision;
    const agent = payload?.agent;
    if (!agent || payload?.signal?.aborted) return decision;
    const announcement = service.buildPreStepAnnouncement(agent);
    if (!announcement) return decision;
    const existingMessages = Array.isArray(decision.messages) ? decision.messages : [];
    return {
      ...decision,
      messages: [announcement, ...existingMessages],
    };
  });

  // Provide ZCode-style corrective guidance when the model directly calls an unloaded deferred tool.
  ctx.on('tools/post-execute', async (exec: any, result: any, next: () => Promise<any>) => {
    const guidance = service.getUnloadedDirectCallGuidance(exec, result);
    const downstream = await next();
    if (!guidance) return downstream;
    if (downstream?.kind === 'block') return downstream;
    return {
      kind: 'block',
      feedback: [{ type: 'text', text: guidance }],
      ...(Array.isArray(downstream?.additionalContexts)
        ? { additionalContexts: downstream.additionalContexts }
        : {}),
    };
  });

  // Register optional `/toolsearch` slash command when commands service is present.
  ctx.effect(() => registerToolSearchCommand(ctx, service), 'dsh-toolsearch: /toolsearch command');

  // Expose Host<->Client Typert RPC service (`dshToolsearch`).
  new ToolSearchRpcService(ctx, service);

  ctx.logger?.info?.(
    `[dsh-toolsearch] active (mode=${service.getSettings().mode}, deferPolicy=${service.getSettings().deferPolicy})`,
  );
}
