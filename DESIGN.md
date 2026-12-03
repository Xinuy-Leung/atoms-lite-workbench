# Atoms-Lite 设计规范

## Direction & Layout
- 定位：面向研发与产品人员的 AI Native 应用生成控制台（对标目标产品 [Atoms](https://atoms.dev/) 的「首页启动台 → 研发工作台」产品心智与交互节奏，保持理性、可观测、可追溯；当前实现为暗色主题工作台，后续持续向官网交互与视觉对齐）。
- 两级壳层：
  - **启动台（`HomePage`）**：左侧 `288px`（`w-72`）Workspace 项目列表（含状态圆点、版本徽标与删除按钮），主区域包含定位徽章、秒开成品示例入口（免等待预览克隆）、居中空白 Prompt 输入框（`Build / Plan` 切换）与 3 列预置模板卡片网格（跟随选定模式点击即自动触发）。
  - **研发工作台（`WorkspacePage`）**：顶部 `48px`（`h-12`）单行 `TopBar`（返回首页、左栏折叠、项目名编辑、版本徽标、`Preview/Code/Trace` 切换、视口切换、`Follow Mode`、`历史与 Diff` 抽屉、导出 `.html`）；桌面端左栏 `400px`（`md`）/ `430px`（`lg`）可折叠；预览子栏提供「新标签页打开」与「重跑沙箱」；移动端 `< 768px` 支持顶部「协作流 / 工作区」切换；右侧滑出 `HistoryDrawer`（`max-w-4xl`）支持行级红绿 Diff 与一键版本切换。

## Tokens
- 深炭黑分层画布：`#07080A` / `#09090B`（底层画布与预览区）→ `#0A0B0E`（主面板与代码浏览）→ `#0D0E12`（顶栏、侧栏、输入底栏、抽屉）→ `#101116`（卡片与输入框）→ `#14161D`（悬停与激活态）。
- 边框与文本：`border-zinc-800` / `border-zinc-800/80`；主文本 `#F4F4F5`（`zinc-100`）、次文本 `zinc-300~400`、弱文本 `zinc-500~600`；6px 暗色自定义滚动条（`#27272A` / hover `#3F3F46`）。
- 语义与角色色：
  - `Blue`（`blue-600` / `blue-400`）：主按钮、进行中、Follow Mode 激活外框、阶段 `02 Full-Stack Engineer`；
  - `Purple`（`purple-500/20` / `purple-300`）：阶段 `01 PM & Architect` 与 `PlanCard` 审批态；
  - `Emerald`（`emerald-500/15` / `emerald-300`）：通过、版本徽标、预置示例、阶段 `03 QA & Self-Eval`、Diff 新增行；
  - `Amber`（`amber-500/15` / `amber-200`）：降级警告、待确认态、45s 长等待升级提示；
  - `Rose`（`rose-600` / `#1B1214` / `rose-300`）：运行异常 `Issue Report`、未通过门禁、Diff 删除行。
- 字体：IBM Plex Sans（`@fontsource/ibm-plex-sans` 本地打包）+ PingFang SC / Microsoft YaHei 中文兜底；IBM Plex Mono 用于编号、耗时、代码、Diff 行号与交接包。

## Shared Patterns & States
- `StageCard`：支持智能折叠节奏——当前活跃、待审批、降级或失败阶段默认展开，前置已完成或等待中阶段折叠为紧凑摘要条（可点击展开及查看 `Handoff Packet`）。
- `PlanEditor`：结构化功能勾选/行内增删编辑器，支持补充数据模型与约束并一键批准锁定（批准执行后自动接续 `02 Build → 03 QA`）。
- 多轮迭代时间线与上下文预算：
  - `IterationTurn` 与 `Snapshot` 采用 `1 : 0..N` 解耦，对话流采用「右对齐用户需求气泡 + 左对齐 Atoms Agent 回复」结构：每轮支持可折叠的 `已处理 N 步` 只读过程与方案回溯、自然语言交付总结、以及带「预览 / 查看源码 / 对比变更」直达按钮的深蓝版本交付卡；提交后清空输入框，已有产物后隐藏空白预设胶囊；
  - `Follow-up` 胶囊结合当前场景与 `01 PLAN` 动态生成 3 条不与历史重复的微调建议，点击后按当前 `Build / Plan` 模式直接发起增量迭代；
  - 首页与工作台顶部前置展示「单项目建议 3~5 轮增量迭代」与 `迭代 N / 5 轮 · 快照 X / 5 · 字符数`；第 4 轮显示蓝色轻量预警，达到 `5` 轮或单文件源码达 `16,000` 字符或触发输出窗截断时展示琥珀色软提醒横幅及「查看历史 Diff / 导出当前 .html / 新建项目继续」快捷动作，不硬阻断后续发送。
- 流式与多状态：`Follow Mode`（构建出代码自动切 `Code` 展示 SSE 流，生成完毕自动切回 `Preview` 并以 `ring-blue-500` 标示）；等待期分级提示（15s 蓝色思考提示 / 45s 琥珀色提示）；`Issue Report` 可展开全部异常堆栈、忽略、回退上一版本或一键 Resolve。
