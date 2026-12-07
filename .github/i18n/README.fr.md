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
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.es.md">Español</a> ·
  <strong>Français</strong> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.ru.md">Русский</a>
</p>
<p>
  <a href="#architecture">01 Architecture</a> &nbsp;&nbsp;
  <a href="#installation-et-utilisation">02 Installation</a> &nbsp;&nbsp;
  <a href="#fonctionnalités-et-interface">03 Fonctionnalités</a> &nbsp;&nbsp;
  <a href="#intégration">04 Intégration</a> &nbsp;&nbsp;
  <a href="#structure-du-dépôt">05 Dépôt</a>
</p>
</div>

**Recherche différée d'outils et chargement paresseux des schémas pour DeepSeek Harness (DSH).** Annonce uniquement les noms des outils différés au démarrage via des avis `<system-reminder>` et fournit `ToolSearch` / `LocalToolSearch` pour charger les schémas complets à la demande, inspiré de ZCode ToolSearch.

<p align="center">
  <img alt="Aperçu de la recherche d'outils" src="../../docs/preview.svg" width="100%" />
</p>

> **Portée et attribution** : Aucun événement de session personnalisé ni page latérale supplémentaire ; tout est intégré dans **Paramètres → Recherche d'outils**. Voir [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) et [LICENSE](../../LICENSE).

<img alt="01" src="../assets/route-01.svg" width="100%" />

## Architecture

- **Moteur ZCode (`src/core/`)** : `select:A,B`, noms courts et préfixes MCP, `+requis`, caractères regex traités littéralement et score pondéré.
- **Double mode (`src/host/`)** : Déverrouillage natif (`ToolSearch`) si le modèle prend en charge `toolUpdate`, sinon mode local figé pour le cache KV (`LocalToolSearch` + `DeferredToolCall` via `ToolExecutionPipeline`).
- **Reprise à froid** : Restaure les outils découverts et avis survivants depuis les journaux de session standards après redémarrage ou compaction.

<img alt="02" src="../assets/route-02.svg" width="100%" />

## Installation et utilisation

```bash
git clone https://github.com/DDNdles/dsh-toolsearch.git
cd dsh-toolsearch
npm install
node scripts/verify.mjs
npm pack --pack-destination ~/.dsh/plugin-cache
dsh plugin --profile web add ~/.dsh/plugin-cache/dsh-toolsearch-0.1.3.tgz
```

<img alt="03" src="../assets/route-03.svg" width="100%" />

## Fonctionnalités et interface

Politiques `core-resident`, `defer-all` et `mcp-and-extensions`, jauge d'économie de tokens, épinglage par outil, simulateur en direct et commande `/toolsearch`.

<img alt="04" src="../assets/route-04.svg" width="100%" />

## Intégration

Fonctionne automatiquement avec les serveurs MCP, [`dsh-workflow`](https://github.com/DDNdles/dsh-workflow) et les restrictions externes `tools.restrict()`.

<img alt="05" src="../assets/route-05.svg" width="100%" />

## Structure du dépôt

`src/core/`, `src/host/`, `src/client/`, `locale/` (8 langues), `docs/`, `scripts/`, `tests/`.
