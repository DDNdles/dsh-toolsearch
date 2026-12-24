import { createUserMessage } from '@deepseek-ai/dsh-llm';
import { scopeChainOf } from '@deepseek-ai/dsh-scope';
import { RUN_CODE_NAME, type ToolDefinition, type ToolExecution } from '@deepseek-ai/dsh-tools';
import type { AgentToolRegistry } from '@deepseek-ai/dsh-tools/pipeline';

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    'dsh-toolsearch': {
      kind: 'dsh-toolsearch';
      form: 'notice';
      summary: string;
    };
  }
}
import {
  applyAnnouncementDelta,
  buildAnnouncementSummary,
  computeAnnouncementDelta,
  renderToolSearchAnnouncementMessage,
  type AnnouncedState,
} from '../core/announcement.js';
import { classifyToolCategory, matchesAnyPattern, shouldDeferTool } from '../core/classifier.js';
import {
  NO_MATCHING_TOOLS_MESSAGE,
  renderFunctionsBlock,
  renderLocalAlreadyLoadedReminder,
  renderLocalLoadedReminder,
  renderNativeAlreadyLoadedReminder,
  renderNativeLoadedReminder,
  renderUnloadedDirectCallError,
} from '../core/description.js';
import { lookupSearchHint } from '../core/hints.js';
import { scoreSearchTools, searchTools } from '../core/search.js';
import { computeTokenSavings, estimateToolSchemaTokens, type TokenSavingsSummary } from '../core/tokens.js';
import {
  DEFERRED_TOOL_CALL_NAME,
  LOCAL_TOOL_SEARCH_NAME,
  TOOL_SEARCH_DEFAULT_RESULTS,
  TOOL_SEARCH_NAME,
  isControlToolName,
  parseMcpToolName,
  type ResolvedToolSearchMode,
  type ToolCategory,
  type ToolSchemaLike,
  type ToolSearchCandidate,
} from '../core/types.js';
import { executeDeferredTarget } from './executor.js';
import {
  ANNOUNCEMENT_SOURCE_KIND,
  hydrateSessionToolSearchState,
  readSessionSurfaceSignature,
} from './recovery.js';
import {
  ToolSearchSettingsStore,
  type ToolSearchSettings,
  type ToolSearchSettingsPatch,
} from './settings.js';

export interface ManagedAgentStats {
  searches: number;
  toolsLoaded: number;
  deferredCalls: number;
}

interface ManagedAgentState {
  readonly agentId: string;
  readonly sessionId: string;
  readonly agent: any;
  readonly isSubagent: boolean;
  resolvedMode: ResolvedToolSearchMode;
  availableDefs: Map<string, ToolDefinition>;
  ourDenied: Set<string>;
  restrictDisposer: (() => void) | undefined;
  discoveredInSurface: Set<string>;
  preCompactDiscovered: Set<string>;
  announcedState: AnnouncedState;
  surfaceSignature: string;
  stats: ManagedAgentStats;
}

export interface CatalogToolItem {
  readonly name: string;
  readonly description: string;
  readonly category: ToolCategory;
  readonly deferred: boolean;
  readonly override: 'pinned-resident' | 'pinned-deferred' | 'policy';
  readonly estimatedTokens: number;
  readonly searchHint?: string;
  readonly mcpServer?: string;
}

export interface CatalogSnapshot {
  readonly settings: ToolSearchSettings;
  readonly savings: TokenSavingsSummary;
  readonly tools: readonly CatalogToolItem[];
  readonly activeAgents: number;
  readonly sessionStats?: {
    readonly sessionId: string;
    readonly mode: ResolvedToolSearchMode;
    readonly residentCount: number;
    readonly deferredCount: number;
    readonly loadedCount: number;
    readonly searches: number;
    readonly deferredCalls: number;
  };
}

export interface SearchExecutionResult {
  readonly query: string;
  readonly mode: ResolvedToolSearchMode;
  readonly matches: string[];
  readonly loaded: string[];
  readonly already_loaded: string[];
  readonly total_deferred_tools: number;
  readonly renderedText: string;
}

function isAgentSubagent(agent: any): boolean {
  const depth = Number(agent?.session?.header?.delegationDepth ?? 0);
  if (Number.isFinite(depth) && depth > 0) return true;
  if (typeof agent?.session?.header?.parentSessionId === 'string' && agent.session.header.parentSessionId.length > 0) {
    return true;
  }
  return false;
}

