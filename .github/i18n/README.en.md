<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/hero-en-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="../assets/hero-en.svg" />
  <img alt="dsh-toolsearch" src="../assets/hero-en.svg" width="100%" />
</picture>
<p>
  <a href="../../LICENSE"><img alt="License Apache-2.0" src="https://img.shields.io/badge/license-Apache_2.0-3A7BE0?style=flat-square&labelColor=24292F" /></a>
  <a href="../../package.json"><img alt="Node >=24" src="https://img.shields.io/badge/node-%E2%89%A524-3A7BE0?style=flat-square&labelColor=24292F&logo=node.js&logoColor=white" /></a>
  <a href="../../package.json"><img alt="DSH 0.2.x" src="https://img.shields.io/badge/dsh-0.2.x-3A7BE0?style=flat-square&labelColor=24292F" /></a>
  <a href="../../src/host/service.ts"><img alt="TypeScript 5.9" src="https://img.shields.io/badge/typescript-5.9-3A7BE0?style=flat-square&labelColor=24292F&logo=typescript&logoColor=white" /></a>
  <a href="../../src/core/search.ts"><img alt="ZCode Parity" src="https://img.shields.io/badge/search-ZCode_parity-3A7BE0?style=flat-square&labelColor=24292F" /></a>
</p>
<p>
  <img alt="DeepSeek Harness" src="../assets/logo-dsh.png" width="22" height="22" align="absmiddle" />
  &nbsp;<strong>DeepSeek Harness</strong>
</p>
<p>
  <a href="../../README.md">简体中文</a> ·
  <strong>English</strong> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.ru.md">Русский</a>
</p>
<p>
  <a href="#architecture">01 Architecture</a> &nbsp;&nbsp;
  <a href="#install--usage">02 Install &amp; Usage</a> &nbsp;&nbsp;
  <a href="#capabilities--ui">03 Capabilities &amp; UI</a> &nbsp;&nbsp;
  <a href="#ecosystem-integration">04 Integration</a> &nbsp;&nbsp;
  <a href="#repository-layout">05 Repository</a>
</p>
</div>

**On-demand deferred tool search and lazy schema loading for DeepSeek Harness (DSH).** Instead of stuffing every tool's full JSON Schema into the initial prompt, `dsh-toolsearch` announces only deferred tool names in a compact incremental `<system-reminder>` and gives the model `ToolSearch` / `LocalToolSearch` to fetch and invoke tools on demand—dramatically cutting MCP and extension token overhead while integrating natively into Settings and `/toolsearch`.

<p align="center">
  <img alt="Tool Search UI preview" src="../../docs/preview.svg" width="100%" />
</p>

> **Design scope & attribution**: Zero custom session event types and zero extra sidebar pages—all controls live inside DSH's native **Settings → Tool Search**, external `tools.restrict()` boundaries are strictly honored, and unloading releases every scoped restriction cleanly. Search grammar, dual-mode exposure, and incremental announcements are adapted from ZCode ToolSearch; see [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) and [LICENSE](../../LICENSE).

<img alt="01" src="../assets/route-01.svg" width="100%" />

## Architecture

| Layer | Core Components | Responsibility |
| --- | --- | --- |
| **Search & Classification** | `src/core/search.ts` + `classifier.ts` + `hints.ts` | ZCode-parity query engine (`select:A,B`, MCP short names & prefixes, `+required`, literal regex safety, weighted ranking), built-in DSH hints, and 3 deferral policies (`core-resident` / `defer-all` / `mcp-and-extensions`) |
| **Dual-Mode Exposure** | `src/host/service.ts` + `executor.ts` | `auto` routes by model `toolUpdate` support: **Native mode** dynamically unlocks via `agent.ctx.tools.restrict()` using DSH's `tool-addition` / `defer_loading`; **Local mode** freezes `tools` for KV cache stability and executes via `DeferredToolCall` + `ToolExecutionPipeline` |
| **Incremental Notices & Recovery** | `src/core/announcement.ts` + `src/host/recovery.ts` | Emits compact `<system-reminder>` name deltas only on startup or catalog changes (MCP connect/disconnect/reconnect); restores discovery and announcement state losslessly from standard session logs across restarts and compactions |
| **Native Settings & Command** | `src/client/settings.tsx` + `src/host/rpc.ts` + `/toolsearch` | Native **Settings → Tool Search** panel with live initial schema token savings meter, interactive query simulator, per-tool resident/deferred pinning, and `/toolsearch` slash command |

<img alt="02" src="../assets/route-02.svg" width="100%" />

## Install & Usage

### Requirements

