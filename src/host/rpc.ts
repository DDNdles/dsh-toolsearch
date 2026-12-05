import { Remote, RemoteError, TypertRemoteService, type RemoteErrorCode } from '@deepseek-ai/dsh-typert-protocol';
import type { ToolSearchService } from './service.js';
import type { ToolSearchSettingsPatch } from './settings.js';

declare module '@deepseek-ai/dsh-typert-protocol/types' {
  interface RemoteErrorDetailsMap {
    'toolsearch/unauthorized': Record<string, unknown>;
    'toolsearch/invalid': Record<string, unknown>;
    'toolsearch/error': Record<string, unknown>;
  }
}

type Payload = Record<string, unknown>;

const MUTATING_ENDPOINTS = new Set(['updateSettings']);

function assertAuthorized(endpoint: string, peer: any): void {
  if (!MUTATING_ENDPOINTS.has(endpoint)) return;
  if (!peer) return;
  const principalKind = peer?.principal?.kind;
  const interactions = peer?.interactions;
  if (principalKind !== undefined && principalKind !== 'owner') {
    throw new RemoteError('toolsearch/unauthorized' as RemoteErrorCode, 'Only the session owner may modify ToolSearch settings.', {
      endpoint,
    });
  }
  if (interactions !== undefined && interactions !== 'answer') {
    throw new RemoteError('toolsearch/unauthorized' as RemoteErrorCode, 'This connection does not have permission to modify ToolSearch settings.', {
      endpoint,
    });
  }
}

export class ToolSearchRpcService extends TypertRemoteService {
  constructor(
    ctx: any,
    private readonly service: ToolSearchService,
  ) {
    super(ctx, 'dshToolsearch');
  }

  private async invoke(endpoint: string, payload: Payload = {}): Promise<unknown> {
    assertAuthorized(endpoint, (this.ctx as any)?.invocation?.peer);
    try {
      switch (endpoint) {
        case 'settings':
          return this.service.getSettings();
        case 'updateSettings':
          return this.service.updateSettings(payload as ToolSearchSettingsPatch);
        case 'catalog':
          return await this.service.getCatalogSnapshotAsync(
            typeof payload.sessionId === 'string' ? payload.sessionId : undefined,
          );
        case 'testSearch': {
          const query = typeof payload.query === 'string' ? payload.query : '';
          const maxResults = typeof payload.maxResults === 'number' ? payload.maxResults : undefined;
          return await this.service.previewSearchAsync(query, maxResults);
        }
        case 'status':
          return await this.service.getCatalogSnapshotAsync(
            typeof payload.sessionId === 'string' ? payload.sessionId : undefined,
          );
        default:
          throw new RemoteError('toolsearch/invalid' as RemoteErrorCode, `Unknown dshToolsearch endpoint "${endpoint}".`, {
            endpoint,
          });
      }
    } catch (error) {
      if ((error as any)?.isDSHRemoteError) throw error;
      throw new RemoteError(
        'toolsearch/error' as RemoteErrorCode,
        error instanceof Error ? error.message : String(error),
        { endpoint },
        { cause: error },
      );
    }
  }

  @Remote
  async call(endpoint: string, payload: Payload, _signal: AbortSignal) {
    return this.invoke(endpoint, payload);
  }

  @Remote
  async settings(payload: Payload, _signal: AbortSignal) {
    return this.invoke('settings', payload);
  }

  @Remote
  async updateSettings(payload: Payload, _signal: AbortSignal) {
    return this.invoke('updateSettings', payload);
  }

  @Remote
  async catalog(payload: Payload, _signal: AbortSignal) {
    return this.invoke('catalog', payload);
  }

  @Remote
  async testSearch(payload: Payload, _signal: AbortSignal) {
    return this.invoke('testSearch', payload);
  }

  @Remote
  async status(payload: Payload, _signal: AbortSignal) {
    return this.invoke('status', payload);
  }
}
