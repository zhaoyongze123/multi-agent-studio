# 实时执行、调试与回放

运行状态来自 ExecutionEvent/RunSnapshot；Live 与 Replay 绑定实际 workflowVersionId 的 DSL，不读取草稿。Topology、runtime telemetry、selected inspector 分离；多分支同时 running；节点执行 occurrence 与技术 attempt 分开显示，返工轮次来自实际遍历与业务状态。

SSE 重连按 durable seq 补偿，前端去重并检测缺口后重取快照；高频临时 telemetry 不占用连续 durable seq，或经持久化合并。展示真实连接状态，禁止假定远端工具事件存在。Inspector 显示输入/输出/反馈/产物/会话和错误，内部 ID 只在诊断模式显示。

Debug 的 Run Node、Run From Node、Mock Output 必须明确草稿版本、固定上游输出、下游依赖有效性和副作用边界。未经授权不得实际重跑写操作；mock 来源清楚标记。Replay 纯归约历史事件，无 Agent 调用、审批写入或实际任务恢复；播放/拖动时间轴不会改变 Run。回放结果不能证明重新执行可复现。

验收：两个同时运行的节点、条件未经过分支、循环次数、重试次数、暂停、恢复、断线后补偿、修改草稿后历史一致、回放零外部调用、无事件时停止动效。模拟远端与实际 Workbench 证据分开。
