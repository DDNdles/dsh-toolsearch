import type { ToolSchemaLike } from './types.js';

/**
 * Deterministic token estimate for a JSON tool declaration.
 * JSON schemas average ~3.6 UTF-8 bytes per BPE token across DeepSeek/OpenAI/Claude tokenizers.
 */
export function estimateToolSchemaTokens(tool: ToolSchemaLike): number {
  const serialized = JSON.stringify({
    name: tool.name,
    description: tool.description ?? '',
    parameters: tool.parameters ?? {},
  });
  const bytes = Buffer.byteLength(serialized, 'utf8');
  return Math.max(1, Math.ceil(bytes / 3.6));
}

export function estimateAnnouncementNameTokens(names: readonly string[]): number {
  if (names.length === 0) return 0;
  const overhead = 60;
  const bytes = Buffer.byteLength(names.join('\n'), 'utf8');
  return overhead + Math.ceil(bytes / 3.6);
}

export interface TokenSavingsSummary {
  readonly totalTools: number;
  readonly residentCount: number;
  readonly deferredCount: number;
  readonly baselineTokens: number;
  readonly initialTokens: number;
  readonly savedTokens: number;
  readonly savedPercent: number;
}

export function computeTokenSavings(params: {
  readonly allTools: readonly ToolSchemaLike[];
  readonly deferredNames: ReadonlySet<string>;
  readonly controlTools: readonly ToolSchemaLike[];
}): TokenSavingsSummary {
  const { allTools, deferredNames, controlTools } = params;
  let baselineTokens = 0;
  let residentTokens = 0;
  let residentCount = 0;
  const deferredList: string[] = [];

  for (const tool of allTools) {
    const tokens = estimateToolSchemaTokens(tool);
    baselineTokens += tokens;
    if (deferredNames.has(tool.name)) {
      deferredList.push(tool.name);
    } else {
      residentCount++;
      residentTokens += tokens;
    }
  }

  const controlTokens = controlTools.reduce((sum, tool) => sum + estimateToolSchemaTokens(tool), 0);
  const nameListTokens = estimateAnnouncementNameTokens(deferredList);
  const initialTokens =
    deferredList.length > 0 ? residentTokens + controlTokens + nameListTokens : baselineTokens;
  const savedTokens = Math.max(0, baselineTokens - initialTokens);
  const savedPercent =
    baselineTokens > 0 ? Math.round((savedTokens / baselineTokens) * 1000) / 10 : 0;

  return {
    totalTools: allTools.length,
    residentCount,
    deferredCount: deferredList.length,
    baselineTokens,
    initialTokens,
    savedTokens,
    savedPercent,
  };
}
