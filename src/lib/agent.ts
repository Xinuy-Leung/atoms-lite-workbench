import { buildPresetPlan } from './presets';
import { renderApp } from './appTemplates';
import { recordAgentStep } from './telemetry';
import type { AgentStepRequest, AgentStepResult, HandoffPacket, Plan, Project } from './types';

export const PROVIDER = 'local-preset';
const CLIENT_TIMEOUT_MS = 85_000;

export interface AgentStepProgress {
  chars: number;
  reasoningChars: number;
  elapsedMs: number;
  code: string;
  message: string;
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Moves inline app scripts to the end of <body> and guards them so DOM lookups and thrown errors cannot break the page. */
function guardScripts(code: string): string {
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

async function localFallback(req: AgentStepRequest, reason?: string, tokens = 0): Promise<AgentStepResult> {
  await delay(260);

  if (req.stepType === 'plan') {
    const plan = req.context.basePlan
      ? mergeIncrementalPlan(req.context.basePlan, req.requirement)
      : buildPresetPlan(req.requirement);
    return {
      stepType: 'plan',
      plan,
      provider: PROVIDER,
      notes: req.context.basePlan
        ? reason || '已保留原方案并合并增量诉求'
        : reason || '已生成结构化方案',
      tokens,
      fallback: true,
    };
  }

  const plan = req.context.plan ?? buildPresetPlan(req.requirement);
  if (req.stepType === 'build') {
    return {
      stepType: 'build',
      code: renderApp(plan),
      provider: PROVIDER,
      notes: reason || '已生成兜底应用骨架',
      tokens,
      fallback: true,
    };
  }

  const attempt = req.context.attempt ?? 1;
  if (attempt <= 1 && req.context.code) {
    return {
      stepType: 'fix',
      code: guardScripts(req.context.code),
      provider: PROVIDER,
      notes: reason || '定向修复：脚本延后至 DOM 就绪并加入异常降级',
      tokens,
      fallback: true,
    };
  }

  return {
    stepType: 'fix',
    code: renderApp(plan),
    provider: PROVIDER,
    notes: reason || '深度修复：按锁定方案重建兜底骨架',
    tokens,
    fallback: true,
  };
}

function isValidProxyResult(stepType: AgentStepRequest['stepType'], data: Partial<AgentStepResult>): boolean {
  if (stepType === 'plan') {
    return Boolean(data.plan && typeof data.plan.title === 'string' && Array.isArray(data.plan.features) && data.plan.features.length > 0);
  }
  return typeof data.code === 'string' && data.code.trim().length > 0;
}

function classifyHttpError(status: number, rawBody: string): string {
  const snippet = rawBody.replace(/\s+/g, ' ').trim().slice(0, 100);
  if (status === 545) {
    return `EdgeOne 边缘脚本中断（HTTP 545: ${snippet || 'Error return from script'}），已切换本地兜底`;
  }
  if (status === 504 || status === 524) {
    return `边缘网关响应超时（HTTP ${status}），已切换本地兜底`;
  }
  if (status === 502 || status === 503) {
    return `边缘网关连接异常（HTTP ${status}），已切换本地兜底`;
  }
  return `代理返回 HTTP ${status}${snippet ? `（${snippet}）` : ''}，已切换本地兜底`;
}

interface SseReadState {
  result: Partial<AgentStepResult> | null;
  chars: number;
  reasoningChars: number;
  firstByteAt: number | null;
}

async function readSseStepResult(
  body: ReadableStream<Uint8Array>,
  onProgress?: (progress: AgentStepProgress) => void,
  state?: SseReadState,
): Promise<Partial<AgentStepResult> | null> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let streamedCode = '';
  let finalResult: Partial<AgentStepResult> | null = null;

  const handleEvent = (rawEvent: string) => {
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const rawLine of rawEvent.split('\n')) {
      const line = rawLine.replace(/\r$/, '');
      if (!line || line.startsWith(':')) continue;
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (!dataLines.length) return;
    try {
      const parsed = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;
      if (eventName === 'status') {
        onProgress?.({ chars: 0, reasoningChars: 0, elapsedMs: 0, code: streamedCode, message: '已连接模型服务，等待首包响应…' });
      } else if (eventName === 'progress') {
        if (state && state.firstByteAt === null) state.firstByteAt = Date.now();
        const delta = typeof parsed.delta === 'string' ? parsed.delta : '';
        if (delta) streamedCode += delta;
        const chars = typeof parsed.chars === 'number' ? parsed.chars : streamedCode.length;
        const reasoningChars = typeof parsed.reasoningChars === 'number' ? parsed.reasoningChars : 0;
        const elapsedMs = typeof parsed.elapsedMs === 'number' ? parsed.elapsedMs : 0;
        if (state) {
          state.chars = chars;
          state.reasoningChars = reasoningChars;
        }
        const message =
          chars > 0
            ? `正在流式生成（已接收 ${chars} 字符）`
            : reasoningChars > 0
              ? `模型思考中（已接收 ${reasoningChars} 字符）…`
              : '正在连接模型服务…';
        onProgress?.({ chars, reasoningChars, elapsedMs, code: streamedCode, message });
      } else if (eventName === 'result') {
        if (state && state.firstByteAt === null) state.firstByteAt = Date.now();
        finalResult = parsed as Partial<AgentStepResult>;
        if (state) state.result = finalResult;
      }
    } catch {
      // Ignore malformed SSE event payload.
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let sep = buffer.indexOf('\n\n');
    while (sep !== -1) {
      const rawEvent = buffer.slice(0, sep);
      buffer = buffer.slice(sep + 2);
      handleEvent(rawEvent);
      sep = buffer.indexOf('\n\n');
    }
  }

  buffer += decoder.decode();
  if (buffer.trim()) handleEvent(buffer);
  return finalResult;
}

/**
 * Executes one SOP step. Requests the same-origin `/api/agent/step` proxy using SSE streaming
 * (with JSON compatibility) and transparently falls back to local scaffolds on gateway/model errors.
 */
export async function runAgentStep(
  req: AgentStepRequest,
  onProgress?: (progress: AgentStepProgress) => void,
): Promise<AgentStepResult> {
  const startedAt = Date.now();
  const sseState: SseReadState = { result: null, chars: 0, reasoningChars: 0, firstByteAt: null };
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), CLIENT_TIMEOUT_MS);

