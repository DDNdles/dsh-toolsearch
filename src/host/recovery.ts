import {
  applyAnnouncementDelta,
  createEmptyAnnouncedState,
  parseAnnouncementMessage,
  type AnnouncedState,
} from '../core/announcement.js';
import { isToolSearchName } from '../core/types.js';

export const ANNOUNCEMENT_SOURCE_KIND = 'dsh-toolsearch';

export interface HydratedToolSearchState {
  readonly surfaceDiscovered: Set<string>;
  readonly preCompactDiscovered: Set<string>;
  readonly allDiscovered: Set<string>;
  readonly announcedState: AnnouncedState;
  readonly surfaceSignature: string;
}

function extractTextFromContent(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  const parts: string[] = [];
  for (const block of content) {
    if (block && typeof block === 'object' && (block as any).type === 'text' && typeof (block as any).text === 'string') {
      parts.push((block as any).text);
    }
  }
  return parts.join('\n');
}

function extractMatchesFromResultEvent(event: any): string[] {
  const metaMatches = event?.data?.meta?.dshToolsearch?.matches;
  if (Array.isArray(metaMatches) && metaMatches.every((item: unknown) => typeof item === 'string')) {
    return metaMatches;
  }
  // Fallback: parse `<function>{"name":"..."}</function>` lines from rendered text.
  const text = extractTextFromContent(event?.data?.message?.content);
  if (!text.includes('<function>')) return [];
  const names: string[] = [];
  const regex = /<function>(\{[\s\S]*?\})<\/function>/g;
  for (const match of text.matchAll(regex)) {
    try {
      const parsed = JSON.parse(match[1]!) as { name?: unknown };
      if (typeof parsed.name === 'string' && parsed.name.length > 0) {
        names.push(parsed.name);
      }
    } catch {
      // Ignore malformed JSON snippets.
    }
  }
  return names;
}

export function readSessionSurfaceSignature(session: any): string {
  const gen = session?.surface?.contentGeneration;
  const nodes = Array.isArray(session?.surface?.nodes) ? session.surface.nodes : [];
  const head = nodes.length > 0 ? nodes[0] : -1;
  const tail = nodes.length > 0 ? nodes[nodes.length - 1] : -1;
  return `${String(gen ?? 0)}:${nodes.length}:${String(head)}:${String(tail)}`;
}

/**
 * Derive durable ToolSearch discovery and announcement state purely from standard
 * DSH session events (`tool/call`, `tool/result`, `user/message`) and the surviving
 * `session.surface.nodes` — zero custom session event types required.
 */
export function hydrateSessionToolSearchState(session: any): HydratedToolSearchState {
  const surfaceDiscovered = new Set<string>();
  const preCompactDiscovered = new Set<string>();
  const allDiscovered = new Set<string>();
  const announcedState = createEmptyAnnouncedState();
  const surfaceSignature = readSessionSurfaceSignature(session);

  if (!session) {
    return { surfaceDiscovered, preCompactDiscovered, allDiscovered, announcedState, surfaceSignature };
  }

  let events: any[] = [];
  try {
    if (typeof session.snapshotEvents === 'function') {
      const snap = session.snapshotEvents();
      if (Array.isArray(snap)) events = snap;
    } else if (Array.isArray(session.events)) {
      events = session.events;
    }
  } catch {
    events = [];
  }

  const surfaceNodes = new Set<number>(
    Array.isArray(session?.surface?.nodes)
      ? session.surface.nodes.filter((n: unknown): n is number => typeof n === 'number')
      : [],
  );
  const hasSurfaceIndex = surfaceNodes.size > 0;

  const searchCallIds = new Set<string>();
  for (const event of events) {
    if (!event || typeof event !== 'object') continue;
    if (event.type === 'tool/call') {
      const toolName = event.data?.name;
      const callId = event.data?.callId;
      if (isToolSearchName(toolName) && typeof callId === 'string' && callId) {
        searchCallIds.add(callId);
      }
      continue;
    }
    if (event.type === 'tool/result') {
      const message = event.data?.message;
      const callId = message?.toolCallId ?? message?.source?.callId;
      if (typeof callId !== 'string' || !searchCallIds.has(callId)) continue;
      if (message?.isError === true) continue;
      const matches = extractMatchesFromResultEvent(event);
      if (matches.length === 0) continue;
      const inSurface = !hasSurfaceIndex || (typeof event.seq === 'number' && surfaceNodes.has(event.seq));
      for (const name of matches) {
        allDiscovered.add(name);
        if (inSurface) surfaceDiscovered.add(name);
        else preCompactDiscovered.add(name);
      }
      continue;
    }
    if (event.type === 'user/message') {
      const inSurface = !hasSurfaceIndex || (typeof event.seq === 'number' && surfaceNodes.has(event.seq));
      if (!inSurface) continue;
      if (event.data?.source?.kind !== ANNOUNCEMENT_SOURCE_KIND) continue;
      const text = extractTextFromContent(event.data?.content);
      const delta = parseAnnouncementMessage(text);
      if (delta) applyAnnouncementDelta(announcedState, delta);
    }
  }

  return {
    surfaceDiscovered,
    preCompactDiscovered,
    allDiscovered,
    announcedState,
    surfaceSignature,
  };
}
