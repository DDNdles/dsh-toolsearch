import {
  DEFERRED_TOOL_CALL_NAME,
  LOCAL_TOOL_SEARCH_NAME,
  TOOL_SEARCH_NAME,
  isMcpToolName,
  toolSearchNameForMode,
  type ResolvedToolSearchMode,
  type ToolSearchAnnouncementDelta,
} from './types.js';
import { wrapSystemReminder } from './description.js';

const MAX_REMOVED_NAME_LINES = 30;
const MCP_READDED_REASON = '(MCP server reconnected — names announced earlier in this conversation)';
const READDED_REASON = 'in this session (announced earlier in this conversation)';
const AMBIENT_CONTEXT_NOTICE =
  'This is ambient context — do not narrate it to the user unless they ask or it is directly relevant to their request.';

const NATIVE_ADDED_HEADER = `The following deferred tools are now available via ${TOOL_SEARCH_NAME}. Their schemas are NOT loaded — calling them directly will fail until loaded. Use ${TOOL_SEARCH_NAME} with query "select:<name>[,<name>...]" to load tool schemas before calling them:`;
const LOCAL_ADDED_HEADER = `The following deferred tools are available via ${LOCAL_TOOL_SEARCH_NAME}. Use query "select:<name>[,<name>...]" to load their complete schemas, then call them through ${DEFERRED_TOOL_CALL_NAME} with {name, input}. Call resident tools directly:`;

const DELTA_MARKER_PREFIX = '<!-- dsh-toolsearch-delta:';
const DELTA_MARKER_SUFFIX = ' -->';

export interface AnnouncedState {
  readonly announced: Set<string>;
  readonly listed: Set<string>;
}

export function createEmptyAnnouncedState(): AnnouncedState {
  return { announced: new Set(), listed: new Set() };
}

export function applyAnnouncementDelta(
  state: AnnouncedState,
  delta: Pick<ToolSearchAnnouncementDelta, 'addedNames' | 'removedNames' | 'readdedNames'>,
): void {
  const readded = new Set(delta.readdedNames);
  for (const name of delta.addedNames) {
    state.announced.add(name);
    if (!readded.has(name)) state.listed.add(name);
  }
  for (const name of delta.removedNames) {
    state.announced.delete(name);
  }
}

/**
 * Compute minimal incremental delta between what is already announced in the
 * surviving conversation surface and the current deferred & available tool sets.
 * Mirrors ZCode's `buildToolSearchAnnouncement` delta mathematics.
 */
export function computeAnnouncementDelta(params: {
  readonly previous: AnnouncedState;
  readonly currentDeferred: ReadonlySet<string>;
  readonly currentAvailable: ReadonlySet<string>;
  readonly currentRegistered: ReadonlySet<string>;
}): ToolSearchAnnouncementDelta | undefined {
  const { previous, currentDeferred, currentAvailable, currentRegistered } = params;
  const names = [...currentDeferred].sort();
  const addedNames = names.filter((name) => !previous.announced.has(name) || !previous.listed.has(name));
  const readdedNames = names.filter((name) => !previous.announced.has(name) && previous.listed.has(name));
  // Tools promoted from deferred to resident remain in `currentAvailable` and must not be reported as removed.
  const removedNames = [...previous.announced].filter((name) => !currentAvailable.has(name)).sort();
  if (addedNames.length === 0 && removedNames.length === 0) return undefined;
  const hiddenNames = removedNames.filter((name) => currentRegistered.has(name));
  return { addedNames, removedNames, readdedNames, hiddenNames };
}

function summarizeToolNames(names: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const name of names) {
    const group = isMcpToolName(name) ? `${name.split('__', 2).join('__')}__*` : name;
    counts.set(group, (counts.get(group) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, count]) => (count > 1 ? `${name} (${count})` : name))
    .join(', ');
}

