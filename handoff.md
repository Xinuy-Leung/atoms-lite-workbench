# Atoms-Lite 阶段交接与检查点（Handoff）

- **最近更新时间**：2026-12-02 15:25
- **当前分支**：`main`
- **基线契约**：`SPEC.md`、`AGENTS.md`、`DESIGN.md`

## 已完成里程碑

### Milestone 1：安全红线清理与契约锁定（已完成）
- 完成 `npm install` 依赖安装并清理 `index.html`、`vite.config.ts`、`src/App.tsx`、`src/main.tsx` 外部链接与冗余鉴权路由；`src/lib/types.ts` 扩展 `tokens?: number`、`fallback?: boolean`。

### Milestone 2：服务端代理 `/api/agent/step` 与前端降级闭环（已完成）
- 新增共享处理器 `api/_lib/agentStepCore.ts`、Vercel 入口 `api/agent/step.ts`、EdgeOne Pages 函数入口 `functions/api/agent/step.ts` 与 `vite.config.ts` 本地开发中间件；更新 `src/lib/agent.ts` 实现同源请求与平滑降级。

### Milestone 3：持久化裁剪、沙箱耗时/自动自愈与一键全流程编排（已完成）
- 升级 `src/lib/sandbox.ts`（`renderMs` 上报、CSS `@import`/`url()`/`<iframe>` 拦截）、`src/hooks/useWorkbench.ts`（`MAX_SNAPSHOTS = 5`、`localStorage` 防抖与配额淘汰重试、自动自愈上限 `2` 次、`autoRun` 串行流水线）、`SopPanel.tsx` 与 `SandboxPanel.tsx`（保活 `<iframe>` 挂载、等宽数字对齐、最新版本号展示）。

### Post-Milestone 联调修复：降级语义对齐、超时放宽与自定义兜底（已完成）
- **阶段卡片降级语义**：`src/lib/types.ts` 新增 `StageStatus` 的 `'fallback'` 态与 `Project.stageFallbacks`；`useWorkbench.ts`、`StageCard.tsx` 与 `SopPanel.tsx` 严格同步 `Run Trace` 的降级状态，触发降级时渲染 `#B7791F` 琥珀色「已降级」徽标并展示原因，不再误显示绿色「已完成」。
- **超时与 Prompt 优化**：`api/_lib/agentStepCore.ts` 将 `build`/`fix` 默认硬超时放宽至 `75000ms`（`LLM_TIMEOUT_MS` 可配置至 `180000ms`），`src/lib/agent.ts` 客户端超时同步放宽至 `80000ms`；精简 `build`/`fix` 提示词要求紧凑零注释输出，并在异常/降级时打印不含密钥的诊断日志。
- **自定义需求兜底**：收窄 `src/lib/presets.ts` 的 `detectScenario` 预设关键字边界，`buildPresetPlan` 与 `src/lib/appTemplates.ts` 动态贴合自定义需求（如番茄钟 + 专注清单），不再把自定义需求硬归入「团队轻量任务看板」。
- **锁文件清理**：删除未追踪的 `package-lock.json`，统一保留原仓库 `pnpm-lock.yaml`。

## 后续演进建议（Scope Beyond MVP）
- **SSE 流式输出（体验增强项）**：后续可将 `/api/agent/step` 升级为 SSE 流式分块输出与前端增量渲染进度条，降低长生成等待体感。
- **P0 / P1 路线演进**：按 `SPEC.md` 第 4 节推进多文件 VFS、增量 Diff 修改与 Golden Dataset 一次通过率评测。
