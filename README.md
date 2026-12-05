<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/hero-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset=".github/assets/hero.svg" />
  <img alt="dsh-toolsearch" src=".github/assets/hero.svg" width="100%" />
</picture>
<p>
  <a href="LICENSE"><img alt="License Apache-2.0" src="https://img.shields.io/badge/license-Apache_2.0-3A7BE0?style=flat-square&labelColor=24292F" /></a>
  <a href="package.json"><img alt="Node >=24" src="https://img.shields.io/badge/node-%E2%89%A524-3A7BE0?style=flat-square&labelColor=24292F&logo=node.js&logoColor=white" /></a>
  <a href="package.json"><img alt="DSH 0.2.x" src="https://img.shields.io/badge/dsh-0.2.x-3A7BE0?style=flat-square&labelColor=24292F" /></a>
  <a href="src/host/service.ts"><img alt="TypeScript 5.9" src="https://img.shields.io/badge/typescript-5.9-3A7BE0?style=flat-square&labelColor=24292F&logo=typescript&logoColor=white" /></a>
  <a href="src/core/search.ts"><img alt="ZCode Parity" src="https://img.shields.io/badge/search-ZCode_parity-3A7BE0?style=flat-square&labelColor=24292F" /></a>
</p>
<p>
  <img alt="DeepSeek Harness" src=".github/assets/logo-dsh.png" width="22" height="22" align="absmiddle" />
  &nbsp;<strong>DeepSeek Harness</strong>
</p>
<p>
  <strong>简体中文</strong> ·
  <a href=".github/i18n/README.en.md">English</a> ·
  <a href=".github/i18n/README.ja.md">日本語</a> ·
  <a href=".github/i18n/README.de.md">Deutsch</a> ·
  <a href=".github/i18n/README.es.md">Español</a> ·
  <a href=".github/i18n/README.fr.md">Français</a> ·
  <a href=".github/i18n/README.pt.md">Português</a> ·
  <a href=".github/i18n/README.ru.md">Русский</a>
</p>
<p>
  <a href="#核心架构">01 核心架构</a> &nbsp;&nbsp;
  <a href="#安装与使用">02 安装与使用</a> &nbsp;&nbsp;
  <a href="#能力与界面">03 能力与界面</a> &nbsp;&nbsp;
  <a href="#生态联动">04 生态联动</a> &nbsp;&nbsp;
  <a href="#仓库结构">05 仓库结构</a>
</p>
</div>

面向 **DeepSeek Harness (DSH)** 的**按需延迟加载工具搜索插件**。会话开始时不一次性向模型注入全部工具的参数 JSON Schema，而是仅以紧凑 `<system-reminder>` 增量通告延迟工具的名称列表，并提供 `ToolSearch` / `LocalToolSearch` 检索入口——模型需要什么工具就按需搜索加载并使用，大幅降低 MCP 服务器与扩展插件的上下文 Token 占用，并原生融入设置页与 `/toolsearch` 命令交互。

<p align="center">
  <img alt="工具搜索界面预览" src="docs/preview.zh.svg" width="100%" />
</p>

> **设计边界与致谢**：插件坚持零自定义会话事件类型与最小侵入原则——所有设置融入客户端原生「设置 → 工具搜索」页（不额外占用左侧边栏页面），严格尊重宿主及其他插件的 `tools.restrict()` 权限边界，卸载即完整回收全部作用域限制。核心检索文法、双模暴露与增量通告设计参照 ZCode ToolSearch 适配，完整归属见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 与 [LICENSE](LICENSE)。

<img alt="01" src=".github/assets/route-01.svg" width="100%" />

## 核心架构

