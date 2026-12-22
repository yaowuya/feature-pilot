# Standalone

`/fp-explore [topic-or-change]` accepts empty input, a vague idea, a repository question, a problem, an option comparison, or an explicitly named active change. Follow relevant threads naturally; do not force a questionnaire or mandatory artifact. Reflect current understanding and ask at most one substantive question per turn.

For non-empty input, ground conclusions in the current repository. Search before reading, inspect the smallest useful source/interface/test/configuration set, separate facts from inference and decisions, and synthesize when the objective is answered or a boundary is reached.

### Empty standalone input

For empty input, perform only bounded orientation: applicable root instructions, `fp-docs/manifest.md` as an index, a shallow directory view, build/run/test entry configuration, primary entrypoints, local branch/status, and at most five recent commits. Exclude broad business/test trees, dependencies, generated output, caches, build output, lockfile bodies, large fixtures, binaries, secrets, customer data, historical changes, archives, and unrelated history. Return a concise project portrait and one project-grounded open question.

### Non-empty standalone input

Non-empty standalone uses `standard` as its default budget. Narrow the investigation if requested.

1. Resolve the target root and applicable engineering instructions.
2. Read `fp-docs/manifest.md` first when present, as an index only.
3. Translate the objective into exact terms, strings, routes, APIs, models, components, symbols, configuration, and tests.
4. Decide whether the CodeGraph Stage 0 fast path applies; it never installs CodeGraph or creates a project graph.
5. Search before opening files; inspect implementation, interfaces, tests, configuration, and adjacent patterns only as needed.
6. Separate verified facts, inferences, risks, unknowns, stale navigation hints, and user-owned decisions.
7. Ask one question only when its answer materially changes scope, meaning, conclusions, or a safety boundary.
8. Synthesize when answered, budget-exhausted, blocked by a decision, awaiting research consent, or reaching mutation.

## Stopping and handoff rules

Stop when the objective is answered, a decision or research approval is needed, budget is exhausted, mutation would be required, or the user changes workflow. There is no durable mode or exit command.

Handoffs recommend but never invoke another workflow:

- more understanding: narrower `/fp-explore`;
- product requirements: `/fp-prd`;
- staged delivery: `/fp-start`;
- small bounded implementation: `/fp-quick`;
- internal uncertainty: return to the same caller.

State the evidence, reason, and remaining user decision. Do not preload the destination, create artifacts, write a plan, or treat ambiguous continuation as permission.
