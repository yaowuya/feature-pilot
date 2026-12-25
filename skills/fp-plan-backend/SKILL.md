---
name: fp-plan-backend
description: Use when generating backend FeaturePilot task plans from the resolved logical proposal and canonical backend design representation, especially for server-side model, service, API, serializer, IAM, provider, URL, and test changes.
---
## FeaturePilot workspace and information layer

插件资源锚定、`${CLAUDE_PLUGIN_ROOT}` 路径映射、共享 `fp.mjs` 脚本与缺失即停止规则见 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md`；不要在消费者项目中搜索 `skills/**`。

Read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/workspace-rules.md` and `${CLAUDE_PLUGIN_ROOT}/skills/_shared/artifact-layout.md` once before acting.
---

# FeaturePilot Backend Plan

自包含后端任务规划 skill：锁定文件结构、建立后端接口账本、拆成小粒度 TDD 任务（精确文件、失败测试、预期失败、最小实现、通过验证与提交）。写前写后优先运行：
`node "<plugin-root>/skills/_shared/scripts/fp.mjs" artifact resolve|validate --change fp-docs/changes/<slug> --mode Producer`

## Canonical input resolution & Historical layout blocker

- Resolve the proposal representation before reading either form: detect `proposal.md` and `proposal/00-index.md`, reject dual or malformed state as a structural conflict, then read the small file or every split fragment in complete manifest order.
- Resolve the backend design representation before reading either form: detect `design/backend.md` and `design/backend/00-index.md`, reject dual or malformed state as a structural conflict, then read the small file or every split fragment in complete manifest order (canonical-first; verify parent-supplied paths against disk).
- 检测到 `fp-docs/changes/<slug>/design-backend.md` 时立即作为 structural conflict 阻塞，不读取正文，须批准迁移并删除旧路径后才可规划。

## 输入与范围核对

读取 `fp-docs/manifest.md`（若存在）、已解析 proposal 与后端设计、`fp-docs/settings/backend.md`（若存在）及直接相关 intel（仅导航，回到代码核实）；不读前端设计。设计缺口标明阻塞不自补设计；独立子系统提示拆分。

## 输出

拒绝任何 historical/dual 冲突后选择互斥（mutually exclusive）唯一形态：

```text
Small form: fp-docs/changes/<slug>/tasks/plan-backend.md
Split form: fp-docs/changes/<slug>/tasks/backend/00-index.md plus indexed fragments
```

Split form must not create or retain `plan-backend.md`. For form selection, default to the small form while expected to fit within 500 lines and 30,000 characters; select split form only when expected to exceed either limit, user explicitly approves split form, or an applicable target-project setting explicitly requires it. Task groups and ownership domains define fragments only after split form has been selected. Any produced file that exceeds 500 lines or 30,000 characters is invalid.

Split form 语义分片（拆分时读 `${CLAUDE_PLUGIN_ROOT}/skills/fp-plan/task-layout-template.md` 用 `Order / File / Kind / Owns` manifest）：
- `00-index.md`（仅导航与 ownership metadata）、`01-context.md`（The `context` fragment uniquely owns header, goal, architecture, tech stack, Global Constraints, and file structure）、`05-interfaces.md`（The `interface` fragment uniquely owns the Backend Interface Ledger.）、`10-<topic>-tasks.md`（`tasks`）、`90-coverage.md`（The `coverage` fragment uniquely owns the Coverage Matrix.）。
- Each executable task checkbox exists exactly once: in `plan-backend.md` or one `tasks`-kind fragment. Use stable IDs `backend-001`, `backend-002`, ... numbering continues across fragments and never resets per file. Return `(task ID, owner file, dependencies)` to `fp-plan`；本 skill 不写 `tasks/00-overview.md`。

## Planning rules & Task Format

1. **File Structure & Plan Header**：写入前才加载 `${CLAUDE_PLUGIN_ROOT}/skills/fp-plan-backend/plan-template.md`。先列业务文件结构规划与精确 `Global Constraints`（版本/依赖/返回结构/权限/迁移/安全/禁项）。
2. **Backend Interface Ledger**：逐项列出函数/类/service/serializer/API/URL/IAM/provider/异步任务契约；后续任务只消费账本或现有代码接口，不临时发明。
3. **Task Granularity & Order**：每任务 2–5 分钟可独立测试与 review，按实际涉及分层排序（Data/schema → service → contracts → API/routes → permissions/integrations → tests；无变更的层不建空任务）。
4. **Task Format & No Placeholders**：严格使用模板 `- [ ] **Task backend-NNN: ...**`（子步骤不用 checkbox），含 Files、Reasoning、Depends on、Interfaces、失败测试、预期失败、最小实现、通过验证与 Commit。禁止 `TBD`/`TODO`/`按需处理`/`类似上面`/`run tests` 等占位词。

## Self-review

返回 `fp-plan` 前运行 `fp.mjs artifact validate --mode Producer` 并核对：全部需求/设计点映射到位、接口账本一致、命令可执行、无占位词、单/拆分互斥与 500 行 / 30,000 字符硬上限满足。
