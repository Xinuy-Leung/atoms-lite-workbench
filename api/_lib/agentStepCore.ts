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
const DEFAULT_CODE_TIMEOUT_MS = 75_000;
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
  if (Number.isFinite(parsed) && parsed >= 3000 && parsed <= 300_000) {
    return Math.round(parsed);
  }
  return stepType === 'plan' ? DEFAULT_PLAN_TIMEOUT_MS : DEFAULT_CODE_TIMEOUT_MS;
}

type EdgeOneFetchInit = RequestInit & {
  eo?: {
    timeoutSetting?: {
      connectTimeout?: number;
      readTimeout?: number;
      writeTimeout?: number;
    };
  };
};

function sanitizeErrorText(raw: string): string {
  return raw
    .replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]')
    .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, '[REDACTED]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

function formatErrorDetail(err: unknown): { errorType: string; summary: string } {
  const isAbort = err instanceof Error && err.name === 'AbortError';
  const errorType = isAbort ? 'timeout' : err instanceof Error && err.name ? err.name : 'unknown_error';
  const msg = err instanceof Error ? sanitizeErrorText(err.message) : sanitizeErrorText(String(err));
  const summary = msg && msg !== errorType ? `${errorType}: ${msg}` : errorType;
  return { errorType, summary };
}

