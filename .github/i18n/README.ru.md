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
  <a href="README.pt.md">Português</a> ·
  <strong>Русский</strong>
</p>
<p>
  <a href="#архитектура">01 Архитектура</a> &nbsp;&nbsp;
  <a href="#установка-и-использование">02 Установка</a> &nbsp;&nbsp;
  <a href="#возможности-и-интерфейс">03 Возможности</a> &nbsp;&nbsp;
  <a href="#интеграция">04 Интеграция</a> &nbsp;&nbsp;
  <a href="#структура-репозитория">05 Структура</a>
</p>
</div>

**Плагин отложенного поиска и подгрузки схем инструментов по требованию для DeepSeek Harness (DSH).** В начале сессии передаются только имена отложенных инструментов в компактных уведомлениях `<system-reminder>`, а полные JSON-схемы модель подгружает по запросу через `ToolSearch` / `LocalToolSearch` в стиле ZCode.

<p align="center">
  <img alt="Превью поиска инструментов" src="../../docs/preview.svg" width="100%" />
</p>

> **Границы и атрибуция**: Без пользовательских типов событий сессии и без лишних вкладок боковой панели; все настройки встроены в **Настройки → Поиск инструментов**. Подробнее см. [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) и [LICENSE](../../LICENSE).

<img alt="01" src="../assets/route-01.svg" width="100%" />

## Архитектура

- **Поисковый движок ZCode (`src/core/`)**: `select:A,B`, короткие имена и префиксы MCP, `+обязательные` слова, буквальная обработка спецсимволов и взвешенное ранжирование.
- **Двойной режим (`src/host/`)**: `auto` выбирает нативную разблокировку (`ToolSearch`) для моделей с `toolUpdate`, либо локальную обёртку (`LocalToolSearch` + `DeferredToolCall` через `ToolExecutionPipeline`) для сохранения KV-кэша.
- **Холодное восстановление**: Восстанавливает найденные инструменты и уведомления из стандартных событий сессии после перезапуска или сжатия контекста.

<img alt="02" src="../assets/route-02.svg" width="100%" />

## Установка и использование

```bash
git clone https://github.com/DDNdles/dsh-toolsearch.git
cd dsh-toolsearch
npm install
node scripts/verify.mjs
npm pack --pack-destination ~/.dsh/plugin-cache
dsh plugin --profile web add ~/.dsh/plugin-cache/dsh-toolsearch-0.1.3.tgz
```

<img alt="03" src="../assets/route-03.svg" width="100%" />

## Возможности и интерфейс

Три политики (`core-resident`, `defer-all`, `mcp-and-extensions`), счётчик экономии токенов, закрепление отдельных инструментов, интерактивный тест поиска и команда `/toolsearch`.

<img alt="04" src="../assets/route-04.svg" width="100%" />

## Интеграция

Бесшовно работает с MCP-серверами, [`dsh-workflow`](https://github.com/DDNdles/dsh-workflow) и внешними ограничениями `tools.restrict()`.

<img alt="05" src="../assets/route-05.svg" width="100%" />

## Структура репозитория

`src/core/`, `src/host/`, `src/client/`, `locale/` (8 языков), `docs/`, `scripts/`, `tests/`.
