# 业务实体生命周期与依赖约束（Entity Lifecycle）

> 本文档定义核心业务实体的状态机、合法流转、删除/归档规则与级联依赖保护，防止出现“只建不删”或“级联误删历史审计数据”的问题。

## 1. Workflow（工作流定义）

| 状态 | 含义 | 允许操作 |
|---|---|---|
| `draft` | 草稿状态，尚未发布或仅含草稿 | 编辑 DSL、校验、发布（转为 `published`）、**安全删除** |
| `published` | 已发布至少一个不可变 `WorkflowVersion` | 编辑草稿、发布新版本、**归档（`archived`）**；禁止直接硬删除 |
| `archived` | 已归档下线，不可再发起新运行或被新应用绑定 | **恢复（`draft` 或 `published`，视是否存在 `publishedVersionId`）**；若无任何 `applications` 或 `workflow_runs` 引用，允许安全删除 |

### 安全删除与依赖检查规则（`DELETE /api/workflows/:id`）
1. **存在关联 `applications`**：禁止删除，返回 `409 Conflict`（提示“该流程已被应用引用，请先解绑或删除关联应用”）。
2. **存在关联 `workflow_runs`**：禁止硬删除，返回 `409 Conflict`（提示“该流程存在历史执行记录，请使用「归档」下线以保留审计记录”）。
3. **仅当无 `applications` 且无 `workflow_runs` 引用时**：允许硬删除工作流及其草稿/版本记录。
4. **归档 / 恢复**：
   - `POST /api/workflows/:id/archive`：将 `status` 设为 `archived`。
   - `POST /api/workflows/:id/restore`：若存在 `publishedVersionId` 恢复为 `published`，否则恢复为 `draft`。

## 2. Application（已发布业务应用）

| 状态 | 含义 | 允许操作 |
|---|---|---|
| `draft` | 内部配置中，用户端 `/apps` 不可见 | 编辑绑定流程、发布（`published`）、删除（无 `conversations` 或允许级联清理确认） |
| `published` | 已上线，展示在用户端 `/apps` | 编辑、下线归档（`archived`）、用户端发起对话 |
| `archived` | 已下线，用户端 `/apps` 不可见，历史会话只读查看 | 恢复发布（`published`） |

## 3. Conversation & Message（多轮会话与消息）

- `Conversation` 归属于单个 `Application` 与创建人；允许在对话列表查看历史，所有 `Message` 不可篡改。
- 用户发送消息时先持久化 `user` 消息，再触发 `WorkflowRun` 并持久化关联 `runId` 的 `assistant` 消息。

## 4. WorkflowRun / HumanTask / User

- `WorkflowRun`：`pending -> running -> waiting_human -> running -> completed | failed | cancelled`，终态不可逆；运行期间绑定启动时的 `workflowVersionId`。
- `HumanTask`：`pending -> resolved | expired`，`resolved` 具备幂等/并发冲突保护（`409 Conflict`）。
- `User`：`active | disabled`；`disabled` 账号在 `ActorGuard` 层拒绝访问（`403 Forbidden`），至少保留 1 个 `active` 的 `admin` 账号以防系统锁死。
