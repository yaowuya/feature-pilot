# 迁移报错定位清单

本清单用于“迁移报错定位”场景：用户提供错误日志后，从日志反推失败 migration 和失败 operation。没有日志时也可用于静态扫描，但结论必须标注为推断。

定位阶段只提出最小补丁方案，不创建或修改补丁；用户明确确认当前完整方案后才实施。

## 日志提取

优先从日志中提取：

```text
执行命令
DATABASE_TYPE
Applying <app_label>.<migration_name>
失败 SQL 或 operation
数据库错误码和错误消息
Python traceback 最后一段
```

常见判断：

- 日志出现 `Applying system_mgmt.0012_auto_...`，先打开 `system_mgmt/migrations/0012_auto_....py`。
- 日志出现 `ForeignKey`、`constraint`、`index`，优先看 `AddField`、`AlterField`、`AddIndex`。
- 日志出现字段长度、`varchar`、`CLOB`、`TEXT`，优先检查 `CharField` 到长文本字段的迁移，先确认目标库中该列是否已存在。
- 日志出现语法错误、关键字、反引号，优先看 `RunSQL`、`db_column`、`db_table`。

## 建议搜索

```bash
rg -n 'CreateModel|AddField|AlterField|RemoveField|RenameField|AddIndex|AlterUniqueTogether|RunSQL|RunPython|ForeignKey\(|CharField\(|TextField\(|AutoField\(|BigAutoField\(' . -g '**/migrations/*.py' -g '**/migrate_patch/patches/**/*.py'
rg -n '`|\bdesc\b|\bkey\b|varchar|longtext|mediumtext|datetime\(|json|JSONField|db_column|db_table' . -g '**/migrations/*.py' -g '**/migrate_patch/patches/**/*.py'
rg -n 'DATABASE_TYPE|DATABASES|ENGINE|cw_cornerstone|dmPython|django-dmPython|app_desc' .
```

日志给出失败 app 时，先按实际 migration 和补丁目录限定范围。例如 app label 是 `orders`，原迁移位于 `apps/orders/migrations`：

```bash
rg -n 'ForeignKey\(|CharField\(|RunSQL|RunPython' . -g 'apps/orders/migrations/*.py' -g '**/migrate_patch/patches/*/orders/*.py'
```

## 达梦重点

- 新增超长字段：当 operation 为首次 `CreateModel` 或 `AddField`、数据库中尚不存在该列，并且字段原计划使用 `CharField(max_length >= 2000)` 时，直接新增为 `TextField`。
- 存量字段转长文本：已确认对存量 `CharField` 直接 `AlterField` 改为 `TextField` 时，标记 `[需要适配]`，即使替代方案仍需验证。采用 `cw_cornerstone` 迁移约定时，达梦替换 migration 必须使用 `cw_cornerstone.django.migrations.operations.fields.CloneField`。其他项目使用项目已验证的等价迁移，例如在后续 migration 中复制数据、核对后换列。尚未证实不兼容、但迁移方式缺少验证证据时，标记 `[待验证]` 并说明如何验证。
- 存量转换需保留字段名、`null`、`blank`、`default`、`verbose_name` 等业务属性，并核对数据复制结果、索引、唯一约束、回滚和重复执行风险。使用 `CloneField` 时，目标 `field` 为 `models.TextField(...)`。
- MySQL 反引号：`RunSQL` 中出现反引号时，改为达梦可执行 SQL。
- 关键字：`desc`、`key` 等名称需要显式处理，避免裸字段名进入 SQL。
- 表/模式名：schema 名包含中划线等特殊字符时，确认 settings 中 schema 配置与迁移生成 SQL 一致。
- `RunPython` 批量写入：长文本字段配合 `bulk_create`/`bulk_update` 可能失败，必要时改小批量或逐条保存。

## OceanBase 重点

- `AddField(ForeignKey)`：优先拆成普通字段添加 + `AlterField(ForeignKey)`。
- 约束创建顺序：外键、唯一约束、索引失败时，调整 operation 顺序，保留业务约束。
- 第三方 app migration：保留包源码，按项目实际加载的机制规划修复。采用 AutoOps 补丁路由时使用 `migrate_patch/patches/oceanbase/<app>/`。
- 字符集：确认配置为 `utf8mb4`，避免中文或 emoji 数据在迁移后写入失败。

## 替换迁移原则

- 保留原 migration 的 `dependencies`。
- 保留业务字段名、verbose_name、null/blank/default、on_delete 等语义。
- 达梦长文本迁移按上文“达梦重点”区分新增和存量字段。方案和实施结果列出字段状态、阈值判断和对应 operation。
- 只改目标数据库不支持的字段类型、operation 顺序或 SQL 写法。
- 不为了通过迁移删除业务约束；如果确实需要移除 `db_constraint` 或索引，必须在输出中说明风险。
- 不重写无关 migration；一次报错只补一个或少数直接相关文件。

## 迁移历史与运行安全

- 先判断原 migration 是否可能已经执行，并在方案中给出证据。
- 不直接修改已执行的原始 migration；仅当项目认可的补丁机制明确要求替换时使用补丁，否则优先新增后续 migration。
- 评估 `RunPython` 的 `reverse_code`、幂等性、历史模型使用和重复执行结果。
- 评估 migration 的 `atomic` 行为、数据量、锁表范围和预计执行时间。
- 保留 `dependencies` 与业务语义。删除约束或改变迁移机制属于实质性方案漂移，必须停止并重新确认。

## 无日志时的处理

无日志时先输出需要用户补充的信息：

```text
目标数据库
执行命令
最后 80-150 行 traceback
包含 Applying app.migration 的片段
数据库错误码
```

用户暂时无法提供时，再做静态扫描，并把结果分为：

- 明确需要适配：已有项目模式或适配文档直接命中。
- 高风险待验证：可能在目标库失败，需要实连验证。
- 暂不修改：没有证据表明会失败。

## 分层验证

- **L1**：Python 语法、导入和 Django system check。
- **L2**：migration graph、`makemigrations --check` 和 `migrate --plan`。
- **L3**：对全新适配的目标库执行空库全量迁移。
- **L4**：对增量适配的目标库执行存量库增量迁移。
- **L5**：核心 CRUD、约束、中文/emoji、长文本、时间、JSON 和关键任务验证。
- **L6**：环境支持时执行失败恢复或回滚验证。

适配 `all` 时，逐库报告 L1–L6。例如达梦已上线、OceanBase 首次接入，应分别规划达梦 L4 和 OceanBase L3。按该库的适配类型说明不适用层级。适用但缺少连接、数据或环境的层级标记为未验证。

## 验证命令

从生效配置核对所选测试库的 backend 和连接。以下用 `orders` 举例，执行时换成实际 app label。使用 Django 数据库别名时，在迁移计划和实连迁移中都指定该库的 `--database` 参数。

```bash
python manage.py check
python manage.py makemigrations --check --dry-run
python manage.py migrate orders --plan
```

仅当项目通过 `DATABASE_TYPE` 路由且已核实目标测试库时，按已确认方案运行对应命令。L3 空库全量迁移省略 app label，以覆盖全部迁移。

```bash
DATABASE_TYPE=dmsql python manage.py migrate orders
DATABASE_TYPE=oceanbase python manage.py migrate orders
```

没有目标库连接时，结论必须区分“静态通过”和“目标库未实连验证”。
