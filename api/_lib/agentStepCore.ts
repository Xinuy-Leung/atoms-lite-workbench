import { renderApp } from '../../src/lib/appTemplates';
import { GLOBAL_CONSTRAINTS, buildPresetPlan, detectScenario } from '../../src/lib/presets';
import type { AgentStepRequest, AgentStepResult, Plan, ScenarioId, StepType } from '../../src/lib/types';

export interface AgentStepResponse extends AgentStepResult {
  durationMs: number;
}

export type ServerEnv = Record<string, string | undefined>;
export type AgentStepRequestPayload = AgentStepRequest & { stream?: boolean };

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

function extractCauseSummary(cause: unknown): string {
  if (!cause) return '';
  const nested =
    typeof cause === 'object' && Array.isArray((cause as { errors?: unknown[] }).errors)
      ? (cause as { errors: unknown[] }).errors[0] ?? cause
      : cause;
  if (typeof nested === 'object' && nested !== null) {
    const rec = nested as { code?: unknown; message?: unknown };
    const code = typeof rec.code === 'string' ? sanitizeErrorText(rec.code) : '';
    const msg = typeof rec.message === 'string' ? sanitizeErrorText(rec.message) : '';
    if (code && msg && !msg.includes(code)) return `${code}: ${msg}`;
    return code || msg;
  }
  return sanitizeErrorText(String(nested));
}

function formatErrorDetail(err: unknown): { errorType: string; summary: string } {
  const isAbort = err instanceof Error && err.name === 'AbortError';
  const errorType = isAbort ? 'timeout' : err instanceof Error && err.name ? err.name : 'unknown_error';
  const msg = err instanceof Error ? sanitizeErrorText(err.message) : sanitizeErrorText(String(err));
  const causeText = err instanceof Error ? extractCauseSummary((err as Error & { cause?: unknown }).cause) : '';
  const base = msg && msg !== errorType ? `${errorType}: ${msg}` : errorType;
  const summary = causeText && !base.includes(causeText) ? `${base} (${causeText})`.slice(0, 140) : base;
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
  const withoutClosed = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  if (/^<think>/i.test(withoutClosed)) {
    const fenceIdx = withoutClosed.indexOf('```');
    const braceIdx = withoutClosed.indexOf('{');
    const cutIdx = fenceIdx !== -1 ? fenceIdx : braceIdx;
    if (cutIdx > 0) return withoutClosed.slice(cutIdx).trim();
  }
  return withoutClosed;
}

function coerceStringItem(item: unknown): string {
  if (typeof item === 'string') return item.trim();
  if (item && typeof item === 'object' && !Array.isArray(item)) {
    const obj = item as Record<string, unknown>;
    const head = ['title', 'name', 'label', 'feature', 'entity']
      .map((k) => (typeof obj[k] === 'string' ? (obj[k] as string).trim() : ''))
      .find(Boolean);
    const tail = ['description', 'desc', 'detail', 'summary', 'text']
      .map((k) => (typeof obj[k] === 'string' ? (obj[k] as string).trim() : ''))
      .find(Boolean);
    if (head && tail) return `${head}：${tail}`;
    if (head || tail) return head || tail || '';
    return JSON.stringify(obj);
  }
  return '';
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map(coerceStringItem).filter(Boolean);
}

function extractBalancedJsonObjects(text: string): string[] {
  const results: string[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '{') {
      if (depth === 0) start = i;
      depth += 1;
    } else if (ch === '}' && depth > 0) {
      depth -= 1;
      if (depth === 0 && start !== -1) {
        results.push(text.slice(start, i + 1));
        start = -1;
      }
    }
  }
  return results;
}

export type PlanExtractionResult =
  | { plan: Plan }
  | { plan: null; error: string; snippet: string };

