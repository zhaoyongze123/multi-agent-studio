# Git 协作与提交规范（Git Standards）

## 1. 分支模型
- **`main`**：目标受保护主分支，始终保持可构建、可测试、可演示状态；**严禁**直接对 `main` 执行 `git push --force`。
- **工作分支命名**：
  - `feat/<issue>-<slug>`：新功能开发
  - `fix/<issue>-<slug>`：缺陷修复
  - `docs/<slug>`：文档与规范更新
  - `refactor/<slug>`：不改变外部行为的内部重构
  - `chore/<slug>`：依赖升级、脚本与 CI 配置

## 2. 提交信息规范（Conventional Commits）
格式：`<type>(<scope>): <subject>`

- **允许的 `type`**：`feat`、`fix`、`docs`、`refactor`、`test`、`chore`、`ci`、`perf`
- **常见 `scope`**：`studio`、`dsl`、`variable-engine`、`contracts`、`backend`、`frontend`、`test-agent`、`infra`
- **要求**：`subject` 简洁明确，描述“做了什么及为什么”；禁止 `wip`、`update`、`fix bug` 等模糊提交。

## 3. Issue-first 与 PR 评审要求
- 非琐碎变更须关联 GitHub Issue（在 PR 中写明 `Closes #<id>`）并填写 [PULL_REQUEST_TEMPLATE.md](../../.github/PULL_REQUEST_TEMPLATE.md)。
- 推送与合并前必须在本地通过 `pnpm check:all`（含 `typecheck`、`lint`、`lint:arch`、`lint:design`、`build`、`test`），核心业务变更须附 `pnpm test:integration` 或 `pnpm test:e2e` 实测结果。

## 4. 仓库卫生与敏感信息红线
- **严禁提交**：`.env`、`.env.local`、`.runtime/`（PID 与日志）、`node_modules/`、`dist/`、`tests/e2e/screenshots/`、`test-results/` 及任何凭证/密钥。
- **锁文件同步**：任何依赖增删改必须同步提交根目录 `pnpm-lock.yaml`。

治理文件由 CODEOWNERS 标识责任人；实际 Ruleset、required checks、禁止绕过与独立审批必须核查仓库设置。单人开发不可自批，第二位维护者加入后再启用必需独立审批。当前 PR 不修改仓库级设置。
