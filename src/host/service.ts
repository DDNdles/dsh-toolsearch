import { createUserMessage } from '@deepseek-ai/dsh-llm';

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
  modelKey: string;
  knownDefs: Map<string, any>;
  ourDenied: Set<string>;
  externallyDenied: Set<string>;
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

function setsEqual(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false;
  for (const item of a) {
    if (!b.has(item)) return false;
  }
  return true;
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

  private getScopeDefinitions(scope: unknown): Map<string, any> {
    const map = new Map<string, any>();
    try {
      const defs = typeof this.ctx?.tools?.definitions === 'function' ? this.ctx.tools.definitions(scope) : [];
      if (Array.isArray(defs)) {
        for (const def of defs) {
          if (def && typeof def.name === 'string') map.set(def.name, def);
        }
      }
    } catch {
      // Tools service may be unavailable during teardown.
    }
    return map;
  }

  /** Read every global registered tool definition from DSH ToolsService. */
  private getGlobalDefinitions(): Map<string, any> {
    return this.getScopeDefinitions(undefined);
  }

  private getAgentPresetScopeKey(agent: any): unknown {
    const agentPresets = this.getAgentPresetsService();
    if (!agentPresets || typeof agentPresets.generationFor !== 'function') return undefined;
    try {
      const gen = (agent?.ctx ? agentPresets.generationFor(agent.ctx) : undefined) ?? agentPresets.generationFor(agent);
      return gen?.key;
    } catch {
      return undefined;
    }
  }

  /**
   * Read every inherited (global + enclosing agent-preset) tool definition available to `agent`
   * before our own `agent.ctx.tools.restrict({ deny })` filter is applied.
   */
  private getAgentInheritedDefinitions(
    agent: any,
    agentView: { visible: Map<string, any>; restrictableNames: Set<string> },
    knownDefs?: Map<string, any>,
  ): Map<string, any> {
    const map = this.getGlobalDefinitions();
    const presetKey = this.getAgentPresetScopeKey(agent);
    if (presetKey !== undefined) {
      for (const [name, def] of this.getScopeDefinitions(presetKey)) {
        map.set(name, def);
      }
    }
    for (const [name, def] of agentView.visible.entries()) {
      if (agentView.restrictableNames.has(name)) {
        map.set(name, def);
      }
    }
    if (knownDefs) {
      for (const [name, def] of map.entries()) {
        if (agentView.restrictableNames.has(name)) knownDefs.set(name, def);
      }
      for (const name of [...knownDefs.keys()]) {
        if (!agentView.restrictableNames.has(name)) {
          knownDefs.delete(name);
        } else if (!map.has(name)) {
          map.set(name, knownDefs.get(name));
        }
      }
    }
    return map;
  }

  /**
   * Read the combined catalog across the global root scope and mounted agent presets
   * (in DSH Desktop/Web, built-in core tools like read/write/edit/pwsh live inside agent presets).
   */
  private getCatalogDefinitions(extraScopeKeys: readonly unknown[] = []): Map<string, any> {
    const map = this.getGlobalDefinitions();

    const mergeScope = (scopeKey: unknown) => {
      if (scopeKey === undefined || scopeKey === null) return;
      for (const [name, def] of this.getScopeDefinitions(scopeKey)) {
        map.set(name, def);
      }
    };

    const agentPresets = this.getAgentPresetsService();
    if (agentPresets) {
      try {
        const defaultId = typeof agentPresets.defaultId === 'string' ? agentPresets.defaultId : undefined;
        const defaultKey = defaultId ? agentPresets.definitions?.get?.(defaultId)?.generation?.key : undefined;
        if (defaultKey !== undefined) {
          mergeScope(defaultKey);
        } else if (agentPresets.generations && typeof agentPresets.generations.keys === 'function') {
          for (const key of agentPresets.generations.keys()) mergeScope(key);
        }
      } catch {
        // Ignore transient preset registry state.
      }
    }

    for (const key of extraScopeKeys) mergeScope(key);

    for (const state of this.managed.values()) {
      mergeScope(this.getAgentPresetScopeKey(state.agent));
      for (const [name, def] of state.knownDefs.entries()) {
        if (!map.has(name)) map.set(name, def);
      }
    }

    return map;
  }

  private getAgentView(agent: any): { visible: Map<string, any>; restrictableNames: Set<string> } {
    try {
      if (typeof this.ctx?.tools?.view === 'function') {
        const view = this.ctx.tools.view(agent);
        return {
          visible: view?.visible instanceof Map ? view.visible : new Map(),
          restrictableNames: view?.restrictableNames instanceof Set ? view.restrictableNames : new Set(),
        };
      }
    } catch {
      // Fall back to definitions() when view() is absent in simplified test contexts.
    }
    const defs = typeof this.ctx?.tools?.definitions === 'function' ? this.ctx.tools.definitions(agent) : [];
    const visible = new Map<string, any>();
    for (const def of Array.isArray(defs) ? defs : []) {
      if (def && typeof def.name === 'string') visible.set(def.name, def);
    }
    const globals = this.getGlobalDefinitions();
    return { visible, restrictableNames: new Set(globals.keys()) };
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
    const agentView = this.getAgentView(agent);
    const knownDefs = new Map<string, any>();
    const inheritedDefs = this.getAgentInheritedDefinitions(agent, agentView, knownDefs);
    const externallyDenied = new Set<string>();
    for (const name of inheritedDefs.keys()) {
      if (!agentView.visible.has(name) && !isControlToolName(name)) {
        externallyDenied.add(name);
      }
    }

    const route = readAgentModelRoute(agent);
    const state: ManagedAgentState = {
      agentId,
      sessionId,
      agent,
      isSubagent: isAgentSubagent(agent),
      resolvedMode: this.resolveSyncModeHint(agent),
      modelKey: route.provider && route.model ? `${route.provider}/${route.model}` : '',
      knownDefs,
      ourDenied: new Set(),
      externallyDenied,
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
    this.releaseRestriction(state);
    this.managed.delete(agentId);
  }

  disposeAll(): void {
    for (const state of this.managed.values()) {
      this.releaseRestriction(state);
    }
    this.managed.clear();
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

  /** Recompute and atomically swap `agent.ctx.tools.restrict({ deny })` without triggering re-entrancy loops. */
  syncAgentRestriction(state: ManagedAgentState): void {
    const settings = this.settingsStore.get();
    const agentView = this.getAgentView(state.agent);
    const inheritedDefs = this.getAgentInheritedDefinitions(state.agent, agentView, state.knownDefs);

    // Refresh externally-denied tracking without falsely counting our own denials.
    for (const name of inheritedDefs.keys()) {
      if (isControlToolName(name)) continue;
      if (agentView.visible.has(name)) {
        state.externallyDenied.delete(name);
      } else if (!state.ourDenied.has(name)) {
        state.externallyDenied.add(name);
      }
    }
    for (const name of [...state.externallyDenied]) {
      if (!inheritedDefs.has(name)) state.externallyDenied.delete(name);
    }

    const active =
      state.resolvedMode !== 'off' &&
      !(state.isSubagent && !settings.applyToSubagents);

    const nextDenied = new Set<string>();
    if (active) {
      for (const [name, def] of inheritedDefs.entries()) {
        if (isControlToolName(name)) continue;
        if (!agentView.restrictableNames.has(name)) continue;
        if (state.externallyDenied.has(name)) continue;

        const configuredDeferred = shouldDeferTool(name, {
          deferPolicy: settings.deferPolicy,
          alwaysLoad: settings.alwaysLoad,
          alwaysDefer: settings.alwaysDefer,
          definitionDeferLoading: def?.deferLoading === true,
        });
        if (!configuredDeferred) continue;

        if (state.resolvedMode === 'native') {
          if (state.discoveredInSurface.has(name) || state.preCompactDiscovered.has(name)) continue;
        } else if (state.resolvedMode === 'local') {
          // ZCode Local mode: promote pre-compaction discovered tools after compaction.
          if (state.preCompactDiscovered.has(name)) continue;
        }
        nextDenied.add(name);
      }
    }

    if (setsEqual(nextDenied, state.ourDenied)) return;

    const scopedTools = state.agent?.ctx?.tools;
    if (!scopedTools || typeof scopedTools.restrict !== 'function') {
      state.ourDenied = nextDenied;
      return;
    }

    const prev = this.applyingRestriction;
    this.applyingRestriction = true;
    try {
      if (state.restrictDisposer) {
        try {
          state.restrictDisposer();
        } catch {
          // Ignore disposal errors on already-closed scopes.
        }
        state.restrictDisposer = undefined;
      }
      if (nextDenied.size > 0) {
        const denyList = [...nextDenied].sort();
        state.restrictDisposer = scopedTools.restrict({ deny: denyList });
      }
      state.ourDenied = nextDenied;
    } catch (error) {
      this.ctx?.logger?.warn?.(
        `[dsh-toolsearch] failed to apply scoped tool restriction for agent "${state.agentId}": ${error instanceof Error ? error.message : String(error)}`,
      );
      state.ourDenied = new Set();
    } finally {
      this.applyingRestriction = prev;
    }
  }

  onToolsChanged(): void {
    if (this.applyingRestriction) return;
    this.syncAllAgents();
  }

  onSessionEvent(session: any, event: any): void {
    if (!session || !event) return;
    if (event.type !== 'model/selection' && event.type !== 'compaction/summary' && event.type !== 'compaction/end') {
      return;
    }
    for (const state of this.managed.values()) {
      if (state.agent?.session !== session && state.sessionId !== session.id) continue;
      if (event.type === 'compaction/summary' || event.type === 'compaction/end') {
        this.refreshSurfaceStateIfChanged(state);
        this.syncAgentRestriction(state);
      } else if (event.type === 'model/selection') {
        const route = { provider: event.data?.provider, model: event.data?.model };
        void this.resolveModeForAgent(state.agent, route).then((mode) => {
          state.resolvedMode = mode;
          state.modelKey = route.provider && route.model ? `${route.provider}/${route.model}` : '';
          this.syncAgentRestriction(state);
        });
      }
    }
  }

  syncAllAgents(): void {
    for (const state of this.managed.values()) {
      state.resolvedMode = this.resolveSyncModeHint(state.agent);
      this.syncAgentRestriction(state);
    }
  }

  /** Step-time activation check (`when` callback for ToolSearch / LocalToolSearch / DeferredToolCall). */
  async shouldAdmitControlTool(
    controlName: typeof TOOL_SEARCH_NAME | typeof LOCAL_TOOL_SEARCH_NAME | typeof DEFERRED_TOOL_CALL_NAME,
    context: { agent?: any; modelSelection?: { provider?: string; model?: string }; signal?: AbortSignal },
  ): Promise<boolean> {
    const agent = context?.agent;
    if (!agent) return false;
    const state = this.attachAgent(agent);
    if (!state) return false;

    const mode = await this.resolveModeForAgent(agent, context.modelSelection, context.signal);
    const route = readAgentModelRoute(agent, context.modelSelection);
    const nextModelKey = route.provider && route.model ? `${route.provider}/${route.model}` : '';
    if (state.resolvedMode !== mode || state.modelKey !== nextModelKey) {
      state.resolvedMode = mode;
      state.modelKey = nextModelKey;
      this.syncAgentRestriction(state);
    }

    if (mode === 'off') return false;
    const hasConfiguredDeferred = this.hasConfiguredDeferredTools(state);
    if (!hasConfiguredDeferred) return false;

    if (controlName === TOOL_SEARCH_NAME) return mode === 'native';
    return mode === 'local';
  }

  private hasConfiguredDeferredTools(state: ManagedAgentState): boolean {
    const settings = this.settingsStore.get();
    const agentView = this.getAgentView(state.agent);
    const inheritedDefs = this.getAgentInheritedDefinitions(state.agent, agentView, state.knownDefs);
    for (const [name, def] of inheritedDefs.entries()) {
      if (isControlToolName(name)) continue;
      if (!agentView.restrictableNames.has(name)) continue;
      if (state.externallyDenied.has(name)) continue;
      if (
        shouldDeferTool(name, {
          deferPolicy: settings.deferPolicy,
          alwaysLoad: settings.alwaysLoad,
          alwaysDefer: settings.alwaysDefer,
          definitionDeferLoading: def?.deferLoading === true,
        })
      ) {
        return true;
      }
    }
    return false;
  }

  /** Build the complete allowed candidate catalog for one agent (never exposes externally denied tools). */
  private buildAgentCatalog(state: ManagedAgentState): {
    candidates: ToolSearchCandidate[];
    defsByName: Map<string, any>;
    availableNames: Set<string>;
    registeredNames: Set<string>;
  } {
    const agentView = this.getAgentView(state.agent);
    const inheritedDefs = this.getAgentInheritedDefinitions(state.agent, agentView, state.knownDefs);
    const defsByName = new Map<string, any>();
    const registeredNames = new Set<string>();

    // Inherited (global + agent preset) tools allowed for this agent (including ones currently hidden only by us).
    for (const [name, def] of inheritedDefs.entries()) {
      registeredNames.add(name);
      if (isControlToolName(name)) continue;
      if (state.externallyDenied.has(name)) continue;
      defsByName.set(name, def);
    }
    // Scope-local tools registered directly on this agent (e.g. submit_result) stay resident.
    for (const [name, def] of agentView.visible.entries()) {
      registeredNames.add(name);
      if (isControlToolName(name)) continue;
      defsByName.set(name, def);
    }

    const candidates: ToolSearchCandidate[] = [];
    for (const name of [...defsByName.keys()].sort()) {
      const def = defsByName.get(name)!;
      const schema = toSchemaLike(def);
      candidates.push({
        name,
        description: schema.description,
        searchHint: lookupSearchHint(name, typeof def.searchHint === 'string' ? def.searchHint : undefined),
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
    const targetDef = state
      ? this.getAgentInheritedDefinitions(state.agent, this.getAgentView(state.agent), state.knownDefs).get(targetName)
      : this.getCatalogDefinitions().get(targetName);

    if (!targetDef || state?.externallyDenied.has(targetName)) {
      throw new Error(`Deferred tool "${targetName}" is not available in this session.`);
    }
    if (state && !state.ourDenied.has(targetName)) {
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

    this.refreshSurfaceStateIfChanged(state);
    this.syncAgentRestriction(state);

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
  getUnloadedDirectCallGuidance(exec: any, result: any): string | undefined {
    if (!result?.isError || !exec?.agent || typeof exec.name !== 'string') return undefined;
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

  /** Produce live catalog, token savings, and per-session stats for Settings UI and `/toolsearch`. */
  getCatalogSnapshot(sessionId?: string, extraScopeKeys: readonly unknown[] = []): CatalogSnapshot {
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
      let lease: { key?: unknown; [Symbol.asyncDispose]?: () => Promise<void> } | undefined;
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

  /** Dry-run search against the current live global + preset catalog for Settings UI & `/toolsearch search`. */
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