function readAgentModelRoute(agent: any, override?: { provider?: string; model?: string }): { provider: string; model: string } {
  if (override?.provider && override?.model) {
    return { provider: String(override.provider), model: String(override.model) };
  }
  try {
    const current = typeof agent?.model?.current === 'function' ? agent.model.current() : undefined;
    if (current?.provider && current?.model) {
      return { provider: String(current.provider), model: String(current.model) };
    }
  } catch {
    // Ignore uninitialized agent model state.
  }
  const opts = agent?.options;
  if (opts?.provider && opts?.model) {
    return { provider: String(opts.provider), model: String(opts.model) };
  }
  return { provider: '', model: '' };
}

function toSchemaLike(def: any): ToolSchemaLike {
  return {
    name: String(def.name),
    description: typeof def.description === 'string' ? def.description : '',
    parameters: (def.parameters && typeof def.parameters === 'object' ? def.parameters : { type: 'object', properties: {} }) as Record<string, unknown>,
    ...(def.deferLoading === true ? { deferLoading: true } : {}),
  };
}

export class ToolSearchService {
  readonly settingsStore: ToolSearchSettingsStore;
  private readonly managed = new Map<string, ManagedAgentState>();
  private readonly modelUpdateSupportCache = new Map<string, boolean>();
  private applyingRestriction = false;
  private controlSchemas: ToolSchemaLike[] = [];

  constructor(
    private readonly ctx: any,
    homeDir: string,
    private readonly controlRegistry: AgentToolRegistry,
  ) {
    this.settingsStore = new ToolSearchSettingsStore(homeDir);
  }

  setControlToolSchemas(schemas: readonly ToolSchemaLike[]): void {
    this.controlSchemas = [...schemas];
  }

  getSettings(): ToolSearchSettings {
    return this.settingsStore.get();
  }

  updateSettings(patch: ToolSearchSettingsPatch): ToolSearchSettings {
    const next = this.settingsStore.update(patch);
    this.syncAllAgents();
    return next;
  }

  private getAgentPresetsService(): any {
    try {
      return typeof this.ctx?.get === 'function' ? this.ctx.get('agentPresets') : this.ctx?.agentPresets;
    } catch {
      return undefined;
    }
  }

  private getScopeDefinitions(scope?: object): Map<string, ToolDefinition> {
    try {
      const definitions: readonly ToolDefinition[] = this.ctx.tools.getAll(scope);
      return new Map(definitions.map((definition) => [definition.name, definition]));
    } catch (error) {
      if ((error as { code?: string })?.code !== 'TOOL_REGISTRY_UNAVAILABLE') throw error;
      return new Map();
    }
  }

  /** Read every global registered tool definition from DSH ToolsService. */
  private getGlobalDefinitions(): Map<string, any> {
    return this.getScopeDefinitions(undefined);
  }

  private getInheritedDefinitions(agent: object): Map<string, ToolDefinition> {
    const definitions = this.getGlobalDefinitions();
    for (const scope of scopeChainOf(agent).slice(1).reverse()) {
      for (const [name, definition] of this.getScopeDefinitions(scope)) definitions.set(name, definition);
    }
    return definitions;
  }

  /**
   * Read the combined catalog across the global root scope and mounted agent presets
   * (in DSH Desktop/Web, built-in core tools like read/write/edit/pwsh live inside agent presets).
   */
  private getCatalogDefinitions(extraScopeKeys: readonly object[] = []): Map<string, ToolDefinition> {
    const map = this.getGlobalDefinitions();

    const mergeScope = (scopeKey: object | undefined) => {
      if (scopeKey === undefined || scopeKey === null) return;
      for (const [name, def] of this.getScopeDefinitions(scopeKey)) {
        map.set(name, def);
      }
    };

    for (const key of extraScopeKeys) mergeScope(key);

    for (const state of this.managed.values()) {
      for (const [name, def] of state.availableDefs.entries()) {
        if (!map.has(name)) map.set(name, def);
      }
    }

    return map;
  }

