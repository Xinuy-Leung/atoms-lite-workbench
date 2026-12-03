# Atoms-Lite 阶段交接与检查点（Handoff）

- **最近更新时间**：2026-12-03 16:01
- **当前分支 / 基线**：`main`（基于 `d3585dd` 新增系统可观测与稳定性监控中心 `/monitor` 及服务端 `/api/telemetry`）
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

### 5. V1+ 多轮增量迭代闭环与上下文限额软引导（基于 `a410a16`）
- **`IterationTurn` 与 `Snapshot` 1:N 解耦**：`src/lib/types.ts` 新增 `IterationTurn`、`Project.turns?: IterationTurn[]` 与增量请求上下文字段（`basePlan`、`turnsSummary`）；`src/hooks/useWorkbench.ts` 的 `loadWorkspace` 对旧版 `localStorage` 数据懒合成首轮 `IterationTurn`，`pushSnapshot` 自动将新快照版本绑定到当前活跃轮次。
- **审批自动接续与增量上下文透传**：`confirmPlan` 锁定方案后自动接续执行 `02 Build → 03 QA`；`api/_lib/agentStepCore.ts` 与 `src/lib/agent.ts` 区分全新生成与增量迭代，透传当前源码、`basePlan` 与最近 4 轮摘要，要求增量改写保留原应用主体功能并透出输出窗截断诊断。
- **多轮时间线、Follow-up 直发与 5 轮软提醒**：`SopPanel.tsx` 改为历史轮次折叠时间线 + 当前活跃轮阶段卡，提交后清空输入框、有产物后隐藏空白预设胶囊，`Follow-up` 胶囊按当前 `Build / Plan` 模式直接发送；首页与工作台顶部前置展示 `迭代 N / 5 轮`，第 4 轮蓝色轻量预警，满 5 轮 / 16k 字符 / 截断时展示琥珀色软提醒与「查看历史 Diff / 导出当前 .html / 新建项目继续」快捷引导且不阻断后续发送。
- **V1.2 对话体验对齐（基于 `a410a16`）**：
  - **动态上下文 Follow-up**：`01 PLAN` 随方案动态产出 `followUps` 并在前端结合场景池与历史已发轮次去重（`resolveFollowUps`），消除每轮推荐雷同问题；
  - **右用户 / 左 Agent 对话节奏与交付引导**：`SopPanel` 采用右对齐用户气泡 + 左对齐 `Atoms Agent` 回复（含可折叠 `已处理 N 步` 过程条、交付总结与带「预览 / 查看源码 / 对比变更」的版本交付卡）；
  - **历史全量只读回溯与直达联动**：`IterationTurn` 记录只读 `planSnapshot`、`steps`、`assistantSummary` 与 `followUps`；支持在历史消息展开查看 01/02/03 过程与本轮方案功能清单，点击历史版本的「查看源码」直切 `Code` 视图（修复空闲切版被 Follow Mode 拽回问题），点击「对比变更」自动打开 `HistoryDrawer` 并定位对应 `base → target` 行级 Diff。
- **实测验收（2026-12-03 15:08）**：`npm run verify` 全量通过；本地 `ego-browser` 完成 V1+ 五轮真实 LLM 闭环及 V1.2 对话体验对齐实测（动态 Follow-up 随看板场景生成且点击后自动淘汰防重复、右用户/左 Agent 交付总结与版本卡直达、历史轮次只读展开 01/02/03 过程轨迹与方案并直切 `v1` 只读源码及 `v1 → v2` 行级 Diff），截图验收全部通过。

