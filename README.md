# Atoms-Lite Workbench (`atoms-lite-workbench`)

轻量 AI Native 应用生成与自愈工作台。无需登录注册，首屏直达启动台与研发工作台，通过三阶段 SOP（`01 PM & Architect → 02 Full-Stack Engineer → 03 QA & Self-Eval`）将自然语言需求转化为可交互单文件 HTML+CSS+JS 应用，并具备多轮增量迭代、沙箱自愈、版本 Diff 追溯与系统稳定性监控能力。

- **目标对标官网**：https://atoms.dev/
- **线上验证地址**：https://atoms.yueheng.online/

## 核心特性

- **启动台与工作台双层结构**：左侧工作区项目列表支持新建/切换/删除与状态指示；主工作台提供「秒开成品示例（免等待预览克隆）」、空白专注输入框与 3 列精选模板卡片（联动 `Build / Plan` 模式）。
- **多轮增量迭代与可控交接**：采用 `IterationTurn` 与 `Snapshot` `1:N` 解耦；`Plan` 模式下确认功能清单与数据模型后自动接续 `Build → QA`；对话流按「右对齐用户需求 + 左对齐 Atoms Agent 交付总结与版本卡」展示，支持历史轮次只读回溯、动态去重 `Follow-up` 微调胶囊及第 4/5 轮上下文预算软引导。
- **同源无状态代理与流式保活**：大模型请求经 `/api/agent/step` 转发（支持 SSE 实时流式输出、`reasoning` 过滤与 `: keepalive` 保活），`LLM_API_KEY` 仅保存在服务端环境变量；未配置密钥、超时或格式异常时平滑降级本地预设引擎并中止盲目推进。
- **沙箱监控、有限次自愈与门禁**：`<iframe>` `srcDoc` 注入唯一 `runId`，上报首屏耗时 `renderMs` 与运行时报错；自动自愈上限 `2` 次，并执行「结构完整性 / 运行时零报错 / 交互元素就绪」3 条零 Token 确定性门禁。
- **版本快照、行级 Diff 与本地分享**：`localStorage` 250ms 防抖持久化与配额超限自动淘汰（单项目上限 5 个快照），支持 `HistoryDrawer` 行级红绿 Diff 对比、一键回退、独立 `.html` 导出、源码复制及新标签页预览。
- **系统可观测与稳定性监控中心（`/monitor`）**：独立采集宿主页性能（TTFB / DOM Ready / 路由渲染耗时 / Long Task）、AI 链路 TTFT 与降级率、宿主与沙箱运行时异常及交付卡 `👍 / 👎` 用户反馈；提供「产品运营与反馈」和「研发稳定性与性能」双视角，支持按时间、`userId`、`projectId`、来源下钻筛选，并异步上报服务端 `/api/telemetry` 结构化日志。

## 技术栈

- **前端**：React 18 + Vite 5 + TypeScript + Tailwind CSS + Radix Tooltip + Sonner + Lucide Icons
- **服务端无状态接口**：Vite Dev 中间件 / 腾讯云 EdgeOne Pages Functions（`functions/api/`） / Vercel Serverless（`api/`）

## 本地开发

```bash
# 1. 安装依赖（推荐使用 pnpm，亦可用 npm）
pnpm install

# 2. 复制环境变量模板并按需填写大模型密钥（未配置时自动降级本地预设引擎）
cp .env.example .env.local

# 3. 启动开发服务器（默认监听 http://localhost:3000）
pnpm run dev
```

常用校验命令：

```bash
pnpm run test         # 运行核心纯函数单元测试（node:test）
pnpm run lint         # ESLint 静态检查
pnpm run check:docs   # 校验代码环境变量与 .env.example / README.md 一致性
pnpm run verify       # 全量执行 tsc + eslint + test + build + check:docs
```

## 环境变量说明

参考 [.env.example](./.env.example)：

| 变量名 | 说明 | 默认值 |
| --- | --- | --- |
| `LLM_API_KEY` | 服务端大模型 API 密钥（仅服务端读取，严禁使用 `VITE_` 前缀） | 空（触发本地降级） |
| `LLM_BASE_URL` | OpenAI 兼容接口地址 | `https://api.openai.com/v1` |
| `LLM_MODEL` | 默认模型名称 | `gpt-4o-mini` |
| `LLM_PLAN_MODEL` | `01 PM` 阶段专用模型覆盖（可选） | 回退 `LLM_MODEL` |
| `LLM_BUILD_MODEL` | `02 Engineer` 阶段专用模型覆盖（可选） | 回退 `LLM_MODEL` |
| `LLM_FIX_MODEL` | `03 QA` 自愈修复专用模型覆盖（可选） | 回退 `LLM_MODEL` |
| `LLM_TIMEOUT_MS` | 单步请求硬超时毫秒数（可选，范围 `3000`–`300000`） | `plan` 25000 / `build` & `fix` 75000 |
| `LLM_MAX_TOKENS` | 单步最大输出 Token 限制（可选，范围 `512`–`65536`） | 不限制（由模型默认决定） |
| `LLM_REASONING_EFFORT` | 推理深度参数 `reasoning_effort`（可选，如 `low`） | 不传 |
| `LLM_DISABLE_THINKING` | 设为 `true` 时向上游传递 `thinking: { type: 'disabled' }`（可选） | 不传 |
| `SITE_URL` | 构建生成 `sitemap.xml` 时使用的站点域名（可选） | `https://atoms.yueheng.online` |

## 部署到腾讯云 EdgeOne Pages

1. 将代码推送至 GitHub 仓库（`.gitignore` 已自动排除 `.env.local`、`node_modules/`、`dist/`、`.tmp/` 等敏感或临时目录）。
2. 在腾讯云 EdgeOne Pages 控制台关联该 GitHub 仓库：
   - **构建命令**：`pnpm install && pnpm run build`
   - **输出目录**：`dist`
   - **边缘/云函数**：仓库已内置 [functions/api/agent/step.ts](./functions/api/agent/step.ts) 与 [functions/api/telemetry.ts](./functions/api/telemetry.ts)
3. 在控制台「环境变量」中添加 `LLM_API_KEY`、`LLM_BASE_URL`、`LLM_MODEL`（按需配置 `LLM_TIMEOUT_MS`）后触发部署即可。

## 相关文档

- [项目规范](AGENTS.md)
- [项目进度与验证快照](ROADMAP.md)
- [产品需求说明](docs/product/prd.md)
- [视觉与交互设计规范](docs/product/design.md)
- [系统架构概览](docs/architecture/overview.md)
