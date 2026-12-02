import { renderApp } from '../../src/lib/appTemplates';
import { GLOBAL_CONSTRAINTS, buildPresetPlan, detectScenario } from '../../src/lib/presets';
import type { AgentStepRequest, AgentStepResult, Plan, ScenarioId, StepType } from '../../src/lib/types';

export interface AgentStepResponse extends AgentStepResult {
  durationMs: number;
}

export type ServerEnv = Record<string, string | undefined>;

const DEFAULT_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_MODEL = 'gpt-4o-mini';
const DEFAULT_PLAN_TIMEOUT_MS = 25_000;
const DEFAULT_CODE_TIMEOUT_MS = 35_000;
const VALID_SCENARIOS = new Set<ScenarioId>(['kanban', 'ledger', 'event', 'custom']);
const VALID_STEPS = new Set<StepType>(['plan', 'build', 'fix']);

/** Moves inline app scripts to the end of <body> and wraps them in DOMContentLoaded + try/catch guards. */
export function guardScripts(code: string): string {
  const scripts: string[] = [];
  const stripped = code.replace(/<script>([\s\S]*?)<\/script>/gi, (_m, body: string) => {
    scripts.push(body);
    return '';
  });
  const guarded = scripts
    .map(
      (body) =>
        `<script>document.addEventListener("DOMContentLoaded",function(){try{${body}\n}catch(e){var b=document.createElement("div");b.textContent="已降级运行："+e.message;b.style.cssText="padding:8px 12px;background:#fff4e5;color:#7a4b00;font:13px sans-serif";document.body.prepend(b);}});</script>`,
    )
    .join('\n');
  return /<\/body>/i.test(stripped) ? stripped.replace(/<\/body>/i, `${guarded}</body>`) : stripped + guarded;
}

function getEnv(env?: ServerEnv): ServerEnv {
  if (env) return env;
  if (typeof process !== 'undefined' && process.env) return process.env;
  return {};
}

function resolveEndpoint(rawBaseUrl?: string): string {
  const base = (rawBaseUrl || DEFAULT_BASE_URL).trim().replace(/\/+$/, '');
  return base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
}

function resolveTimeoutMs(stepType: StepType, rawTimeout?: string): number {
  const parsed = rawTimeout ? Number(rawTimeout) : NaN;
  if (Number.isFinite(parsed) && parsed >= 3000 && parsed <= 120_000) {
    return Math.round(parsed);
  }
  return stepType === 'plan' ? DEFAULT_PLAN_TIMEOUT_MS : DEFAULT_CODE_TIMEOUT_MS;
}

function stripThinking(raw: string): string {
  return raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean);
}

/** Tolerantly extracts and validates a Plan JSON object from raw LLM text. */
export function extractPlan(raw: string, requirement: string): Plan | null {
  const cleaned = stripThinking(raw);
  const candidates: string[] = [cleaned];

  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) candidates.push(fenceMatch[1].trim());

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(cleaned.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const parsed = JSON.parse(candidate) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;

      const title = typeof parsed.title === 'string' ? parsed.title.trim() : '';
      const features = toStringArray(parsed.features);
      if (!title || features.length === 0) continue;

      const summary =
        typeof parsed.summary === 'string' && parsed.summary.trim()
          ? parsed.summary.trim()
          : `${title} 结构化实现方案`;
      const rawScenario = typeof parsed.scenario === 'string' ? (parsed.scenario.trim() as ScenarioId) : 'custom';
      const scenario = VALID_SCENARIOS.has(rawScenario) ? rawScenario : detectScenario(requirement);
      const dataModel = toStringArray(parsed.dataModel);
      const constraints = toStringArray(parsed.constraints);

      return {
        title,
        summary,
        scenario,
        features,
        dataModel: dataModel.length > 0 ? dataModel : ['Item { id, title, status, createdAt }'],
        constraints: constraints.length > 0 ? constraints : [...GLOBAL_CONSTRAINTS],
      };
    } catch {
      // Try next extraction candidate.
    }
  }

  return null;
}

