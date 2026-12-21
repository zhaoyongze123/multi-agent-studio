# 执行、会话与远程副作用契约

本文件规定目标不变量；[core-contracts](core-contracts.md) 记录当前类型/接口；真实平台能力以 [workbench-platform-gaps](workbench-platform-gaps.md) 为准。不得把目标不变量当作当前已测试能力。

## DBOS
工作流主体保持确定性；非确定性 I/O、随机值/时间、DB 写入放在官方持久化 step 或受支持 API 中。保留稳定的 workflow/step 标识与版本兼容性；tsc 编译，不 bundle。并行使用框架支持的步骤/子工作流机制，明确 join、错误和取消语义。开源版 recv/send 与 Enterprise suspend 能力不可混称，必须在当前锁定版本验证等待、超时和重启恢复。业务状态与 DBOS 检查点不是天然同一事务：提交失败、启动失败、进程崩溃均需对账恢复。

## 执行身份与幂等
Node Definition、业务 Node Execution（含循环轮次及分支路径）、技术 Attempt、远程 Task/Run 必须可独立识别。副作用请求的 operation key 对同一个逻辑操作跨重放/网络重试保持稳定，不因 attempt 增加而盲目重复写入；新业务返工或经确认需要新操作才用新 key。相同 key 不同 payload 拒绝；超时且结果未知先查远程状态/幂等受理结果，未确认则暂停人工。输出 Schema 错误优先修复/重新提取，不自动重复写操作。无远端幂等契约不能承诺 exactly-once。

## Session
默认租户+用户+run+node+agent 隔离，循环复用需明确作用域，并行迭代区分实例；共享 context 仅显式授权。跨 Run 按业务 key 复用仍强制租户/用户边界；不得接受客户端伪造 session。绑定、并发策略、取消与锁释放要有测试；进程内锁只保证单实例，数据库租约若无原子获取、续期和 fencing 不能宣称多实例安全。当前部署仅允许单实例演示，直到跨实例互斥、授权和恢复验证通过。

## 事件与人工恢复
durable event 的 seq 每 run 连续唯一，事件/快照和关键业务状态一致；订阅与历史补发无遗漏窗口（先订阅缓冲再查询或可靠追赶）。非持久化 delta 不消耗 durable cursor。前端仅渲染真实事件并在缺口重新同步。HumanTask 状态与恢复信号幂等，权限和超时由服务端验证。暂停期间不占用长事务/会话锁。

## 验收
必测重复请求、并发相同 Session、远端已受理本地崩溃、回放重启、人工跨重启恢复、事件补发竞争窗口、权限越界、发布并发、版本归属、非确定性输出失败。当前单条演示链路不能证明上述边界。

## #55 调度与恢复增量
Supervisor 在 DBOS workflow 主体中逐轮持久化决策，成员调用使用确定性 reserveStep；组失败采用 wait-all 后失败策略，串行未派发成员标记 skipped。每轮并发上限 4；会话 advisory lock 使用独立连接池，避免长时间远端调用耗尽业务读写连接池，每成员默认最多 20 次或配置 maxCalls，maxTurns 到达而未 finish 明确失败。并行同 Agent 使用不同 session；串行沿用 run 内复用策略。已完成 invocation 由持久化终态恢复，未确认远端结果的 running invocation 保守失败并要求对账，不自动重复外部副作用；这不是完整的远端自动对账或 exactly-once 承诺。技术 retry 配置的完整消费、跨实例全量恢复与 Workbench 平台契约仍需单独验证。

## #67 对话发送幂等与只读意图边界
- **消息发送幂等**：`clientRequestId` 标识一次逻辑发送；服务端以 `(conversationId, role, clientRequestId)` 派生确定性消息 ID，依赖主键唯一约束保证并发重复提交只落一条用户消息、一条助手消息与一次任务启动。相同 key 不同内容拒绝（409），不静默丢弃新内容；重放返回既有消息与 Run。
- **只读意图不产生业务副作用**：`explain` / `summarize` / `translate` / `rewrite` / `regenerate` / `resummarize` 为只读策略。后端工具执行器白名单仅允许查询类标准工具与 `read_attachment`，写工具（启动/取消工作流、提交人工审批）在执行器层拦截并返回 `readonly_intent_blocked`；只读意图禁止携带结构化 `input`。流程唤醒与重新汇总同样使用只读策略。
- **Provider 边界**：Sandbox 可在工具执行器与模型工具列表两处收敛只读能力；正式 Workbench 平台无法保证远端 Action 只读隔离，只读意图在 Workbench 模式下安全禁用（403），待平台提供只读执行约束后再开放，不以 Prompt 约束冒充权限控制。
- **重新生成与重新执行边界**：`regenerate` / `resummarize` 只基于既有结果生成自然语言回复，不创建新 Run；只有 `execute`（经用户明确确认，PR4 完善确认交互）才允许启动新的业务执行。

## #71 证据溯源与推荐追问
- **来源引用只来自真实执行记录**：最终回答的 citation parts 由服务端基于 Run 快照、节点输出、产物表与 Run 输出构建，不解析模型正文构造 `artifactId`/`runId`；历史来源定位始终使用 citation 自身 `runId`，不错误切换到最新 Run。Run/产物缺失或越权时展示真实错误/缺失状态，不伪造预览。
- **来源追问复用校验链路**：citation 转统一 `ContextReference` 后经既有服务端归属/版本/节点校验，无效来源返回 400；来源追问使用只读 `explain` 意图，不产生业务副作用。
- **推荐追问异步降级**：回答完成后基于最终回答与真实 Run 结果确定性生成并异步持久化，不阻塞主回答、不调用模型、不产生额外工作流；最多 3 条并做空值/长度/去重校验；生成失败静默不展示，不伪造问题；刷新从持久化消息恢复，不重复请求。
- **执行类追问必须确认**：`intent=execute` 必须携带 `confirmed=true`，否则服务端返回 400 且不落库；前端执行类推荐追问先弹出确认弹窗，取消不发送，确认后才进入现有发送链路。
Supervisor 在 DBOS workflow 主体中逐轮持久化决策，成员调用使用确定性 reserveStep；组失败采用 wait-all 后失败策略，串行未派发成员标记 skipped。每轮并发上限 4；会话 advisory lock 使用独立连接池，避免长时间远端调用耗尽业务读写连接池，每成员默认最多 20 次或配置 maxCalls，maxTurns 到达而未 finish 明确失败。并行同 Agent 使用不同 session；串行沿用 run 内复用策略。已完成 invocation 由持久化终态恢复，未确认远端结果的 running invocation 保守失败并要求对账，不自动重复外部副作用；这不是完整的远端自动对账或 exactly-once 承诺。技术 retry 配置的完整消费、跨实例全量恢复与 Workbench 平台契约仍需单独验证。
