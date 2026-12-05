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
  <a href="README.en.md">English</a> ·
  <a href="README.ja.md">日本語</a> ·
  <strong>Deutsch</strong> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.ru.md">Русский</a>
</p>
<p>
  <a href="#architektur">01 Architektur</a> &nbsp;&nbsp;
  <a href="#installation--nutzung">02 Installation</a> &nbsp;&nbsp;
  <a href="#funktionen--ui">03 Funktionen</a> &nbsp;&nbsp;
  <a href="#ökosystem">04 Integration</a> &nbsp;&nbsp;
  <a href="#repository-struktur">05 Repository</a>
</p>
</div>

**Verzögerte Tool-Suche und On-Demand-Schema-Laden für DeepSeek Harness (DSH).** Beim Sitzungsstart werden nur die Namen verzögerter Tools über kompakte `<system-reminder>`-Hinweise angekündigt; vollständige JSON-Schemas lädt das Modell erst bei Bedarf via `ToolSearch` / `LocalToolSearch` – inspiriert von ZCode ToolSearch.

<p align="center">
  <img alt="Tool-Suche Vorschau" src="../../docs/preview.svg" width="100%" />
</p>

> **Grenzen & Hinweise**: Keine eigenen Session-Event-Typen, keine zusätzliche Seitenleiste; alle Optionen sind direkt in **Einstellungen → Tool-Suche** integriert. Siehe [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) und [LICENSE](../../LICENSE).

<img alt="01" src="../assets/route-01.svg" width="100%" />

## Architektur

- **ZCode-Suchmaschine (`src/core/`)**: Unterstützt `select:A,B`, MCP-Kurznamen/-Präfixe, `+erforderlich`, literale Sonderzeichen und gewichtetes Keyword-Ranking.
- **Dual-Mode-Routing (`src/host/`)**: `auto` wählt bei `toolUpdate`-Modellen natives Freischalten (`ToolSearch`) und sonst den KV-Cache-schonenden Wrapper (`LocalToolSearch` + `DeferredToolCall` über DSH `ToolExecutionPipeline`).
- **Inkrementelle Hinweise & Kaltstart-Wiederherstellung**: Stellt entdeckte Tools und Ankündigungen direkt aus Standard-DSH-Logs nach Neustart oder Compaction wieder her.

<img alt="02" src="../assets/route-02.svg" width="100%" />

## Installation & Nutzung

```bash
git clone https://github.com/DDNdles/dsh-toolsearch.git
cd dsh-toolsearch
npm install
node scripts/verify.mjs
npm pack --pack-destination ~/.dsh/plugin-cache
dsh plugin --profile web add ~/.dsh/plugin-cache/dsh-toolsearch-0.1.2.tgz
```

<img alt="03" src="../assets/route-03.svg" width="100%" />

## Funktionen & UI

Drei Verzögerungsrichtlinien (`core-resident`, `defer-all`, `mcp-and-extensions`), Live-Token-Einsparungsanzeige, Einzel-Tool-Pinning, Live-Suchsimulator und `/toolsearch`-Befehl.

<img alt="04" src="../assets/route-04.svg" width="100%" />

## Ökosystem

Nahtlos kompatibel mit MCP-Servern, [`dsh-workflow`](https://github.com/DDNdles/dsh-workflow) und externen `tools.restrict()`-Presets.

<img alt="05" src="../assets/route-05.svg" width="100%" />

## Repository-Struktur

`src/core/`, `src/host/`, `src/client/`, `locale/` (8 Sprachen), `docs/`, `scripts/`, `tests/`.