/** Tolerantly extracts a self-contained single-file HTML document and rejects external CDN references. */
export function extractHtml(raw: string): string | null {
  const cleaned = stripThinking(raw);
  const fenceMatch = cleaned.match(/```(?:html)?\s*([\s\S]*?)```/i);
  const source = fenceMatch?.[1] ? fenceMatch[1].trim() : cleaned;

  const doctypeIdx = source.search(/<!doctype\s+html/i);
  const htmlStartIdx = doctypeIdx !== -1 ? doctypeIdx : source.search(/<html[\s>]/i);
  if (htmlStartIdx === -1) return null;

  const htmlEndMatch = /<\/html>/i.exec(source.slice(htmlStartIdx));
  const sliced = htmlEndMatch
    ? source.slice(htmlStartIdx, htmlStartIdx + htmlEndMatch.index + htmlEndMatch[0].length)
    : source.slice(htmlStartIdx);

  const html = /^<!doctype\s+html/i.test(sliced) ? sliced : `<!DOCTYPE html>\n${sliced}`;

  const hasRequiredTags =
    /<html[\s>]/i.test(html) &&
    /<head[\s>]/i.test(html) &&
    /<body[\s>]/i.test(html) &&
    /<style[\s>]/i.test(html) &&
    /<script[\s>]/i.test(html);
  if (!hasRequiredTags) return null;

  const hasExternalTag = /<(script|link|img|iframe)[^>]+(src|href)\s*=\s*["']?(https?:)?\/\//i.test(html);
  const hasExternalCss = /@import\s+(?:url\s*\(\s*)?["']?https?:\/\//i.test(html) || /url\(\s*["']?https?:\/\//i.test(html);
  const hasIframe = /<iframe[\s>]/i.test(html);
  if (hasExternalTag || hasExternalCss || hasIframe) return null;

  return html;
}

function buildMessages(req: AgentStepRequest): Array<{ role: 'system' | 'user'; content: string }> {
  const handoff = req.context?.handoff;
  const handoffBlock = handoff
    ? `\n上游交接摘要：${handoff.upstreamSummary}\n目标：${handoff.goal}\n锁定约束：\n- ${handoff.lockedConstraints.join('\n- ')}`
    : '';

  if (req.stepType === 'plan') {
    const inferredScenario = detectScenario(req.requirement);
    return [
      {
        role: 'system',
        content: [
          '你是资深 AI Native 产品架构师（PM & Architect）。请将用户需求转化为结构化 JSON 实施规格。',
          '只输出合法 JSON 对象，不要输出任何额外说明或 Markdown 以外的文字。',
          'JSON 必须严格包含以下字段：',
          '- title: string（简明中文应用标题）',
          '- summary: string（一句话产品摘要）',
          '- scenario: "kanban" | "ledger" | "event" | "custom"',
          '- features: string[]（3~6 项可落地的核心功能）',
          '- dataModel: string[]（1~3 条实体模型定义）',
          '- constraints: string[]（包含单文件内联、零外部 CDN、沙箱内存降级、390px 移动端适配）',
        ].join('\n'),
      },
      {
        role: 'user',
        content: `用户需求：${req.requirement}\n推断场景参考：${inferredScenario}${handoffBlock}`,
      },
    ];
  }

  const plan = req.context?.plan ?? buildPresetPlan(req.requirement);
  const scaffoldRules = [
    '必须遵循以下 First-Pass 工程脚手架约束：',
    '1. 只输出完整的单文件 HTML5 文档（以 <!DOCTYPE html> 开头，以 </html> 结尾），不要输出任何额外解释文字。',
    '2. 使用语义化 HTML 结构（<header>、<main>、<section> 等），包含 <meta name="viewport" content="width=device-width, initial-scale=1.0">，在 390px 移动端宽度下布局正常、不横向溢出。',
    '3. 所有样式内联在一个 <style> 标签内，使用 :root CSS Variables 统一管理颜色、边框与间距，禁止引用任何外部 CDN、外链 CSS/JS/字体/图片、@import 或 <iframe>。',
    '4. 所有交互脚本内联在 <body> 底部单一 <script> 标签内，采用集中状态对象 + 容器级事件委托（禁止内联 onclick 字符串拼接），对所有用户输入执行 HTML 转义防止 XSS。',
    '5. 完善处理空状态展示、表单校验与数值/除零边界。',
    '6. 数据持久化读写 localStorage 必须包裹 try/catch，在沙箱受限或配额异常时自动降级为内存存储。',
  ].join('\n');

  if (req.stepType === 'build') {
    return [
      {
        role: 'system',
        content: `你是资深全栈工程师（Full-Stack Engineer）。请严格依据已确认方案构建可直接在受控 iframe srcDoc 中运行的中文交互式单文件网页应用。\n${scaffoldRules}`,
      },
      {
        role: 'user',
        content: `原始需求：${req.requirement}\n已锁定方案 JSON：\n${JSON.stringify(plan, null, 2)}${handoffBlock}`,
      },
    ];
  }

  const errors = (req.context?.errors ?? [])
    .map((err, idx) => `${idx + 1}. ${err.message}${err.source ? ` (${err.source})` : ''}`)
    .join('\n');

  return [
    {
      role: 'system',
      content: `你是资深 QA 与前端修复工程师。请根据报错信息与锁定方案修复给定的单文件 HTML 应用，并输出完整修复后的单文件 HTML 文档。\n${scaffoldRules}\n7. 确保所有 DOM 查询有空值保护，初始化逻辑在 DOM 就绪后安全执行，修复全部运行时与结构问题。`,
    },
    {
      role: 'user',
      content: [
        `第 ${req.context?.attempt ?? 1} 次自愈修复`,
        `原始需求：${req.requirement}`,
        `锁定方案：\n${JSON.stringify(plan, null, 2)}`,
        `运行时/质检报错：\n${errors || '未知运行时异常'}`,
        handoffBlock,
        `当前源码：\n${req.context?.code || '（空源码，请按锁定方案重建）'}`,
      ]
        .filter(Boolean)
        .join('\n\n'),
    },
  ];
}

function buildFallbackResponse(req: AgentStepRequest, reason: string, startedAt: number): AgentStepResponse {
  const durationMs = Math.max(1, Date.now() - startedAt);
  const requirement = typeof req.requirement === 'string' ? req.requirement : '';

  if (req.stepType === 'plan') {
    return {
      stepType: 'plan',
      plan: buildPresetPlan(requirement),
      provider: 'local-preset',
      notes: `${reason}，已降级生成结构化预设方案`,
      tokens: 0,
      fallback: true,
      durationMs,
    };
  }

  const plan = req.context?.plan ?? buildPresetPlan(requirement);
  if (req.stepType === 'build') {
    return {
      stepType: 'build',
      code: renderApp(plan),
      provider: 'local-preset',
      notes: `${reason}，已降级生成单文件应用模板`,
      tokens: 0,
      fallback: true,
      durationMs,
    };
  }

  const attempt = req.context?.attempt ?? 1;
  if (attempt <= 1 && req.context?.code) {
    return {
      stepType: 'fix',
      code: guardScripts(req.context.code),
      provider: 'local-preset',
      notes: `${reason}，已降级执行定向脚本防护`,
      tokens: 0,
      fallback: true,
      durationMs,
    };
  }

  return {
    stepType: 'fix',
    code: renderApp(plan),
    provider: 'local-preset',
    notes: `${reason}，已降级按锁定方案重建应用`,
    tokens: 0,
    fallback: true,
    durationMs,
  };
}

function extractTokens(payload: unknown): number | undefined {
  if (!payload || typeof payload !== 'object') return undefined;
  const usage = (payload as Record<string, unknown>).usage;
  if (!usage || typeof usage !== 'object') return undefined;
  const u = usage as Record<string, unknown>;
  if (typeof u.total_tokens === 'number' && Number.isFinite(u.total_tokens)) {
    return u.total_tokens;
  }
  const promptTokens = typeof u.prompt_tokens === 'number' ? u.prompt_tokens : 0;
  const completionTokens = typeof u.completion_tokens === 'number' ? u.completion_tokens : 0;
  const sum = promptTokens + completionTokens;
  return sum > 0 ? sum : undefined;
}

export function normalizeStepRequest(raw: unknown): AgentStepRequest | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const stepType = obj.stepType as StepType;
  if (!VALID_STEPS.has(stepType)) return null;

  return {
    stepType,
    requirement: typeof obj.requirement === 'string' ? obj.requirement : '',
    context: obj.context && typeof obj.context === 'object' && !Array.isArray(obj.context)
      ? (obj.context as AgentStepRequest['context'])
      : {},
  };
}

/**
 * Stateless server-side handler for `/api/agent/step`.
 * Never throws uncaught exceptions: missing key, upstream timeout, network error,
 * or unusable LLM output all degrade cleanly with `fallback: true`.
 */
export async function handleAgentStep(rawBody: unknown, customEnv?: ServerEnv): Promise<AgentStepResponse> {
  const startedAt = Date.now();
  const req = normalizeStepRequest(rawBody) ?? {
    stepType: 'plan',
    requirement: '',
    context: {},
  };

  const env = getEnv(customEnv);
  const apiKey = env.LLM_API_KEY?.trim();
  if (!apiKey) {
    return buildFallbackResponse(req, '服务端未配置 LLM_API_KEY', startedAt);
  }

  const endpoint = resolveEndpoint(env.LLM_BASE_URL);
  const model = env.LLM_MODEL?.trim() || DEFAULT_MODEL;
  const timeoutMs = resolveTimeoutMs(req.stepType, env.LLM_TIMEOUT_MS);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: req.stepType === 'plan' ? 0.2 : 0.3,
        messages: buildMessages(req),
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return buildFallbackResponse(req, `上游模型返回 HTTP ${response.status}`, startedAt);
    }

    const data = (await response.json()) as Record<string, unknown>;
    const choices = Array.isArray(data.choices) ? data.choices : [];
    const first = choices[0] as Record<string, unknown> | undefined;
    const message = first?.message as Record<string, unknown> | undefined;
    const content = typeof message?.content === 'string' ? message.content : '';

    if (!content.trim()) {
      return buildFallbackResponse(req, '上游模型返回内容为空', startedAt);
    }

    const tokens = extractTokens(data);
    const provider = `llm:${model}`;
    const durationMs = Math.max(1, Date.now() - startedAt);

    if (req.stepType === 'plan') {
      const plan = extractPlan(content, req.requirement);
      if (!plan) {
        return buildFallbackResponse(req, '模型返回方案 JSON 格式不可用', startedAt);
      }
      return {
        stepType: 'plan',
        plan,
        provider,
        notes: `已通过 ${model} 生成结构化方案`,
        tokens,
        fallback: false,
        durationMs,
      };
    }

    const code = extractHtml(content);
    if (!code) {
      return buildFallbackResponse(req, '模型返回 HTML 骨架不完整或含外部资源', startedAt);
    }

    return {
      stepType: req.stepType,
      code,
      provider,
      notes: req.stepType === 'build' ? `已通过 ${model} 生成单文件应用` : `已通过 ${model} 完成自愈修复`,
      tokens,
      fallback: false,
      durationMs,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return buildFallbackResponse(req, isAbort ? `模型请求超时（>${timeoutMs}ms）` : '模型代理请求异常', startedAt);
  } finally {
    clearTimeout(timer);
  }
}
