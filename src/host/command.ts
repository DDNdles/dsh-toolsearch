import { normalizeDeferPolicy, normalizeMode } from './settings.js';
import type { ToolSearchService } from './service.js';

export const TOOLSEARCH_COMMAND_NAME = 'toolsearch';

export function registerToolSearchCommand(ctx: any, service: ToolSearchService): () => void {
  const commands = typeof ctx?.get === 'function' ? ctx.get('commands') : ctx?.commands;
  if (!commands || typeof commands.register !== 'function') return () => undefined;

  return commands.register({
    name: TOOLSEARCH_COMMAND_NAME,
    description: 'Inspect or configure on-demand ToolSearch (status | list | search <query> | mode <auto|native|local|off> | policy <core-resident|defer-all|mcp-and-extensions>)',
    input: { hint: '[status | list | search <query> | mode <mode> | policy <policy>]' },
    handler: async ({ agent, rawInput }: { agent?: any; rawInput?: string }) => {
      const input = String(rawInput ?? '').trim();
      const [sub = 'status', ...rest] = input ? input.split(/\s+/) : ['status'];
      const arg = rest.join(' ').trim();
      const sessionId = typeof agent?.session?.id === 'string' ? agent.session.id : undefined;

      switch (sub.toLowerCase()) {
        case 'status': {
          const snap = await service.getCatalogSnapshotAsync(sessionId);
          const lines = [
            `dsh-toolsearch · mode=${snap.settings.mode} · policy=${snap.settings.deferPolicy} · max_results=${snap.settings.maxResults}`,
            `Tools: ${snap.savings.totalTools} total (${snap.savings.residentCount} resident, ${snap.savings.deferredCount} deferred)`,
            `Estimated initial schema tokens: ~${snap.savings.baselineTokens} -> ~${snap.savings.initialTokens} (saved ~${snap.savings.savedTokens}, -${snap.savings.savedPercent}%)`,
          ];
          if (snap.sessionStats) {
            lines.push(
              `Current session: active_mode=${snap.sessionStats.mode}, loaded=${snap.sessionStats.loadedCount}, searches=${snap.sessionStats.searches}, deferred_calls=${snap.sessionStats.deferredCalls}`,
            );
          }
          return { kind: 'success', text: lines.join('\n') };
        }
        case 'list': {
          const snap = await service.getCatalogSnapshotAsync(sessionId);
          const resident = snap.tools.filter((t) => !t.deferred).map((t) => t.name);
          const deferred = snap.tools.filter((t) => t.deferred).map((t) => t.name);
          return {
            kind: 'success',
            text: [
              `Resident (${resident.length}): ${resident.join(', ') || '(none)'}`,
              `Deferred (${deferred.length}): ${deferred.join(', ') || '(none)'}`,
            ].join('\n'),
          };
        }
        case 'search': {
          if (!arg) return { kind: 'error', text: 'Usage: /toolsearch search <query>' };
          const result = await service.previewSearchAsync(arg);
          if (result.matches.length === 0) {
            return { kind: 'success', text: `No deferred tools matched "${arg}".` };
          }
          const rows = result.matches.map(
            (m, i) => `${i + 1}. ${m.name} (${m.reason}, score=${m.score}, ~${m.estimatedTokens} tok)`,
          );
          return { kind: 'success', text: `Matches for "${arg}":\n${rows.join('\n')}` };
        }
        case 'mode': {
          const mode = normalizeMode(arg);
          if (!mode) return { kind: 'error', text: 'Valid modes: auto, native, local, off' };
          service.updateSettings({ mode });
          return { kind: 'success', text: `ToolSearch mode updated to "${mode}".` };
        }
        case 'policy': {
          const policy = normalizeDeferPolicy(arg);
          if (!policy) return { kind: 'error', text: 'Valid policies: core-resident, defer-all, mcp-and-extensions' };
          service.updateSettings({ deferPolicy: policy });
          return { kind: 'success', text: `ToolSearch deferPolicy updated to "${policy}".` };
        }
        default:
          return {
            kind: 'error',
            text: 'Usage: /toolsearch [status | list | search <query> | mode <auto|native|local|off> | policy <core-resident|defer-all|mcp-and-extensions>]',
          };
      }
    },
  });
}
