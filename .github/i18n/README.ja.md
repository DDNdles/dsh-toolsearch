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
  <strong>日本語</strong> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.ru.md">Русский</a>
</p>
<p>
  <a href="#コアアーキテクチャ">01 アーキテクチャ</a> &nbsp;&nbsp;
  <a href="#インストールと使い方">02 インストール</a> &nbsp;&nbsp;
  <a href="#機能とインターフェース">03 機能と UI</a> &nbsp;&nbsp;
  <a href="#エコシステム連携">04 連携</a> &nbsp;&nbsp;
  <a href="#リポジトリ構成">05 構成</a>
</p>
</div>

**DeepSeek Harness (DSH)** 向けの**オンデマンド遅延ツール検索プラグイン**です。セッション開始時にすべてのツール JSON スキーマを一括送信する代わりに、遅延ツールの名前だけを軽量な `<system-reminder>` で差分通知し、`ToolSearch` / `LocalToolSearch` で必要なツールをオンデマンド読込します。ZCode ToolSearch のデュアルモード設計を DSH ネイティブ設定と `/toolsearch` コマンドに統合しています。

<p align="center">
  <img alt="ツール検索プレビュー" src="../../docs/preview.svg" width="100%" />
</p>

> **設計境界と帰属**：カスタムセッションイベントを追加せず、左サイドバーの独立ページも増やしません。すべての設定はネイティブの「設定 → ツール検索」に統合され、既存の `tools.restrict()` 権限境界を厳格に尊重します。帰属詳細は [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) および [LICENSE](../../LICENSE) をご覧ください。

<img alt="01" src="../assets/route-01.svg" width="100%" />

## コアアーキテクチャ

| レイヤー | コンポーネント | 役割 |
| --- | --- | --- |
| **検索と分類** | `src/core/search.ts` + `classifier.ts` + `hints.ts` | ZCode 準拠の検索文法（`select:A,B`、MCP 短縮名・プレフィックス、`+必須語`、リテラル文字安全、重み付きスコアリング）と 3 種の遅延ポリシー |
| **デュアルモード実行** | `src/host/service.ts` + `executor.ts` | `auto` がモデルの `toolUpdate` 対応を判定：対応モデルは `ToolSearch` によるネイティブ動的解放、非対応モデルは KV キャッシュ維持の `LocalToolSearch` + `DeferredToolCall` |
| **差分通知と復元** | `src/core/announcement.ts` + `src/host/recovery.ts` | カタログ変化時のみツール名を差分通知。標準セッションログから再起動・圧縮後も発見状態を無損失復元 |
| **ネイティブ設定とコマンド** | `src/client/settings.tsx` + `/toolsearch` | トークン削減メーター、リアルタイム検索シミュレーター、ツール別の常駐/遅延ピン留めを提供 |

<img alt="02" src="../assets/route-02.svg" width="100%" />

## インストールと使い方

```bash
git clone https://github.com/DDNdles/dsh-toolsearch.git
cd dsh-toolsearch
npm install
node scripts/verify.mjs
npm pack --pack-destination ~/.dsh/plugin-cache
dsh plugin --profile web add ~/.dsh/plugin-cache/dsh-toolsearch-0.1.0.tgz
```

Desktop クライアントでは **設定 → プラグイン → ファイルからインストール** で `.tgz` を選択してください。

<img alt="03" src="../assets/route-03.svg" width="100%" />

## 機能とインターフェース

- **名前のみ先行通知**：初回はツール名のみ通知し、MCP や拡張ツールの膨大なパラメータ定義を省きます。
- **3 種類の遅延ポリシー**：`core-resident`（ZCode 準拠）、`defer-all`（全ツール遅延）、`mcp-and-extensions`（MCP とプラグインのみ遅延）に加え、単体ツールのピン留めに対応。
- **ネイティブ設定 & `/toolsearch`**：設定ページから推定トークン削減量を確認し、検索クエリを即時テストできます。

<img alt="04" src="../assets/route-04.svg" width="100%" />

## エコシステム連携

[`dsh-workflow`](https://github.com/DDNdles/dsh-workflow) や各種 MCP サーバーと自動連携し、外部の `tools.restrict()` 権限を侵すことなくコンテキスト使用量を削減します。

<img alt="05" src="../assets/route-05.svg" width="100%" />

## リポジトリ構成

`src/core/`（検索・分類・通知・トークン推定）、`src/host/`（Cordis ホスト・3 制御ツール・Pipeline 実行・RPC）、`src/client/`（ネイティブ設定 UI）、`locale/`（8 言語）、`docs/`、`tests/`。
