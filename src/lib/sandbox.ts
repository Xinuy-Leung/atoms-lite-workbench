import type { Assertion, RuntimeError } from './types';

export const SANDBOX_CHANNEL = '__atomsLite';

export interface SandboxMessage {
  [SANDBOX_CHANNEL]: true;
  runId: string;
  type: 'error' | 'ready';
  payload: { message?: string; source?: string; interactive?: number; renderMs?: number };
}

function monitorScript(runId: string): string {
  return `<script>(function(){var R=${JSON.stringify(runId)};function s(t,d){try{parent.postMessage({${SANDBOX_CHANNEL}:true,runId:R,type:t,payload:d},"*")}catch(e){}}
window.onerror=function(m,src,l){s("error",{message:String(m||"Script error"),source:(src?"":"inline")+":"+(l||0)});};
window.addEventListener("unhandledrejection",function(e){var r=e.reason;s("error",{message:"Unhandled rejection: "+(r&&r.message?r.message:String(r))});});
window.addEventListener("load",function(){setTimeout(function(){var q=document.querySelectorAll("button,input,select,textarea,a[href],[data-action]");var ms=typeof performance!=="undefined"&&typeof performance.now==="function"?Math.max(0,Math.round(performance.now())):0;s("ready",{interactive:q.length,renderMs:ms});},250);});})();</script>`;
}

/** Injects the error monitor as the very first script so it precedes app code. */
export function instrumentHtml(code: string, runId: string): string {
  const monitor = monitorScript(runId);
  if (/<head[^>]*>/i.test(code)) return code.replace(/<head[^>]*>/i, (m) => `${m}${monitor}`);
  return monitor + code;
}

export function checkStructure(code: string): { ok: boolean; detail: string } {
  const required: [RegExp, string][] = [
    [/<!doctype html>/i, 'DOCTYPE'],
    [/<html[\s>]/i, '<html>'],
    [/<head[\s>]/i, '<head>'],
    [/<body[\s>]/i, '<body>'],
    [/<style[\s>]/i, '内联 <style>'],
    [/<script[\s>]/i, '内联 <script>'],
  ];
  const missing = required.filter(([re]) => !re.test(code)).map(([, n]) => n);
  const externalTag = /<(script|link|img|iframe|source|video|audio)[^>]+(src|href)\s*=\s*["']?(https?:)?\/\//i.test(code);
  const externalCssImport = /@import\s+(?:url\s*\(\s*)?["']?(?:https?:)?\/\//i.test(code);
  const externalCssUrl = /url\(\s*["']?(?:https?:)?\/\/[^)]*\)/i.test(code);
  if (missing.length) return { ok: false, detail: `缺少：${missing.join('、')}` };
  if (externalTag || externalCssImport || externalCssUrl) {
    return { ok: false, detail: '检测到外部资源引用（CDN / @import / url() / iframe 远程地址）' };
  }
  return { ok: true, detail: '文档骨架完整，样式与脚本全部内联，无外部引用' };
}

export const MIN_INTERACTIVE = 3;

export function evaluateAssertions(
  code: string,
  errors: RuntimeError[],
  interactive: number | null,
  renderMs: number | null = null,
): Assertion[] {
  const structure = checkStructure(code);
  const renderNote = renderMs !== null ? `（首屏 ${renderMs} ms）` : '';
  return [
    {
      id: 'structure',
      name: '结构完整性',
      status: structure.ok ? 'pass' : 'fail',
      detail: structure.detail,
    },
    {
      id: 'runtime',
      name: '运行时零报错',
      status: errors.length === 0 && interactive !== null ? 'pass' : 'fail',
      detail:
        interactive === null
          ? '沙箱未在超时时间内完成加载'
          : errors.length === 0
            ? `未捕获到 window.onerror / unhandledrejection${renderNote}`
            : `捕获 ${errors.length} 条运行时错误${renderNote}`,
    },
    {
      id: 'interactive',
      name: '交互元素就绪',
      status: interactive !== null && interactive >= MIN_INTERACTIVE ? 'pass' : 'fail',
      detail:
        interactive === null
          ? '未收到就绪信号'
          : `检测到 ${interactive} 个可交互元素（阈值 ≥ ${MIN_INTERACTIVE}）`,
    },
  ];
}

export function pendingAssertions(): Assertion[] {
  return [
    { id: 'structure', name: '结构完整性', status: 'pending', detail: '等待构建产物' },
    { id: 'runtime', name: '运行时零报错', status: 'pending', detail: '等待沙箱运行' },
    { id: 'interactive', name: '交互元素就绪', status: 'pending', detail: '等待就绪信号' },
  ];
}
