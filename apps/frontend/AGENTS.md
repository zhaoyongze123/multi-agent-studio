# Frontend

继承 [根规则](../../AGENTS.md)。本目录修改前读 [设计](../../docs/DESIGN.md)、[架构](../../docs/ARCHITECTURE.md) 对应章节；开源替换读 [开发规范](../../docs/DEVELOPMENT.md) 和 [能力归属](../../docs/design-system/capability-ownership.json)。

- assistant-ui 独占 Chat Runtime / Thread / Composer / UserMessage / ThreadList；官方模板用于真实应用，业务通过 message/thread-list adapter、SSE hook 和扩展插槽接入。AI Elements 仅局部 Trace/Tool 视觉，Streamdown 统一领域 Markdown。禁止重建通用 Chat 或恢复 ComposerDock。
- TanStack Query 负责服务端数据，Zustand 只负责跨组件共享 UI，React state 局部；React Flow / ELK 负责图形与布局，DSL 为唯一事实源。基础组件 shadcn/ui / Radix，表格 TanStack Table、表单 RHF+Zod，文件用格式专用库。
- pages → features → 共享组件/hooks/lib；不从基础层导入领域 feature；禁止新增重叠 UI/状态/图形框架及无意义 wrapper。保护 upstream 文件，业务 adapter 单测，禁止通过页面 CSS 覆盖上游内部结构。
- 动效专项读取 motion-design / motion-animate Skill，不重造已有官方动效；实际状态驱动。跨视口使用同一状态/数据，按需 Sheet/Drawer。
- 执行 lint:design、相关单测、Storybook 与真实浏览器/目视及响应式验收；未通过或未运行必须披露，不把源码引入等同功能完成。
