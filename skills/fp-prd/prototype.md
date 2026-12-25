# PRD 原型交付

先读 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/prototype-contract.md`，按实际选择执行。优先用 `node "<plugin-root>/skills/_shared/scripts/fp.mjs" prototype validate --root <project-root> --path <prototype-path> [--check-freshness]`、`prototype hash-manifest` 与 `prototype gitignore-guard [--apply]`（`--apply` 仅在获批后使用；无 `node` 时回退 `validate-prototype.ps1` 或手工规则）检测 `prototype.html`、`prototype/manifest.json` 和缺少清单的目录。双形态或残缺时停止。已有原型保留模式，询问修订、替换或转换、取消。已有基座授权不能代替本次批准。

已有前端的原型渲染默认使用 **static-modular**：复用已确认基座的静态资源，以同技术栈模块化源码和本地 Mock 生成可直接打开的预览，不运行构建。只有用户确认需要真实组件运行时、构建链或框架行为时才选择 **project-native**；**standalone-html** 仅用于用户明确选择的单文件轻量/遗留场景。PRD-first/Prototype-first 不决定渲染技术。创建隔离原型源码不是生产实现授权。

## 共同准备

根据 `fp-prd-grill-me` 已确认的行为和渲染模式，解析路径、基座及新鲜度。把变更范围、源码与 Mock、预览方式、适用的构建命令和 cwd、依赖与配置、覆盖或删除影响、Git 保护操作纳入写前摘要，获批前不写入、不安装、不启动构建或预览。普通 PRD-first 在写入已批准的 PRD 后执行获批的原型工作。原型优先按下列顺序。

## Prototype-first Interview

When `fp-prd` selects Prototype-first mode, this skill narrows the interview to prototype-blocking decisions first. It still requires the user's explicit prototype choice; a UI-heavy idea alone never triggers this interview. Apply Business-first analysis and the Business-object and relation phases first to the business chain, objects, relations, rules and states that the prototype will demonstrate; retain other business unknowns for confirmation before PRD writing. The goal is to create a reviewable the resolved prototype before writing either PRD Markdown form. 原型确认只覆盖已演示的行为，不自动确认未展示的业务规则、异常闭环、版本语义或后台不改结论。

Prototype-first still uses the same Bucket A/B/C discipline:

- Bucket A/B: batch review inferred/default prototype decisions for user correction.
- Bucket C: ask one at a time, and never self-answer.

Confirm these prototype-blocking decisions before the resolved prototype is written:

- Target page, dialog, wizard, dashboard, or interaction scenario.
- Primary user and job-to-be-done for the prototype.
- Page entry point and previous/next navigation context.
- Key layout regions and hierarchy.
- Key fields, filters, table columns, actions, and button states.
- Loading, empty, success, error, disabled, and permission-denied states that must be visible or switchable.
- Concrete interactions to simulate, such as dialog open/close, form validation, search/filter, table selection, wizard step navigation, submit success/error, and permission-disabled controls.
- Visual source: existing page, Figma, screenshot, `fp-docs/settings/prototype-style.md`, `fp-frontend-spec`, or neutral default.

Do **not** ask backend implementation questions during the prototype-first interview unless they affect visible behavior or required user states. Backend/API/data/security details can be asked later before PRD writing.

After the prototype is generated, the user must review it. If the user asks for visual or interaction changes, update the prototype and ask for review again. Only after the user explicitly confirms the prototype may `fp-prd` derive PRD requirements from it.

## Prototype-first mode

1. 沿用已解析的修订目标，新建时先确定 kebab-case slug。按主流程处理 PRD 和原型冲突。
2. Use `fp-prd-grill-me` Prototype-first interview to confirm prototype-blocking decisions: target user/page/workflow, relevant business and UI states, fields/actions/validation, concrete interactions, visual sources, and rendering mode. For project-native, include selected app, baseReference, incremental source/Mock scope and verified build/preview commands with cwd.
3. Show a prototype confirmation summary with the selected mode, canonical path and native source/preview paths, demonstrated behavior, remaining business unknowns, and all write/build/dependency/overwrite effects. Wait for explicit user approval; existing base setup approval is not this approval.
4. Create only the approved change-owned paths and generate the prototype using Prototype Rules. Do not create project-level bases, settings or intel.
5. Report the source and preview paths, verified local preview command/URL, actual verification and limitations. Ask the user to review; do **not** write either PRD Markdown form yet.
6. For requested changes, update prototype source/Mock, rebuild only when required by the selected mode and revalidate; do not patch compiled preview output. Repeat review until explicit confirmation.
7. After prototype confirmation, derive only demonstrated PRD decisions from the confirmed prototype plus interview answers. Apply the Business closure gate and use `fp-prd-grill-me` for remaining Bucket C questions one at a time; do not re-ask confirmed decisions, and never treat an undemonstrated rule as confirmed by the prototype.

回到主入口的 PRD 写入确认，单独批准最终摘要。PRD 仅记录已演示或另外明确确认的结论，不重复生成已确认原型。

## Prototype Rules

Generate a prototype only when the Prototype selection gate was satisfied for a page, dialog, complex form/table, wizard, dashboard, or unclear interaction. Read `${CLAUDE_PLUGIN_ROOT}/skills/_shared/prototype-contract.md` before choosing paths, generating or reviewing either mode.

Apply **prototype-gitignore-guard** before either mode is written/reused: include the managed-block diff for `fp-docs/.gitignore` and any tracked-prototype disposition in the approval summary, establish the ignore rules first, and verify actual Git ignore/index state. This narrow control-file permission does not authorize other information-layer edits. Prototype source, Mock, preview and evidence are local-only and must not be committed.

- For **static-modular** (default for an existing frontend), copy the base's static assets into the change, then add only this change's own page script, Mock scenarios and entry HTML. Keep `scriptOrder[0]` as the network guard, keep `componentMap` traceable to real components, and keep the entry openable through `file://` — no `type="module"`, no ESM, no CDN. There is no build step, so report `structure`/`directFile` verification instead of a build result.
- For **project-native**, follow Change-local incremental generation and Mock, preview and fidelity gate. Verify the selected base with `CheckFreshness` or equivalent; record `baseReference`, source/Mock entries, commands/cwd and actual evidence. Missing or stale bases route to `/fp-prototype-init`; PRD cannot build or overwrite the shared base. Do not silently fall back to HTML.
- For **standalone-html**, preserve the old single-file HTML/CSS/JS, no-CDN and local-Mock behavior. It is a deliberate single-file lightweight mode, not the default substitute for an existing framework.
- Mode is a user choice, never a failure fallback: a missing builder or a failed build does not authorize switching to `static-modular`, and choosing `static-modular` does not authorize skipping `componentMap` or visual-source checks.
- Apply current project frontend rules and real components/styles through `fp-frontend-spec`; Figma/screenshots and prototype-style provide confirmed constraints, not permission to ignore the current framework. Do not copy a project-family example's standalone output choice into a native project.
- Every confirmed control/field/action must be operable, validation visible, and required loading/empty/success/error/permission states demonstrable. If intentionally static, record why in prototype source; the PRD records only which product conclusions the prototype confirmed and what it did not cover. Unknown business rules return to the interview.
- All business data/state is local Mock; no real backend calls. Native build/preview/network/fidelity verification is separate from real E2E. If a required check cannot run, report the gap rather than completion.

### Prototype Style Consumption and Extraction

Read `fp-docs/settings/prototype-style.md` when present. In native mode, real components/tokens/styles are the rendering source; style settings add approved constraints rather than a second handwritten UI. Missing style settings do not justify neutral replacements for known existing components.

For an explicitly chosen greenfield/standalone prototype with no visual source, use confirmed neutral defaults. After its first accepted prototype, recommend `/fp-init` or a separately approved settings update to extract reusable style. `fp-prd` must not write `settings/prototype-style.md` or `fp-docs/manifest.md`, and it must not offer to re-extract an already registered native base on every requirement.
