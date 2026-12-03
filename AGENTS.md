# Atoms-Lite Workbench 项目规范

## 项目定位

React 18 + Vite 5 + TypeScript + Tailwind CSS + 无状态边缘代理（Vercel / EdgeOne Pages）的 AI Native 应用生成与监控工作台。功能与部署手册见 [README.md](README.md)。

## 核心目录与关键入口

```text
atoms-lite-workbench/
├── api/            # Vercel Serverless 路由与双端共享核心 (_lib/)
├── functions/      # EdgeOne Pages 边缘函数入口
├── src/            # 前端 React 应用与状态机
├── tests/          # 纯函数单元测试（Node 22 原生 node:test）
├── scripts/        # 文档与环境变量一致性门禁脚本
└── docs/           # 现行产品/架构文档及历史归档
```

关键修改入口：
- 核心状态机与沙箱自愈：[src/hooks/useWorkbench.ts](src/hooks/useWorkbench.ts)
- 核心类型契约真源：[src/lib/types.ts](src/lib/types.ts)
- 大模型流式代理与 JSON/HTML 容错：[api/_lib/agentStepCore.ts](api/_lib/agentStepCore.ts)
- 监控埋点与多维统计：[src/lib/telemetry.ts](src/lib/telemetry.ts)、[src/pages/Monitor.tsx](src/pages/Monitor.tsx)

## 文档入口

- 进度、待办与验证快照：[ROADMAP.md](ROADMAP.md)
- 产品需求与设计规范：[docs/product/prd.md](docs/product/prd.md)、[docs/product/design.md](docs/product/design.md)
- 系统架构与取舍：[docs/architecture/overview.md](docs/architecture/overview.md)

## 约定与技术禁区

- 跨端运行时禁区：`api/_lib/` 同时被 `functions/api/`（EdgeOne 边缘运行时）和 `api/`（Vercel）引用，**严禁在 `api/_lib/` 中使用 `node:fs`、`node:path` 等 Node 专属 API**，仅使用标准 Web API（`fetch`、`ReadableStream`、`TextEncoder` 等）。
- 单测边界禁区：`tests/` 通过 Node 22 原生类型剥离与 `tests/ts-resolve.mjs` 执行，**仅允许导入纯 TS 逻辑模块，禁止直接导入含 JSX / React / 浏览器 DOM 的模块**。
- 契约与状态防崩：修改 [src/lib/types.ts](src/lib/types.ts) 或 [src/lib/telemetry.ts](src/lib/telemetry.ts) 字段须保持本地已有 `localStorage` 数据向后兼容；`localStorage` 写入必包 `try/catch`，单项目快照上限 `MAX_SNAPSHOTS = 5`。
- 沙箱防死循环：`<iframe>` 通信严格校验唯一 `runId`，自动自愈上限 `MAX_FIXES = 2`；无密钥或上游异常时须平滑降级至本地预设引擎。
- 环境变量门禁：任何 `LLM_*` 或 `SITE_URL` 增删改必须同步更新 `.env.example` 与 `README.md`，由 `scripts/check-docs.mjs` 强制拦截。

## 项目红线

- 零登录拦截：首屏直达启动台与工作台，严禁引入登录、注册或鉴权拦截页。
- 密钥与网络隔离：`LLM_API_KEY` 仅允许在服务端代理读取，严禁使用 `VITE_` 前缀暴露到前端；工作台与生成的沙箱 HTML 严禁引用海外外部 CDN。

## 强制开发门禁与验证命令

本地开发（监听 `http://localhost:3000`）：

```bash
pnpm install && pnpm run dev
```

每次代码变动后必须按范围执行对应门禁（未通过不得宣称完成）：
- **局部纯函数改动**（仅改动 `api/_lib/`、`src/lib/sandbox.ts`、`src/lib/telemetry.ts` 或 `tests/`）：必跑定向单测：
  ```bash
  pnpm run test
  ```
- **跨模块改动、改动 `api/` / `functions/` / `src/hooks/` / 路由配置，或准备提交前**：必跑全量门禁（`tsc` + `eslint` + `test` + `vite build` + `check:docs`）：
  ```bash
  pnpm run verify
  ```