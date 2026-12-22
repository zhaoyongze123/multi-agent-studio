---
name: upstream-reuse
description: Review and select complete open-source solutions for new features, subsystem replacement, architecture changes, or UI migrations. Use before implementation when evaluating reuse or replacing duplicate custom code.
---
# 整体复用审查

读取 [开发规范](../../../docs/DEVELOPMENT.md) 与 [架构](../../../docs/ARCHITECTURE.md)；前端另读能力归属、资产登记和 DESIGN。

1. 写出业务闭环、权限、异常、功能等价与实际调用路径。
2. 搜索内部已有实现与已安装依赖；检查官方完整应用/子系统/模块，再到组件和 API。为候选记录官方源码、锁定版本、许可、依赖、运行状态与不满足之处。
3. 选择最高可行层级；明确 owner、Adapter 输入输出、领域扩展插槽、旧实现去向。检查新方案不会带来第二数据源或不兼容后端。
4. 引入 registry 源码时保留精确来源和哈希；首先复现官方组合 demo，再接业务数据。原样源码不修改，新增领域代码单测。
5. 用产品正反例、真实浏览器/事件、迁移历史验证；删除冗余旧实现或记录退出 Issue。
6. PR 使用现有模板记录方案、层级、源码路径、例外和实际证据；独立审查 diff 与实际行为，不把安装、截图相似或静态门禁当作复用完成。

不另写长期调研报告；只有改变长期决策才新增 ADR。安全/业务契约优先。
