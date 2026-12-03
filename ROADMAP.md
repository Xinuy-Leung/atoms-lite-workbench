# Atoms-Lite Workbench ROADMAP

> 本项目进度快照源；同一事项只留一个当前状态，历史「下一步」不构成授权。

## 当前阶段

完成仓库工程化治理（G1~G6，G7 保留为后续待办），系统可运行、可观测且具备自动化基线门禁，进入笔试交付文档整理与最终复核阶段。

## 进行中

- 无

## 待办

- **G7 核心大文件模块化拆分**：逐步拆分 `src/hooks/useWorkbench.ts`（状态机/沙箱/持久化）与 `src/components/workbench/SopPanel.tsx`（时间线/卡片/输入区）。
- **端到端自动化冒烟**：基于 `playwright.config.ts` 补齐「预设触发 → 方案确认 → 应用构建 → 刷新持久化 → `/monitor` 筛选」主链路自动化 E2E 测试。
- **长期演进**：按 [docs/architecture/overview.md](docs/architecture/overview.md) 推进多文件 VFS、增量 Diff 修改与 Golden Dataset 评测。

## 阻塞与待确认

- 无

## 最近完成

- 2026-12-03 17:14：完成依赖瘦身（G6）——清理 `package.json` 中 44 个未用生产依赖与 4 个未用开发依赖（生产依赖 `56 → 12`，开发依赖 `26 → 22`），重建 `pnpm-lock.yaml` 并保持 G7（大文件拆分）在待办中不触碰核心状态机代码。
- 2026-12-03 16:55：完成仓库工程化治理（G1~G5）——重写项目级 [AGENTS.md](AGENTS.md) 消除与全局规范的冲突，建立 [ROADMAP.md](ROADMAP.md) 与 `docs/` 分层文档结构并刷新 [README.md](README.md)；清理 `.mgx/`、`prerender/`、`plugins/`、未挂载 Auth/Blog 页面及 48 个零引用 UI 组件并精简 `vite.config.ts`；新增 `tests/` 下 4 组核心纯函数单元测试并接入 `verify` 门禁。
- 2026-12-03 16:08：完成系统可观测与稳定性监控中心（`/monitor`）与三端轻量埋点接口 `/api/telemetry`（`4c13b84`），支持页面性能实采、AI 链路 TTFT/降级统计、宿主与沙箱异常流、交付卡 `👍/👎` 用户反馈及按时间/`userId`/`projectId`/来源多维筛选下钻。
- 2026-12-03 15:44：完成 Batch 1 暖炭黑视觉换肤、TopBar 双区对齐、纯本地分享弹窗、暗色构建骨架屏 `BuildingSkeleton`、单行 `Follow-up` 与 HTML Meta 清理（`d3585dd`）。
- 2026-12-03 15:18：完成 V1+ 多轮增量闭环（`IterationTurn` 与 `Snapshot` `1:N` 解耦、`Plan` 确认后自动接续 `Build → QA`、动态非重复 `Follow-up`、右用户/左 Agent 交付节奏与只读历史溯源对比，`f59bf34`）。

## 最近验证

- 2026-12-03 17:14：`npm run verify` 全量通过（G1~G6 治理后 `tsc --noEmit` + `tsc -p tsconfig.app.json --noEmit`、`eslint`、`node --test` 11/11 单测全过、`vite build` 主包 208.91 kB、`check:docs` 11 项环境变量一致）。
- 2026-12-03 16:57：`npm run verify` 全量通过（`tsc --noEmit` + `tsc -p tsconfig.app.json --noEmit`、`eslint`、`node --test` 11/11 单元测试全过、`vite build` 主包降至 208.91 kB、`check:docs` 11 项环境变量一致）；`git diff --check`、根文档占位符与 `dist/index.html` 洁净检查通过；`ego-browser` 实测「启动台 → 秒开示例工作台 → `/monitor` 监控中心」零控制台异常且 DOM 无 `data-mgx-*` 注入属性。
- 2026-12-03 16:02：`npm run verify`（`tsc`、`eslint`、`vite build`、`check:docs`）与 `ego-browser` 端到端实测通过（`/monitor` 双视图与反馈链路零控制台报错）。
