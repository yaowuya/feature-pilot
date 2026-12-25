# FeaturePilot Manifest

Schema: fp-manifest/v2
Generated: 2026-12-09T07:55:22Z
Project root: `D:/01-code/feature-pilot`
FP docs root: `fp-docs/`
Git SHA: f28210990ff7c2408e304c0334942fb87c424afc
Working tree: dirty

## Precedence

以当前源码和命令输出核实项目现状。以用户要求和已确认的变更产物为目标依据。

## Settings Files

| File | Role | Authoritative For | When To Read | Status |
| --- | --- | --- | --- | --- |
| `settings/agent.md` | 工作流设置 | 项目通用策略 | 核对通用策略时 | missing |
| `settings/frontend.md` | 前端设置 | 页面与视觉验收 | 涉及实际 Web 前端时 | not-applicable |
| `settings/backend.md` | 技术规范登记 | 插件和校验脚本的规范来源 | 审查或提交本仓库改动时 | present |
| `settings/code-standards.md` | 项目专属规范 | 已确认且已登记的项目规则 | 当前应用登记该文件时 | missing |
| `settings/prototype-style.md` | 原型样式设置 | 原型视觉约定 | 生成前端原型时 | not-applicable |

## Code Map

| Provider | Status | Version | Index Path | Last Checked | Use As |
| --- | --- | --- | --- | --- | --- |
| CodeGraph | skipped | 1.6.4 | `.codegraph/` | 2026-12-09T07:55:22Z | navigation-hint-only |

## Intel Artifacts

| File | Purpose | When To Read | Freshness | Sources |
| --- | --- | --- | --- | --- |
| `intel/project-facts.md` | 可选项目事实缓存 | 核对验证门禁或非显然约束时 | missing | 已批准的 discovery |
| `intel/.freshness.json` | 项目事实的时效元数据 | 计算当前时效时 | missing | 随项目事实生成 |
| `intel/unknowns.md` | 项目级未知项 | 索引指向相关内容时 | missing | 人工维护 |
| `intel/decisions.md` | 项目级决策 | 索引指向相关内容时 | missing | 人工维护 |

## External Project Docs

| File | Priority | Notes |
| --- | --- | --- |
| `CLAUDE.md` | 1 | 仓库 PR 语言、验证报告和 CodeGraph 规则 |
| `AGENTS.md` | 2 | 插件技能和共享契约的路由 |

## Critical Unknowns

- 暂无已记录的项目级未知项。

## Consumption Rules

- 先读本索引，再按 `When To Read` 读取本轮相关文件。
- 项目事实缓存和代码图仅用于导航。修改前复核现有源码，报告验证结论前执行相应检查。
- 引用路径缺失时，重新确认依赖该路径的结论。已有 `.freshness.json` 时按当前源码与正文计算时效和冲突。
- 审查或提交插件与校验脚本的改动时，读取已登记的规范来源。
