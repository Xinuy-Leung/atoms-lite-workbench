import { buildPresetPlan } from './presets';
import { renderApp } from './appTemplates';
import type { AgentStepRequest, AgentStepResult, HandoffPacket, Plan, Project } from './types';

export const PROVIDER = 'local-preset';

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

/**
 * Executes one SOP step. The workbench runs fully client-side, so every step is served by the
 * deterministic local preset engine (plan presets + single-file HTML generators).
 */
export async function runAgentStep(req: AgentStepRequest): Promise<AgentStepResult> {
  if (req.stepType === 'plan') {
    await delay(700);
    return { stepType: 'plan', plan: buildPresetPlan(req.requirement), provider: PROVIDER, notes: '已生成结构化方案' };
  }
  const plan = req.context.plan ?? buildPresetPlan(req.requirement);
  if (req.stepType === 'build') {
    await delay(900);
    return { stepType: 'build', code: renderApp(plan), provider: PROVIDER, notes: '已生成单文件应用' };
  }
  await delay(800);
  const attempt = req.context.attempt ?? 1;
  if (attempt <= 1 && req.context.code) {
    return {
      stepType: 'fix',
      code: guardScripts(req.context.code),
      provider: PROVIDER,
      notes: '定向修复：脚本延后至 DOM 就绪并加入异常降级',
    };
  }
  return { stepType: 'fix', code: renderApp(plan), provider: PROVIDER, notes: '深度修复：按锁定方案重建应用' };
}

export function planHandoff(project: Project): HandoffPacket {
  return {
    goal: project.requirement || '（尚未填写需求）',
    lockedConstraints: ['输出结构化方案：标题 / 摘要 / 功能 / 数据模型 / 约束', '方案需经用户确认后锁定'],
    upstreamSummary: '用户原始需求（无上游产物）',
  };
}

export function buildHandoff(plan: Plan | null): HandoffPacket {
  return {
    goal: plan ? `${plan.title}：${plan.summary}` : '等待 PM 方案确认',
    lockedConstraints: plan ? plan.constraints : [],
    upstreamSummary: plan
      ? `已确认方案 · ${plan.features.length} 项功能 · 数据模型 ${plan.dataModel.join('；')}`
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