| 层级 | 核心组件 | 职责说明 |
| --- | --- | --- |
| **检索引擎与分类** | `src/core/search.ts` + `classifier.ts` + `hints.ts` | 完整对齐 ZCode 检索文法（`select:A,B`、MCP 短名与前缀、`+必含词`、字面量正则保护与加权评分），内置 DSH 常用工具提示词与三种延迟策略（`core-resident` / `defer-all` / `mcp-and-extensions`） |
| **双模暴露与缓存** | `src/host/service.ts` + `executor.ts` | `auto` 按宿主模型 `toolUpdate` 能力自动分流：**Native 模式**通过 `agent.ctx.tools.restrict()` 实时解锁并复用 DSH 原生 `tool-addition` / `defer_loading`；**Local 模式**冻结 `tools` 数组保 KV 缓存，经 `DeferredToolCall` + `ToolExecutionPipeline` 执行完整审批与守卫链 |
| **增量通告与冷恢复** | `src/core/announcement.ts` + `src/host/recovery.ts` | 仅在目录首次出现或增删重连（MCP 断连/重连）时通过标准 `notice` 消息增量通告名称；重启与压缩后直接从标准会话事件无损恢复已发现集合与通告状态（Local 模式支持压缩后自动提升） |
| **原生设置与命令** | `src/client/settings.tsx` + `src/host/rpc.ts` + `/toolsearch` | 挂载至原生「设置 → 工具搜索」，实时展示首轮 Schema Token 节省对比、在线模拟模型检索、逐工具固定「常驻/延迟」覆盖，并支持 `/toolsearch` 快捷排查 |

<img alt="02" src=".github/assets/route-02.svg" width="100%" />

## 安装与使用

### 运行要求