function logDiagnostic(info: {
  stepType: StepType;
  model: string;
  durationMs: number;
  status: number | null;
  errorType: string;
  detail?: string;
}): void {
  console.warn('[agentStepCore] fallback:', info);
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
    '输出约束（务必紧凑精炼、加快生成速度）：',
    '1. 仅输出完整单文件 HTML5（<!DOCTYPE html> 至 </html>），禁止额外说明或代码注释。',
    '2. 语义结构 + viewport meta（390px 移动端可用）；全部 CSS 放单一 <style>（使用 :root 变量），全部 JS 放 <body> 底部单一 <script>。',
    '3. 严禁任何外部 CDN、外链脚本/样式/字体/图片、@import 或 <iframe>。',
    '4. 使用集中状态 + 容器事件委托，对动态文本做 HTML 转义；处理空状态、表单校验与边界值。',
    '5. localStorage 读写必须 try/catch 包裹并在受限时降级内存对象。',
  ].join('\n');

  if (req.stepType === 'build') {
    return [
      {
        role: 'system',
        content: `全栈前端工程师：按锁定方案输出紧凑、零注释、可直接运行的中文单文件网页应用。\n${scaffoldRules}`,
      },
      {
        role: 'user',
        content: `需求：${req.requirement}\n方案：\n${JSON.stringify(plan)}${handoffBlock}`,
      },
    ];
  }

  const errors = (req.context?.errors ?? [])
    .map((err, idx) => `${idx + 1}. ${err.message}${err.source ? ` (${err.source})` : ''}`)
    .join('\n');

  return [
    {
      role: 'system',
      content: `QA 修复工程师：根据报错与锁定方案修复并输出紧凑、零注释的完整单文件 HTML。\n${scaffoldRules}\n6. DOM 查询加空值保护并确保初始化安全。`,
    },
    {
      role: 'user',
      content: [
        `第 ${req.context?.attempt ?? 1} 次修复`,
        `需求：${req.requirement}`,
        `方案：${JSON.stringify(plan)}`,
        `报错：\n${errors || '未知运行时异常'}`,
        handoffBlock,
        `当前源码：\n${req.context?.code || '（空源码，请按方案重建）'}`,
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

function parseNonStreamJson(raw: string): { content: string; tokens?: number } {
  const data = JSON.parse(raw) as Record<string, unknown>;
  const choices = Array.isArray(data.choices) ? data.choices : [];
  const first = choices[0] as Record<string, unknown> | undefined;
  const message = first?.message as Record<string, unknown> | undefined;
  const content = typeof message?.content === 'string' ? message.content : '';
  return { content, tokens: extractTokens(data) };
}

function consumeSseLine(
  line: string,
  parts: string[],
  onTokens: (t: number) => void,
): boolean {
  const trimmed = line.replace(/\r$/, '').trim();
  if (!trimmed || trimmed.startsWith(':')) return false;
  if (!trimmed.startsWith('data:')) return false;

  const payload = trimmed.slice(5).trim();
  if (!payload) return false;
  if (payload === '[DONE]') return true;

  try {
    const chunk = JSON.parse(payload) as Record<string, unknown>;
    const choices = Array.isArray(chunk.choices) ? chunk.choices : [];
    const first = choices[0] as Record<string, unknown> | undefined;
    const delta = first?.delta as Record<string, unknown> | undefined;
    const message = first?.message as Record<string, unknown> | undefined;
    const piece =
      typeof delta?.content === 'string'
        ? delta.content
        : typeof message?.content === 'string'
          ? message.content
          : '';
    if (piece) parts.push(piece);
    const chunkTokens = extractTokens(chunk);
    if (chunkTokens !== undefined) onTokens(chunkTokens);
  } catch {
    // Ignore malformed or partial keep-alive SSE payloads.
  }
  return false;
}

async function readUpstreamResponse(response: Response): Promise<{ content: string; tokens?: number }> {
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (!response.body) {
    return parseNonStreamJson(await response.text());
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parts: string[] = [];
  let buffer = '';
  let tokens: number | undefined;
  let isSse = contentType.includes('text/event-stream');
  let doneSignal = false;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    if (!isSse && !contentType.includes('application/json')) {
      const head = buffer.trimStart();
      if (head.startsWith('data:') || head.startsWith('event:') || head.startsWith(':')) {
        isSse = true;
      }
    }

    if (isSse) {
      let idx = buffer.indexOf('\n');
      while (idx !== -1) {
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 1);
        if (consumeSseLine(line, parts, (t) => { tokens = t; })) {
          doneSignal = true;
          break;
        }
        idx = buffer.indexOf('\n');
      }
      if (doneSignal) {
        await reader.cancel().catch(() => undefined);
        break;
      }
    }
  }

  buffer += decoder.decode();
  if (isSse) {
    if (!doneSignal && buffer.trim()) {
      consumeSseLine(buffer, parts, (t) => { tokens = t; });
    }
    return { content: parts.join(''), tokens };
  }

  return parseNonStreamJson(buffer);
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
  const model = env.LLM_MODEL?.trim() || DEFAULT_MODEL;
  if (!apiKey) {
    logDiagnostic({
      stepType: req.stepType,
      model,
      durationMs: Math.max(1, Date.now() - startedAt),
      status: null,
      errorType: 'missing_api_key',
    });
    return buildFallbackResponse(req, '未配置 LLM_API_KEY', startedAt);
  }

  const endpoint = resolveEndpoint(env.LLM_BASE_URL);
  const timeoutMs = resolveTimeoutMs(req.stepType, env.LLM_TIMEOUT_MS);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const fetchInit: EdgeOneFetchInit = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: req.stepType === 'plan' ? 0.2 : 0.3,
        stream: true,
        messages: buildMessages(req),
      }),
      signal: controller.signal,
      eo: {
        timeoutSetting: {
          connectTimeout: 10_000,
          readTimeout: timeoutMs,
          writeTimeout: 60_000,
        },
      },
    };
    const response = await fetch(endpoint, fetchInit);

    if (!response.ok) {
      logDiagnostic({
        stepType: req.stepType,
        model,
        durationMs: Math.max(1, Date.now() - startedAt),
        status: response.status,
        errorType: 'http_error',
      });
      return buildFallbackResponse(req, `模型返回 HTTP ${response.status}（http_error）`, startedAt);
    }

    const { content, tokens } = await readUpstreamResponse(response);

    if (!content.trim()) {
      logDiagnostic({
        stepType: req.stepType,
        model,
        durationMs: Math.max(1, Date.now() - startedAt),
        status: response.status,
        errorType: 'empty_content',
      });
      return buildFallbackResponse(req, '模型返回为空（empty_content）', startedAt);
    }

    const provider = `llm:${model}`;
    const durationMs = Math.max(1, Date.now() - startedAt);

    if (req.stepType === 'plan') {
      const plan = extractPlan(content, req.requirement);
      if (!plan) {
        logDiagnostic({
          stepType: req.stepType,
          model,
          durationMs,
          status: response.status,
          errorType: 'invalid_plan_json',
        });
        return buildFallbackResponse(req, '方案 JSON 解析失败（invalid_plan_json）', startedAt);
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
      logDiagnostic({
        stepType: req.stepType,
        model,
        durationMs,
        status: response.status,
        errorType: 'invalid_html_output',
      });
      return buildFallbackResponse(req, 'HTML 结构校验失败（invalid_html_output）', startedAt);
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
    const { errorType, summary } = formatErrorDetail(err);
    logDiagnostic({
      stepType: req.stepType,
      model,
      durationMs: Math.max(1, Date.now() - startedAt),
      status: null,
      errorType,
      detail: summary,
    });
    const reason =
      errorType === 'timeout'
        ? `模型超时（>${timeoutMs}ms, timeout）`
        : `模型请求异常（${summary}）`;
    return buildFallbackResponse(req, reason, startedAt);
  } finally {
    clearTimeout(timer);
  }
}
