# Project SPEC: Atoms-Lite (AI Native 应用生成与自愈工作台)

## 1. 产品定位与交付红线
- **目标**：在 6–8 小时专注开发窗口内，构建一个类似 Atoms 的轻量 AI Native 应用生成工作台原型。通过结构化多角色 SOP 编排，实现“自然语言需求 → 结构化 PRD/架构方案确认 → 可运行网页应用生成 → 实时沙箱交互预览 → 运行时错误自愈与版本快照追溯”的完整端到端闭环。
- **交付与体验红线（Must Have）**：
  1. **开箱即用、无需注册**：首屏直接进入工作台，严禁任何登录/注册拦截页。
  2. **内置预设样例（防冷场）**：顶部提供 3 个一键填充预设场景（“团队轻量任务看板”、“个人收支记账助手”、“活动报名与签到管理页”），确保任何环境下点 3 步内即可完整体验。
  3. **真实数据持久化**：使用 `localStorage` 持久化保存项目列表、方案规格、生成的应用源码、不可变版本快照（Revisions）与运行轨迹（Traces），刷新浏览器后完整恢复，支持新建/切换/删除项目。
  4. **密钥安全与国内访问友好**：
     - 所有真实 LLM 调用优先通过同源无状态代理路由 `/api/agent/step`（兼容 Vercel `api/agent/step.ts` 与腾讯云 EdgeOne Pages `functions/api/agent/step.ts`）发起，`LLM_API_KEY` 仅从服务端环境变量读取；
     - 接口与前端调用层需具备硬超时保护、JSON 容错提取与异常降级兜底（无 Key 或网络波动时无缝切入高质量内置预设结构化方案与可交互单文件 HTML 应用），保证在线演示零冷场；
     - 所有样式、字体与预览沙箱资源全部内联或本地打包，严禁依赖国内访问不稳定的海外外部 CDN。

## 2. 技术栈与工程结构
- **技术选型**：React + Vite + TypeScript + Tailwind CSS + shadcn/ui（复用 Atoms 孵化的工业仪表盘风格与本地字体底座，配合轻量化边缘无状态函数实现同源 LLM 代理与一键部署）。
- **核心架构模块**：
  - 核心类型契约（`Project`、`PlanSpec`、`HandoffContext`、`Revision`、`TraceEvent`、`GateCheck`）；
  - 预设场景与降级兜底库（3 个预设业务场景 Prompt 与可交互单文件 HTML 应用）；
  - 本地持久化模块（防抖写入、Schema 校验、配额超限自动淘汰旧快照兜底）；
  - 服务端无状态代理路由 `/api/agent/step`（按 `plan` / `build` / `fix` 分发、硬超时保护、JSON 容错清洗、First-Pass 脚手架约束、耗时与 Token 统计）；
  - 工作台界面（左侧 SOP 角色流与结构化交接包 + 右侧受控 `<iframe>` `srcDoc` 沙箱、源码/快照管理、Run Trace & 3 条确定性门禁面板）。

## 3. 核心架构与关键取舍（Control, Self-Eval & Memory）
### 3.1 结构化三阶段 SOP 与交接契约
- **主状态机**：`idle` → `planning` → `awaiting_confirm` → `building` → `verifying` → `ready` / `error`。
- **串行确定性编排**：前端状态机作为 Orchestrator，按 `plan → build → verify/fix` 顺序通过 `/api/agent/step` 调度三个角色，角色间仅通过类型锁定的 `HandoffContext`（目标、锁定约束、架构方案 JSON、报错堆栈）串行交接。
- **First-Pass Quality 脚手架约束**：在 `build` 阶段 System Prompt 中内置前端工程脚手架规范（语义化 HTML 结构、内联 CSS Variables、模块化状态管理与事件委托、空状态与异常边界处理），提升一次生成通过率。

### 3.2 沙箱微监控探针、自愈与不可变版本快照
- **隔离渲染与真实交互**：受控 `<iframe>` `srcDoc` 渲染单文件内联应用，支持视口切换、源码查看与一键下载 `.html`。
- **错误捕获与有限次自愈**：每次渲染注入唯一 `runId`，监听 `window.onerror`、`unhandledrejection` 与首屏渲染耗时并通过 `postMessage` 回传工作台；异常时触发最多 **2 次** 定向自愈修复并自动保存不可变快照（`v1`、`v2`...）。

### 3.3 Run Trace 与 3 条确定性质量门禁
- 记录各阶段耗时与估算 Token，并执行 3 条零 Token 确定性断言：**结构完整性**、**运行时零报错**、**交互元素就绪**。

## 4. 明确取舍与后续演进（Scope Control & Roadmap）
- **本次 MVP 刻意不做**：多用户账号鉴权计费、前置调研/后置分析 Agent、重型 AST 编辑器与云端 Docker 沙箱、并发赛马模式（Race Mode）。
- **后续演进（P0 → P2）**：P0 升级多文件 VFS 与增量 Diff 修改；P1 建立 Golden Dataset 评测一次通过率与自愈率；P2 接入调研/分析 Agent、Race Mode 与云端分享链接。