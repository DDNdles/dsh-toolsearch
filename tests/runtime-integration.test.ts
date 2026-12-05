import { afterEach, describe, expect, test, vi } from 'vitest';
import { Context } from '@deepseek-ai/cordis';
import { createScope } from '@deepseek-ai/dsh-scope';
import { SystemPrompt } from '@deepseek-ai/dsh-system-prompt';
import { ToolsService, defineTool, projectToolSchema } from '@deepseek-ai/dsh-tools';
import { ToolExecutionPipeline, executeToolBatch } from '@deepseek-ai/dsh-tools/pipeline';
import { TypertRegistry } from '@deepseek-ai/dsh-typert-registry';
import { TypertGatewayService } from '@deepseek-ai/dsh-api-gateway';
import * as plugin from '../src/host/index.js';
import {
  DEFERRED_TOOL_CALL_NAME,
  LOCAL_TOOL_SEARCH_NAME,
  TOOL_SEARCH_NAME,
} from '../src/core/types.js';

interface TestHarness {
  ctx: any;
  tools: ToolsService;
  systemPrompt: SystemPrompt;
  commands: Map<string, any>;
  rpc: any;
  dispose: () => Promise<void>;
  createAgent: (id: string, opts?: { provider?: string; model?: string; depth?: number; presetAllow?: string[] }) => any;
  runPreStep: (agent: any) => Promise<any>;
  executeCalls: (agent: any, toolSet: any, calls: Array<{ id: string; name: string; arguments: string }>) => Promise<any>;
}

async function createRealDshHarness(
  modelCapabilities: Record<string, { toolUpdate?: 'addition-only' | 'in-history' }> = {},
): Promise<TestHarness> {
  const ctx: any = new Context();
  new TypertRegistry(ctx);
  ctx.provide('remoteAccess', { decide: () => ({ allowed: true }) });
  new TypertGatewayService(ctx, {
    websocketHeartbeatIntervalMs: 2000,
    streamInboxBytes: 262144,
    websocketCompression: 'deflate',
  });

  const systemPrompt = new SystemPrompt(ctx, {
    includeHarnessIdentity: true,
    includeRuntimeContext: true,
    personaPrefix: '',
    personaSuffix: '',
  });
  const tools = new ToolsService(ctx);
  const pipeline = new ToolExecutionPipeline(ctx);
  tools.setExecutor({
    describe: (defs: any[]) => ({ schemas: defs.map((def) => projectToolSchema(def, false)) }),
    execute: (input: any) => executeToolBatch(input, pipeline, () => 4),
  } as any);

  const commands = new Map<string, any>();
  ctx.provide('commands', {
    register: (cmd: any) => {
      commands.set(cmd.name, cmd);
      return () => commands.delete(cmd.name);
    },
  });
  ctx.provide('llm', {
    resolveModelInfo: async (provider: string, model: string) => {
      const cap = modelCapabilities[`${provider}/${model}`] ?? {};
      return { provider, id: model, name: model, ...cap };
    },
  });

  // Register realistic mix of core resident, builtin deferred, MCP deferred, and plugin tools.
  const executedCalls: Array<{ name: string; args: unknown }> = [];
  const registerDemo = (toolName: string, description: string, parameters: Record<string, any> = {}) => {
    tools.register(
      defineTool({
        name: toolName,
        description,
        parameters,
        output: {
          schema: { type: 'object', additionalProperties: true },
          render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
        },
        execute: async (args) => {
          executedCalls.push({ name: toolName, args });
          return { ok: true, tool: toolName, args: args as any };
        },
      }) as any,
    );
  };

  registerDemo('read', 'Read workspace file contents', {
    path: { type: 'string', required: true, description: 'File path' },
  });
  registerDemo('bash', 'Run a shell command', {
    command: { type: 'string', required: true, description: 'Command string' },
  });
  registerDemo('schedule_create', 'Create a recurring cron schedule job', {
    cron: { type: 'string', required: true, description: 'Cron expression' },
    prompt: { type: 'string', required: true, description: 'Prompt text' },
  });
  registerDemo('terminal_open', 'Open an interactive PTY terminal session', {
    shell: { type: 'string', description: 'Shell executable' },
  });
  registerDemo('mcp__github__create_issue', 'Create a GitHub issue in a repository', {
    repo: { type: 'string', required: true, description: 'owner/repo' },
    title: { type: 'string', required: true, description: 'Issue title' },
  });
  registerDemo('CreateWorkflow', 'Compile and launch a multi-agent workflow', {
    script: { type: 'string', required: true, description: 'TypeScript workflow script' },
  });

  const fiber = ctx.plugin(plugin, { dataDir: ':memory:' });
  await fiber;

  const scopes: any[] = [];
  const createAgent = (
    id: string,
    opts: { provider?: string; model?: string; depth?: number; presetAllow?: string[] } = {},
  ) => {
    const provider = opts.provider ?? 'deepseek';
    const model = opts.model ?? 'deepseek-reasoner';
    const agent: any = {
      id,
      options: { provider, model },
      model: { current: () => ({ provider, model }) },
      session: {
        id,
        header: { id, delegationDepth: opts.depth ?? 0 },
        surface: { contentGeneration: 1, nodes: [] as number[] },
        snapshotEvents: () => [],
      },
    };
    const scope = createScope(ctx, agent);
    scopes.push(scope);
    agent.scope = scope;
    agent.ctx = scope.ctx;
    if (opts.presetAllow) {
      agent.ctx.tools.restrict({ allow: opts.presetAllow });
    }
    ctx.emit('agent/created', { agent });
    return agent;
  };

  const runPreStep = async (agent: any) => {
    const selection = agent.model.current();
    const signal = new AbortController().signal;
    const toolSet = await tools.resolve({ agent, modelSelection: selection, signal } as any);
    const assembly = await systemPrompt.assemble({ scope: agent, modelSelection: selection, toolSet } as any);
    const decision = await ctx.waterfall('agent/pre-step', { agent, messages: [], turn: 1, step: 1, signal, modelSelection: selection }, () =>
      Promise.resolve({ kind: 'enter', messages: [] }),
    );
    return { toolSet, assembly, decision };
  };

  const executeCalls = async (
    agent: any,
    toolSet: any,
    calls: Array<{ id: string; name: string; arguments: string }>,
  ) => {
    return tools.execute({
      calls: calls.map((c) => ({ type: 'tool-call', ...c })),
      agent,
      toolSet,
      signal: new AbortController().signal,
    } as any);
  };

  return {
    ctx,
    tools,
    systemPrompt,
    commands,
    rpc: ctx.get('dshToolsearch'),
    createAgent,
    runPreStep,
    executeCalls,
    dispose: async () => {
      for (const scope of scopes) {
        try {
          await scope.dispose?.();
        } catch {
          // ignore
        }
      }
      await fiber.dispose();
    },
  };
}

