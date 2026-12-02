# Atoms-Lite 阶段交接与检查点（Handoff）

- **最近更新时间**：2026-12-02 14:35
- **当前分支**：`main`
- **基线契约**：`SPEC.md`、`AGENTS.md`、`DESIGN.md`

## 已完成里程碑

### Milestone 1：安全红线清理与契约锁定（已完成）
- **环境准备**：完成 `npm install` 本地依赖安装（561 packages）。
- **外部资源与冗余鉴权清理**：
  - `index.html`：移除 `public-frontend-1300249583.cos.ap-nanjing.myqcloud.com` 外部图标与 `og:image`/`twitter:image` 外链，统一切换为本地 `/favicon.svg`。
  - `vite.config.ts`：将 `VITE_APP_LOGO_URL` 默认兜底值从 `https://public-frontend-cos.metadl.com/mgx/img/favicon_atoms.ico` 改为 `/favicon.svg`。
  - `src/App.tsx`：移除 `/auth/callback`、`AuthCallback` 与 `/auth/error`、`AuthError` 鉴权路由及导入，确保首屏直达工作台。
  - `src/main.tsx`：移除启动时对 `/api/config` 的 `loadRuntimeConfig()` 探测请求。
  - `.gitignore`：新增 `.tmp/` 忽略规则。
- **类型契约锁定**：
  - `src/lib/types.ts`：在保留全部既有字段的前提下，为 `TraceEntry` 与 `AgentStepResult` 补充可选字段 `tokens?: number` 与 `fallback?: boolean`。
- **验证门禁**：`npx tsc --noEmit`、`npm run build`、`npm run lint` 均已通过（exit code 0），构建产物 `dist/index.html` 已确认无外部 CDN 链接。

## 待办事项（Next Steps）

1. **Step 2（Milestone 2：服务端代理 `/api/agent/step` 与前端降级闭环）**
   - 新增共享处理器 `api/_lib/agentStepCore.ts` 及入口 `api/agent/step.ts`（Vercel）、`functions/api/agent/step.ts`（EdgeOne Pages）。
   - 在 `vite.config.ts` 挂载本地 `/api/agent/step` dev 中间件。
   - 更新 `src/lib/agent.ts` 优先调用同源 `/api/agent/step`，保留硬超时与内置预设平滑降级兜底。
   - 验证有/无 `LLM_API_KEY` 两条路径、类型检查与构建后提交 Milestone 2。
2. **Step 3（Milestone 3：持久化裁剪、沙箱耗时/自动自愈与一键全流程编排）**
   - 更新 `src/lib/sandbox.ts`（上报 `renderMs`、扩展外部资源检测）、`src/hooks/useWorkbench.ts`（防抖写入、配额淘汰、5 快照上限、自动自愈最多 2 次、`runPipeline` 一键推进）、`src/components/workbench/SopPanel.tsx` 与 `src/components/workbench/SandboxPanel.tsx`。
   - 跑通端到端主链路与故障自愈验证后提交 Milestone 3。
