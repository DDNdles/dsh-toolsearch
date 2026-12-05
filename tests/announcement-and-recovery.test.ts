import { describe, expect, test } from 'vitest';
import {
  applyAnnouncementDelta,
  computeAnnouncementDelta,
  createEmptyAnnouncedState,
  parseAnnouncementMessage,
  renderToolSearchAnnouncementMessage,
} from '../src/core/announcement.js';
import { ANNOUNCEMENT_SOURCE_KIND, hydrateSessionToolSearchState } from '../src/host/recovery.js';

describe('incremental announcements & cold recovery', () => {
  test('emits initial delta, skips unchanged steps, and handles disconnect / reconnect / hidden tools', () => {
    const state = createEmptyAnnouncedState();
    const initial = computeAnnouncementDelta({
      previous: state,
      currentDeferred: new Set(['schedule_create', 'mcp__gh__pr']),
      currentAvailable: new Set(['read', 'schedule_create', 'mcp__gh__pr']),
      currentRegistered: new Set(['read', 'schedule_create', 'mcp__gh__pr']),
    });
    expect(initial).toEqual({
      addedNames: ['mcp__gh__pr', 'schedule_create'],
      removedNames: [],
      readdedNames: [],
      hiddenNames: [],
    });
    applyAnnouncementDelta(state, initial!);

    // Unchanged catalog emits nothing.
    expect(
      computeAnnouncementDelta({
        previous: state,
        currentDeferred: new Set(['schedule_create', 'mcp__gh__pr']),
        currentAvailable: new Set(['read', 'schedule_create', 'mcp__gh__pr']),
        currentRegistered: new Set(['read', 'schedule_create', 'mcp__gh__pr']),
      }),
    ).toBeUndefined();

    // Promoting schedule_create to resident (still available) must NOT report it as removed.
    expect(
      computeAnnouncementDelta({
        previous: state,
        currentDeferred: new Set(['mcp__gh__pr']),
        currentAvailable: new Set(['read', 'schedule_create', 'mcp__gh__pr']),
        currentRegistered: new Set(['read', 'schedule_create', 'mcp__gh__pr']),
      }),
    ).toBeUndefined();

    // MCP server disconnects (removed from registered + available).
    const disconnected = computeAnnouncementDelta({
      previous: state,
      currentDeferred: new Set(['schedule_create']),
      currentAvailable: new Set(['read', 'schedule_create']),
      currentRegistered: new Set(['read', 'schedule_create']),
    });
    expect(disconnected?.removedNames).toEqual(['mcp__gh__pr']);
    expect(disconnected?.hiddenNames).toEqual([]);
    const disconnectedText = renderToolSearchAnnouncementMessage(disconnected!, 'native');
    expect(disconnectedText).toContain('their MCP server disconnected');
    applyAnnouncementDelta(state, disconnected!);

    // MCP server reconnects -> reported in readdedNames rather than fresh full listing.
    const reconnected = computeAnnouncementDelta({
      previous: state,
      currentDeferred: new Set(['schedule_create', 'mcp__gh__pr']),
      currentAvailable: new Set(['read', 'schedule_create', 'mcp__gh__pr']),
      currentRegistered: new Set(['read', 'schedule_create', 'mcp__gh__pr']),
    });
    expect(reconnected?.addedNames).toEqual(['mcp__gh__pr']);
    expect(reconnected?.readdedNames).toEqual(['mcp__gh__pr']);
    const reconnectedText = renderToolSearchAnnouncementMessage(reconnected!, 'local');
    expect(reconnectedText).toContain('MCP server reconnected');
    expect(reconnectedText).toContain('LocalToolSearch');
  });

  test('round-trips announcement delta losslessly through rendered <system-reminder> text', () => {
    const delta = {
      addedNames: ['a_tool', 'mcp__srv__b'],
      removedNames: ['old_tool'],
      readdedNames: ['mcp__srv__b'],
      hiddenNames: ['old_tool'],
    };
    const rendered = renderToolSearchAnnouncementMessage(delta, 'native');
    expect(rendered).toContain('<system-reminder>');
    expect(rendered).toContain('no longer available');
    expect(parseAnnouncementMessage(rendered)).toEqual(delta);
  });

  test('hydrates surface-discovered, pre-compact-discovered, and surviving announcements from session log', () => {
    const oldDelta = {
      addedNames: ['schedule_create', 'terminal_open'],
      removedNames: [],
      readdedNames: [],
      hiddenNames: [],
    };
    const postCompactDelta = {
      addedNames: ['terminal_open'],
      removedNames: [],
      readdedNames: [],
      hiddenNames: [],
    };
    const fakeSession = {
      surface: {
        contentGeneration: 2,
        nodes: [10, 11, 12],
      },
      snapshotEvents: () => [
        // Pre-compaction announcement & discovery (seq 1..3, no longer in surface.nodes)
        {
          seq: 1,
          type: 'user/message',
          data: {
            source: { kind: ANNOUNCEMENT_SOURCE_KIND, form: 'notice', summary: 'initial' },
            content: [{ type: 'text', text: renderToolSearchAnnouncementMessage(oldDelta, 'local') }],
          },
        },
        {
          seq: 2,
          type: 'tool/call',
          data: { callId: 'call-old', name: 'LocalToolSearch', arguments: '{"query":"select:schedule_create"}' },
        },
        {
          seq: 3,
          type: 'tool/result',
          data: {
            message: { toolCallId: 'call-old', isError: false, content: [{ type: 'text', text: '<functions></functions>' }] },
            meta: { dshToolsearch: { matches: ['schedule_create'] } },
          },
        },
        // Post-compaction surviving surface (seq 10..12)
        {
          seq: 10,
          type: 'user/message',
          data: {
            source: { kind: ANNOUNCEMENT_SOURCE_KIND, form: 'notice', summary: 'post-compact' },
            content: [{ type: 'text', text: renderToolSearchAnnouncementMessage(postCompactDelta, 'local') }],
          },
        },
        {
          seq: 11,
          type: 'tool/call',
          data: { callId: 'call-new', name: 'LocalToolSearch', arguments: '{"query":"select:terminal_open"}' },
        },
        {
          seq: 12,
          type: 'tool/result',
          data: {
            message: {
              toolCallId: 'call-new',
              isError: false,
              content: [{ type: 'text', text: '<functions>\n<function>{"name":"terminal_open","description":"PTY","parameters":{}}</function>\n</functions>' }],
            },
          },
        },
      ],
    };

    const hydrated = hydrateSessionToolSearchState(fakeSession);
    expect([...hydrated.preCompactDiscovered]).toEqual(['schedule_create']);
    expect([...hydrated.surfaceDiscovered]).toEqual(['terminal_open']);
    expect([...hydrated.allDiscovered].sort()).toEqual(['schedule_create', 'terminal_open']);
    expect([...hydrated.announcedState.announced]).toEqual(['terminal_open']);
  });
});
