# Variable Mapping 与 Task Instruction

共享 variable-engine / workflow-dsl / expression-engine 为唯一解析事实源。CodeMirror 6 提供自动补全、装饰和原子变量范围，shadcn Command/Popover 提供可视化变量树；禁止自造文本编辑器。引用存 nodeId + path，不存显示名。变量 UI 展示来源、类型、描述、作用域与可用性，缺失必填项禁止发布。

可达不等于保证可用：分支条件、循环首轮/上一轮、并行汇聚、子流程作用域须显式区分 guaranteed/optional/unavailable。运行时再次验证；缺失可选值须有明确默认或空语义。state 跨分支写入需要声明合并策略；env 只暴露授权注册配置，禁止读取任意进程环境。FEEL 采用共享解析，限定表达式和输入大小及函数能力，严格布尔分支。

指令仅是节点任务交接，不修改 Agent system prompt。插入/删除/重命名变量需同步 template 与 refs；预览展示渲染结果且隐藏秘密。输入绑定与指令引用应共享数据源，不重复要求用户配置。Artifact 单独传引用/附件，禁止把大文件内容拼进指令。Ajv 校验输出，格式修复优先于重新执行有副作用的 Agent。

验收：真实插入引用后保存、刷新、发布并检查下游实际输入；节点改名、字段删除、分支缺失、循环反馈、非法表达式、输出无效均有正反例。当前反向祖先遍历和键盘补全只是基础，不等于完整作用域或 Pill 支持。
