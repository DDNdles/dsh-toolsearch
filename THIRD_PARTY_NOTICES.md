# Third-Party Notices

The deferred tool search algorithm, query grammar (`select:`, `+required`, MCP prefix/short-name matching),
local wrapper protocol (`LocalToolSearch` + `DeferredToolCall`), and incremental tool-name announcement
design in `dsh-toolsearch` are adapted from [zai-org/ZCode](https://github.com/zai-org/ZCode)
(v3.18.2, revision `fec975905a2abd4c07e35c40d51fa097a2258ec9`), licensed under the Apache License 2.0.

Dependencies retain their respective licenses. React and `@deepseek-ai/dsh-client-ui-primitives`
are supplied by the DeepSeek Harness client at runtime; this plugin does not distribute duplicate
frontend runtimes.
