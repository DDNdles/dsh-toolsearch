![主对话中的延迟工具名增量通告与 ToolSearch 检索卡片，以及原生设置页的 Token 节省统计、模式切换与实时检索测试](preview.zh.svg)

## 功能亮点

- **按需延迟加载工具定义**：会话开始时仅向模型通告延迟工具的名称列表，不发送冗长的参数 JSON Schema；模型需要时再调用 `ToolSearch` / `LocalToolSearch` 按需拉取，显著降低 MCP 与扩展工具的上下文占用。
- **双模自动路由（仿 ZCode）**：`auto` 模式自动检测宿主模型是否支持会话内动态工具增量（`toolUpdate`）——支持时走原生动态解锁（`ToolSearch` 直接解锁并支持 PTC），不支持时走本地包装模式（`LocalToolSearch` + `DeferredToolCall`）冻结 `tools` 数组保护 KV 前缀缓存。
- **完整 ZCode 检索文法**：支持 `select:name1,name2` 精确选择（兼容 MCP 短名）、`mcp__<server>` 前缀匹配、`+必含词` 与加权关键词排序，并内置 DSH 常用工具检索提示词。
- **原生设置页与实时目录**：直接融入 DeepSeek Harness **设置 → 工具搜索**，支持切换运行模式与延迟策略（核心常驻 / 全部延迟 / 仅 MCP 与扩展）、逐工具固定常驻或延迟、实时查看估算 Token 节省率并在线测试检索效果。