| 依赖 | 要求 | 说明 |
| --- | --- | --- |
| <img alt="DSH" src=".github/assets/logo-dsh.png" width="16" height="16" align="absmiddle" /> DeepSeek Harness | `>= 0.2.2-rc.1 < 0.3.0` | 同时兼容 CLI、Web 与 Desktop 客户端 |
| Node.js | `>= 24.0.0` | 原生 ESM 运行时与打包构建 |
| [`dsh-workflow`](https://github.com/DDNdles/dsh-workflow) · MCP 服务器（推荐搭配） | — | 安装的扩展工具与 MCP 服务器越多，首轮上下文 Token 节省越显著 |

### 安装插件

可直接从 [Releases](https://github.com/DDNdles/dsh-toolsearch/releases) 下载最新 `dsh-toolsearch-0.1.0.tgz`，或从源码自行构建打包：

```bash
git clone https://github.com/DDNdles/dsh-toolsearch.git
cd dsh-toolsearch
npm install
node scripts/verify.mjs
npm pack --pack-destination ~/.dsh/plugin-cache
```

**方式一：CLI / Web profile 安装**

```bash
dsh plugin --profile web add ~/.dsh/plugin-cache/dsh-toolsearch-0.1.0.tgz
node scripts/verify-profile.mjs --profile web
```

**方式二：Desktop 客户端安装**

在客户端 **设置 → 插件 → 从文件安装** 中选择 `.tgz` 包，或在客户端退出后使用内置 CLI 安装并重启：

```powershell
& "$env:LOCALAPPDATA\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd" plugin --profile desktop add "$env:USERPROFILE\.dsh\plugin-cache\dsh-toolsearch-0.1.0.tgz"
node scripts/verify-profile.mjs --profile desktop
```

安装重启后即刻自动生效：
1. 在 **设置 → 工具搜索** 中可切换运行模式（`auto` / `native` / `local` / `off`）、延迟策略（`核心常驻` / `延迟全部工具` / `仅 MCP 与扩展`）、默认返回条数、子智能体继承与单工具固定覆盖。
2. 在任意对话中可输入 `/toolsearch status`、`/toolsearch list`、`/toolsearch search <query>` 或 `/toolsearch mode <mode>` 实时查看状态与测试检索。

<img alt="03" src=".github/assets/route-03.svg" width="100%" />

## 能力与界面

| 界面 / 能力 | 位置 | 特性说明 |
| --- | --- | --- |
| **增量名称通告** | 对话上下文（原生 `notice`） | 首轮及 MCP/插件工具增删重连时以紧凑 `<system-reminder>` 通告延迟工具名，零参数 Schema，未变更步零重复注入 |
| **自动双模分流** | `ToolSearch` / `LocalToolSearch` + `DeferredToolCall` | `auto` 根据 `ctx.llm.resolveModelInfo` 的 `toolUpdate` 字段自动在 Native 动态解锁（兼容 PTC `run_code`）与 Local 缓存冻结模式间选择 |
| **ZCode 检索文法** | 检索工具 & 设置页模拟器 | 支持 `select:a,b` 精确选择（含 MCP 短名跨服匹配）、`mcp__` 前缀、`+required` 交集筛选、字面量正则安全与中英文关键词打分 |
| **误调纠偏指引** | `tools/post-execute` + `DeferredToolCall` | 模型未检索就直接调用延迟工具或传参校验失败时，自动返回精确 `select:<name>` 引导与完整 Schema 纠错提示 |
| **原生设置与 Token 仪表盘** | 设置 → 工具搜索 | 实时统计宿主已注册工具数、延迟/常驻分布与首轮 Schema Token 估算节省率，支持逐工具一键固定与实时检索模拟 |
| **零侵入冷恢复与压缩提升** | 标准会话日志复原 | 无需新增会话事件类型；重启/分支/压缩后从 `tool/result` 与存活 surface 无损恢复发现状态，Local 模式在压缩后自动提升已发现工具 |

<img alt="04" src=".github/assets/route-04.svg" width="100%" />

## 生态联动

`dsh-toolsearch` 与 DSH 全部原生工具、MCP 服务器及第三方插件（如 [`dsh-workflow`](https://github.com/DDNdles/dsh-workflow)、[`dsh-autocompact`](https://github.com/DDNdles/dsh-autocompact)）**自动无缝协同**：

- **搭配 MCP 与多插件使用时**：在默认 `core-resident` 策略下，`dsh-workflow` 的 10 个编排工具、所有 `mcp__*` 工具与低频内置工具（日程、终端、会话查询、Office 等）均自动转为按需延迟加载，首轮即可释放数千至上万 Token；如需极致精简，可切换为 `defer-all`（初始仅保留搜索工具本身）。
- **搭配受限子智能体与预设时**：严格遵守宿主及其他插件施加的 `tools.restrict()` 边界，绝不泄露或越权解锁被禁工具；当受限子代理剩余 0 个延迟工具时自动静默关闭搜索入口。

<img alt="05" src=".github/assets/route-05.svg" width="100%" />

## 仓库结构

```text
dsh-toolsearch/
├── src/
│   ├── core/                     # 纯领域引擎：ZCode 检索引擎、延迟分类器、内置提示词、增量通告与 Token 估算
│   ├── host/                     # Cordis 插件入口、3 个模型面控制工具、Scoped 限制治理、Pipeline 执行器、冷恢复与 RPC
│   └── client/                   # 原生设置页（Token 仪表盘、模式/策略选择、实时目录固定、检索模拟器）与命令图标装饰
├── locale/                       # 8 门 DSH 界面语言包（zh / en / ja / de / es / fr / pt / ru）
├── docs/                         # DSH 插件详情页文档与矢量预览图（DETAIL.zh.md / DETAIL.md / preview*.svg）
├── scripts/                      # build / verify / verify-profile
└── tests/                        # 6 个测试套件（单元测试 + 真实 DSH ToolsService/SystemPrompt 集成 + 打包激活校验）
```

<details>
<summary>展开查看 3 个模型面控制工具与 /toolsearch 命令一览</summary>

| 名称 | 适用模式 | 作用 |
| --- | --- | --- |
| `ToolSearch` | `native` / `auto`（支持 `toolUpdate`） | 按 `select:<name>`、`mcp__` 前缀、`+required` 或关键词检索延迟工具，返回 `<functions>` Schema 并立即在当前会话解锁供下轮直接调用 |
| `LocalToolSearch` | `local` / `auto`（无 `toolUpdate`） | 保持请求 `tools` 数组冻结保护 KV 缓存，按需在结果内展开 `<functions>` Schema 并自动去重已加载工具 |
| `DeferredToolCall` | `local` | 接收 `{name, input}`，经 DSH 原生 `ToolExecutionPipeline`（含审批、守卫、超时与校验）执行已延迟工具，并拒绝转发常驻工具 |
| `/toolsearch` | 全部模式 | 支持 `status` / `list` / `search <query>` / `mode <mode>` / `policy <policy>`，随时在对话中排查状态与切换策略 |

</details>
