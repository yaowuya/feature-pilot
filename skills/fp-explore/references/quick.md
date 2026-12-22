# quick

Return `quick-candidate-files`, `quick-reusable-patterns`, `quick-verification`, and advisory `quick-scope-assessment`. `fp-quick` owns final suitability, clarification, inline plan approval, implementation, and verification.

## 复用分流证据

收到 `start-reusable-context` 时按 gap-only 补查。仅复用本次目标和范围内、有可核对位置且相关文件及工作区状态未变化的 verified facts。不能确认新鲜度、证据已变或验证路径有缺口时，只查相关位置。没有上游证据时从用户指定的文件或符号开始。保留未查范围与推断标记，不把推断、图结果或路由选择当成事实或批准。

沿用 `small` 预算及以下上限，复用不扩大范围或重置计数。证据齐全即可返回，无需重复搜索。quick does not spawn subagents for a single search problem. 多条独立工作线是判断是否超出 quick 的证据。

The `quick` profile has these additional hard maxima:

- initial candidate paths: 8
- local read windows: 8
- unbounded application-file reads: 1

Keep only the eight most directly relevant initial candidates and list the remainder as uninspected. The unbounded read is not a quota; it still requires the Stage D conditions and reason. At any `quick` supplemental maximum, return `complete`, `partial`, or `blocked` from the available evidence instead of widening the search or bypassing the counter. When multiple supplemental maxima are reached, report the counter that blocks the immediate next evidence-gathering action; use the precedence `quick-local-read-windows`, then `quick-candidate-paths`, then `quick-unbounded-application-file-reads` when more than one would block that same action. Use the existing `budget-exhausted:<counter>` form, including `budget-exhausted:quick-candidate-paths`, `budget-exhausted:quick-local-read-windows`, or `budget-exhausted:quick-unbounded-application-file-reads`, and list uninspected areas for the caller.
