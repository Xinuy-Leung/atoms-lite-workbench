import assert from 'node:assert/strict';
import test from 'node:test';
import { checkStructure, evaluateAssertions, instrumentHtml } from '../src/lib/sandbox.ts';

const VALID_HTML = '<!DOCTYPE html><html><head><style>body{margin:0}</style></head><body><button>ok</button><script>console.log(1)</script></body></html>';

test('instrumentHtml 在 head 后首位置注入唯一 runId 探针', () => {
  const instrumented = instrumentHtml(VALID_HTML, 'run_test_123');
  assert.match(instrumented, /<head><script>/);
  assert.match(instrumented, /run_test_123/);
});

test('checkStructure 验证结构完整性并拦截外部 CDN 引用', () => {
  assert.equal(checkStructure(VALID_HTML).ok, true);

  const missingBody = '<!DOCTYPE html><html><head><style></style></head><script></script></html>';
  assert.equal(checkStructure(missingBody).ok, false);

  const externalImport = '<!DOCTYPE html><html><head><style>@import url("https://fonts.example.com/a.css");</style></head><body><script></script></body></html>';
  assert.equal(checkStructure(externalImport).ok, false);
});

test('evaluateAssertions 覆盖通过、报错、交互元素不足与超时分支', () => {
  const passAll = evaluateAssertions(VALID_HTML, [], 4, 180);
  assert.ok(passAll.every((a) => a.status === 'pass'));

  const withErr = evaluateAssertions(VALID_HTML, [{ message: 'ReferenceError: x' }], 4, 180);
  assert.equal(withErr.find((a) => a.id === 'runtime')?.status, 'fail');

  const lowInteractive = evaluateAssertions(VALID_HTML, [], 1, 120);
  assert.equal(lowInteractive.find((a) => a.id === 'interactive')?.status, 'fail');

  const timeout = evaluateAssertions(VALID_HTML, [], null, null);
  assert.equal(timeout.find((a) => a.id === 'runtime')?.status, 'fail');
  assert.equal(timeout.find((a) => a.id === 'interactive')?.status, 'fail');
});