/** Tolerantly extracts and validates a Plan JSON object with diagnostic info on failure. */
export function extractPlanDetailed(
  raw: string,
  requirement: string,
  finishReason?: string,
): PlanExtractionResult {
  const cleaned = stripThinking(raw);
  const candidates: string[] = [];

  const fenceMatches = Array.from(cleaned.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi));
  for (let i = fenceMatches.length - 1; i >= 0; i -= 1) {
    const block = fenceMatches[i]?.[1]?.trim();
    if (block) candidates.push(block);
  }

  const balanced = extractBalancedJsonObjects(cleaned);
  for (let i = balanced.length - 1; i >= 0; i -= 1) {
    candidates.push(balanced[i]);
  }

  candidates.push(cleaned);

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(cleaned.slice(firstBrace, lastBrace + 1));
  }

  let lastReason = '未找到 JSON 对象';

  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const parsed = JSON.parse(candidate) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        lastReason = 'JSON 根节点非对象';
        continue;
      }

      const rawTitle =
        typeof parsed.title === 'string'
          ? parsed.title
          : typeof parsed.name === 'string'
            ? parsed.name
            : '';
      const title = rawTitle.trim();
      const features = toStringArray(parsed.features);
      if (!title) {
        lastReason = '缺少 title 字段';
        continue;
      }
      if (features.length === 0) {
        lastReason = 'features 列表为空';
        continue;
      }

      const summary =
        typeof parsed.summary === 'string' && parsed.summary.trim()
          ? parsed.summary.trim()
          : `${title} 结构化实现方案`;
      const rawScenario = typeof parsed.scenario === 'string' ? (parsed.scenario.trim() as ScenarioId) : 'custom';
      const scenario = VALID_SCENARIOS.has(rawScenario) ? rawScenario : detectScenario(requirement);
      const dataModel = toStringArray(parsed.dataModel ?? parsed.data_model ?? parsed.models);
      const constraints = toStringArray(parsed.constraints);
      const followUps = Array.from(
        new Set(toStringArray(parsed.followUps ?? parsed.follow_ups ?? parsed.suggestions)),
      ).slice(0, 4);

      return {
        plan: {
          title,
          summary,
          scenario,
          features,
          dataModel: dataModel.length > 0 ? dataModel : ['Item { id, title, status, createdAt }'],
          constraints: constraints.length > 0 ? constraints : [...GLOBAL_CONSTRAINTS],
          ...(followUps.length > 0 ? { followUps } : {}),
        },
      };
    } catch (err) {
      lastReason = err instanceof Error ? err.message : 'JSON.parse 失败';
    }
  }

  const snippet = sanitizeErrorText(cleaned).slice(0, 80);
  const meta = `${lastReason}${finishReason ? `, finish=${finishReason}` : ''}, len=${raw.length}`;
  return { plan: null, error: meta, snippet };
}

