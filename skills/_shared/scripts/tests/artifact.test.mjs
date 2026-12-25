import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const FP_MJS = path.resolve(import.meta.dirname, '..', 'fp.mjs');

function runFp(args) {
  try {
    const out = execFileSync(process.execPath, [FP_MJS, ...args], { encoding: 'utf8' });
    return { code: 0, json: JSON.parse(out) };
  } catch (err) {
    return { code: err.status, json: JSON.parse(err.stdout.toString('utf8')) };
  }
}

function writeFile(root, rel, content) {
  const full = path.join(root, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
}

const VALID_PROPOSAL = `# Proposal

## Why
Need better validation.

## What Changes
### 1. Add validator
Use deterministic scripts.

## Capabilities
### New Capabilities
- CLI validation
### Modified Capabilities
- None

## Out of Scope
- Auto-deploy

## Impact
- Scripts and skills.
`;

const VALID_PRD = `# Fixture PRD

## 一、用户故事
### 1.1 用户故事
- As an admin, I want policy config.
### 1.2 业务问题与预期目标
Goal.

## 二、核心业务流程
Flow.

## 三、功能需求
### 3.1 策略配置
#### 3.1.1 功能说明
Desc.
#### 3.1.2 交互逻辑
Submit.
#### 3.1.3 异常处理
| 异常场景 | 触发条件 | 系统处理方式 | 用户提示 |
| --- | --- | --- | --- |
| invalid | bad input | reject | fix input |
#### 3.1.4 原型
- None.

## 四、非功能需求
### 4.1 性能要求
- Fast.
### 4.2 安全需求
- Auth.
### 4.3 操作日志记录
| 操作 | 是否记录日志 | 记录信息 |
| --- | --- | --- |
| save | yes | actor |

## 五、测试建议
| 场景 | 前置条件 | 操作 | 预期结果 |
| --- | --- | --- | --- |
| save | auth | submit | ok |

## 六、待确认问题
- None.
`;

test('artifact resolve & validate pass for valid two-end change and compute next-task & sync-overview', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-art-'));
  try {
    writeFile(tmp, 'prd.md', VALID_PRD);
    writeFile(tmp, 'proposal.md', VALID_PROPOSAL);
    writeFile(
      tmp,
      'design/00-index.md',
      `# Design Index\n\n## Canonical End Entrypoints\n\n| End | Canonical entrypoint | Mode |\n| --- | --- | --- |\n| Backend | \`design/backend.md\` | small |\n| Frontend | \`design/frontend.md\` | small |\n`,
    );
    writeFile(tmp, 'design/backend.md', '# Backend Design\n\nDetails.\n');
    writeFile(tmp, 'design/frontend.md', '# Frontend Design\n\nDetails.\n');
    writeFile(
      tmp,
      'tasks/plan-backend.md',
      `# Backend Plan\n\n- [x] **Task backend-001: Model**\n\n**Depends on:** None\n\n- [ ] **Task backend-002: API**\n\n**Depends on:** backend-001\n`,
    );
    writeFile(
      tmp,
      'tasks/plan-frontend.md',
      `# Frontend Plan\n\n- [ ] **Task frontend-001: Page**\n\n**Depends on:** backend-002\n`,
    );
    writeFile(
      tmp,
      'tasks/00-overview.md',
      `# Tasks Overview\n\n## Canonical End Entrypoints\n\n| End | Canonical entrypoint | Mode |\n| --- | --- | --- |\n| Backend | \`tasks/plan-backend.md\` | small |\n| Frontend | \`tasks/plan-frontend.md\` | small |\n\n## Cross-end Dependency Edges\n\n| From task | To task | Shared contract / gate |\n| --- | --- | --- |\n| \`backend-002\` | \`frontend-001\` | API contract |\n\n## Progress Totals\n\n| End | Total | Complete | Remaining |\n| --- | --- | --- | --- |\n| Backend | 2 | 1 | 1 |\n| Frontend | 1 | 0 | 1 |\n`,
    );

    const val = runFp(['artifact', 'validate', '--change', tmp, '--mode', 'Consumer']);
    assert.equal(val.code, 0);
    assert.equal(val.json.ok, true);
    assert.equal(val.json.data.tasks, 3);

    const next = runFp(['artifact', 'next-task', '--change', tmp]);
    assert.equal(next.code, 0);
    assert.equal(next.json.data.next.id, 'backend-002');
    assert.equal(next.json.data.waiting.length, 1);
    assert.equal(next.json.data.waiting[0].id, 'frontend-001');

    // Mutate checkbox to create drift, verify sync-overview detects and --apply fixes
    writeFile(
      tmp,
      'tasks/plan-backend.md',
      `# Backend Plan\n\n- [x] **Task backend-001: Model**\n\n**Depends on:** None\n\n- [x] **Task backend-002: API**\n\n**Depends on:** backend-001\n`,
    );
    const drift = runFp(['artifact', 'sync-overview', '--change', tmp]);
    assert.equal(drift.code, 0);
    assert.equal(drift.json.status, 'drift');
    assert.equal(drift.json.data.applied, false);

    const synced = runFp(['artifact', 'sync-overview', '--change', tmp, '--apply']);
    assert.equal(synced.code, 0);
    assert.equal(synced.json.status, 'updated');
    assert.equal(synced.json.data.applied, true);

    const reval = runFp(['artifact', 'validate', '--change', tmp]);
    assert.equal(reval.code, 0);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('artifact validate rejects dual forms, historical design-backend.md, cycles, and overview on single-end plan', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-art-bad-'));
  try {
    // 1. Historical layout
    const d1 = path.join(tmp, 'hist');
    writeFile(d1, 'design-backend.md', '# old');
    let res = runFp(['artifact', 'validate', '--change', d1]);
    assert.equal(res.code, 2);
    assert.match(res.json.errors[0], /design-backend\.md is not a supported artifact layout/);

    // 2. Dual form
    const d2 = path.join(tmp, 'dual');
    writeFile(d2, 'proposal.md', VALID_PROPOSAL);
    writeFile(d2, 'proposal/00-index.md', '# Index');
    res = runFp(['artifact', 'validate', '--change', d2]);
    assert.equal(res.code, 2);
    assert.match(res.json.errors[0], /mutually exclusive/);

    // 3. Dependency cycle
    const d3 = path.join(tmp, 'cycle');
    writeFile(
      d3,
      'tasks/plan-backend.md',
      `# Plan\n\n- [ ] **Task backend-001: A**\n**Depends on:** backend-002\n\n- [ ] **Task backend-002: B**\n**Depends on:** backend-001\n`,
    );
    res = runFp(['artifact', 'validate', '--change', d3]);
    assert.equal(res.code, 2);
    assert.match(res.json.errors[0], /cycle/);

    // 4. Single-end overview rejected
    const d4 = path.join(tmp, 'single-ov');
    writeFile(d4, 'tasks/plan-backend.md', `# Plan\n\n- [ ] **Task backend-001: A**\n**Depends on:** None\n`);
    writeFile(d4, 'tasks/00-overview.md', '# Overview');
    res = runFp(['artifact', 'validate', '--change', d4]);
    assert.equal(res.code, 2);
    assert.match(res.json.errors[0], /single-end plan/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
