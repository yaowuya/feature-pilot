---
name: fp-init
description: Use when a project is adopting FeaturePilot or needs its fp-docs information layer, optional CodeGraph setup, or project settings initialized or refreshed.
---

## FeaturePilot workspace and information layer

插件资源锚定、`${CLAUDE_PLUGIN_ROOT}` 路径映射、共享确定性脚本（`fp.mjs`）与缺失即停止规则见 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md`；不要在消费者项目中搜索 `skills/**`。首次读取该契约后执行；`fp-init` 独占主信息层创建/维护，已有文件须明确批准；原型基座委托 `fp-prototype-init`。

# FeaturePilot Init

`fp-init` 采用 v2 `manifest-only default`：新项目默认仅创建 `fp-docs/manifest.md`（`new-project-manifest-only`），不预建 `settings/`、`intel/`、`changes/`、`archive/`、`history/` 或骨架文件。`settings/*`、`intel/project-facts.md` + metadata-only `intel/.freshness.json` 及 human-owned lazy `intel/unknowns.md` / `intel/decisions.md` 均在明确批准后按需创建；已有客户文件永不未经批准覆盖。CodeGraph 为可选导航层（`codegraph-current-state-single-decision`）；Web 前端基座按独立批准委托 `fp-prototype-init` 创建 `fp-docs/prototype-bases/<app-id>/`（默认 `static-modular`，需要真实组件运行时选 `project-native`；无前端跳过）。

## 确定性探测脚本（优先执行）

进入流程前先运行统一只读脚本（无 `node` 时按 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md` 降级手工检测，不得静默安装 Node.js）：

```text
node "<plugin-root>/skills/_shared/scripts/fp.mjs" workspace probe --root <project-root>
node "<plugin-root>/skills/_shared/scripts/fp.mjs" workspace env-probe --check codegraph --root <project-root>
node "<plugin-root>/skills/_shared/scripts/fp.mjs" workspace freshness-check --root <project-root>
```

上述三条只读命令一次性返回：项目根、已有 `manifest.md`/settings/intel/legacy 文件、外部项目文档优先级清单、有界前后端框架信号、CodeGraph CLI/npm/索引状态及 `project-facts.md` 实时 `fresh | stale | user-edit-conflict | unknown` 计算结果。

## Workspace structure

```text
fp-docs/
  manifest.md                # Single global entry point (never create settings/manifest.md or intel/manifest.md)
  settings/                  # Optional; created only after per-file approval (agent, frontend, backend, code-standards, prototype-style)
  intel/                     # Optional; project-facts.md + metadata-only .freshness.json; human-owned lazy unknowns.md / decisions.md
```

---

## Process

### JIT `fp-eli5` handoff

This is an explicit-only JIT path. 仅当用户显式要求通俗解释当前 init 决策，或明确接受一次图解建议时，读取 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/eli5-handoff.md`，通过当前运行时原生技能机制加载 `fp:fp-eli5`，并传入恰好一个块。Before invoking, replace every <...> metavariable with the current session's exact value; never send an unresolved metavariable.

```markdown
<!-- fp-eli5-handoff
caller: fp-init
topic: <exact current init choice>
active-slug: N/A
pending-gate: <exact install/MCP/build/refresh/manifest/settings/discovery/write-scope prompt>
allowed-sources:
  - <current prompt, live detection/results already read, original options, and exact proposed diff/write list>
return-to: <fp-init + exact same pending-gate>
-->
```

解释不得合并或代替任何授权门禁；返回后不更新状态或文件，重新呈现同一 `pending-gate` 并等待明确答复。

### 1. Locate or create workspace

项目根为目标仓库根（`<project-root>/fp-docs/`），不得向上复用父目录 `fp-docs/`。无 manifest 时仅准备创建 `fp-docs/manifest.md`，`settings-created-only-after-explicit-approval` 适用于每个 `settings/*` 文件；不预建 `changes/`、`archive/`、`history/` 或示例文件。

### 2. Offer optional CodeGraph setup

读取 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/codegraph.md` 并复用 `workspace env-probe --check codegraph` 的检测结果（CLI 不可用时脚本已通过 `npm prefix -g` 核查平台 launcher）。仅本节可按单次确认执行安装、MCP 配置或首次建图；任何失败均回退继续普通 init。

#### 2-a. CLI unavailable — one decision (install + MCP + first build)

一次决定覆盖全部副作用（`auto-install includes first graph build`）：

```markdown
未检测到可用的 CodeGraph CLI。是否为 FeaturePilot 配置可选代码地图？一次批准涵盖：npm 全局安装、Agent MCP 配置（会修改用户级配置）与当前项目首次建图；任一步失败即回退并继续普通 init。

1. 自动安装并配置（推荐）（`auto-install`）— 唯一允许安装命令 `npm install -g @colbymchenry/codegraph@latest` → 验证 `codegraph --version` → `codegraph install --target=auto --location=global --yes` → `codegraph init <project-root>`。
2. 仅自动安装并建图（不配置 MCP）（`auto-install-no-mcp`）— 安装 → 验证 → `codegraph init <project-root>`，不改用户级配置。
3. 展示安装步骤（`show-install-steps`）— 只展示前置条件与命令，本轮不执行。
4. 跳过（`skip-codegraph`）— 不安装、不配置、不建图。
```

执行前确认 `npm --version` 可用；npm 不可用时不得自动安装 Node.js，亦禁用 `irm`/`curl`/`install.ps1`/`install.sh`/`npx`。安装后再次验证版本（含 `npm prefix -g` launcher）；MCP 完成后提示重启 Agent，当前工作流继续使用 CLI。

#### 2-b. CLI available — one decision (MCP + build merged)

仅检查 `<project-root>/.codegraph/`（不向上查找）。尚无项目图或需配 MCP 时询问一次确认（`cli-available-single-confirmation`）：`1. 配置 MCP 并建图（推荐）`（`codegraph install --target=auto --location=global --yes` + `codegraph init <project-root>`）、`2. 仅建图`、`3. 跳过`。建图完成或已有 `.codegraph/` 后，本轮最多执行一次 `codegraph status <project-root> --json`；待同步时最多执行一次 `codegraph sync <project-root> --quiet`，不再重跑 `status`。不得运行 `codegraph uninit`、修改 `.gitignore` 或复制图到 `intel/`。

### 3. Create the manifest-only information layer

新项目执行 `new-project-manifest-only`：读取 `${CLAUDE_PLUGIN_ROOT}/skills/fp-init/templates.md` 的 `FeaturePilot Manifest` 仅创建 `fp-docs/manifest.md`。已有文件未经批准永不覆盖。

### 4. Refresh an existing information layer

已有 `fp-docs/manifest.md` 时进入 `refresh-existing-information-layer`。先完成 Section 2 的 CodeGraph `status/sync`，再消费 `workspace freshness-check` 的实时结果（`.freshness.json` 仅存 `schema`、`artifact/section id`、`source relative path` + `fingerprint`、`body hash`、`generated time`、`generator version`，实时计算 `fresh` / `stale` / `user-edit-conflict` / `unknown`，绝不持久化 verdict）。

展示 `stale-generated-intel` 文件级表格、变化来源与写入范围后询问：

1. **选择性刷新（推荐）（`refresh-stale-intel`）**— 仅重建确认 `stale` 且无编辑冲突的 `project-facts.md` section，随后运行 `fp.mjs workspace freshness-update --root <project-root> --sections <ids> --apply` 更新 metadata（不重新全仓扫描）。
2. **仅报告**— 展示清单不写入。
3. **跳过**— 不更新 intel，继续普通 init。

`preserve-manual-settings`：永不自动刷新 `fp-docs/settings/*`、`intel/unknowns.md`、`intel/decisions.md`、PRD/proposal/design/tasks、archive/history；`user-edit-conflict` 须逐文件展示 diff 并单独确认；manifest 更新也须列入批准清单。

### 5. Check existing project-level agent/docs

复用 `workspace probe` 按优先级 `CLAUDE.md`（根或 `.claude/`）→ `AGENTS.md`（根或 `.agents/`）→ `GEMINI.md` → `CURSOR.md`/`.cursorrules` 检出的外部文档并静默读取：

- `first-time-manifest-external-doc-fill`：首次创建 manifest 时直接填入 External Project Docs 表（仅相对路径、优先级和备注，不复制正文）。
- `existing-manifest-external-doc-write-gate`：已有 manifest 须先展示精确 diff 与写入清单并获批准才可更新。
- `report-only-or-skip-means-no-write`：Section 4 选“仅报告/跳过”时不改 manifest，只报告“检测到项目已有 `xxx.md`；当前 manifest 未修改”。获批写入后报告已记录引用且不在 `settings/agent.md` 重复。

### 5a. Detect frontend capability

读取 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/prototype-contract.md` 的 Capability and rendering mode，结合 `workspace probe` 的有界信号核对实际浏览器/模板入口与构建配置；多应用分别识别，SSR/模板及 `unknown` 不误判为无前端。已有前端默认推荐 `static-modular`（无构建、可 `file://` 打开），需要真实组件运行时选 `project-native`。确认 `no-frontend` 时省略 `frontend.md` 与 `prototype-style.md`，不建基座、不装前端依赖，保留已有人工文件。

### 5b. Select built-in stack standards

结合 `workspace probe` 有界核对后端直接依赖与入口；任一端出现可信 Django / Vue 候选时读取 `${CLAUDE_PLUGIN_ROOT}/skills/fp-init/stack-standards.md` 并按证据门槛分端确认。选用不等于登记，`settings-created-only-after-explicit-approval` 不变；已有 settings/规范只读保留，更新须精确 diff 批准。

### 6. Detect labelled project-family examples

执行小型只读信号检查；无信号直接跳过。命中可信信号时读取 `${CLAUDE_PLUGIN_ROOT}/skills/fp-init/project-family-examples.md` 并遵循其置信度、授权、选择性复制和覆盖规则。

### 7. Ask about optional settings

`after-resolving-manifest-disposition`：完成 manifest 处理与项目族示例后，用**一次多选询问**列出适用的可选 settings（`no-frontend` 省略前端/原型项；逐文件独立选择并按 `templates.md` 对应模板生成）：

1. `settings/agent.md` — 轻量通用 FeaturePilot policy adapter（前端细节进 `frontend.md`，后端细节进 `backend.md`）→ 生成 / 跳过
2. `settings/frontend.md` — 前端框架、组件库、token、路由/状态/API、Figma 映射、本地预览与视觉验收 → 生成 / 跳过
3. `settings/backend.md` — 后端框架、API/服务/数据模式、鉴权隔离、运维与验证 → 生成 / 跳过
4. `settings/prototype-style.md` — 原型布局、颜色/字体/间距 token、组件与交互规则 → 生成 / 跳过
5. `settings/code-standards.md` — 仅保存已证实且标注 `appRoot` 的项目专属规则；需同时批准对应端 settings 的 `Project rule sources` 登记 → 生成并登记 / 跳过

Section 5b 已确认 Django/Vue 时，说明将直接引用内置规范（正文只在插件维护，不复制到 settings 或 `.claude/rules`），未命中用 `none`，证据不足用 `Unknown`。后续项目规则维护归 `fp-commit`。

### 7a. Optional project-native prototype base

仅对 Section 5a 已确认的 Web 前端进入；`no-frontend` 跳过。**prototype-provisioning is not discovery**。通过原生 Skill 机制加载 **`fp:fp-prototype-init`**（无 Skill tool 时从插件根读取其 `SKILL.md` 全文），传入 `caller=fp-init`、选定 app、已验证前端事实、主 manifest disposition、既有设置与精确批准范围。它独占 **approved-prototype-provisioning**、基座创建/刷新及已有 manifest 的 `Prototype Bases` 小节登记；等待 return 后只汇报其实际结果，不重复创建或登记。

### 8. Ask about lightweight discovery

询问是否构建精简项目事实缓存：
1. 生成项目事实缓存（`approved-discovery-project-facts-only`）— 只读扫描并写入 `intel/project-facts.md` 与 metadata-only `intel/.freshness.json`（仅记录验证/质量门禁与非显而易见的契约/架构/安全边界，`no CodeGraph topology snapshots`），并用 `fp.mjs workspace freshness-update --apply` 写入精确指纹。
2. 保持默认 — 维持 `manifest-only default`，不创建 `intel/`。

项目级跨 change 未知项/决定须展示拟写内容与路径并获单独 write scope 后才创建 `unknowns-and-decisions-human-owned-lazy`（`intel/unknowns.md` / `intel/decisions.md`）。

### 9. Lightweight discovery boundaries

- **Allowed**：读项目文档/manifests、包/构建/lint/CI 配置、明显源码/测试根结构与少量代表性相邻文件；记录来源、置信度、SHA/hash 与 `Unknown`（不猜测）。
- **Forbidden**：在 discovery 内装包、未经批准跑测试/构建/lint、全仓穷举索引（独立批准的 CodeGraph 除外）、读 secrets/`.env` 或复制凭据/客户数据、硬编码客户框架/组件库/token。

### 10. Report next steps

汇报：工作区路径、`manifest.md` 状态、CodeGraph CLI 版本/MCP/重启提示/索引/同步与回退、实时 freshness 刷新/报告/跳过结果、各 `settings/*` 状态与内置代码规范按端/`appRoot` 匹配、前端适用性与原型基座结果、`project-facts.md`/`.freshness.json` 或 `manifest-only`、`external-doc-manifest-disposition`（`first-time-recorded` | `approved-update` | `not-modified` | `N/A`）、关键 Unknowns，以及下一步 `/fp-prd <idea>` 或 `/fp-start <slug or feature description>`。

## Guardrails

- `manifest-only default` 与 `manifest-only workspace is valid`；不强制 settings；Never overwrite existing manifest/settings/intel without explicit approval；`fp-docs/manifest.md` 为唯一 manifest（含 `When To Read`）；`settings/frontend.md` 取代旧 `frontend_design.md`；不硬编码客户规则；不预建 `fp-docs/changes/<slug>/`。

## Compatibility

`legacy-information-layer-read-compatibility`：一个发布周期内，manifest 已列出的 `unknowns-and-decisions.md`、`refresh-policy.md`、`sdd-handoff.md` 与旧 generated intel 仅为 `read-only hints`；`v2 does not create or refresh` 它们，它们 `not required`，也不自动删除。旧项目缺 `manifest.md` 时仅补建 manifest，不覆盖已有 `settings/`/`intel/`。