### 6. Batch 1 视觉换肤、壳层对齐与 HTML Meta 清理（基于 `f59bf34`）
- **HTML `<head>` Meta 与 Title 清理（`index.html`、`vite.config.ts`）**：移除脚手架 `data-mgx-overview` 属性与 `debug`/`开发` 字样，统一 `Atoms-Lite · 轻量 AI 应用生成工作台` 与暖炭黑 `theme-color: #161617`。
- **暖炭黑 + 靛蓝主色体系（`src/index.css`、`Btn.tsx`、`tooltip.tsx`、`HomePage.tsx`、`StageCard.tsx`、`PlanEditor.tsx`、`HistoryDrawer.tsx`、`SopPanel.tsx`、`SandboxPanel.tsx`）**：全面替换冷黑终端色调为 `#111112 / #161617 / #1E1E20 / #27272A` 分层，边框降噪至 `border-white/[0.07]`，主强调色切换为 `#4F6BF6`，统一 `rounded-2xl` 卡片/输入区与 `rounded-full` 胶囊按钮，移除全大写英文等宽小标题并提升正文至 `13.5px~14px`。
- **顶栏双区对齐与轻量分享（`TopBar.tsx`、`Index.tsx`）**：TopBar 左侧与聊天栏宽度同步（`md:w-[400px] lg:w-[430px]`），将「历史」与折叠切换钮移至中缝处并补齐 Radix `Tooltip`；「在新标签页打开」「重跑沙箱」收归 TopBar 右侧，消除桌面端预览冗余副顶栏；新增本地运行态「分享」弹窗（导出 `.html` / 复制源码 / 新标签页预览）。
- **暗色骨架屏与时间线微交互（`SandboxPanel.tsx`、`SopPanel.tsx`）**：首次生成与版本切换/重跑过渡期展示暖炭黑 `BuildingSkeleton` 骨架屏；`Follow-up` 改为输入区上方单行横向滚动胶囊（带右滑查看更多按钮），对话流上滑超 `120px` 显示浮动圆形回到底部按钮。
- **实测验收（2026-12-03 15:39）**：`npm run verify` 全量通过；`dist/index.html` 已确认仅保留 `Atoms-Lite` 标题与描述、零 `debug`/`开发`/`data-mgx-overview` 残留；`ego-browser` 完成首页、工作台双区顶栏对齐、本地分享弹窗、聊天栏全屏折叠、单行 `Follow-up` 与 `BuildingSkeleton` 骨架屏 5 场景截图验收且零控制台错误（期间发现并顺手修复了构建态「关注中」徽标遮挡耗时计时及 900px 宽度下首页模板卡片尾行单字换行问题）。

### 7. 系统可观测与稳定性监控中心（基于 `d3585dd`）
- **三端轻量日志上报接口 `/api/telemetry`**：新增 `api/_lib/telemetryCore.ts`、`api/telemetry.ts`、`functions/api/telemetry.ts` 与 `vite.config.ts` 开发中间件，接收结构化性能、AI 链路、异常与用户反馈埋点并输出服务端日志。
- **前端真实采集与独立环形缓冲（`src/lib/telemetry.ts`）**：在 `localStorage` 独立维护 `atoms_telemetry_v1`（200 事件 + 50 反馈上限）；接入 `Performance` API（TTFB / DOM Ready / 路由渲染 / Long Task）、全局 `window.error` & `unhandledrejection`、`src/lib/agent.ts`（TTFT / 耗时 / 降级）、`src/hooks/useWorkbench.ts`（QA 门禁与沙箱运行时异常）及 `SopPanel.tsx` 交付卡 `👍 / 👎` 用户反馈闭环。
- **独立路由监控中心 `/monitor`（`src/pages/Monitor.tsx`、`src/App.tsx`）**：提供「产品运营与反馈」（一次通过率、含自愈可用率、模型直出率、满意度、场景分布与问题归因列表）与「研发稳定性与性能」（分视图页面性能、AI 链路耗时 P95/TTFT 与宿主/沙箱异常流）双视角，支持一键注入示例观测数据、导出诊断 JSON 与清空记录，并在 `HomePage.tsx` 与 `TopBar.tsx` 提供直达入口。
- **实测验收（2026-12-03 16:01）**：`npm run verify` 全量通过；`ego-browser` 完成工作台交付卡提交用户反馈（`响应太慢`）、跳转 `/monitor` 验证「产品运营与反馈」及「研发稳定性与性能」双视图、真实页面性能采样与注入示例数据后零控制台报错验收，期间发现并修复了 900px 宽度下顶栏按钮折行问题。

## 二、当前开放待办（Open Items）

- **工程加固（待办）**：
  - 补齐核心纯函数单元测试（`PLAN` JSON 提取、HTML 结构校验、确定性门禁）与 Playwright 主链路冒烟测试；
  - 按需清理初始脚手架遗留的未挂载页面（`src/pages/AuthCallback.tsx`、`src/pages/AuthError.tsx`、`src/blog-routes.tsx`）。
- **长期演进（Scope Beyond MVP）**：按 [SPEC.md](./SPEC.md) 第 4 节推进多文件 VFS、增量 Diff 修改与 Golden Dataset 评测。
