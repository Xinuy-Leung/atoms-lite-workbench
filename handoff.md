# Atoms-Lite 阶段交接与检查点（Handoff）

- **最近更新时间**：2026-12-02 14:58
- **当前分支**：`main`
- **基线契约**：`SPEC.md`、`AGENTS.md`、`DESIGN.md`

## 已完成里程碑

### Milestone 1：安全红线清理与契约锁定（已完成）
- **环境准备**：完成 `npm install` 本地依赖安装（561 packages）。
- **外部资源与冗余鉴权清理**：`index.html`、`vite.config.ts`、`src/App.tsx`、`src/main.tsx`、`.gitignore` 全部完成零外链与零登录拦截清理。
- **类型契约锁定**：`src/lib/types.ts` 为 `TraceEntry` 与 `AgentStepResult` 补充可选字段 `tokens?: number` 与 `fallback?: boolean`。

### Milestone 2：服务端代理 `/api/agent/step` 与前端降级闭环（已完成）
- 新增共享无状态处理器 `api/_lib/agentStepCore.ts`、Vercel 入口 `api/agent/step.ts`、EdgeOne Pages 函数入口 `functions/api/agent/step.ts` 及 `vite.config.ts` 开发中间件。
- 更新 `src/lib/agent.ts` 优先请求同源 `/api/agent/step` 并在无 Key、超时或异常时平滑降级至内置预设/模板/脚本防护逻辑。

### Milestone 3：持久化裁剪、沙箱耗时/自动自愈与一键全流程编排（已完成）
- **沙箱监控与外链拦截**：更新 `src/lib/sandbox.ts`，在 `ready` 消息中补充 `performance.now()` 四舍五入的首屏渲染耗时 `renderMs`；`checkStructure` 补充拦截 CSS `@import`、`url(https?://...)` 与 `<iframe src="https?://...">` 外部资源引用。
- **持久化、自愈与流水线编排**：更新 `src/hooks/useWorkbench.ts`：
  - 单项目快照严格上限 `MAX_SNAPSHOTS = 5`，淘汰最早快照并保持 `version` 单调递增；
  - `localStorage` 写入增加 `250ms` 防抖与 `beforeunload`/`pagehide` 刷新兜底，`QuotaExceededError` 时自动裁剪早期历史快照并重试一次；
  - QA 阶段记录沙箱上报的 `renderMs` 与可选 `tokens`/`fallback`；运行时报错或门禁未通过且修复次数 `< 2` 时自动触发定向自愈修复（严格上限 2 次），并在项目切换、计划解锁或版本切换时执行取消保护；
  - 新增默认开启的 `autoRun` 状态与 `runPipeline` 串行流水线编排（选定预设或发起需求后自动推进 `01 PM → 02 Engineer → 03 QA`），保留人工微调与局部重跑入口。
- **工作台 UI 与指标对齐**：
  - `src/components/workbench/SopPanel.tsx`：项目下拉版本改为展示最新快照 `version`，新增「自动推进 01→02→03」开关与主操作按钮，并保留三阶段卡片、交接包与手动微调重跑能力；
  - `src/components/workbench/SandboxPanel.tsx`：采用 `hidden` 保活挂载预览 `<iframe>` 避免切换 Tab 导致沙箱超时，并在质量门禁与 Run Trace 面板以等宽字体和 `tabular-nums` 补充展示首屏 `renderMs` 与可选 `tokens`。
- **端到端与视觉验证**：`npx tsc --noEmit`、`npx tsc -p tsconfig.app.json --noEmit`、`npm run lint`、`npm run build` 均通过；Playwright 真实浏览器 E2E 跑通「一键预设流水线 → 故障演练自动自愈上限 2 次 → 7 个快照保留最近 5 个（v3..v7） → 页面刷新恢复持久化状态」，宿主控制台 0 报错且完成截图视觉验收。

## 后续演进建议（Scope Beyond MVP）
- 若需上线后追踪真实模型质量，可按 `SPEC.md` 第 4 节路线图推进 P0（多文件 VFS）与 P1（Golden Dataset 一次通过率评测）。
