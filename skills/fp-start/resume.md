# fp-start 恢复当前变更

按阶段检查当前 slug 的实际产物和本次会话中有据可查的明确确认。优先运行 `node "<plugin-root>/skills/_shared/scripts/fp.mjs" artifact validate --change fp-docs/changes/<slug> --mode Consumer`、`gate check-ledger --stage proposal|design` 与 `review progress-state`（无 `node` 时手工按契约检查）。仅检查当前阶段与上游，不读取历史 change 或 archive，不新建 slug。遇到第一个未通过的门禁即停，回到所属阶段处理。

## 提案与设计

先按主入口的 canonical-first 规则解析本次需求与提案。只有 PRD 或需求、尚无提案时，继续原本的阶段 1 或新请求分流。已有提案时，对照最新 PRD（如有）和本次明确要求核对范围、验收和决策依据。若有新增、冲突或语义变化，先把受影响的 `P-NNN` 和新缺口交回 `fp-propose`，沿用未变且有据的决定，按原流程取得修订写入授权和写后确认。旧确认不覆盖变化，纯措辞调整不触发重做。后续设计和计划也只沿用与当前上游内容一致的确认。

- 先解析 proposal 的 Handoff Decision Ledger 和 Pre-write Confirmation Evidence。缺少任一记录、来源/确认凭据，出现 `needs-user-confirmation`，或遗留 `placeholder`、`TBD`、`TODO`、`unknown`、generic `user answer`、bare `ID: user answer` / sample authorization，都是 missing or unresolved pre-write confirmation evidence；must not assume the gate completed，也不得仅因文件存在而跳到写后确认。proposal 证据缺失时，return to the owning phase `fp-propose`，只展示并补齐缺失的 `P-NNN` 行与写入授权。
- proposal 的终态台账只证明写入前门禁，**不能**证明 `proposal post-write artifact confirmation`。若当前会话无法证明用户已经确认该 proposal，先展示 proposal 摘要并恢复阶段 1 的写入后产物确认；在这项确认完成前，不得判定或启动 design 状态。
- 只有 proposal 写入后确认完成，才检查 design：如果当前会话已能证明所有 `D-NNN` 的逐项确认与 separate write authorization 已完成、但设计文件尚未创建（`design-prewrite-proven-in-session`），恢复同一次 `fp-brainstorm` 的第五步，使用已确认内容直接读取模板、写文件并核验；不得重新探索、问答、起草或另建 finalization workflow。
- 否则，若没有 `design/00-index.md`、任一 end entrypoint 或 partial design path，标记为 `design-not-started`，加载 `fp-brainstorm` 开始阶段 2；不得把 design 尚未开始当作缺失设计证据。
- 若发现任何 design 路径，则先解析 canonical form。dual form、historical path、partial conversion、缺少 index/fragment，或 actual-end detailed owner 缺少/存在未终态 Decision Ledger 或 Pre-write Confirmation Evidence、owner 合并后不再是 globally unique D-NNN sequence、`Covered IDs` 与 owner 台账不一致，都是 design recovery：return to the owning phase `fp-brainstorm`，只补齐指定 `D-NNN` 行与写入授权。对旧产物要明确说明是 recovery confirmation，不得伪称为历史写入前确认。
- 设计已按 canonical-first 解析且 pre-write confirmation evidence 完整时，只核验入口、分片顺序和台账终态。当前版本的写后确认缺失时才展示摘要并恢复该确认，证据齐全则继续核验计划。无需重复运行 `fp-brainstorm`，除非用户明确要求修改。
- 无法从当前会话确定某个 decision ID 是否已确认：明确说明缺少哪个门禁，只补问该 ID，不得假设完成或重新做全流程。

## 计划与执行

- 已完成设计写后确认且内容仍匹配时，转入阶段 3。按已确认设计逐端核对计划入口及分片。缺失端交回 `fp-plan` 补齐，保留有效的原计划；双端还须生成并核验 `tasks/00-overview.md`。结构冲突按主入口阻塞处理。计划不完整或无法证明用户确认当前版本时，先补齐并恢复计划确认，不派发任务。
- 计划确认后，续办执行才读取当前变更的 `.fp-execute/progress.md`，对照计划路径、任务归属和勾选状态核实。按原执行 skill 对账，进度文件自身不能授权执行或证明任务完成。
- 仅在能核实本次变更已明确选择 SDD（相同 slug、计划和 `Execution strategy: SDD`）时，交回 `fp-execute-sdd` 恢复。按其 `SDD continuation mode:` 规则沿用唯一有效的 `step-confirmation` 或 `automatic-continuation`。模式缺失、含糊或与新要求冲突时先问清，逐项确认仍须等批准。禁止从普通进度文件推断 SDD 或静默切换。其他情况遵循主入口的执行规则。