| Dependency | Requirement | Notes |
| --- | --- | --- |
| <img alt="DSH" src="../assets/logo-dsh.png" width="16" height="16" align="absmiddle" /> DeepSeek Harness | `>= 0.2.2-rc.1 < 0.3.0` | Compatible with CLI, Web, and Desktop clients |
| Node.js | `>= 24.0.0` | Native ESM runtime and build toolchain |
| [`dsh-workflow`](https://github.com/DDNdles/dsh-workflow) · MCP Servers (optional) | — | Larger MCP & plugin catalogs yield greater initial schema token savings |

### Installation

Download `dsh-toolsearch-0.1.3.tgz` from [Releases](https://github.com/DDNdles/dsh-toolsearch/releases) or build from source:

```bash
git clone https://github.com/DDNdles/dsh-toolsearch.git
cd dsh-toolsearch
npm install
node scripts/verify.mjs
npm pack --pack-destination ~/.dsh/plugin-cache
```

**Option 1: CLI / Web profile**

```bash
dsh plugin --profile web add ~/.dsh/plugin-cache/dsh-toolsearch-0.1.3.tgz
node scripts/verify-profile.mjs --profile web
```

**Option 2: Desktop client**

Choose the `.tgz` in **Settings → Plugins → Install from file**, or install via the bundled CLI after closing Desktop:

```powershell
& "$env:LOCALAPPDATA\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd" plugin --profile desktop add "$env:USERPROFILE\.dsh\plugin-cache\dsh-toolsearch-0.1.3.tgz"
node scripts/verify-profile.mjs --profile desktop
```

<img alt="03" src="../assets/route-03.svg" width="100%" />

## Capabilities & UI

| Capability / Surface | Location | Details |
| --- | --- | --- |
| **Incremental Name Notices** | Conversation context (`notice`) | Announces deferred tool names on startup and MCP/plugin changes only; zero parameter schemas, zero duplicate reminders on unchanged turns |
| **Dual-Mode Auto Routing** | `ToolSearch` / `LocalToolSearch` + `DeferredToolCall` | Automatically chooses Native dynamic unlock (PTC-compatible) when `toolUpdate` is supported, or Local cache-frozen wrapper otherwise |
| **ZCode Query Grammar** | Search tools & Settings simulator | Exact `select:a,b` (with cross-server MCP short names), `mcp__` prefix, `+required` intersection, literal regex handling, and weighted keyword scoring |
| **Self-Correcting Errors** | `tools/post-execute` + `DeferredToolCall` | Direct calls to unloaded tools or invalid arguments on undiscovered tools automatically receive `select:<name>` recovery guidance |
| **Native Settings Dashboard** | Settings → Tool Search | Live schema token savings meter, mode/policy switches, per-tool pinning (`Policy` / `Resident` / `Deferred`), and live search simulator |
| **Durable Cold Recovery** | Standard DSH session events | Rehydrates discovered tools and surviving announcements across restarts, forks, and compactions without adding custom event types |

<img alt="04" src="../assets/route-04.svg" width="100%" />

## Ecosystem Integration

`dsh-toolsearch` works transparently alongside every DSH built-in tool, MCP server, and companion plugin (such as [`dsh-workflow`](https://github.com/DDNdles/dsh-workflow) and [`dsh-autocompact`](https://github.com/DDNdles/dsh-autocompact)):

- **With MCP servers & plugins**: Under `core-resident`, all `mcp__*` tools, `dsh-workflow`'s 10 orchestration tools, and secondary built-in tools stay deferred until searched; switch to `defer-all` to start with only the search tool loaded.
- **With restricted presets & subagents**: Strictly preserves external `tools.restrict()` filters and automatically disables search controls on minimal subagents that have zero deferred tools.

<img alt="05" src="../assets/route-05.svg" width="100%" />

## Repository Layout

```text
dsh-toolsearch/
├── src/
│   ├── core/                     # Search engine, deferral classifier, built-in hints, incremental notices, token estimator
│   ├── host/                     # Cordis entry, 3 control tools, scoped restriction manager, pipeline executor, recovery, RPC
│   └── client/                   # Native Settings UI (token meter, mode/policy controls, live catalog pinning, search tester)
├── locale/                       # 8 DSH interface locales (zh / en / ja / de / es / fr / pt / ru)
├── docs/                         # DSH plugin detail docs & vector previews (DETAIL.zh.md / DETAIL.md / preview*.svg)
├── scripts/                      # build / verify / verify-profile
└── tests/                        # 6 test suites (unit + real DSH ToolsService/SystemPrompt integration + packed tarball check)
```

<details>
<summary>Show the 3 model-facing tools & /toolsearch command</summary>

| Name | Active Mode | Purpose |
| --- | --- | --- |
| `ToolSearch` | `native` / `auto` (with `toolUpdate`) | Searches deferred tools via `select:`, `mcp__` prefix, `+required`, or keywords; returns `<functions>` schemas and unlocks them immediately for direct calls |
| `LocalToolSearch` | `local` / `auto` (without `toolUpdate`) | Keeps `tools` frozen for KV prefix caching, expanding `<functions>` inline and deduplicating already-loaded tools |
| `DeferredToolCall` | `local` | Executes `{name, input}` through DSH's native `ToolExecutionPipeline` (approvals, guards, schema validation) while rejecting resident tools |
| `/toolsearch` | All modes | Runs `status`, `list`, `search <query>`, `mode <mode>`, or `policy <policy>` directly from chat |

</details>