  /** Resolve `auto` against `ctx.llm.resolveModelInfo` (`toolUpdate`) with caching. */
  async resolveModeForAgent(
    agent: any,
    modelSelection?: { provider?: string; model?: string },
    signal?: AbortSignal,
  ): Promise<ResolvedToolSearchMode> {
    const settings = this.settingsStore.get();
    if (settings.mode === 'off') return 'off';
    if (isAgentSubagent(agent) && !settings.applyToSubagents) return 'off';
    if (settings.mode === 'native' || settings.mode === 'local') return settings.mode;

    const route = readAgentModelRoute(agent, modelSelection);
    if (!route.provider || !route.model) return 'native';
    const cacheKey = `${route.provider}/${route.model}`;
    const cached = this.modelUpdateSupportCache.get(cacheKey);
    if (cached !== undefined) return cached ? 'native' : 'local';

    let supportsToolUpdate = false;
    try {
      const llm = typeof this.ctx?.get === 'function' ? this.ctx.get('llm') : this.ctx?.llm;
      if (llm && typeof llm.resolveModelInfo === 'function') {
        const info = await llm.resolveModelInfo(route.provider, route.model, signal);
        supportsToolUpdate = info?.toolUpdate === 'addition-only' || info?.toolUpdate === 'in-history';
      } else {
        // Without an LLM capability registry, default to native dynamic unlock.
        supportsToolUpdate = true;
      }
    } catch {
      // Heuristic fallback if adapter lookup fails: DeepSeek routes support addition-only.
      supportsToolUpdate = /deepseek/i.test(route.provider);
    }
    this.modelUpdateSupportCache.set(cacheKey, supportsToolUpdate);
    return supportsToolUpdate ? 'native' : 'local';
  }

  private resolveSyncModeHint(agent: any): ResolvedToolSearchMode {
    const settings = this.settingsStore.get();
    if (settings.mode === 'off') return 'off';
    if (isAgentSubagent(agent) && !settings.applyToSubagents) return 'off';
    if (settings.mode === 'native' || settings.mode === 'local') return settings.mode;
    const route = readAgentModelRoute(agent);
    if (!route.provider || !route.model) return 'native';
    const cached = this.modelUpdateSupportCache.get(`${route.provider}/${route.model}`);
    if (cached !== undefined) return cached ? 'native' : 'local';
    return /deepseek/i.test(route.provider) ? 'native' : 'local';
  }

  attachAgent(agent: any): ManagedAgentState | undefined {
    const agentId = typeof agent?.id === 'string' ? agent.id : '';
    if (!agentId) return undefined;
    const existing = this.managed.get(agentId);
    if (existing) return existing;

    const sessionId = typeof agent?.session?.id === 'string' ? agent.session.id : agentId;
    const hydrated = hydrateSessionToolSearchState(agent?.session);
    const state: ManagedAgentState = {
      agentId,
      sessionId,
      agent,
      isSubagent: isAgentSubagent(agent),
      resolvedMode: this.resolveSyncModeHint(agent),
      availableDefs: new Map(),
      ourDenied: new Set(),
      restrictDisposer: undefined,
      discoveredInSurface: hydrated.surfaceDiscovered,
      preCompactDiscovered: hydrated.preCompactDiscovered,
      announcedState: hydrated.announcedState,
      surfaceSignature: hydrated.surfaceSignature,
      stats: { searches: 0, toolsLoaded: hydrated.allDiscovered.size, deferredCalls: 0 },
    };
    this.managed.set(agentId, state);
    this.syncAgentRestriction(state);
    return state;
  }

  detachAgent(agentId: string): void {
    const state = this.managed.get(agentId);
    if (!state) return;
    this.managed.delete(agentId);
    this.controlRegistry.set(state.agent, []);
    this.releaseRestriction(state);
  }

  disposeAll(): void {
    for (const id of this.managed.keys()) this.detachAgent(id);
  }

  private releaseRestriction(state: ManagedAgentState): void {
    if (!state.restrictDisposer) return;
    const disposer = state.restrictDisposer;
    state.restrictDisposer = undefined;
    state.ourDenied.clear();
    const prev = this.applyingRestriction;
    this.applyingRestriction = true;
    try {
      disposer();
    } catch {
      // Agent context may already be disposed.
    } finally {
      this.applyingRestriction = prev;
    }
  }