let harness: TestHarness | undefined;

afterEach(async () => {
  if (harness) {
    await harness.dispose();
    harness = undefined;
  }
});

describe('dsh-toolsearch real DSH runtime integration', () => {
  test('native mode hides deferred schemas at step 1, announces names once, and unlocks after ToolSearch', async () => {
    harness = await createRealDshHarness({
      'deepseek/deepseek-reasoner': { toolUpdate: 'addition-only' },
    });
    const agent = harness.createAgent('agent-native');

    // Step 1: only core resident tools + ToolSearch are exposed.
    const step1 = await harness.runPreStep(agent);
    const step1Names = step1.assembly.tools.map((t: any) => t.name).sort();
    expect(step1Names).toEqual(['ToolSearch', 'bash', 'read']);
    expect(step1Names).not.toContain(LOCAL_TOOL_SEARCH_NAME);
    expect(step1Names).not.toContain(DEFERRED_TOOL_CALL_NAME);
    expect(step1Names).not.toContain('mcp__github__create_issue');

    // Incremental notice lists deferred names only (no schemas).
    expect(step1.decision.messages).toHaveLength(1);
    const notice = step1.decision.messages[0];
    expect(notice.source.kind).toBe('dsh-toolsearch');
    expect(notice.source.form).toBe('notice');
    expect(notice.content[0].text).toContain('mcp__github__create_issue');
    expect(notice.content[0].text).toContain('schedule_create');
    expect(notice.content[0].text).not.toContain('owner/repo');

    // Direct call to an unloaded deferred tool receives ZCode-style corrective guidance.
    const earlyFail = await harness.executeCalls(agent, step1.toolSet, [
      { id: 'c0', name: 'mcp__github__create_issue', arguments: '{"repo":"a/b","title":"hi"}' },
    ]);
    expect(earlyFail.results[0].result.isError).toBe(true);
    expect(earlyFail.results[0].result.content[0].text).toContain('select:mcp__github__create_issue');

    // Model calls ToolSearch to fetch and unlock mcp__github__create_issue.
    const searchBatch = await harness.executeCalls(agent, step1.toolSet, [
      { id: 'c1', name: TOOL_SEARCH_NAME, arguments: JSON.stringify({ query: 'select:mcp__github__create_issue', max_results: 5 }) },
    ]);
    expect(searchBatch.results[0].result.isError).toBe(false);
    const searchText = searchBatch.results[0].result.content[0].text;
    expect(searchText).toContain('<functions>');
    expect(searchText).toContain('"name":"mcp__github__create_issue"');
    expect(searchText).toContain('Loaded and unlocked: mcp__github__create_issue');
    step1.toolSet.dispose();

    // Step 2: mcp__github__create_issue is now unlocked natively, and no duplicate announcement is emitted!
    const step2 = await harness.runPreStep(agent);
    expect(step2.assembly.tools.map((t: any) => t.name).sort()).toEqual([
      'ToolSearch',
      'bash',
      'mcp__github__create_issue',
      'read',
    ]);
    expect(step2.decision.messages).toHaveLength(0);

    // Model invokes mcp__github__create_issue directly!
    const callBatch = await harness.executeCalls(agent, step2.toolSet, [
      { id: 'c2', name: 'mcp__github__create_issue', arguments: JSON.stringify({ repo: 'DDNdles/dsh-toolsearch', title: 'Works' }) },
    ]);
    expect(callBatch.results[0].result.isError).toBe(false);
    expect(callBatch.results[0].result.content[0].text).toContain('DDNdles/dsh-toolsearch');
    step2.toolSet.dispose();
  });

  test('local mode freezes tools array and executes deferred tools through real ToolExecutionPipeline', async () => {
    harness = await createRealDshHarness({
      'openai/gpt-4o': {}, // No toolUpdate -> auto resolves to local!
    });
    const guardSpy = vi.fn(() => undefined);
    harness.tools.guard(guardSpy);

    const agent = harness.createAgent('agent-local', { provider: 'openai', model: 'gpt-4o' });
    const step1 = await harness.runPreStep(agent);
    expect(step1.assembly.tools.map((t: any) => t.name).sort()).toEqual([
      DEFERRED_TOOL_CALL_NAME,
      LOCAL_TOOL_SEARCH_NAME,
      'bash',
      'read',
    ]);

    // Search via LocalToolSearch
    const searchBatch = await harness.executeCalls(agent, step1.toolSet, [
      { id: 'l1', name: LOCAL_TOOL_SEARCH_NAME, arguments: JSON.stringify({ query: 'cron schedule', max_results: 5 }) },
    ]);
    expect(searchBatch.results[0].result.isError).toBe(false);
    expect(searchBatch.results[0].result.content[0].text).toContain('schedule_create');
    expect(searchBatch.results[0].result.content[0].text).toContain('DeferredToolCall');

    // Repeated search deduplicates schema with already-loaded reminder
    const repeatBatch = await harness.executeCalls(agent, step1.toolSet, [
      { id: 'l2', name: LOCAL_TOOL_SEARCH_NAME, arguments: JSON.stringify({ query: 'select:schedule_create', max_results: 5 }) },
    ]);
    expect(repeatBatch.results[0].result.content[0].text).toContain('Tool definitions already available');
    expect(repeatBatch.results[0].result.content[0].text).not.toContain('<function>');
    step1.toolSet.dispose();

    // Step 2: top-level tools remain 100% frozen (KV cache safe!)
    const step2 = await harness.runPreStep(agent);
    expect(step2.assembly.tools.map((t: any) => t.name).sort()).toEqual([
      DEFERRED_TOOL_CALL_NAME,
      LOCAL_TOOL_SEARCH_NAME,
      'bash',
      'read',
    ]);

    // Calling resident tool via DeferredToolCall fails with ZCode direct-call guidance
    const residentFail = await harness.executeCalls(agent, step2.toolSet, [
      { id: 'l3', name: DEFERRED_TOOL_CALL_NAME, arguments: JSON.stringify({ name: 'read', input: { path: 'a.txt' } }) },
    ]);
    expect(residentFail.results[0].result.isError).toBe(true);
    expect(residentFail.results[0].result.content[0].text).toContain('Call read directly');

    // Calling deferred tool via DeferredToolCall runs real ToolExecutionPipeline & guards!
    const execBatch = await harness.executeCalls(agent, step2.toolSet, [
      {
        id: 'l4',
        name: DEFERRED_TOOL_CALL_NAME,
        arguments: JSON.stringify({
          name: 'schedule_create',
          input: { cron: '0 9 * * *', prompt: 'daily check' },
        }),
      },
    ]);
    expect(execBatch.results[0].result.isError).toBe(false);
    expect(execBatch.results[0].result.content[0].text).toContain('daily check');
    expect(guardSpy).toHaveBeenCalled();

    // Undiscovered tool with invalid args includes full input schema correction hint!
    const invalidUndiscovered = await harness.executeCalls(agent, step2.toolSet, [
      {
        id: 'l5',
        name: DEFERRED_TOOL_CALL_NAME,
        arguments: JSON.stringify({ name: 'mcp__github__create_issue', input: {} }),
      },
    ]);
    expect(invalidUndiscovered.results[0].result.isError).toBe(true);
    expect(invalidUndiscovered.results[0].result.content[0].text).toContain('select:mcp__github__create_issue');
    expect(invalidUndiscovered.results[0].result.content[0].text).toContain('"required":["repo","title"]');
    step2.toolSet.dispose();
  });

  test('defer-all hides even core tools initially and unlocks them on demand', async () => {
    harness = await createRealDshHarness({
      'deepseek/deepseek-reasoner': { toolUpdate: 'addition-only' },
    });
    await harness.rpc.updateSettings({ deferPolicy: 'defer-all' }, new AbortController().signal);
    const agent = harness.createAgent('agent-all');

    const step1 = await harness.runPreStep(agent);
    expect(step1.assembly.tools.map((t: any) => t.name)).toEqual([TOOL_SEARCH_NAME]);

    await harness.executeCalls(agent, step1.toolSet, [
      { id: 'd1', name: TOOL_SEARCH_NAME, arguments: JSON.stringify({ query: 'select:read', max_results: 5 }) },
    ]);
    step1.toolSet.dispose();

    const step2 = await harness.runPreStep(agent);
    expect(step2.assembly.tools.map((t: any) => t.name).sort()).toEqual([TOOL_SEARCH_NAME, 'read']);
    step2.toolSet.dispose();
  });

  test('never leaks tools restricted by another preset and auto-disables when 0 deferred tools exist', async () => {
    harness = await createRealDshHarness({
      'deepseek/deepseek-reasoner': { toolUpdate: 'addition-only' },
    });
    // Preset restricts agent to ONLY `read` (which is resident -> 0 deferred tools!).
    const agent = harness.createAgent('agent-readonly', { presetAllow: ['read'] });
    const step1 = await harness.runPreStep(agent);
    expect(step1.assembly.tools.map((t: any) => t.name)).toEqual(['read']);
    expect(step1.decision.messages).toHaveLength(0);
    step1.toolSet.dispose();
  });

  test('/toolsearch slash command inspects status, searches, and updates mode', async () => {
    harness = await createRealDshHarness();
    const cmd = harness.commands.get('toolsearch');
    expect(cmd).toBeDefined();

    const status = await cmd.handler({ rawInput: 'status' });
    expect(status.kind).toBe('success');
    expect(status.text).toContain('dsh-toolsearch');
    expect(status.text).toContain('Estimated initial schema tokens');

    const search = await cmd.handler({ rawInput: 'search github issue' });
    expect(search.kind).toBe('success');
    expect(search.text).toContain('mcp__github__create_issue');

    const modeChange = await cmd.handler({ rawInput: 'mode off' });
    expect(modeChange.kind).toBe('success');
    const settings = await harness.rpc.settings({}, new AbortController().signal);
    expect(settings.mode).toBe('off');
  });

  test('hot-connecting and disconnecting an MCP tool updates restrictions and emits incremental notices', async () => {
    harness = await createRealDshHarness({
      'deepseek/deepseek-reasoner': { toolUpdate: 'addition-only' },
    });
    const agent = harness.createAgent('agent-mcp-hot');

    const step1 = await harness.runPreStep(agent);
    expect(step1.decision.messages).toHaveLength(1);
    step1.toolSet.dispose();

    // Hot-register a new MCP tool mid-session
    const disposeMcp = harness.tools.register(
      defineTool({
        name: 'mcp__notion__search_pages',
        description: 'Search Notion workspace pages',
        parameters: { query: { type: 'string', required: true } },
        output: {
          schema: { type: 'object', additionalProperties: true },
          render: () => [{ type: 'text', text: 'ok' }],
        },
        execute: async () => ({ ok: true }),
      }) as any,
    );

    const step2 = await harness.runPreStep(agent);
    expect(step2.assembly.tools.map((t: any) => t.name)).not.toContain('mcp__notion__search_pages');
    expect(step2.decision.messages).toHaveLength(1);
    expect(step2.decision.messages[0].content[0].text).toContain('mcp__notion__search_pages');
    step2.toolSet.dispose();

    // Disconnect the MCP tool
    disposeMcp();
    const step3 = await harness.runPreStep(agent);
    expect(step3.decision.messages).toHaveLength(1);
    expect(step3.decision.messages[0].content[0].text).toContain('their MCP server disconnected');
    expect(step3.decision.messages[0].content[0].text).toContain('mcp__notion__search_pages');
    step3.toolSet.dispose();
  });

  test('subagent toggle, off mode, and plugin unload cleanly restore full tool visibility', async () => {
    harness = await createRealDshHarness({
      'deepseek/deepseek-reasoner': { toolUpdate: 'addition-only' },
    });
    await harness.rpc.updateSettings({ applyToSubagents: false }, new AbortController().signal);

    const main = harness.createAgent('agent-main', { depth: 0 });
    const sub = harness.createAgent('agent-sub', { depth: 1 });

    const mainStep = await harness.runPreStep(main);
    const subStep = await harness.runPreStep(sub);
    expect(mainStep.assembly.tools.map((t: any) => t.name)).not.toContain('schedule_create');
    expect(subStep.assembly.tools.map((t: any) => t.name)).toContain('schedule_create');
    expect(subStep.assembly.tools.map((t: any) => t.name)).not.toContain(TOOL_SEARCH_NAME);
    mainStep.toolSet.dispose();
    subStep.toolSet.dispose();

    // Switching mode to off restores all tools immediately on existing agents.
    await harness.rpc.updateSettings({ mode: 'off' }, new AbortController().signal);
    const mainOff = await harness.runPreStep(main);
    expect(mainOff.assembly.tools.map((t: any) => t.name)).toContain('schedule_create');
    expect(mainOff.assembly.tools.map((t: any) => t.name)).not.toContain(TOOL_SEARCH_NAME);
    mainOff.toolSet.dispose();

    // Re-enable and then dispose plugin -> restrictions must be fully released.
    await harness.rpc.updateSettings({ mode: 'native' }, new AbortController().signal);
    const mainAgain = await harness.runPreStep(main);
    expect(mainAgain.assembly.tools.map((t: any) => t.name)).not.toContain('schedule_create');
    mainAgain.toolSet.dispose();

    const { tools } = harness;
    await harness.dispose();
    harness = undefined;
    expect(tools.definitions(main).map((t: any) => t.name)).toContain('schedule_create');
  });

  test('Desktop/Web preset-scoped built-in tools appear in Settings catalog and work across native/local modes', async () => {
    const ctx: any = new Context();
    new TypertRegistry(ctx);
    ctx.provide('remoteAccess', { decide: () => ({ allowed: true }) });
    new TypertGatewayService(ctx, {
      websocketHeartbeatIntervalMs: 2000,
      streamInboxBytes: 262144,
      websocketCompression: 'deflate',
    });

    const systemPrompt = new SystemPrompt(ctx, {
      includeHarnessIdentity: true,
      includeRuntimeContext: true,
      personaPrefix: '',
      personaSuffix: '',
    });
    const tools = new ToolsService(ctx);
    const pipeline = new ToolExecutionPipeline(ctx);
    tools.setExecutor({
      describe: (defs: any[]) => ({ schemas: defs.map((def) => projectToolSchema(def, false)) }),
      execute: (input: any) => executeToolBatch(input, pipeline, () => 4),
    } as any);
    ctx.provide('llm', {
      resolveModelInfo: async () => ({}),
    });

    const makeTool = (name: string, description: string) =>
      defineTool({
        name,
        description,
        parameters: { q: { type: 'string' } },
        output: {
          schema: { type: 'object', additionalProperties: true },
          render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
        },
        execute: async (args) => ({ ok: true, tool: name, args: args as any }),
      }) as any;

    // Global scope has ONLY extension tools (just like DSH Desktop/Web after dsh-web-app disables base host tools).
    tools.register(makeTool('CreateWorkflow', 'Create a workflow'));
    tools.register(makeTool('AmendWorkflow', 'Amend a workflow'));

    // Standard agent preset scope owns built-in resident + deferred tools.
    const presetKey = { preset: 'standard' };
    const presetScope = createScope(ctx, presetKey);
    presetScope.ctx.tools.register(makeTool('read', 'Read workspace file'));
    presetScope.ctx.tools.register(makeTool('pwsh', 'Run PowerShell'));
    presetScope.ctx.tools.register(makeTool('job_list', 'List background jobs'));

    const agentPresetMap = new Map<any, { key: unknown }>();
    ctx.provide('agentPresets', {
      defaultId: 'standard',
      definitions: new Map([['standard', { generation: { key: presetKey } }]]),
      generations: new Map([[presetKey, { key: presetKey }]]),
      generationFor: (agentCtx: any) => agentPresetMap.get(agentCtx),
      acquireScope: async () => ({
        key: presetKey,
        [Symbol.asyncDispose]: async () => {},
      }),
    });

    const fork = ctx.plugin(plugin as any, { homeDir: ':memory:' });
    await fork;

    try {
      const rpc = ctx.get('dshToolsearch');
      const catalog = await rpc.catalog({}, new AbortController().signal);
      const residentNames = catalog.tools.filter((t: any) => !t.deferred).map((t: any) => t.name);
      const deferredNames = catalog.tools.filter((t: any) => t.deferred).map((t: any) => t.name);

      // Built-in core tools from the preset are present and listed FIRST as resident!
      expect(residentNames).toEqual(['pwsh', 'read']);
      expect(deferredNames).toEqual(['AmendWorkflow', 'CreateWorkflow', 'job_list']);
      expect(catalog.tools.slice(0, 2).map((t: any) => t.name)).toEqual(['pwsh', 'read']);

      // An agent bound to the preset scope inherits preset tools, defers preset job_list & global CreateWorkflow,
      // and can execute deferred preset tool `job_list` through DeferredToolCall in local mode.
      const agent: any = {
        id: 'preset-agent',
        session: {
          id: 'preset-agent',
          header: { id: 'preset-agent', delegationDepth: 0 },
          surface: { contentGeneration: 1, nodes: [] },
          snapshotEvents: () => [],
        },
        model: { current: () => ({ provider: 'openai', model: 'gpt-4o' }) },
      };
      const agentScope = createScope(ctx, agent, { parent: presetKey });
      agent.ctx = agentScope.ctx;
      agentPresetMap.set(agentScope.ctx, { key: presetKey });
      ctx.emit('agent/created', { agent });

      const toolSet = await tools.resolve({
        agent,
        modelSelection: { provider: 'openai', model: 'gpt-4o' },
        signal: new AbortController().signal,
      } as any);
      const assembly = await systemPrompt.assemble({
        scope: agent,
        modelSelection: { provider: 'openai', model: 'gpt-4o' },
        toolSet,
      } as any);
      const visibleNames = assembly.tools.map((t: any) => t.name).sort();
      expect(visibleNames).toEqual([DEFERRED_TOOL_CALL_NAME, LOCAL_TOOL_SEARCH_NAME, 'pwsh', 'read']);

      const callRes = await tools.execute({
        agent,
        toolSet,
        signal: new AbortController().signal,
        calls: [
          {
            id: 'p1',
            name: DEFERRED_TOOL_CALL_NAME,
            arguments: JSON.stringify({ name: 'job_list', input: { q: 'running' } }),
          },
        ],
      } as any);
      expect(callRes.results[0].result.isError).toBe(false);
      expect((callRes.results[0].result.content[0] as any).text).toContain('job_list');

      toolSet.dispose();
      await agentScope.dispose();
    } finally {
      await fork.dispose();
      await presetScope.dispose();
    }
  });
});
