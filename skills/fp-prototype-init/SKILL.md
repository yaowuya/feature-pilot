---
name: fp-prototype-init
description: Use when a project needs its reusable frontend prototype base initialized or refreshed independently, including projects that already use FeaturePilot or have no fp-docs manifest yet.
---

# FeaturePilot Prototype Init

单独创建、复用或刷新可独立运行、数据 `mock-only` 的项目原型基座。既可独立调用，也可由 `fp-init` 委托；不生成某个需求的 PRD 或 change 原型。已有前端默认推荐 **`static-modular`**（多文件静态、`delivery: no-build`、可 `file://` 打开）；需要真实组件运行时显式选择 **`project-native`**。模式由用户选择决定，不因失败自动降级。

## Required context and ownership

插件资源锚定、`${CLAUDE_PLUGIN_ROOT}` 路径映射、共享 `fp.mjs` 脚本与缺失停止规则见 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md`；先读该文件，再读 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/prototype-contract.md`（它独占能力检测、schema、构建、Mock、新鲜度与验证规则）。不要在消费者项目中搜索 `skills/**`。

- **no-full-init**：不调用完整 `fp-init`，不运行其 CodeGraph 安装/MCP、settings 或 discovery。
- **no-manifest-required**：主 `fp-docs/manifest.md` 不存在也可运行；只写已批准基座目录 `fp-docs/prototype-bases/<app-id>/`，不创建主 manifest、settings 或 intel。
- **prototype-gitignore-guard**：先保护再写原型，仅维护 `fp-docs/.gitignore` 受管块，不修改生产入口、其它 app 或既有 change 原型。
- **manifest-section-only**：主 manifest 已存在时，仅在精确 diff 获批后登记/更新其 `Prototype Bases` 小节，其余内容不变。
- 来自 `fp-init` 的 caller context 复用已核实前端事实与批准范围，但不把 init 批准推断为基座写入/索引编辑授权。

## 确定性脚本（优先执行）

```text
node "<plugin-root>/skills/_shared/scripts/fp.mjs" workspace probe --root <project-root>
node "<plugin-root>/skills/_shared/scripts/fp.mjs" prototype gitignore-guard --root <project-root> [--apply]
node "<plugin-root>/skills/_shared/scripts/fp.mjs" prototype validate --root <project-root> --path fp-docs/prototype-bases/<app-id>/manifest.json --check-freshness
node "<plugin-root>/skills/_shared/scripts/fp.mjs" prototype hash-manifest --root <project-root> --path fp-docs/prototype-bases/<app-id>/manifest.json [--apply]
```

所有 `--apply` 写操作必须在对应用户批准后执行；无 `node` 时按 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/prototype-contract.md` 手工核验。

## Input and target selection

参数可为空、已知 `app-id` 或 `appRoot`（仅作定位意图，不是执行/写入授权）。

1. 用 `workspace probe` 定位项目根与有界前端事实（复用 caller 事实，不重复全仓扫描）；有主 manifest 时只读目标 app 相关 `frontend`/`prototype-style` 设置。
2. `no-frontend` 报告不适用并结束；SSR/服务端模板属有 UI；`unknown` 先澄清入口。单 app 自动选定并说明，多 app 仅询问目标 app；`appRoot` 须在项目内且无越界。
3. 已有基座按主索引、参数或 `prototype-bases/` 一层目录名定位（不读全部基座源码）；新基座提议 kebab-case `app-id` 并校验身份无冲突。

## Existing base and write decision

先运行 `prototype validate --check-freshness`、`prototype hash-manifest`（只读）与 `prototype gitignore-guard`（只读）：

- **fresh-reuse**：sources/ownedFiles 指纹未变、无人工冲突且无重建请求时默认复用，仅对缺失的 Git 保护、验证或索引登记提最小批准范围；区分“结构/指纹检查”与“重建/视觉验证”。
- **来源变化 / 人工修改**：展示 `hash-manifest` 报告的 sourceDiffs（来源变化）与 ownedDiffs（人工改动），逐文件确认保留/合并/替换，不得靠更新 hash 掩盖人工改动。目录存在但缺有效 manifest 或身份冲突时先澄清，不覆盖。

按共享契约 **approved-prototype-provisioning** 展示一次审批摘要（目标 app、参考页面、模式与理由、复用方式、写入路径、Mock 场景、预览命令/cwd、`static-modular` 明确写“不安装依赖、不运行构建器”、`project-native` 列构建命令、依赖/配置/截图影响与 Git 保护 diff），让用户选创建/刷新、仅报告或跳过。主 manifest 存在时参考 `${CLAUDE_PLUGIN_ROOT}/skills/fp-init/templates.md` 的 `Prototype Base Registration` 提议仅 `Prototype Bases` 的精确 diff（可只建基座不登记索引）。

## Build, verify and register

获批后先执行 `prototype gitignore-guard --apply`（并核对无已跟踪原型），再按 `prototype-contract.md` 执行对应模式（`fresh-reuse` 无缺项则直接报告复用）：

- **`static-modular`（默认）**：从真实视觉源提炼 `css/tokens.css`、`css/layout.css`、`css/components.css`，编写 `js/network-guard.js`（置于 `scriptOrder[0]`，暴露 `window.__FP_PROTOTYPE__`）、`js/components.js`、入口 HTML 与 `componentMap`；仅 classic script（禁 `type="module"`、ESM、CDN）。运行 `prototype hash-manifest --apply` 与 `prototype validate --check-freshness`（等价 `CheckFreshness`）+ `file://` 直接打开、网络与视觉对照，写入 evidence。
- **`project-native`（显式选择）**：建独立入口、隔离壳、Mock 先于 UI 加载，运行获批构建、localhost 预览、网络与视觉对照，写入真实 `fp-prototype/v1` hashes 与 evidence。

共同规则：不连真实后端/凭据/客户数据；结构通过不等于运行/视觉通过；基座有效后才按批准 diff 更新主 manifest `Prototype Bases`（不写长期 ready/stale）。条件不足时报告 `blocked`/未验证，不静默安装或降级。写入源码/配置后按 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/codegraph.md` 标记 `dirty-after-write` 并在返回前对已有图做一次 `post-write-sync`。

## Output and caller return

汇报 `app-id`/`appRoot`、`mode`、状态（created/refreshed/reused/skipped/no-frontend/blocked）、manifest/入口/预览路径、实际验证与限制（`static-modular` 明确“无构建步骤”）、主索引更新状态。独立调用给出 `/fp-prd <需求>`；由 `fp-init` 调用时交回同一结果，不重跑或重复登记。
