# Atoms-Lite 系统架构文档（Architecture Overview）

## 1. 总体架构

Atoms-Lite 采用「**轻客户端状态机 + 同源无状态边缘/Serverless 接口 + 受控本地沙箱**」三层架构，兼顾 Vercel、腾讯云 EdgeOne Pages 与本地 Vite Dev 环境的一致部署体验。

```text
+-------------------------------------------------------------------+
|                        浏览器端 (React 18 + TS)                     |
|  HomePage / Workbench (SopPanel + SandboxPanel) / Monitor (/monitor)|
|  - 状态机: useWorkbench.ts (IterationTurn 1:N Snapshot)            |
|  - 沙箱探针: sandbox.ts (runId 校验 + 3 条确定性门禁)               |
|  - 可观测库: telemetry.ts (Performance API + 环形缓冲 + 全局异常)    |
|  - 本地存储: localStorage (workspace_v1 / telemetry_v1)            |
+------------------------+-------------------------+----------------+
                         | SSE 流式 / JSON          | keepalive POST
                         v                         v
+----------------------------------+   +----------------------------+
|  同源代理 /api/agent/step        |   | 埋点日志 /api/telemetry    |
|  - api/agent/step.ts (Vercel)    |   | - api/telemetry.ts         |
|  - functions/api/agent/step.ts   |   | - functions/api/telemetry.ts|
|  - 共享核心: api/_lib/agentStepCore.ts|   | - 共享核心: telemetryCore.ts|
+----------------------------------+   +----------------------------+
```

## 2. 核心模块与数据契约

### 2.1 三阶段 SOP 与交接契约（[src/lib/types.ts](../../src/lib/types.ts)）
- **角色串行编排**：按 `01 PM & Architect (plan)` → `02 Full-Stack Engineer (build)` → `03 QA & Self-Eval (fix/qa)` 顺序推进，角色间通过类型锁定的 `HandoffPacket`（目标、锁定约束、上游产物摘要）交接。
- **多轮迭代解耦**：`IterationTurn` 与 `Snapshot` 采用 `1 : 0..N` 关系，支持历史轮次只读回溯执行过程与方案快照，同时将上下文摘要（最近 4 轮 + 当前源码 + `basePlan`）透传给服务端增量构建。

### 2.2 同源无状态代理与流式保活（[api/_lib/agentStepCore.ts](../../api/_lib/agentStepCore.ts)）
- **按步模型路由**：支持 `LLM_PLAN_MODEL`、`LLM_BUILD_MODEL`、`LLM_FIX_MODEL` 独立覆盖与硬超时控制（`LLM_TIMEOUT_MS`）。
- **SSE 透传与防截断**：上游流式聚合 + 下游节流 SSE + `: keepalive` 心跳保活，避免边缘网关长连接中断；内置 JSON 容错提取（`extractPlanDetailed`）、HTML 完整性与外链拦截（`extractHtml`）及降级熔断。

### 2.3 受控沙箱、自愈与确定性门禁（[src/lib/sandbox.ts](../../src/lib/sandbox.ts)）
- **隔离执行与探针注入**：在 `<iframe>` `srcDoc` 首部注入携带唯一 `runId` 的微探针，采集首屏渲染耗时 `renderMs`、`window.onerror`、`unhandledrejection` 与可交互元素数量。
- **有限次自愈**：仅当 `runId` 匹配且未达上限（`MAX_FIXES = 2`）时自动触发修复。
- **3 条零 Token 确定性门禁**：结构完整性（必需标签 + 零外部 CDN）、运行时零报错、交互元素就绪（`>= 3`）。

### 2.4 系统可观测与稳定性中心（[src/lib/telemetry.ts](../../src/lib/telemetry.ts) / [src/pages/Monitor.tsx](../../src/pages/Monitor.tsx)）
- **采集维度**：宿主分视图性能（`Performance` API：TTFB / DOM Ready / 路由渲染耗时 / Long Task）、AI 链路 TTFT 与 P95/降级率、宿主与沙箱异常抓取流、交付卡 `👍 / 👎` 用户反馈。
- **追查与下钻**：所有事件与反馈自动携带匿名 `userId`、`sessionId`、`projectId`，支持顶部多维全局筛选及列表一键下钻定位。

## 3. 关键技术取舍
- **Local-first + 无数据库演示态**：为保证零登录开箱即用与多云边缘部署零依赖，业务状态与观测数据持久化在本地 `localStorage`（带配额淘汰），服务端仅保留无状态大模型代理与结构化日志接口。
- **单文件 HTML 产物**：生成应用全部内联 CSS/JS，支持零构建依赖直接预览、行级 Diff 对比及离线导出，后续可在不改动上层交互的前提下演进至多文件 VFS。
