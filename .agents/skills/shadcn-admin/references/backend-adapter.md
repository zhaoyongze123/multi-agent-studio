# 真实后端适配与数据契约

## 模块分层规范

管理端每个业务资源模块保持清晰的职责分离（参考 `features/users/`）：
- `api.ts`：仅封装真实 NestJS REST / SSE 请求（复用统一 API Client 与错误映射）。
- `queries.ts`：TanStack Query `queryOptions` / `useQuery` / `useMutation`，统一 Query Key 工厂与 Mutation 失效策略；禁止将服务端事实复制到 Zustand。
- `schema.ts`：Zod 校验契约，与 `@studio/contracts` 对齐；表单统一使用 `react-hook-form` + `@hookform/resolvers`。
- `adapters.ts`：将后端 DTO 映射为上游页面/表格/表单所需的 ViewModel（例如将后端用户角色/状态映射为 `UsersTable` 列数据与 `serverPagination` 参数）。
- `components/`：基于上游页面与对话框组件组装，只绑定真实动作与字段。

## 权限、系统资产与数据真实性

1. **三层路由权限**：
   - `studio`：已登录且具备 Studio 访问权的账号。
   - `admin`：仅系统管理员可访问（如 `/users` 用户与权限）。
   - `sandbox`：仅当后端 `/api/system/status` 声明 `sandboxEnabled === true` 时开放。
   - 未授权请求必须在前端守卫拦截，且后端接口返回 401/403 时前端必须正确呈现错误/无权限状态（fail closed）。
2. **System Assets 只读保护**：
   - 凡 `assetKind === 'system'`（`isSystemAsset`）的 Agent / Model / Skill / Application，界面必须展示系统内置标识并禁用编辑、删除操作，严禁开放伪造的修改入口。
3. **零 Mock / 真实空状态**：
   - 禁止使用硬编码数组、Mock 数据或自动种子填充业务表格与仪表盘。
   - 接口返回空列表时展示规范 Empty State；接口失败时展示可重试的错误状态；禁止在请求失败时静默回退到示例数据。
