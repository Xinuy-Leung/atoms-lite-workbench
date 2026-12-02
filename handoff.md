# Atoms-Lite 阶段交接与检查点（Handoff）

- **最近更新时间**：2026-12-02 14:44
- **当前分支**：`main`
- **基线契约**：`SPEC.md`、`AGENTS.md`、`DESIGN.md`

## 已完成里程碑

### Milestone 1：安全红线清理与契约锁定（已完成）
- **环境准备**：完成 `npm install` 本地依赖安装（561 packages）。
- **外部资源与冗余鉴权清理**：
  - `index.html`：移除 `cos.ap-nanjing.myqcloud.com` 外部图标与图片链接，统一切换为本地 `/favicon.svg`。
  - `vite.config.ts`：将 `VITE_APP_LOGO_URL` 默认兜底值改为 `/favicon.svg`。
  - `src/App.tsx`：移除 `/auth/callback` 与 `/auth/error` 鉴权路由及导入。
  - `src/main.tsx`：移除启动时对 `/api/config` 的 `loadRuntimeConfig()` 请求。
  - `.gitignore`：新增 `.tmp/` 忽略规则。
- **类型契约锁定**：
  - `src/lib/types.ts`：为 `TraceEntry` 与 `AgentStepResult` 补充可选字段 `tokens?: number` 与 `fallback?: boolean`。

### Milestone 2：服务端代理 `/api/agent/step` 与前端降级闭环（已完成）
- **共享无状态核心模块**：新增 `api/_lib/agentStepCore.ts`，支持服务端读取 `LLM_API_KEY`、`LLM_BASE_URL`、`LLM_MODEL`（及可选 `LLM_TIMEOUT_MS`）；按 `plan` / `build` / `fix` 构造提示词并在 `build` 阶段注入 First-Pass 脚手架约束；使用 `AbortController` 做硬超时控制与 JSON / HTML 容错提取（过滤 `<think>`、代码围栏与外链资源）；统计 `durationMs` 与 `tokens`，无 Key、超时或格式异常时平滑返回 `fallback: true` 与兜底结构化数据。
- **同源代理入口**：
  - 新增 `api/agent/step.ts`（Vercel Serverless 入口）；
  - 新增 `functions/api/agent/step.ts`（腾讯云 EdgeOne Pages 函数入口）；
  - 更新 `vite.config.ts`，在 `serve` 模式下挂载 `POST /api/agent/step` 本地开发中间件（服务端读取 env，不暴露密钥至前端）。
- **前端代理请求与降级闭环**：更新 `src/lib/agent.ts`，优先带超时请求 `/api/agent/step`，在返回 `fallback: true`、HTTP 异常或网络不可达时平滑降级到本地预设/模板/脚本防护逻辑，并返回对应 `provider` 与 `tokens`。
- **验证门禁**：`npx tsc --noEmit`、`npx tsc -p tsconfig.app.json --noEmit`、服务端严格 `tsc`、`eslint`、`npm run build` 均通过；`dist/` 无 `LLM_API_KEY` 泄漏；核心代理、Vercel/EdgeOne 入口、Vite 中间件与客户端降级闭环测试均通过。

## 待办事项（Next Steps）

1. **Step 3（Milestone 3：持久化裁剪、沙箱耗时/自动自愈与一键全流程编排）**
   - 更新 `src/lib/sandbox.ts`（上报首屏 `renderMs`、扩展 CSS `@import`/`url()`/`<iframe>` 检测）。
   - 更新 `src/hooks/useWorkbench.ts`（`localStorage` 防抖写入与 `QuotaExceededError` 淘汰旧快照重试、单项目最多 5 个快照上限裁剪、故障自动自愈最多 2 次、`autoRun` + `runPipeline` 一键全流程编排、记录 `tokens` 与 `fallback`）。
   - 更新 `src/components/workbench/SopPanel.tsx` 与 `src/components/workbench/SandboxPanel.tsx`（一键推进开关、当前/最新版本号、耗时/Token 与质检展示）。
   - 跑通端到端主链路与故障自愈验证后提交 Milestone 3。
