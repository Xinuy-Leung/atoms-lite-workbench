import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractHtml,
  extractPlan,
  extractPlanDetailed,
  guardScripts,
  normalizeStepRequest,
} from '../api/_lib/agentStepCore.ts';

test('normalizeStepRequest 校验与默认值填充', () => {
  assert.equal(normalizeStepRequest(null), null);
  assert.equal(normalizeStepRequest([]), null);
  assert.equal(normalizeStepRequest({ stepType: 'invalid' }), null);

  const valid = normalizeStepRequest({
    stepType: 'plan',
    requirement: '做一个轻量记账看板',
    context: 'invalid-context',
  });
  assert.deepEqual(valid, {
    stepType: 'plan',
    requirement: '做一个轻量记账看板',
    context: {},
  });
});

test('extractPlan 支持标准 JSON 与 fenced Markdown 提取及失败诊断', () => {
  const fenced = [
    '<think>internal reasoning</think>',
    '```json',
    JSON.stringify({
      title: '轻量看板',
      summary: '三列任务看板',
      scenario: 'kanban',
      features: ['新建任务', '状态流转'],
      dataModel: ['Task { id, title, status }'],
      constraints: ['单文件内联'],
      followUps: ['支持筛选', '支持筛选', '导出 CSV'],
    }),
    '```',
  ].join('\n');

  const plan = extractPlan(fenced, '团队任务看板');
  assert.ok(plan);
  assert.equal(plan.title, '轻量看板');
  assert.equal(plan.scenario, 'kanban');
  assert.deepEqual(plan.followUps, ['支持筛选', '导出 CSV']);

  const failed = extractPlanDetailed('no json here', '需求', 'length');
  assert.equal(failed.plan, null);
  assert.match(failed.error, /finish=length/);
});

test('extractHtml 仅保留干净单文件 HTML 并拦截外链 CDN', () => {
  const validRaw = '```html\n<!DOCTYPE html><html><head><style>body{}</style></head><body><script>console.log(1)</script></body></html>\n```';
  const extracted = extractHtml(validRaw);
  assert.ok(extracted);
  assert.match(extracted, /^<!DOCTYPE html>/i);

  const cdnRaw = '<!DOCTYPE html><html><head><script src="https://cdn.example.com/a.js"></script><style></style></head><body><script></script></body></html>';
  assert.equal(extractHtml(cdnRaw), null);

  const missingScript = '<!DOCTYPE html><html><head><style></style></head><body>hi</body></html>';
  assert.equal(extractHtml(missingScript), null);
});

test('guardScripts 将内联脚本移至 body 末尾并包裹异常兜底', () => {
  const input = '<!DOCTYPE html><html><head><script>initApp();</script></head><body><div id="app"></div></body></html>';
  const output = guardScripts(input);
  assert.ok(!output.includes('<head><script>'));
  assert.match(output, /DOMContentLoaded/);
  assert.match(output, /initApp\(\);[\s\S]*<\/body>/);
});
