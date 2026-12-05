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
  <strong>Español</strong> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.ru.md">Русский</a>
</p>
<p>
  <a href="#arquitectura">01 Arquitectura</a> &nbsp;&nbsp;
  <a href="#instalación-y-uso">02 Instalación</a> &nbsp;&nbsp;
  <a href="#capacidades-e-interfaz">03 Capacidades</a> &nbsp;&nbsp;
  <a href="#integración">04 Integración</a> &nbsp;&nbsp;
  <a href="#estructura">05 Repositorio</a>
</p>
</div>

**Búsqueda diferida de herramientas y carga bajo demanda de esquemas para DeepSeek Harness (DSH).** Al inicio solo anuncia los nombres de las herramientas diferidas mediante avisos `<system-reminder>` y entrega al modelo `ToolSearch` / `LocalToolSearch` para cargar esquemas bajo demanda al estilo ZCode.

<p align="center">
  <img alt="Vista previa de búsqueda de herramientas" src="../../docs/preview.svg" width="100%" />
</p>

> **Alcance y atribución**: Sin eventos de sesión personalizados ni páginas fijas en la barra lateral; toda la configuración vive en **Ajustes → Búsqueda de herramientas**. Véase [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) y [LICENSE](../../LICENSE).

<img alt="01" src="../assets/route-01.svg" width="100%" />

## Arquitectura

- **Motor ZCode (`src/core/`)**: `select:A,B`, nombres cortos y prefijos MCP, `+obligatorio`, coincidencia literal segura y puntuación ponderada.
- **Modo dual automático (`src/host/`)**: Desbloqueo nativo (`ToolSearch`) cuando el modelo soporta `toolUpdate`, o modo local con caché KV congelada (`LocalToolSearch` + `DeferredToolCall` sobre `ToolExecutionPipeline`).
- **Recuperación en frío**: Restaura herramientas descubiertas y avisos incrementales desde los eventos estándar de sesión tras reinicios o compactación.

<img alt="02" src="../assets/route-02.svg" width="100%" />

## Instalación y uso

```bash
git clone https://github.com/DDNdles/dsh-toolsearch.git
cd dsh-toolsearch
npm install
node scripts/verify.mjs
npm pack --pack-destination ~/.dsh/plugin-cache
dsh plugin --profile web add ~/.dsh/plugin-cache/dsh-toolsearch-0.1.2.tgz
```

<img alt="03" src="../assets/route-03.svg" width="100%" />

## Capacidades e interfaz

Políticas `core-resident`, `defer-all` y `mcp-and-extensions`, medidor de ahorro de tokens, fijación individual de herramientas, simulador interactivo y comando `/toolsearch`.

<img alt="04" src="../assets/route-04.svg" width="100%" />

## Integración

Compatible automáticamente con servidores MCP, [`dsh-workflow`](https://github.com/DDNdles/dsh-workflow) y restricciones externas `tools.restrict()`.

<img alt="05" src="../assets/route-05.svg" width="100%" />

## Estructura

`src/core/`, `src/host/`, `src/client/`, `locale/` (8 idiomas), `docs/`, `scripts/`, `tests/`.