  const emitTelemetry = (res: AgentStepResult): AgentStepResult => {
    const scenarioName =
      req.context.plan?.title ||
      req.context.basePlan?.title ||
      (req.requirement.includes('任务看板')
        ? '团队轻量任务看板'
        : req.requirement.includes('记账')
          ? '个人收支记账助手'
          : req.requirement.includes('签到')
            ? '活动报名与签到管理'
            : '自由输入需求');
    recordAgentStep({
      step: req.stepType,
      durationMs: Math.max(1, Date.now() - startedAt),
      ttftMs: sseState.firstByteAt !== null ? Math.max(1, sseState.firstByteAt - startedAt) : null,
      status: res.fallback ? 'fallback' : 'ok',
      chars: res.code?.length ?? (sseState.chars || JSON.stringify(res.plan ?? '').length),
      mode: req.stepType === 'plan' ? 'plan' : 'build',
      scenario: scenarioName,
      reason: res.fallback ? res.notes : undefined,
    });
    return res;
  };

  try {
    onProgress?.({ chars: 0, reasoningChars: 0, elapsedMs: 0, code: '', message: '正在发起代理请求…' });
    const response = await fetch('/api/agent/step', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream, application/json',
      },
      body: JSON.stringify({ ...req, stream: true }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      const sec = ((Date.now() - startedAt) / 1000).toFixed(1);
      return emitTelemetry(
        await localFallback(req, `${classifyHttpError(response.status, errBody)}（耗时 ${sec}s）`),
      );
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    let data: Partial<AgentStepResult> | null = null;

    if (contentType.includes('text/event-stream') && response.body) {
      data = await readSseStepResult(response.body, onProgress, sseState);
      if (!data) {
        const sec = ((Date.now() - startedAt) / 1000).toFixed(1);
        return emitTelemetry(
          await localFallback(
            req,
            `长连接流式中断（耗时 ${sec}s，已接收正文 ${sseState.chars} 字符），可能触发云端网关时长限制`,
          ),
        );
      }
    } else {
      data = (await response.json()) as Partial<AgentStepResult>;
    }

    const tokens = typeof data.tokens === 'number' && Number.isFinite(data.tokens) ? data.tokens : undefined;

    if (data.fallback) {
      return emitTelemetry(await localFallback(req, data.notes, tokens ?? 0));
    }

    if (!isValidProxyResult(req.stepType, data)) {
      return emitTelemetry(await localFallback(req, '代理返回格式不完整，已切换本地兜底'));
    }

    return emitTelemetry({
      stepType: req.stepType,
      plan: data.plan,
      code: data.code,
      provider: data.provider || 'llm-proxy',
      notes: data.notes || '模型执行完成',
      tokens,
      fallback: false,
    });
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    const msg = err instanceof Error ? err.message : String(err);
    const sec = ((Date.now() - startedAt) / 1000).toFixed(1);
    const partialHint = sseState.chars > 0 ? `，已接收正文 ${sseState.chars} 字符` : '';
    return emitTelemetry(
      await localFallback(
        req,
        isAbort
          ? `前端请求超时（>${CLIENT_TIMEOUT_MS}ms），已切换本地兜底`
          : `长连接流式中断（耗时 ${sec}s${partialHint}：${msg}），可能触发云端网关时长限制`,
      ),
    );
  } finally {
    window.clearTimeout(timer);
  }
}

export function planHandoff(project: Project): HandoffPacket {
  const turnCount = project.turns?.length ?? 0;
  const activeSnap = project.snapshots.find((s) => s.version === project.activeVersion) ?? project.snapshots[project.snapshots.length - 1];
  const isIncremental = Boolean(activeSnap && (turnCount > 1 || project.snapshots.length > 0));
  return {
    goal: project.requirement || '（尚未填写需求）',
    lockedConstraints: ['输出结构化方案：标题 / 摘要 / 功能 / 数据模型 / 约束', '方案需经用户确认后锁定'],
    upstreamSummary: isIncremental && activeSnap
      ? `基于已有版本 v${activeSnap.version} 增量迭代（第 ${Math.max(1, turnCount)} 轮）`
      : '用户原始需求（无上游产物）',
  };
}

export function buildHandoff(plan: Plan | null, meta?: { baseVersion?: number | null; turnIndex?: number }): HandoffPacket {
  const iterSuffix =
    meta?.baseVersion !== undefined && meta?.baseVersion !== null
      ? ` · 基于 v${meta.baseVersion} 增量迭代（第 ${meta.turnIndex ?? 1} 轮）`
      : '';
  return {
    goal: plan ? `${plan.title}：${plan.summary}` : '等待 PM 方案确认',
    lockedConstraints: plan ? plan.constraints : [],
    upstreamSummary: plan
      ? `已确认方案 · ${plan.features.length} 项功能 · 数据模型 ${plan.dataModel.join('；')}${iterSuffix}`
      : '无',
  };
}

export function qaHandoff(project: Project): HandoffPacket {
  const snap = project.snapshots.find((s) => s.version === project.activeVersion);
  return {
    goal: '验证构建产物可运行、无报错且交互就绪',
    lockedConstraints: ['断言：结构完整性', '断言：运行时零报错', '断言：交互元素就绪 ≥ 3', '自愈修复上限 2 次'],
    upstreamSummary: snap
      ? `v${snap.version} ${snap.label} · ${new Blob([snap.code]).size} 字节 · ${snap.code.split('\n').length} 行`
      : '等待工程师产物',
  };
}
