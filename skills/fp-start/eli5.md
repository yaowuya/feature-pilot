# fp-start 阶段图解

This is an explicit-only JIT path. 仅当用户显式要求解释当前 routing、stage artifact、checkpoint，或明确接受一次图解建议时，读取 `${CLAUDE_PLUGIN_ROOT}/skills/_shared/eli5-handoff.md`，加载 `fp:fp-eli5`，并传入。Before invoking, replace every <...> metavariable with the current session's exact value; never send an unresolved metavariable.

```markdown
<!-- fp-eli5-handoff
caller: fp-start
topic: <exact current routing/stage artifact/checkpoint>
active-slug: <caller-resolved slug or N/A>
pending-gate: <exact quick/full, proposal, design, plan, or SDD-mode gate>
allowed-sources:
  - <current argument, current canonical artifacts, and already-verified ledger/checkpoint evidence and summary>
return-to: <fp-start + same stage gate>
-->
```

图解不得替代 quick/full 选择、proposal/design/plan post-write confirmation、resume evidence 或 SDD continuation mode，不得加载下一阶段。返回后保持 stage 和 gate 不变，重新呈现完全相同的 `pending-gate` 并等待用户显式答复。