/** Tolerantly extracts and validates a Plan JSON object from raw LLM text. */
export function extractPlan(raw: string, requirement: string): Plan | null {
  const res = extractPlanDetailed(raw, requirement);
  return res.plan;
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

function buildCodePreviewSnippet(code: string, maxChars = 4000): string {
  if (code.length <= maxChars) return code;
  const head = code.slice(0, 2000);
  const tail = code.slice(-1800);
  return `${head}\n<!-- ... 中间省略 ${code.length - 3800} 字符 ... -->\n${tail}`;
}

function mergeIncrementalPlan(basePlan: Plan, requirement: string): Plan {
  const addition = requirement.trim();
  const nextFeatures =
    addition && !basePlan.features.some((f) => f.includes(addition))
      ? [...basePlan.features, `增量需求：${addition}`]
      : [...basePlan.features];
  return {
    ...basePlan,
    summary: addition ? `${basePlan.summary}（含增量：${addition.slice(0, 36)}）` : basePlan.summary,
    features: nextFeatures,
    dataModel: [...basePlan.dataModel],
    constraints: [...basePlan.constraints],
    followUps: undefined,
  };
}

function buildMessages(req: AgentStepRequest): Array<{ role: 'system' | 'user'; content: string }> {
  const handoff = req.context?.handoff;
  const handoffBlock = handoff
    ? `\n上游交接摘要：${handoff.upstreamSummary}\n目标：${handoff.goal}\n锁定约束：\n- ${handoff.lockedConstraints.join('\n- ')}`
    : '';
  const existingCode = (req.context?.code ?? '').trim();
  const basePlan = req.context?.basePlan ?? null;
  const turnsSummary = (req.context?.turnsSummary ?? []).filter(Boolean).slice(-4);
  const turnsBlock = turnsSummary.length ? `\n最近迭代记录：\n- ${turnsSummary.join('\n- ')}` : '';

  if (req.stepType === 'plan') {
    const inferredScenario = basePlan?.scenario ?? detectScenario(req.requirement);
    if (basePlan || existingCode) {
      return [
        {
          role: 'system',
          content: [
            '你是资深 AI Native 产品架构师（PM & Architect）。当前处于【已有应用的增量迭代】阶段，请直接输出更新后的最终 JSON 规格，避免思考废话。',
            '核心铁律：严禁丢弃原应用主体功能！必须在原基准方案与已有代码的基础上保留全部核心功能、数据模型与交互结构，仅将本轮增量诉求合并进 features（可扩充至 4~8 项）并同步更新 summary，保持 title 与 scenario 的连续性。',
            '只输出合法 JSON 对象，字段：title (string), summary (string), scenario ("kanban"|"ledger"|"event"|"custom"), features (string[]), dataModel (string[]), constraints (string[]), followUps (string[]，3 条紧贴当前应用主题、尚未实现的下一步增量微调建议，每条 8~18 字，严禁重复历史迭代或已有 features 中的能力)。',
          ].join('\n'),
        },
        {
          role: 'user',
          content: [
            basePlan ? `原基准方案：${JSON.stringify(basePlan)}` : '',
            turnsBlock,
            existingCode ? `当前已有源码片段：\n${buildCodePreviewSnippet(existingCode)}` : '',
            `本轮增量修改需求：${req.requirement}`,
            `参考场景：${inferredScenario}${handoffBlock}`,
          ]
            .filter(Boolean)
            .join('\n\n'),
        },
      ];
    }
    return [
      {
        role: 'system',
        content: [
          '你是资深 AI Native 产品架构师（PM & Architect）。请直接输出最终结果，避免长篇思考过程，将用户需求转化为结构化 JSON 实施规格。',
          '只输出合法 JSON 对象，不要输出任何额外说明或 Markdown 以外的文字。',
          'JSON 必须严格包含以下字段：',
          '- title: string（简明中文应用标题）',
          '- summary: string（一句话产品摘要）',
          '- scenario: "kanban" | "ledger" | "event" | "custom"',
          '- features: string[]（3~6 项可落地的核心功能）',
          '- dataModel: string[]（1~3 条实体模型定义）',
          '- constraints: string[]（包含单文件内联、零外部 CDN、沙箱内存降级、390px 移动端适配）',
          '- followUps: string[]（3 条紧贴当前应用主题、当前未包含但最值得接着迭代的微调建议，每条 8~18 字）',
        ].join('\n'),
      },
      {
        role: 'user',
        content: `用户需求：${req.requirement}\n推断场景参考：${inferredScenario}${handoffBlock}`,
      },
    ];
  }

  const plan = req.context?.plan ?? buildPresetPlan(req.requirement);
  const compactPlan = {
    title: plan.title,
    summary: plan.summary,
    features: plan.features,
    dataModel: plan.dataModel,
  };
  const scaffoldRules = [
    '输出约束（务必极致精简以控制耗时在 15 秒内；总代码控制在 60~120 行、< 4000 字符）：',
    '1. 只输出单文件 HTML5（<!DOCTYPE html> 至 </html>），禁止注释、禁止解释文字、禁止思考废话。',
    '2. 语义结构 + viewport meta（390px 可用）；全部 CSS 合并为 <=15 行的单一 <style>（含 :root 变量），全部 JS 放 <body> 底部单一 <script>。',
    '3. 严禁任何外部 CDN、外链脚本/样式/字体/图片、@import 或 <iframe>。',
    '4. 集中状态 + 容器事件委托 + HTML 转义；处理空状态与表单校验；最多预置 1~2 条示例数据。',
    '5. localStorage 读写用 try/catch 包裹，受限时自动降级内存对象。',
  ].join('\n');

  if (req.stepType === 'build') {
    if (existingCode) {
      const incrementalRules = [
        '增量迭代输出约束（总代码控制在 <= 260 行 / <= 14000 字符，零注释、零解释）：',
        '1. 必须基于【当前已有单文件 HTML 源码】做最小增量改写，100% 保留原有应用核心功能、数据结构、表单/按钮控件与既有交互逻辑（例如仅要求补充白色主题时，原有计时器/列表/校验等全部功能必须完整保留）。',
        '2. 仅围绕本轮增量修改需求与更新后锁定方案调整或新增 CSS/HTML/JS，禁止推倒重写或删减既有能力。',
        '3. 只输出完整单文件 HTML5（<!DOCTYPE html> 至 </html>），单一 <style> + <body> 底部单一 <script>，严格禁止任何外部 CDN、@import、<iframe>，localStorage 读写须用 try/catch 包裹并支持 390px 移动端。',
      ].join('\n');
      return [
        {
          role: 'system',
          content: `极简全栈工程师（增量迭代模式）：在保留原应用全部既有功能的基础上精准落地本轮改动，输出完整可运行的单文件中文 HTML 应用。\n${incrementalRules}`,
        },
        {
          role: 'user',
          content: [
            `本轮增量修改需求：${req.requirement}`,
            `更新后的锁定方案：${JSON.stringify(compactPlan)}`,
            turnsBlock,
            `当前已有完整源码：\n${existingCode}`,
          ]
            .filter(Boolean)
            .join('\n\n'),
        },
      ];
    }
    return [
      {
        role: 'system',
        content: `极简全栈工程师：按锁定方案直接输出紧凑、零注释、可立即运行的中文单文件应用。\n${scaffoldRules}`,
      },
      {
        role: 'user',
        content: `需求：${req.requirement}\n方案：${JSON.stringify(compactPlan)}`,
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

function buildFallbackResponse(
  req: AgentStepRequest,
  reason: string,
  startedAt: number,
  tokens = 0,
): AgentStepResponse {
  const durationMs = Math.max(1, Date.now() - startedAt);
  const requirement = typeof req.requirement === 'string' ? req.requirement : '';

  if (req.stepType === 'plan') {
    const plan = req.context?.basePlan
      ? mergeIncrementalPlan(req.context.basePlan, requirement)
      : buildPresetPlan(requirement);
    return {
      stepType: 'plan',
      plan,
      provider: 'local-preset',
      notes: req.context?.basePlan
        ? `${reason}，已保留原方案并合并增量诉求`
        : `${reason}，已降级生成结构化预设方案`,
      tokens,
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
      tokens,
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
      tokens,
      fallback: true,
      durationMs,
    };
  }

  return {
    stepType: 'fix',
    code: renderApp(plan),
    provider: 'local-preset',
    notes: `${reason}，已降级按锁定方案重建应用`,
    tokens,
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

function resolveModel(stepType: StepType, env: ServerEnv): string {
  const perStep =
    stepType === 'plan'
      ? env.LLM_PLAN_MODEL
      : stepType === 'build'
        ? env.LLM_BUILD_MODEL
        : env.LLM_FIX_MODEL;
  return perStep?.trim() || env.LLM_MODEL?.trim() || DEFAULT_MODEL;
}

function resolveMaxTokens(rawMaxTokens?: string): number | undefined {
  const parsed = rawMaxTokens ? Number(rawMaxTokens) : NaN;
  if (Number.isFinite(parsed) && parsed >= 512 && parsed <= 65_536) {
    return Math.round(parsed);
  }
  return undefined;
}

function extractTextField(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    return value
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object') {
          const obj = part as Record<string, unknown>;
          if (typeof obj.text === 'string') return obj.text;
          if (typeof obj.content === 'string') return obj.content;
        }
        return '';
      })
      .join('');
  }
  return '';
}

interface UpstreamReadResult {
  content: string;
  tokens?: number;
  finishReason?: string;
  reasoningChars: number;
  chunkCount: number;
  sample: string;
}

function parseNonStreamJson(raw: string): UpstreamReadResult {
  const data = JSON.parse(raw) as Record<string, unknown>;
  const choices = Array.isArray(data.choices) ? data.choices : [];
  const first = choices[0] as Record<string, unknown> | undefined;
  const message = first?.message as Record<string, unknown> | undefined;
  const content = extractTextField(message?.content) || extractTextField(first?.text);
  const reasoning = extractTextField(message?.reasoning_content) || extractTextField(message?.reasoning);
  const finishReason = typeof first?.finish_reason === 'string' ? first.finish_reason : undefined;
  return {
    content,
    tokens: extractTokens(data),
    finishReason,
    reasoningChars: reasoning.length,
    chunkCount: 1,
    sample: sanitizeErrorText(raw).slice(0, 80),
  };
}

function consumeSseLine(
  line: string,
  parts: string[],
  onTokens: (t: number) => void,
  onFinishReason: (r: string) => void,
  onReasoning: (chars: number) => void,
  onChunk: (rawPayload: string) => void,
): boolean {
  const trimmed = line.replace(/\r$/, '').trim();
  if (!trimmed || trimmed.startsWith(':')) return false;
  if (!trimmed.startsWith('data:')) return false;

  const payload = trimmed.slice(5).trim();
  if (!payload) return false;
  if (payload === '[DONE]') return true;

  onChunk(payload);
  try {
    const chunk = JSON.parse(payload) as Record<string, unknown>;
    const choices = Array.isArray(chunk.choices) ? chunk.choices : [];
    const first = choices[0] as Record<string, unknown> | undefined;
    const delta = first?.delta as Record<string, unknown> | undefined;
    const message = first?.message as Record<string, unknown> | undefined;
    const piece =
      extractTextField(delta?.content) ||
      extractTextField(message?.content) ||
      extractTextField(delta?.text) ||
      extractTextField(first?.text);
    if (piece) parts.push(piece);
    const reasoningPiece =
      extractTextField(delta?.reasoning_content) ||
      extractTextField(delta?.reasoning) ||
      extractTextField(message?.reasoning_content);
    if (reasoningPiece) onReasoning(reasoningPiece.length);
    if (typeof first?.finish_reason === 'string' && first.finish_reason) {
      onFinishReason(first.finish_reason);
    }
    const chunkTokens = extractTokens(chunk);
    if (chunkTokens !== undefined) onTokens(chunkTokens);
  } catch {
    // Ignore malformed or partial keep-alive SSE payloads.
  }
  return false;
}

interface UpstreamDeltaEvent {
  delta: string;
  chars: number;
  reasoningChars: number;
}

async function readUpstreamResponse(
  response: Response,
  onDelta?: (ev: UpstreamDeltaEvent) => void,
): Promise<UpstreamReadResult> {
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (!response.body) {
    const parsed = parseNonStreamJson(await response.text());
    if (parsed.content || parsed.reasoningChars > 0) {
      onDelta?.({ delta: parsed.content, chars: parsed.content.length, reasoningChars: parsed.reasoningChars });
    }
    return parsed;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parts: string[] = [];
  let charCount = 0;
  let reasoningChars = 0;
  let chunkCount = 0;
  let sample = '';
  let buffer = '';
  let tokens: number | undefined;
  let finishReason: string | undefined;
  let isSse = contentType.includes('text/event-stream');
  let doneSignal = false;

  const flushDelta = (prevLen: number, prevReasoning: number) => {
    if (parts.length > prevLen || reasoningChars > prevReasoning) {
      let deltaText = '';
      for (let i = prevLen; i < parts.length; i += 1) {
        deltaText += parts[i];
      }
      charCount += deltaText.length;
      onDelta?.({ delta: deltaText, chars: charCount, reasoningChars });
    }
  };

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
      const prevLen = parts.length;
      const prevReasoning = reasoningChars;
      let idx = buffer.indexOf('\n');
      while (idx !== -1) {
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 1);
        if (
          consumeSseLine(
            line,
            parts,
            (t) => { tokens = t; },
            (r) => { finishReason = r; },
            (rc) => { reasoningChars += rc; },
            (rawPayload) => {
              chunkCount += 1;
              if (!sample) sample = sanitizeErrorText(rawPayload).slice(0, 80);
            },
          )
        ) {
          doneSignal = true;
          break;
        }
        idx = buffer.indexOf('\n');
      }
      flushDelta(prevLen, prevReasoning);
      if (doneSignal) {
        await reader.cancel().catch(() => undefined);
        break;
      }
    }
  }

  buffer += decoder.decode();
  if (isSse) {
    if (!doneSignal && buffer.trim()) {
      const prevLen = parts.length;
      const prevReasoning = reasoningChars;
      consumeSseLine(
        buffer,
        parts,
        (t) => { tokens = t; },
        (r) => { finishReason = r; },
        (rc) => { reasoningChars += rc; },
        (rawPayload) => {
          chunkCount += 1;
          if (!sample) sample = sanitizeErrorText(rawPayload).slice(0, 80);
        },
      );
      flushDelta(prevLen, prevReasoning);
    }
    return { content: parts.join(''), tokens, finishReason, reasoningChars, chunkCount, sample };
  }

  const parsed = parseNonStreamJson(buffer);
  if (parsed.content || parsed.reasoningChars > 0) {
    onDelta?.({ delta: parsed.content, chars: parsed.content.length, reasoningChars: parsed.reasoningChars });
  }
  return parsed;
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

interface StepProgressEvent {
  delta: string;
  chars: number;
  reasoningChars: number;
  elapsedMs: number;
}

async function executeAgentStep(
  rawBody: unknown,
  customEnv?: ServerEnv,
  onProgress?: (ev: StepProgressEvent) => void,
): Promise<AgentStepResponse> {
  const startedAt = Date.now();
  const req = normalizeStepRequest(rawBody) ?? {
    stepType: 'plan',
    requirement: '',
    context: {},
  };

  const env = getEnv(customEnv);
  const apiKey = env.LLM_API_KEY?.trim();
  const model = resolveModel(req.stepType, env);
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
  const configuredMaxTokens = resolveMaxTokens(env.LLM_MAX_TOKENS);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const requestPayload: Record<string, unknown> = {
      model,
      temperature: req.stepType === 'plan' ? 0.2 : 0.3,
      stream: true,
      messages: buildMessages(req),
    };
    if (configuredMaxTokens !== undefined) {
      requestPayload.max_tokens = configuredMaxTokens;
    }
    if (env.LLM_REASONING_EFFORT?.trim()) {
      requestPayload.reasoning_effort = env.LLM_REASONING_EFFORT.trim();
    }
    if (env.LLM_DISABLE_THINKING === 'true') {
      requestPayload.thinking = { type: 'disabled' };
    }

    const fetchInit: EdgeOneFetchInit = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(requestPayload),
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

    const { content, tokens, finishReason, reasoningChars, chunkCount, sample } = await readUpstreamResponse(
      response,
      (ev) => {
        onProgress?.({ ...ev, elapsedMs: Math.max(1, Date.now() - startedAt) });
      },
    );

    const isIncremental = Boolean(req.context?.code?.trim());
    const overflowHint = isIncremental
      ? '；增量迭代代码量超出单次输出窗口，建议回退上一版本、导出或新开项目'
      : '';

    if (!content.trim()) {
      const diagSummary = [
        'empty_content',
        `finish=${finishReason || 'unknown'}`,
        `chunks=${chunkCount}`,
        `reasoning=${reasoningChars}字`,
        `maxTokens=${configuredMaxTokens ?? 'auto'}`,
      ].join(', ');
      logDiagnostic({
        stepType: req.stepType,
        model,
        durationMs: Math.max(1, Date.now() - startedAt),
        status: response.status,
        errorType: 'empty_content',
        detail: `${diagSummary}${sample ? ` | sample=${sample}` : ''}`,
      });
      const prefix =
        reasoningChars > 0 && finishReason === 'length'
          ? '思考内容耗尽输出上限'
          : '模型返回为空';
      return buildFallbackResponse(
        req,
        `${prefix}（${diagSummary}）${finishReason === 'length' ? overflowHint : ''}`,
        startedAt,
        tokens ?? 0,
      );
    }

    const provider = `llm:${model}`;
    const durationMs = Math.max(1, Date.now() - startedAt);

    if (req.stepType === 'plan') {
      const extracted = extractPlanDetailed(content, req.requirement, finishReason);
      if (!extracted.plan) {
        logDiagnostic({
          stepType: req.stepType,
          model,
          durationMs,
          status: response.status,
          errorType: 'invalid_plan_json',
          detail: `${extracted.error} | snippet=${extracted.snippet}`,
        });
        return buildFallbackResponse(
          req,
          `方案 JSON 解析失败（${extracted.error}${extracted.snippet ? ` | 片段: ${extracted.snippet}` : ''}）`,
          startedAt,
          tokens ?? 0,
        );
      }
      return {
        stepType: 'plan',
        plan: extracted.plan,
        provider,
        notes: `已通过 ${model} 生成结构化方案`,
        tokens,
        fallback: false,
        durationMs,
      };
    }

    const code = extractHtml(content);
    if (!code) {
      const snippet = sanitizeErrorText(content).slice(0, 60);
      logDiagnostic({
        stepType: req.stepType,
        model,
        durationMs,
        status: response.status,
        errorType: 'invalid_html_output',
        detail: `len=${content.length}${finishReason ? `, finish=${finishReason}` : ''} | snippet=${snippet}`,
      });
      return buildFallbackResponse(
        req,
        `HTML 结构校验失败（invalid_html_output, len=${content.length}${finishReason ? `, finish=${finishReason}` : ''}）${finishReason === 'length' ? overflowHint : ''}`,
        startedAt,
        tokens ?? 0,
      );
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
    const isIncremental = Boolean(req.context?.code?.trim());
    const timeoutHint =
      isIncremental && errorType === 'timeout'
        ? '；增量迭代代码量超出单次输出窗口，建议回退上一版本、导出或新开项目'
        : '';
    const reason =
      errorType === 'timeout'
        ? `模型超时（>${timeoutMs}ms, timeout）${timeoutHint}`
        : `模型请求异常（${summary}）`;
    return buildFallbackResponse(req, reason, startedAt);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Stateless server-side JSON handler for `/api/agent/step`.
 * Never throws uncaught exceptions: missing key, upstream timeout, network error,
 * or unusable LLM output all degrade cleanly with `fallback: true`.
 */
export async function handleAgentStep(rawBody: unknown, customEnv?: ServerEnv): Promise<AgentStepResponse> {
  return executeAgentStep(rawBody, customEnv);
}

function encodeSseEvent(encoder: TextEncoder, event: string, data: unknown): Uint8Array {
  return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

/**
 * Creates a throttled SSE stream that keeps edge/gateway connections alive with periodic
 * progress events and emits the final `AgentStepResponse` JSON payload under `event: result`.
 */
export function handleAgentStepStream(rawBody: unknown, customEnv?: ServerEnv): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const streamStartedAt = Date.now();
  let lastProgressAt = 0;
  let lastEmitAt = Date.now();
  let pendingDelta = '';
  let latestChars = 0;
  let latestReasoningChars = 0;
  let latestElapsedMs = 0;

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const flushProgress = () => {
        if (!pendingDelta && latestChars === 0 && latestReasoningChars === 0) return;
        const payload = {
          delta: pendingDelta,
          chars: latestChars,
          reasoningChars: latestReasoningChars,
          elapsedMs: latestElapsedMs,
        };
        pendingDelta = '';
        lastEmitAt = Date.now();
        try {
          controller.enqueue(encodeSseEvent(encoder, 'progress', payload));
        } catch {
          // Client already closed stream.
        }
      };

      const heartbeat = setInterval(() => {
        const now = Date.now();
        if (now - lastEmitAt < 3500) return;
        lastEmitAt = now;
        try {
          controller.enqueue(encoder.encode(': keepalive\n\n'));
          controller.enqueue(
            encodeSseEvent(encoder, 'progress', {
              delta: '',
              chars: latestChars,
              reasoningChars: latestReasoningChars,
              elapsedMs: now - streamStartedAt,
            }),
          );
        } catch {
          // Client closed stream.
        }
      }, 4000);

      try {
        controller.enqueue(encodeSseEvent(encoder, 'status', { phase: 'connecting' }));
        lastEmitAt = Date.now();
        const result = await executeAgentStep(rawBody, customEnv, (ev) => {
          pendingDelta += ev.delta;
          latestChars = ev.chars;
          latestReasoningChars = ev.reasoningChars;
          latestElapsedMs = ev.elapsedMs;
          const now = Date.now();
          if (now - lastProgressAt >= 350) {
            lastProgressAt = now;
            flushProgress();
          }
        });
        flushProgress();
        controller.enqueue(encodeSseEvent(encoder, 'result', result));
      } catch (err) {
        const req = normalizeStepRequest(rawBody) ?? { stepType: 'plan', requirement: '', context: {} };
        const { summary } = formatErrorDetail(err);
        const fallback = buildFallbackResponse(req, `代理流异常（${summary}）`, Date.now());
        try {
          controller.enqueue(encodeSseEvent(encoder, 'result', fallback));
        } catch {
          // Stream closed.
        }
      } finally {
        clearInterval(heartbeat);
        try {
          controller.close();
        } catch {
          // Already closed.
        }
      }
    },
  });
}
