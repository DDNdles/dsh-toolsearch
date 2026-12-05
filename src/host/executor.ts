import { randomUUID } from 'node:crypto';
import { renderValidationCorrectionHint } from '../core/description.js';
import type { ToolSchemaLike } from '../core/types.js';

export interface DeferredExecutionResult {
  readonly isError: boolean;
  readonly content: readonly Record<string, unknown>[];
  readonly errorMessage?: string;
  readonly additionalContexts?: readonly unknown[];
  readonly concludesTurn?: boolean;
}

type PipelineConstructor = new (ctx: any, source?: { get?: (name: string, scope?: any, toolSet?: any) => any }) => {
  prepare(exec: any): Promise<any>;
  dispatch(exec: any): Promise<any>;
  complete(exec: any, outcome: any): Promise<any>;
};

let cachedPipelineCtor: PipelineConstructor | null | undefined;

async function loadToolExecutionPipeline(): Promise<PipelineConstructor | null> {
  if (cachedPipelineCtor !== undefined) return cachedPipelineCtor;
  try {
    const mod = await import('@deepseek-ai/dsh-tools/pipeline');
    cachedPipelineCtor = typeof mod.ToolExecutionPipeline === 'function' ? (mod.ToolExecutionPipeline as PipelineConstructor) : null;
  } catch {
    cachedPipelineCtor = null;
  }
  return cachedPipelineCtor;
}

function isInvalidArgsResult(result: any): boolean {
  const code = result?.error?.info?.code ?? result?.error?.code;
  if (code === 'INVALID_ARGS') return true;
  const msg = String(result?.error?.message ?? '');
  return /\binvalid arguments?\b|\bschema\b|\brequired\b/i.test(msg);
}

function extractTextFromBlocks(content: unknown): string {
  if (!Array.isArray(content)) return '';
  return content
    .filter((block: any) => block && block.type === 'text' && typeof block.text === 'string')
    .map((block: any) => block.text)
    .join('\n');
}

/**
 * Execute an unwrapped deferred tool through DSH's real `ToolExecutionPipeline`,
 * preserving pre-execute policies, user approval prompts, guards, signal fusion,
 * post-execute hooks, output schema validation, and result presentation.
 */
export async function executeDeferredTarget(params: {
  readonly ctx: any;
  readonly targetDef: any;
  readonly targetSchema: ToolSchemaLike;
  readonly targetInput: Record<string, unknown>;
  readonly outerExec: any;
  readonly wasDiscovered: boolean;
}): Promise<DeferredExecutionResult> {
  const { ctx, targetDef, targetSchema, targetInput, outerExec, wasDiscovered } = params;
  const nestedCallId = `${String(outerExec?.callId ?? 'deferred')}:${randomUUID().slice(0, 8)}`;

  const PipelineCtor = await loadToolExecutionPipeline();
  if (PipelineCtor && ctx?.tools && ctx?.events) {
    const pipeline = new PipelineCtor(ctx, {
      get: (name: string) => (name === targetDef.name ? targetDef : undefined),
    });
    const rawExec = {
      callId: nestedCallId,
      rootCallId: outerExec?.rootCallId ?? outerExec?.callId ?? nestedCallId,
      parent: outerExec?.callId,
      name: targetDef.name,
      arguments: targetInput,
      ...(outerExec?.agent !== undefined ? { agent: outerExec.agent } : {}),
      signal: outerExec?.signal ?? new AbortController().signal,
    };

    const prepared = await pipeline.prepare(rawExec);
    let outcome = prepared;
    if (prepared.kind === 'dispatch') {
      outcome = await pipeline.dispatch(prepared.exec);
    }
    const finalResult = await pipeline.complete(prepared.exec, outcome);

    const isError = finalResult?.isError === true;
    const rawContent: Record<string, unknown>[] = Array.isArray(finalResult?.content)
      ? finalResult.content.map((block: any) => ({ ...block }))
      : [];

    if (isError) {
      const baseError =
        typeof finalResult?.error?.message === 'string' && finalResult.error.message.length > 0
          ? finalResult.error.message
          : extractTextFromBlocks(rawContent) || `Deferred tool "${targetDef.name}" failed.`;
      const errorMessage =
        !wasDiscovered && isInvalidArgsResult(finalResult)
          ? renderValidationCorrectionHint(targetSchema, 'local', baseError)
          : baseError;
      return {
        isError: true,
        errorMessage,
        content: [{ type: 'text', text: errorMessage }],
        ...(Array.isArray(finalResult?.additionalContexts)
          ? { additionalContexts: finalResult.additionalContexts }
          : {}),
      };
    }

    return {
      isError: false,
      content: rawContent.length > 0 ? rawContent : [{ type: 'text', text: 'OK' }],
      ...(Array.isArray(finalResult?.additionalContexts)
        ? { additionalContexts: finalResult.additionalContexts }
        : {}),
      ...(finalResult?.concludesTurn === true ? { concludesTurn: true } : {}),
    };
  }

  // Lightweight fallback for minimal test harnesses without @deepseek-ai/dsh-tools/pipeline.
  const deferredContexts: unknown[] = [];
  let concluded = false;
  try {
    const childExec = {
      ...outerExec,
      callId: nestedCallId,
      name: targetDef.name,
      arguments: targetInput,
      deferContext(context: unknown) {
        deferredContexts.push(context);
      },
      concludeTurn() {
        concluded = true;
      },
    };
    const returned = await targetDef.execute(targetInput, childExec);
    const rendered =
      typeof targetDef?.output?.render === 'function'
        ? targetDef.output.render(targetInput, returned)
        : [{ type: 'text', text: typeof returned === 'string' ? returned : JSON.stringify(returned) }];
    return {
      isError: false,
      content: Array.isArray(rendered) ? rendered : [{ type: 'text', text: String(rendered ?? '') }],
      ...(deferredContexts.length > 0 ? { additionalContexts: deferredContexts } : {}),
      ...(concluded ? { concludesTurn: true } : {}),
    };
  } catch (error) {
    const baseError = error instanceof Error ? error.message : String(error);
    const invalidArgs = (error as any)?.code === 'INVALID_ARGS' || /\binvalid arguments?\b/i.test(baseError);
    const errorMessage =
      !wasDiscovered && invalidArgs
        ? renderValidationCorrectionHint(targetSchema, 'local', baseError)
        : baseError;
    return {
      isError: true,
      errorMessage,
      content: [{ type: 'text', text: errorMessage }],
      ...(deferredContexts.length > 0 ? { additionalContexts: deferredContexts } : {}),
    };
  }
}
