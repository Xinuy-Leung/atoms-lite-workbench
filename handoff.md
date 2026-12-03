# Atoms-Lite 阶段交接与检查点（Handoff）

- **最近更新时间**：2026-12-03 14:02
- **当前分支 / 基线**：`main`（基于 `1f16220` 完成前端两级壳层与交互升级、对标 [Atoms](https://atoms.dev/) 体验调优与 `err.cause` 诊断增强）
- **目标对标官网**：https://atoms.dev/
- **线上验证地址**：https://atoms.yueheng.online/
- **基线契约**：[SPEC.md](./SPEC.md)、[AGENTS.md](./AGENTS.md)、[DESIGN.md](./DESIGN.md)

## 一、当前已落地基线

### 1. 工作台闭环、契约与持久化（Milestone 1–3 & 联调收口）
- **零登录直达与资源内联**：移除外部 CDN 与冗余鉴权路由，样式与字体全部本地打包或内联。
- **三阶段 SOP 状态机与降级对齐**：锁定 `HandoffContext` / `Snapshot` / `TraceEntry` 契约与 `StageStatus: 'fallback'` 状态；阶段卡片与 `Run Trace` 严格同步琥珀色「已降级」原因，自定义需求与内置预设分离兜底。
- **受控沙箱自愈与门禁**：`<iframe>` `srcDoc` 注入唯一 `runId`，监控首屏耗时 `renderMs` 与运行时报错并拦截外链资源；自动自愈上限 `2` 次，执行「结构完整性 / 运行时零报错 / 交互元素就绪」3 条零 Token 确定性门禁。
- **本地持久化与版本管理**：`localStorage` 250ms 防抖持久化及配额超限自动淘汰早期快照重试，单项目上限 `MAX_SNAPSHOTS = 5`；支持一键「自动推进 01→02→03」串行编排。

### 2. 流式代理、边缘稳定性与故障熔断（`0ed397f` ~ `1f16220`）
- **同源无状态代理与部署标准化**：包名统一为 `atoms-lite-workbench`，补齐 EdgeOne Pages（`functions/api/agent/step.ts`）、Vercel（`api/agent/step.ts`）与 Vite Dev 中间件共享处理器 `api/_lib/agentStepCore.ts`。
- **端到端 SSE 流式透传与保活**：上游流式聚合 + EdgeOne `eo.timeoutSetting` + 下游节流 SSE 与 `: keepalive` 心跳保活，避免边缘网关长连接中断；前端右侧「生成源码」面板实时展示流出字符与耗时进度。
- **解析容错与模型按步路由**：修复 `PLAN` SSE 分片提取与 JSON 容错解析、透出 `BUILD` 截断诊断信息；支持按步路由模型（`LLM_PLAN_MODEL` / `LLM_BUILD_MODEL` / `LLM_FIX_MODEL`）及 `LLM_MAX_TOKENS`、`LLM_REASONING_EFFORT`、`LLM_DISABLE_THINKING` 控制，并压缩 `BUILD` 提示词控长。
- **上游异常熔断与有限重试**：`01 PLAN` 降级或异常时立即中止下游自动推进；`02 BUILD` 异常自动重试 `1` 次，仍失败或降级则停在 Stage 02 不盲目触发 `03 QA`。

### 3. 前端视图改版与交互升级
- **两级壳层与暗色体系**：升级 `src/index.css`、`index.html`、`DESIGN.md`、`Btn.tsx` 为暗色视觉分层；新增 `HomePage.tsx`（启动台）、`TopBar.tsx`（48px 全局顶栏）与 `HistoryDrawer.tsx`（行级 LCS Diff 与一键版本切换）。
- **协作流与多状态表现**：`StageCard.tsx` 支持智能折叠与角色语义色；`PlanEditor.tsx` 改为结构化功能增删清单；`SopPanel.tsx` 与 `SandboxPanel.tsx` 补齐 `Follow Mode` 视口随动、`15s/45s` 分级等待提示、可展开 `Issue Report`（堆栈/回退/对比/一键 Resolve）与 `Follow-up` 快捷微调胶囊。

### 4. 对标 https://atoms.dev/ 产品体验调优与诊断增强
- **网络诊断增强**：`api/_lib/agentStepCore.ts` 的 `formatErrorDetail` 提取并脱敏拼接 `err.cause`（如 `ENOTFOUND` / `ECONNREFUSED`），避免只暴露笼统的 `TypeError: fetch failed`。
- **首页与预设体验对齐**：
  - `HomePage.tsx` 中央输入框保持空白专注新建（不再回填旧项目需求）；
  - 顶部快捷示例改为「秒开成品示例（免等待预览）」，通过 `clonePresetSample` 1 秒直出可交互应用与 QA 验证；
  - 首页 3 张预置模板卡片与工作台预设胶囊统一联动当前选定的 `Build / Plan` 模式，点击即自动触发生成，并消除 `useWorkbench.ts` 中 `applyPreset` / `generatePlan` 的同步状态闭包滞后；
  - 新增项目删除（`deleteProject`）与桌面端预览「新标签页打开」（`Blob URL`）能力。

## 二、当前开放待办（Open Items）

- **下一阶段优先（V1+ 多轮迭代闭环，待审核轮次限额判断方案后实施）**：
  - `IterationTurn` 与 `Snapshot` 1:N 解耦建模（`src/lib/types.ts`，向后兼容旧 `localStorage` 数据）；
  - `01 批准执行`（`confirmPlan`）自动接续 `02 Build → 03 QA`；
  - 工作台多轮对话时间线、提交后清空底部输入框、已有产物后隐藏无关空白预设切换按钮；
  - `Follow-up` 快捷微调胶囊改为按当前 `Build / Plan` 模式一键直发；
  - 服务端 `api/_lib/agentStepCore.ts` 区分新建与增量迭代 Prompt，透传 `activeSnapshot.code`、`basePlan` 与最近轮次摘要；
  - 落地「建议 5 轮 / 源码字符阈值」前置提示、软提醒横幅与导出/新建引导（详见 `.tmp/handoffs/2026-12-03-v1-plus-iteration.md`）。
- **工程加固（待办）**：
  - 补齐核心纯函数单元测试（`PLAN` JSON 提取、HTML 结构校验、确定性门禁）与 Playwright 主链路冒烟测试；
  - 按需清理初始脚手架遗留的未挂载页面（`src/pages/AuthCallback.tsx`、`src/pages/AuthError.tsx`、`src/blog-routes.tsx`）。
- **长期演进（Scope Beyond MVP）**：按 [SPEC.md](./SPEC.md) 第 4 节推进多文件 VFS、增量 Diff 修改与 Golden Dataset 评测。