export function renderAnnouncementBody(
  delta: ToolSearchAnnouncementDelta,
  mode: ResolvedToolSearchMode,
): string {
  const searchName = toolSearchNameForMode(mode);
  const noSearchNotice = `Do not search for them — ${searchName} will return no match`;
  const readded = new Set(delta.readdedNames);
  const listedNames = delta.addedNames.filter((name) => !readded.has(name));
  const paragraphs: string[] = [];

  if (listedNames.length > 0) {
    const header = mode === 'local' ? LOCAL_ADDED_HEADER : NATIVE_ADDED_HEADER;
    paragraphs.push(`${header}\n${listedNames.join('\n')}`);
  }

  const readdedMcp = delta.readdedNames.filter(isMcpToolName);
  const readdedOther = delta.readdedNames.filter((name) => !isMcpToolName(name));
  const availableAgain = (count: number, reason: string, names: string) =>
    `${count} deferred tool${count === 1 ? ' is' : 's are'} available again ${reason}: ${names}. Load via ${searchName} as before.`;

  if (readdedMcp.length > 0) {
    paragraphs.push(availableAgain(readdedMcp.length, MCP_READDED_REASON, summarizeToolNames(readdedMcp)));
  }
  if (readdedOther.length > 0) {
    paragraphs.push(availableAgain(readdedOther.length, READDED_REASON, readdedOther.join(', ')));
  }

  if (delta.removedNames.length > 0) {
    const hiddenSet = new Set(delta.hiddenNames);
    const hidden = delta.removedNames.filter((name) => hiddenSet.has(name));
    const departed = delta.removedNames.filter((name) => !hiddenSet.has(name));
    const disconnected = departed.filter(isMcpToolName);
    const gone = departed.filter((name) => !isMcpToolName(name));

    if (disconnected.length > 0) {
      paragraphs.push(
        disconnected.length > MAX_REMOVED_NAME_LINES
          ? `${disconnected.length} deferred tools are no longer available (MCP server disconnected): ${summarizeToolNames(disconnected)}. ${noSearchNotice}.`
          : `The following deferred tools are no longer available (their MCP server disconnected). ${noSearchNotice}:\n${disconnected.join('\n')}`,
      );
    }
    if (gone.length > 0) {
      paragraphs.push(
        `The following deferred tools are no longer available in this session. ${noSearchNotice}:\n${gone.join('\n')}`,
      );
    }
    if (hidden.length > 0) {
      paragraphs.push(
        hidden.length > MAX_REMOVED_NAME_LINES
          ? `${hidden.length} deferred tools are no longer available: ${summarizeToolNames(hidden)}. ${noSearchNotice}.`
          : `The following deferred tools are no longer available. ${noSearchNotice}:\n${hidden.join('\n')}`,
      );
    }
    paragraphs.push(AMBIENT_CONTEXT_NOTICE);
  }

  return paragraphs.join('\n\n');
}

/**
 * Render the complete `<system-reminder>` message text for one incremental announcement.
 * Embeds a compact HTML comment marker with the exact delta so cold recovery restores
 * `announced` and `listed` losslessly without custom session events or schema changes.
 */
export function renderToolSearchAnnouncementMessage(
  delta: ToolSearchAnnouncementDelta,
  mode: ResolvedToolSearchMode,
): string {
  const body = renderAnnouncementBody(delta, mode);
  const payload = JSON.stringify({
    a: delta.addedNames,
    r: delta.removedNames,
    e: delta.readdedNames,
    h: delta.hiddenNames,
  });
  return wrapSystemReminder(`${body}\n${DELTA_MARKER_PREFIX}${payload}${DELTA_MARKER_SUFFIX}`);
}

/** Parse embedded delta back out of a persisted announcement message during cold restore. */
export function parseAnnouncementMessage(text: string): ToolSearchAnnouncementDelta | undefined {
  const start = text.indexOf(DELTA_MARKER_PREFIX);
  if (start < 0) return undefined;
  const end = text.indexOf(DELTA_MARKER_SUFFIX, start + DELTA_MARKER_PREFIX.length);
  if (end < 0) return undefined;
  const raw = text.slice(start + DELTA_MARKER_PREFIX.length, end);
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const toStrings = (val: unknown): string[] | undefined => {
      if (!Array.isArray(val) || !val.every((item) => typeof item === 'string')) return undefined;
      return val;
    };
    const addedNames = toStrings(parsed.a);
    const removedNames = toStrings(parsed.r);
    const readdedNames = toStrings(parsed.e);
    const hiddenNames = toStrings(parsed.h) ?? [];
    if (!addedNames || !removedNames || !readdedNames) return undefined;
    return { addedNames, removedNames, readdedNames, hiddenNames };
  } catch {
    return undefined;
  }
}

export function buildAnnouncementSummary(delta: ToolSearchAnnouncementDelta): string {
  const parts: string[] = [];
  const fresh = delta.addedNames.length - delta.readdedNames.length;
  if (fresh > 0) parts.push(`+${fresh} deferred`);
  if (delta.readdedNames.length > 0) parts.push(`+${delta.readdedNames.length} restored`);
  if (delta.removedNames.length > 0) parts.push(`-${delta.removedNames.length} removed`);
  const summary = `ToolSearch · ${parts.join(', ') || 'catalog updated'}`;
  return summary.length <= 120 ? summary : `${summary.slice(0, 119)}…`;
}
