![Incremental deferred tool-name notice and ToolSearch card in chat alongside the native Tool Search settings panel with live token savings and search simulator](preview.svg)

## Highlights

- **Lazy on-demand schema loading**: Announce only deferred tool names at startup instead of sending every parameter JSON schema upfront; models fetch full schemas on demand via `ToolSearch` / `LocalToolSearch`, dramatically reducing MCP and plugin token overhead.
- **ZCode-style dual-mode routing**: `auto` inspects each model's mid-conversation `toolUpdate` support—using native dynamic unlock (`ToolSearch`, PTC-compatible) when supported, and `LocalToolSearch` + `DeferredToolCall` on other models to keep the top-level `tools` array frozen for KV prefix caching.
- **Full ZCode query grammar**: Supports `select:name1,name2` exact selection (including MCP short names), `mcp__<server>` prefix lookup, `+required` term intersection, literal regex character handling, weighted keyword scoring, and built-in DSH search hints.
- **Native Settings & live catalog**: Integrated directly into DeepSeek Harness **Settings → Tool Search**, with mode and deferral presets (`core-resident` / `defer-all` / `mcp-and-extensions`), per-tool pinning, estimated schema token savings, and a live search simulator.
