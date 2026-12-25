---
name: fp-propose
description: Use when a FeaturePilot change needs a reviewable proposal derived from an approved PRD or confirmed feature description before technical design.
---
## FeaturePilot workspace and information layer

插件资源锚定、`${CLAUDE_PLUGIN_ROOT}` 路径映射、共享 `fp.mjs` 脚本与缺失即停止规则见 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md`；不要在消费者项目中搜索 `skills/**`。

Read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md`, `${CLAUDE_PLUGIN_ROOT}/skills/_shared/artifact-layout.md`, and `${CLAUDE_PLUGIN_ROOT}/skills/_shared/decision-ledger.md` once before acting.
---

# FeaturePilot Propose

为功能「{{description}}」生成变更提案文档（small `fp-docs/changes/<slug>/proposal.md` 或互斥的 split `fp-docs/changes/<slug>/proposal/00-index.md` + indexed fragments）。

## 确定性脚本（优先执行）

```text
node "<plugin-root>/skills/_shared/scripts/fp.mjs" artifact resolve --change fp-docs/changes/<slug>
node "<plugin-root>/skills/_shared/scripts/fp.mjs" artifact validate --change fp-docs/changes/<slug> --mode Producer
node "<plugin-root>/skills/_shared/scripts/fp.mjs" gate check-ledger --change fp-docs/changes/<slug> --stage proposal
```

## PRD handoff & Upstream context

若提供 PRD slug，先用 `fp.mjs artifact resolve` 解析 `prd.md` 或互斥的 `prd/00-index.md`（split 按 fragment manifest 顺序读全部分片；拒绝缺失索引、unindexed/missing fragment、duplicate owner 或双形式）。已确认 PRD 决策直接记为 `PRD-confirmed` 不重问，仅问阻塞 proposal 范围/影响/交付策略的缺口。收到 `fp-start` 的 `start-reusable-context` 时，复用其中的 verified facts 与 inspected scope，仅对 uninspected areas 做 gap-only 补查，推断继续作为推断。

## Proposal forms

`proposal.md` 与 `proposal/00-index.md` 互斥（mutually exclusive）。For form selection, default to the small form；仅预计超过 500 lines / 30,000 characters、用户明确批准或项目设置要求时才选 split form。Split `00-index.md` 仅含导航与 `| Order | File | Kind | Owns |` fragment manifest；按清单顺序拼接须通过 logical template 校验（精确顺序：`Why` / `What Changes` / `Capabilities` / `Out of Scope` / `Impact`）。

## 阶段 1：探索项目现状

以当前代码为最终事实源：读取项目 `CLAUDE.md` 与相关 `fp-docs/settings/`（不读历史 `changes/`/`archive/`），使用 CodeGraph/原生搜索定位涉及模块、接口、模型、组件、路由与测试。

## 阶段 2：需求澄清与 Decision Ledger 硬门禁

- 建立 proposal Decision Ledger：为 every unresolved decision 分配唯一 `P-NNN` decision ID，标明 Decision、Source、Blocking、Status（`PRD-confirmed` | `code-verified` | `user-confirmed` | `not-applicable` | `needs-user-confirmation`）与 Evidence / explicit confirmation。
- agent recommendation 只是选项，is not user confirmation；每次只问一个 `P-NNN`（遵循 `decision-ledger.md#可理解的决策问题`），等待用户带 ID 回答更新。generic confirmation does not resolve `needs-user-confirmation`。
- **确认摘要硬门禁**：写入前展示 Why / What Changes / Out of Scope / Impact 摘要、完整 Decision Ledger、kebab-case slug、目标 canonical entrypoint、split 归属及 overwrite/conversion/removal 动作。`needs-user-confirmation blocks writing`：任一行未终态不得创建目录、读取模板或写文件。全部终态后仍须取得 separate write authorization。

## 阶段 3：生成 proposal

1. 确定目标项目根下的 `fp-docs/changes/<slug>/`（无 `fp-docs/manifest.md` 时仅提示 `/fp-init`，不创建）。
2. 检查已有形态：`proposal.md` + `proposal/` 或缺失 `00-index.md` 均阻塞；已有单一 canonical 形态默认保留并确认 revise/overwrite/cancel；已有 proposal 若 Handoff Decision Ledger 或 Pre-write Confirmation Evidence 属 missing or unresolved，进入 recovery confirmation 仅补齐受影响 `P-NNN`，不凭文件存在推断历史确认。
3. 全部 proposal-required 台账行终态且获 separate write authorization 后，才按顺序读取 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/document-style.md`，再读取 `${CLAUDE_PLUGIN_ROOT}/skills/fp-propose/proposal-template.md`，并直接按批准形态写入（不要先写 monolith 再切割；不预建 `design`/`tasks`）。
4. 将终态 Handoff Decision Ledger 与 Pre-write Confirmation Evidence 写入 `Impact` 的 unique detailed owner（不得持久化 `needs-user-confirmation`）。每文件 ≤500 lines / ≤30,000 characters；每个 What Changes 变更点完整归属单个分片。
5. 写后运行 `fp.mjs artifact validate --mode Producer` 与 `fp.mjs gate check-ledger --stage proposal` 验证。

## 阶段 4：提案审查（写后确认门禁）

展示 canonical entrypoint、Why / What Changes / Out of Scope / Impact 摘要及终态 Decision Ledger ID 覆盖集（split 按 manifest 顺序读取全部片段），等待用户明确确认提案产物后，才输出 `✅ 提案已确认，进入设计阶段`。
