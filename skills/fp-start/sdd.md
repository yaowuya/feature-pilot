# fp-start 选择 SDD 续跑方式

Ask this gate only after the user explicitly requests SDD. Explain what each option does, when it pauses, and when to use it, then wait for one explicit choice:

1. **Step-confirmation SDD** — Complete one task through implementation, review/fix, checkbox reconciliation, and ledger update; report its evidence and wait for explicit user confirmation before dispatching the next task. Choose this when the user wants to inspect each increment or control every task/commit boundary.
2. **Automatic-continuation SDD** — Run the same complete per-task SDD quality cycle, but after a task passes review or reaches attempt 3 with only non-blocking review debt, immediately continue to the next eligible task without asking. Per-task reports are progress updates, not return points. Continue through all tasks and final review; pause only for a genuine blocker, unresolved user decision, plan conflict, blocked implementation, or when a main-flow blocker remains after review attempt 3. Choose this for unattended execution without giving up SDD review rigor.

Pass the exact selected continuation mode (`step-confirmation` or `automatic-continuation`) to `fp-execute-sdd`. Do not display this second gate for direct task execution.
