# Atoms-Lite Workbench (`atoms-lite-workbench`)

轻量 AI Native 应用生成与自愈工作台。无需登录注册，支持通过结构化三阶段 SOP（`01 PM & Architect → 02 Full-Stack Engineer → 03 QA & Self-Eval`）将自然语言需求或内置预设场景转化为可交互的单文件 HTML+CSS+JS 应用，并在受控沙箱中完成实时预览、错误自愈与版本快照回退。

- **目标对标官网**：https://atoms.dev/
- **线上验证地址**：https://atoms.yueheng.online/

## 核心特性

- **开箱即用**：零登录拦截，内置「团队轻量任务看板」「个人收支记账助手」「活动报名与签到管理页」3 个预设场景，默认开启「自动推进 01→02→03」一键跑通。
- **结构化交接与可控微调**：每阶段保留可折叠的 `Handoff Packet` 交接包与手动微调/锁定/局部重跑入口；降级时左栏阶段卡片同步显示琥珀色「已降级」状态与原因。
- **同源无状态代理与流式保活**：所有大模型请求经 `/api/agent/step` 转发（支持 SSE 实时流式输出与 `: keepalive` 心跳保活），`LLM_API_KEY` 仅保存在服务端环境变量中；未配置密钥、超时或格式不可用时平滑降级至本地引擎，并在异常时熔断中止盲目推进。
- **沙箱监控、有限次自愈与门禁**：`<iframe>` `srcDoc` 注入唯一 `runId`，上报首屏渲染耗时 `renderMs` 与运行时异常；自动触发最多 2 次定向自愈修复，并执行「结构完整性 / 运行时零报错 / 交互元素就绪」3 条确定性门禁。
- **本地持久化与快照淘汰**：`localStorage` 250ms 防抖持久化与配额超限自动裁剪重试，单项目最多保留最近 5 个不可变快照，支持源码查看与 `.html` 导出。

## 技术栈

- React 18 + Vite 5 + TypeScript + Tailwind CSS + shadcn/ui
- 同源无状态代理：Vite Dev 中间件 / 腾讯云 EdgeOne Pages Functions（`functions/api/agent/step.ts`） / Vercel Serverless（`api/agent/step.ts`）

## 本地开发

```bash
# 1. 安装依赖（推荐使用 pnpm，亦可用 npm）
pnpm install

# 2. 复制环境变量模板并按需填写大模型密钥（未配置时自动降级本地预设引擎）
cp .env.example .env.local

# 3. 启动开发服务器（默认监听 http://localhost:3000）
pnpm run dev
```

常用验证命令：

```bash
npx tsc --noEmit
npx tsc -p tsconfig.app.json --noEmit
pnpm run lint
pnpm run build
pnpm run check:docs   # 校验代码环境变量与文档一致
pnpm run verify       # 汇总执行类型检查、lint、build 与文档核对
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

1. 将代码推送至 GitHub 仓库（`.gitignore` 已自动排除 `.env.local`、`node_modules/`、`dist/` 等敏感或构建目录）。
2. 在腾讯云 EdgeOne Pages 控制台关联该 GitHub 仓库：
   - **构建命令**：`pnpm install && pnpm run build`（或 `npm install && npm run build`）
   - **输出目录**：`dist`
   - **边缘/云函数**：仓库已内置 [functions/api/agent/step.ts](./functions/api/agent/step.ts)
3. 在控制台「环境变量」中添加 `LLM_API_KEY`、`LLM_BASE_URL`、`LLM_MODEL`（按需配置 `LLM_TIMEOUT_MS`）后触发部署即可。
