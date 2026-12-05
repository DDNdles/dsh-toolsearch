export class RemoteCallError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'RemoteCallError';
  }
}

export function unwrapRemote<T>(result: any): T {
  if (result && typeof result === 'object' && 'ok' in result) {
    if (result.ok) return result.value as T;
    const error = result.error ?? {};
    throw new RemoteCallError(
      error.code ?? 'toolsearch/error',
      error.message ?? 'ToolSearch request failed',
      error.details,
    );
  }
  return result as T;
}

function remoteNamespace(ctx: any): any {
  try {
    const remote = (typeof ctx?.get === 'function' ? ctx.get('remote') : undefined) ?? ctx?.remote;
    return remote?.dshToolsearch;
  } catch {
    return undefined;
  }
}

/**
 * Remote call plumbing mirroring dsh-workflow: prefer generated `ctx.remote.dshToolsearch.<endpoint>`,
 * falling back to `/api` `dshToolsearch/call` so both Web and Desktop clients work identically.
 */
export async function rpc<T = any>(
  ctx: any,
  endpoint: string,
  payload: Record<string, unknown> = {},
  signal?: AbortSignal,
): Promise<T> {
  const namespace = remoteNamespace(ctx);
  const method = namespace?.[endpoint];
  if (typeof method === 'function') {
    return unwrapRemote<T>(await method.call(namespace, payload, signal));
  }
  const response = await ctx.connection.rpc.call(
    '/api',
    'dshToolsearch/call',
    { args: { endpoint, payload } },
    signal,
  );
  return unwrapRemote<T>(response);
}
