import {
  TOOL_SEARCH_DEFAULT_RESULTS,
  parseMcpToolName,
  toModelVisibleMcpNamePart,
  type ScoredToolMatch,
  type ToolSearchCandidate,
} from './types.js';

interface TokenizedName {
  readonly coarse: readonly string[];
  readonly parts: readonly string[];
  readonly full: string;
  readonly mcp: boolean;
}

function tokenize(tool: ToolSearchCandidate): TokenizedName {
  const name = tool.name;
  const mcp = tool.mcp ?? parseMcpToolName(name);
  const coarse = mcp
    ? [mcp.serverName.toLowerCase(), mcp.toolName.toLowerCase()]
    : [name.toLowerCase()];
  const parts = mcp
    ? coarse.flatMap((segment) => segment.split(/[\s_.-]+/)).filter(Boolean)
    : name
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/[_-]+/g, ' ')
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean);
  return { coarse, parts, full: parts.join(' '), mcp: Boolean(mcp) };
}

function resolveExactOrAlias(
  name: string,
  catalog: readonly ToolSearchCandidate[],
): ToolSearchCandidate | undefined {
  return catalog.find((tool) => tool.name === name || tool.aliases?.includes(name));
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasNonAscii(value: string): boolean {
  return /[^\x00-\x7f]/.test(value);
}

function buildTermMatcher(term: string): (haystack: string) => boolean {
  if (!term) return () => false;
  if (hasNonAscii(term)) {
    return (haystack) => haystack.includes(term);
  }
  const pattern = new RegExp(`\\b${escapeRegExp(term)}\\b`);
  return (haystack) => pattern.test(haystack);
}

/**
 * ZCode-faithful deferred tool search with scoring details.
 *
 * Supported query forms (regular expressions are never executed — metacharacters match literally):
 * - `select:name1,name2` — exact canonical name, alias, or MCP short name (no truncation)
 * - exact tool name (case-insensitive)
 * - `mcp__<prefix>` — MCP server/tool prefix search
 * - `+required keyword1 keyword2` — space-separated keywords with optional `+required` filter
 */
export function scoreSearchTools(
  query: string,
  catalog: readonly ToolSearchCandidate[],
  maxResults = TOOL_SEARCH_DEFAULT_RESULTS,
): ScoredToolMatch[] {
  const limit = Math.max(1, Math.floor(Number.isFinite(maxResults) ? maxResults : TOOL_SEARCH_DEFAULT_RESULTS));
  const deferred = catalog.filter((tool) => tool.deferred);
  const select = /^select:(.+)$/i.exec(query.trim());
  if (select) {
    const seen = new Set<string>();
    const matches: ScoredToolMatch[] = [];
    for (const raw of select[1]!.split(',')) {
      const name = raw.trim();
      if (!name) continue;
      const exact = resolveExactOrAlias(name, deferred) ?? resolveExactOrAlias(name, catalog);
      if (exact) {
        if (!seen.has(exact.name)) {
          seen.add(exact.name);
          matches.push({ name: exact.name, score: 100, reason: 'select' });
        }
        continue;
      }
      for (const tool of catalog) {
        const mcp = tool.mcp ?? parseMcpToolName(tool.name);
        if (!mcp) continue;
        if (mcp.toolName === name || toModelVisibleMcpNamePart(mcp.toolName) === name) {
          if (!seen.has(tool.name)) {
            seen.add(tool.name);
            matches.push({ name: tool.name, score: 100, reason: 'select' });
          }
        }
      }
    }
    return matches;
  }

  const text = query.toLowerCase().trim();
  if (!text) return [];

  const exact =
    deferred.find((tool) => tool.name.toLowerCase() === text) ??
    catalog.find((tool) => tool.name.toLowerCase() === text);
  if (exact) return [{ name: exact.name, score: 100, reason: 'exact' }];

  if (text.startsWith('mcp__') && text.length > 5) {
    const prefixMatches = deferred
      .filter((tool) => tool.name.toLowerCase().startsWith(text))
      .slice(0, limit)
      .map((tool): ScoredToolMatch => ({ name: tool.name, score: 50, reason: 'mcp-prefix' }));
    if (prefixMatches.length > 0) return prefixMatches;
  }

  const terms = text.split(/\s+/).filter(Boolean);
  const required = terms
    .filter((term) => term.startsWith('+') && term.length > 1)
    .map((term) => term.slice(1));
  const keywords =
    required.length > 0
      ? [...required, ...terms.filter((term) => !(term.startsWith('+') && term.length > 1))]
      : terms;

  const matchers = new Map<string, (haystack: string) => boolean>(
    keywords.map((term) => [term, buildTermMatcher(term)]),
  );

  return deferred
    .map((tool, index) => {
      const name = tokenize(tool);
      const description = tool.description?.toLowerCase() ?? '';
      const hint = tool.searchHint?.toLowerCase() ?? '';

      const passesRequired = required.every((term) => {
        const matchWord = matchers.get(term)!;
        return (
          name.parts.some((part) => part.includes(term)) ||
          name.coarse.some((part) => part.includes(term)) ||
          matchWord(description) ||
          matchWord(hint)
        );
      });
      if (!passesRequired) {
        return { name: tool.name, score: 0, index };
      }

      let score = 0;
      for (const term of keywords) {
        const matchWord = matchers.get(term)!;
        if (name.parts.includes(term)) score += name.mcp ? 12 : 10;
        else if (name.parts.some((part) => part.includes(term))) score += name.mcp ? 6 : 5;

        if (name.coarse.includes(term)) score += name.mcp ? 12 : 10;
        else if (name.coarse.some((part) => part.includes(term))) score += name.mcp ? 4 : 3;

        if (name.full.includes(term) && score === 0) score += 3;
        if (hint && matchWord(hint)) score += 4;
        if (matchWord(description)) score += 2;
      }
      return { name: tool.name, score, index };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map(({ name, score }): ScoredToolMatch => ({ name, score, reason: 'keyword' }));
}

export function searchTools(
  query: string,
  catalog: readonly ToolSearchCandidate[],
  maxResults = TOOL_SEARCH_DEFAULT_RESULTS,
): string[] {
  return scoreSearchTools(query, catalog, maxResults).map((entry) => entry.name);
}
