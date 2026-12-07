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
  <a href="README.fr.md">Français</a> ·
  <strong>Português</strong> ·
  <a href="README.ru.md">Русский</a>
</p>
<p>
  <a href="#arquitetura">01 Arquitetura</a> &nbsp;&nbsp;
  <a href="#instalação-e-uso">02 Instalação</a> &nbsp;&nbsp;
  <a href="#recursos-e-interface">03 Recursos</a> &nbsp;&nbsp;
  <a href="#integração">04 Integração</a> &nbsp;&nbsp;
  <a href="#estrutura">05 Repositório</a>
</p>
</div>

**Busca diferida de ferramentas e carregamento sob demanda de esquemas para o DeepSeek Harness (DSH).** No início anuncia apenas os nomes das ferramentas adiadas em avisos `<system-reminder>` e fornece `ToolSearch` / `LocalToolSearch` para carregar os esquemas completos sob demanda no estilo ZCode.

<p align="center">
  <img alt="Prévia da Busca de Ferramentas" src="../../docs/preview.svg" width="100%" />
</p>

> **Escopo e atribuição**: Zero eventos customizados de sessão e zero páginas extras na barra lateral; todas as opções ficam em **Configurações → Busca de Ferramentas**. Veja [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) e [LICENSE](../../LICENSE).

<img alt="01" src="../assets/route-01.svg" width="100%" />

## Arquitetura

- **Motor ZCode (`src/core/`)**: `select:A,B`, nomes curtos e prefixos MCP, `+obrigatório`, proteção contra metacaracteres regex e pontuação ponderada.
- **Modo duplo automático (`src/host/`)**: Desbloqueio nativo (`ToolSearch`) para modelos com `toolUpdate`, ou modo local com cache KV congelado (`LocalToolSearch` + `DeferredToolCall` sobre `ToolExecutionPipeline`).
- **Recuperação a frio**: Reconstrói ferramentas descobertas e avisos incrementais diretamente dos eventos padrão de sessão após reinícios ou compactação.

<img alt="02" src="../assets/route-02.svg" width="100%" />

## Instalação e uso

```bash
git clone https://github.com/DDNdles/dsh-toolsearch.git
cd dsh-toolsearch
npm install
node scripts/verify.mjs
npm pack --pack-destination ~/.dsh/plugin-cache
dsh plugin --profile web add ~/.dsh/plugin-cache/dsh-toolsearch-0.1.4.tgz
```

<img alt="03" src="../assets/route-03.svg" width="100%" />

## Recursos e interface

Políticas `core-resident`, `defer-all` e `mcp-and-extensions`, medidor de economia de tokens, fixação por ferramenta, simulador de busca ao vivo e comando `/toolsearch`.

<img alt="04" src="../assets/route-04.svg" width="100%" />

## Integração

Funciona perfeitamente com servidores MCP, [`dsh-workflow`](https://github.com/DDNdles/dsh-workflow) e restrições externas `tools.restrict()`.

<img alt="05" src="../assets/route-05.svg" width="100%" />

## Estrutura

`src/core/`, `src/host/`, `src/client/`, `locale/` (8 idiomas), `docs/`, `scripts/`, `tests/`.