  private refreshSurfaceStateIfChanged(state: ManagedAgentState): void {
    const currentSig = readSessionSurfaceSignature(state.agent?.session);
    if (currentSig === state.surfaceSignature) return;
    const hydrated = hydrateSessionToolSearchState(state.agent?.session);
    // Preserve any newly-discovered live tools from the current in-flight turn that may not yet be committed.
    const previousLive = new Set([...state.discoveredInSurface, ...state.preCompactDiscovered]);
    const hydratedAll = hydrated.allDiscovered;
    state.discoveredInSurface = hydrated.surfaceDiscovered;
    state.preCompactDiscovered = hydrated.preCompactDiscovered;
    // If compaction pruned a previously discovered tool out of the surface, keep it in preCompactDiscovered.
    for (const name of previousLive) {
      if (!state.discoveredInSurface.has(name) && !hydratedAll.has(name)) {
        // Only carry forward if session actually compacted (surface shrunk or generation advanced with events).
        if (hydrated.preCompactDiscovered.size > 0 || hydrated.surfaceDiscovered.size === 0) {
          state.preCompactDiscovered.add(name);
        }
      }
    }
    state.announcedState = hydrated.announcedState;
    state.surfaceSignature = currentSig;
  }

  syncAgentRestriction(state: ManagedAgentState): void {
    if (this.applyingRestriction) return;
    const settings = this.settingsStore.get();
    this.applyingRestriction = true;
    try {
      // A deny only masks inherited tools. While our own restriction is live, getAll() omits the
      // names it hides, so read them back from the inherited definitions instead of releasing the
      // restriction just to see them. Releasing emits `tools/change`, and re-applying emits another
      // one; listeners such as dsh-ops may recompute on each event, so an unchanged deny set must
      // not tear down and re-apply its restriction.
      const visible = this.getScopeDefinitions(state.agent);
      const hasRestriction = state.restrictDisposer !== undefined;
      let inherited: Map<string, ToolDefinition> | undefined;
      const inheritedDefinitions = (): Map<string, ToolDefinition> => {
        inherited ??= this.getInheritedDefinitions(state.agent);
        return inherited;
      };
      if (hasRestriction) {
        for (const name of state.ourDenied) {
          if (visible.has(name)) continue;
          const definition = inheritedDefinitions().get(name);
          if (definition !== undefined) visible.set(name, definition);
        }
      }
      for (const name of visible.keys()) {
        if (isControlToolName(name) || name === RUN_CODE_NAME) visible.delete(name);
      }
      state.availableDefs = visible;
      const nextDenied = new Set<string>();
      let hasConfiguredDeferred = false;
      if (state.resolvedMode !== 'off' && !(state.isSubagent && !settings.applyToSubagents)) {
        for (const [name, definition] of visible) {
          const inheritedDefinition = inheritedDefinitions().get(name);
          if (!inheritedDefinition || definition !== inheritedDefinition) continue;
          if (!shouldDeferTool(name, {
            deferPolicy: settings.deferPolicy,
            alwaysLoad: settings.alwaysLoad,
            alwaysDefer: settings.alwaysDefer,
            definitionDeferLoading: definition.deferLoading === true,
          })) continue;
          hasConfiguredDeferred = true;
          if (state.preCompactDiscovered.has(name)) continue;
          if (state.resolvedMode === 'native' && state.discoveredInSurface.has(name)) continue;
          nextDenied.add(name);
        }
      }
      this.controlRegistry.set(state.agent, !hasConfiguredDeferred ? [] :
        state.resolvedMode === 'native' ? [TOOL_SEARCH_NAME] : [LOCAL_TOOL_SEARCH_NAME, DEFERRED_TOOL_CALL_NAME]);
      const unchanged = hasRestriction
        ? nextDenied.size === state.ourDenied.size && [...nextDenied].every((name) => state.ourDenied.has(name))
        : nextDenied.size === 0;
      if (!unchanged) {
        this.releaseRestriction(state);
        if (nextDenied.size > 0) {
          state.restrictDisposer = state.agent.ctx.tools.restrict({ deny: [...nextDenied].sort() });
        }
      }
      state.ourDenied = nextDenied;
    } catch (error) {
      // A restriction left over from an earlier sync must not keep tools hidden when this sync
      // cannot compute its replacement.
      this.releaseRestriction(state);
      state.availableDefs = new Map();
      this.controlRegistry.set(state.agent, []);
      this.ctx?.logger?.warn?.(
        `[dsh-toolsearch] failed to apply scoped tool restriction for agent "${state.agentId}": ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      this.applyingRestriction = false;
    }
  }

  onToolsChanged(): void {
    if (this.applyingRestriction) return;
    this.syncAllAgents();
  }

  onSessionEvent(session: any, event: any): void {
    if (!session || !event) return;
    if (event.type !== 'model/selection' && event.type !== 'agent-preset/selected' &&
        event.type !== 'compaction/summary' && event.type !== 'compaction/end') {
      return;
    }
    for (const state of this.managed.values()) {
      if (state.agent?.session !== session && state.sessionId !== session.id) continue;
      if (event.type === 'compaction/summary' || event.type === 'compaction/end') {
        this.refreshSurfaceStateIfChanged(state);
        this.syncAgentRestriction(state);
      } else if (event.type === 'model/selection') {
        const route = { provider: event.data?.provider, model: event.data?.model };
        void this.prepareAgentStep(state.agent, route).catch((error) => {
          this.ctx?.logger?.warn?.(
            `[dsh-toolsearch] failed to update agent "${state.agentId}" after model selection: ${error instanceof Error ? error.message : String(error)}`,
          );
        });
      } else {
        this.syncAgentRestriction(state);
      }
    }
  }

  syncAllAgents(): void {
    for (const state of this.managed.values()) {
      state.resolvedMode = this.resolveSyncModeHint(state.agent);
      this.syncAgentRestriction(state);
    }
  }

  async prepareAgentStep(agent: any, modelSelection?: { provider?: string; model?: string }, signal?: AbortSignal): Promise<void> {
    const state = this.attachAgent(agent);
    if (!state) return;
    const mode = await this.resolveModeForAgent(agent, modelSelection, signal);
    if (signal?.aborted || this.managed.get(state.agentId) !== state) return;
    state.resolvedMode = mode;
    this.refreshSurfaceStateIfChanged(state);
    this.syncAgentRestriction(state);
  }

  /** Build the complete allowed candidate catalog for one agent (never exposes externally denied tools). */
  private buildAgentCatalog(state: ManagedAgentState): {
    candidates: ToolSearchCandidate[];
    defsByName: Map<string, any>;
    availableNames: Set<string>;
    registeredNames: Set<string>;
  } {
    const defsByName = state.availableDefs;
    const registeredNames = new Set([...this.getInheritedDefinitions(state.agent).keys(), ...defsByName.keys()]);

    const candidates: ToolSearchCandidate[] = [];
    for (const name of [...defsByName.keys()].sort()) {
      const def = defsByName.get(name)!;
      const schema = toSchemaLike(def);
      candidates.push({
        name,
        description: schema.description,
        searchHint: lookupSearchHint(name, typeof (def as any).searchHint === 'string' ? (def as any).searchHint : undefined),
        mcp: parseMcpToolName(name),
        deferred: state.ourDenied.has(name),
        category: classifyToolCategory(name),
        parameters: schema.parameters,
        estimatedTokens: estimateToolSchemaTokens(schema),
      });
    }

    return {
      candidates,
      defsByName,
      availableNames: new Set(defsByName.keys()),
      registeredNames,
    };
  }

  /** Execute `ToolSearch` (native) or `LocalToolSearch` (local). */
  executeSearch(
    invokedMode: 'native' | 'local',
    args: { query: string; max_results?: number },
    exec: any,
  ): SearchExecutionResult {
    const agent = exec?.agent;
    const state = agent ? this.attachAgent(agent) : undefined;
    const settings = this.settingsStore.get();
    const query = typeof args.query === 'string' ? args.query : '';
    const maxResults =
      typeof args.max_results === 'number' && Number.isFinite(args.max_results)
        ? Math.max(1, Math.min(50, Math.floor(args.max_results)))
        : settings.maxResults || TOOL_SEARCH_DEFAULT_RESULTS;

    if (!state) {
      // Fallback when invoked without an agent (e.g. unit testing).
      const globals = this.getGlobalDefinitions();
      const catalog: ToolSearchCandidate[] = [...globals.values()]
        .filter((def) => !isControlToolName(def.name))
        .map((def) => {
          const schema = toSchemaLike(def);
          const deferred = shouldDeferTool(def.name, {
            deferPolicy: settings.deferPolicy,
            alwaysLoad: settings.alwaysLoad,
            alwaysDefer: settings.alwaysDefer,
            definitionDeferLoading: def.deferLoading === true,
          });
          return {
            name: def.name,
            description: schema.description,
            searchHint: lookupSearchHint(def.name),
            mcp: parseMcpToolName(def.name),
            deferred,
            parameters: schema.parameters,
          };
        });
      const matches = searchTools(query, catalog, maxResults);
      const defs = matches
        .map((name) => globals.get(name))
        .filter(Boolean)
        .map(toSchemaLike);
      const renderedText =
        defs.length > 0
          ? `${renderFunctionsBlock(defs)}\n${invokedMode === 'local' ? renderLocalLoadedReminder(matches) : renderNativeLoadedReminder(matches)}`
          : NO_MATCHING_TOOLS_MESSAGE;
      return {
        query,
        mode: invokedMode,
        matches,
        loaded: matches,
        already_loaded: [],
        total_deferred_tools: catalog.filter((c) => c.deferred).length,
        renderedText,
      };
    }

    this.refreshSurfaceStateIfChanged(state);
    const { candidates, defsByName } = this.buildAgentCatalog(state);
    const totalDeferred = candidates.filter((c) => c.deferred).length;
    const matches = searchTools(query, candidates, maxResults);

    state.stats.searches += 1;

    if (matches.length === 0) {
      return {
        query,
        mode: invokedMode,
        matches: [],
        loaded: [],
        already_loaded: [],
        total_deferred_tools: totalDeferred,
        renderedText: NO_MATCHING_TOOLS_MESSAGE,
      };
    }

    const newlyLoadedDeferred: string[] = [];
    const alreadyLoadedDeferred: string[] = [];
    const schemasToRender: ToolSchemaLike[] = [];

    for (const name of matches) {
      const def = defsByName.get(name);
      if (!def) continue;
      const isCurrentlyDeferred = state.ourDenied.has(name);
      const alreadyVisible = state.discoveredInSurface.has(name);

      if (isCurrentlyDeferred && alreadyVisible) {
        alreadyLoadedDeferred.push(name);
      } else {
        schemasToRender.push(toSchemaLike(def));
        if (isCurrentlyDeferred) {
          newlyLoadedDeferred.push(name);
          state.discoveredInSurface.add(name);
        }
      }
    }

    if (newlyLoadedDeferred.length > 0) {
      state.stats.toolsLoaded += newlyLoadedDeferred.length;
      if (invokedMode === 'native') {
        // Immediately lift restriction so the next step exposes the real native schemas.
        this.syncAgentRestriction(state);
      }
    }

    const chunks: string[] = [];
    if (schemasToRender.length > 0) {
      chunks.push(renderFunctionsBlock(schemasToRender));
    }
    if (newlyLoadedDeferred.length > 0) {
      chunks.push(
        invokedMode === 'local'
          ? renderLocalLoadedReminder(newlyLoadedDeferred)
          : renderNativeLoadedReminder(newlyLoadedDeferred),
      );
    }
    if (alreadyLoadedDeferred.length > 0) {
      chunks.push(
        invokedMode === 'local'
          ? renderLocalAlreadyLoadedReminder(alreadyLoadedDeferred)
          : renderNativeAlreadyLoadedReminder(alreadyLoadedDeferred),
      );
    }

    return {
      query,
      mode: invokedMode,
      matches,
      loaded: newlyLoadedDeferred,
      already_loaded: alreadyLoadedDeferred,
      total_deferred_tools: totalDeferred,
      renderedText: chunks.join('\n') || NO_MATCHING_TOOLS_MESSAGE,
    };
  }

  /** Execute `DeferredToolCall` in Local mode via DSH's full `ToolExecutionPipeline`. */
  async executeDeferredCall(
    args: { name: string; input: Record<string, unknown> },
    exec: any,
  ) {
    const targetName = typeof args.name === 'string' ? args.name.trim() : '';
    const targetInput =
      args.input && typeof args.input === 'object' && !Array.isArray(args.input) ? args.input : undefined;

    if (!targetName) {
      throw new Error('DeferredToolCall requires a non-empty string `name`.');
    }
    if (targetInput === undefined) {
      throw new Error('DeferredToolCall requires an object `input` argument.');
    }
    if (isControlToolName(targetName)) {
      throw new Error(`Tool "${targetName}" is a control tool and cannot be invoked through ${DEFERRED_TOOL_CALL_NAME}.`);
    }

    const agent = exec?.agent;
    const state = agent ? this.attachAgent(agent) : undefined;
    const targetDef = state?.availableDefs.get(targetName);
    if (!state || !targetDef) {
      throw new Error(`Deferred tool "${targetName}" is not available in this session.`);
    }
    if (!state.ourDenied.has(targetName)) {
      throw new Error(
        `Call ${targetName} directly using its normal tool call. ${DEFERRED_TOOL_CALL_NAME} is only for deferred tools.`,
      );
    }

    const wasDiscovered = Boolean(
      state && (state.discoveredInSurface.has(targetName) || state.preCompactDiscovered.has(targetName)),
    );
    if (state) state.stats.deferredCalls += 1;

    return executeDeferredTarget({
      ctx: this.ctx,
      targetDef,
      targetSchema: toSchemaLike(targetDef),
      targetInput,
      outerExec: exec,
      resolveTarget: () => state.ourDenied.has(targetName) ? state.availableDefs.get(targetName) : undefined,
      wasDiscovered,
    });
  }

  /** Build an incremental `<system-reminder>` notice for `agent/pre-step` when deferred names changed. */
  buildPreStepAnnouncement(agent: any): any | undefined {
    const settings = this.settingsStore.get();
    if (!settings.announceInContext) return undefined;
    const state = this.attachAgent(agent);
    if (!state || state.resolvedMode === 'off') return undefined;
    if (state.isSubagent && !settings.applyToSubagents) return undefined;

    const { availableNames, registeredNames } = this.buildAgentCatalog(state);
    const delta = computeAnnouncementDelta({
      previous: state.announcedState,
      currentDeferred: state.ourDenied,
      currentAvailable: availableNames,
      currentRegistered: registeredNames,
    });
    if (!delta) return undefined;

    applyAnnouncementDelta(state.announcedState, delta);
    const text = renderToolSearchAnnouncementMessage(delta, state.resolvedMode);
    const summary = buildAnnouncementSummary(delta);

    return createUserMessage({
      content: [{ type: 'text', text }],
      source: {
        kind: ANNOUNCEMENT_SOURCE_KIND,
        form: 'notice',
        summary,
      },
    });
  }

  /** Enhance `ToolNotFoundError` when the model tries to call an unloaded deferred tool directly. */
  getUnloadedDirectCallGuidance(exec: ToolExecution, result: any): string | undefined {
    if (!result?.isError || exec.definition || exec.parent || !exec.agent) return undefined;
    const state = this.managed.get(String(exec.agent.id ?? ''));
    if (!state || state.resolvedMode === 'off') return undefined;
    if (!state.ourDenied.has(exec.name)) return undefined;
    const code = result?.error?.info?.code ?? result?.error?.code;
    const message = String(result?.error?.message ?? '');
    if (code !== 'UNKNOWN_TOOL' && !/unknown tool|not found/i.test(message)) return undefined;
    return renderUnloadedDirectCallError(exec.name, state.resolvedMode);
  }

  getAgentMode(agent: any): ResolvedToolSearchMode {
    const id = typeof agent?.id === 'string' ? agent.id : '';
    const state = id ? this.managed.get(id) : undefined;
    return state?.resolvedMode ?? this.resolveSyncModeHint(agent);
  }

  /** Produce live catalog, token savings, and per-session stats for the Settings UI. */
  getCatalogSnapshot(sessionId?: string, extraScopeKeys: readonly object[] = []): CatalogSnapshot {
    const settings = this.settingsStore.get();
    const catalogDefs = this.getCatalogDefinitions(extraScopeKeys);
    const allSchemas: ToolSchemaLike[] = [];
    const deferredNames = new Set<string>();
    const items: CatalogToolItem[] = [];

    for (const name of [...catalogDefs.keys()]) {
      if (isControlToolName(name)) continue;
      const def = catalogDefs.get(name)!;
      const schema = toSchemaLike(def);
      allSchemas.push(schema);

      const pinnedResident = matchesAnyPattern(settings.alwaysLoad, name);
      const pinnedDeferred = !pinnedResident && matchesAnyPattern(settings.alwaysDefer, name);
      const deferred =
        settings.mode !== 'off' &&
        shouldDeferTool(name, {
          deferPolicy: settings.deferPolicy,
          alwaysLoad: settings.alwaysLoad,
          alwaysDefer: settings.alwaysDefer,
          definitionDeferLoading: def.deferLoading === true,
        });
      if (deferred) deferredNames.add(name);

      const mcp = parseMcpToolName(name);
      items.push({
        name,
        description: schema.description ?? '',
        category: classifyToolCategory(name),
        deferred,
        override: pinnedResident ? 'pinned-resident' : pinnedDeferred ? 'pinned-deferred' : 'policy',
        estimatedTokens: estimateToolSchemaTokens(schema),
        ...(lookupSearchHint(name) ? { searchHint: lookupSearchHint(name) } : {}),
        ...(mcp ? { mcpServer: mcp.serverName } : {}),
      });
    }

    items.sort(
      (a, b) =>
        Number(a.deferred) - Number(b.deferred) ||
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
    );

    const activeControls =
      settings.mode === 'off'
        ? []
        : settings.mode === 'local'
          ? this.controlSchemas.filter((c) => c.name === LOCAL_TOOL_SEARCH_NAME || c.name === DEFERRED_TOOL_CALL_NAME)
          : this.controlSchemas.filter((c) => c.name === TOOL_SEARCH_NAME);

    const savings = computeTokenSavings({
      allTools: allSchemas,
      deferredNames,
      controlTools: activeControls,
    });

    let sessionStats: CatalogSnapshot['sessionStats'];
    if (sessionId) {
      const matched = [...this.managed.values()].find(
        (entry) => entry.sessionId === sessionId || entry.agentId === sessionId,
      );
      if (matched) {
        const { availableNames } = this.buildAgentCatalog(matched);
        sessionStats = {
          sessionId: matched.sessionId,
          mode: matched.resolvedMode,
          residentCount: Math.max(0, availableNames.size - matched.ourDenied.size),
          deferredCount: matched.ourDenied.size,
          loadedCount: matched.discoveredInSurface.size + matched.preCompactDiscovered.size,
          searches: matched.stats.searches,
          deferredCalls: matched.stats.deferredCalls,
        };
      }
    }

    return {
      settings,
      savings,
      tools: items,
      activeAgents: this.managed.size,
      ...(sessionStats ? { sessionStats } : {}),
    };
  }

  /** Acquire default preset scope when available so Desktop/Web built-in tools are always included. */
  async getCatalogSnapshotAsync(sessionId?: string): Promise<CatalogSnapshot> {
    const agentPresets = this.getAgentPresetsService();
    if (agentPresets && typeof agentPresets.acquireScope === 'function') {
      let lease: { key?: object; [Symbol.asyncDispose]?: () => Promise<void> } | undefined;
      try {
        lease = await agentPresets.acquireScope();
        return this.getCatalogSnapshot(sessionId, lease?.key !== undefined ? [lease.key] : []);
      } catch {
        // Fall back to synchronous inspection if preset acquisition fails.
      } finally {
        try {
          await lease?.[Symbol.asyncDispose]?.();
        } catch {
          // Ignore lease disposal errors.
        }
      }
    }
    return this.getCatalogSnapshot(sessionId);
  }

  /** Dry-run search against the current live global + preset catalog for the Settings UI. */
  previewSearch(query: string, maxResults?: number, snapshotOverride?: CatalogSnapshot) {
    const snapshot = snapshotOverride ?? this.getCatalogSnapshot();
    const candidates: ToolSearchCandidate[] = snapshot.tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      searchHint: tool.searchHint,
      mcp: parseMcpToolName(tool.name),
      deferred: tool.deferred,
      category: tool.category,
      estimatedTokens: tool.estimatedTokens,
    }));
    const limit = maxResults ?? snapshot.settings.maxResults;
    const scored = scoreSearchTools(query, candidates, limit);
    return {
      query,
      totalDeferred: snapshot.savings.deferredCount,
      matches: scored.map((entry) => {
        const meta = snapshot.tools.find((item) => item.name === entry.name);
        return {
          ...entry,
          category: meta?.category ?? 'extension',
          deferred: meta?.deferred ?? true,
          estimatedTokens: meta?.estimatedTokens ?? 0,
          description: meta?.description ?? '',
        };
      }),
    };
  }

  async previewSearchAsync(query: string, maxResults?: number) {
    const snapshot = await this.getCatalogSnapshotAsync();
    return this.previewSearch(query, maxResults, snapshot);
  }
}
