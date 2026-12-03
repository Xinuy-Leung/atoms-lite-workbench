import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';

const ROOT = resolve(process.cwd());
const CODE_DIRS = ['api', 'functions', 'src'];
const SINGLE_FILES = ['vite.config.ts'];
const CODE_EXTS = new Set(['.ts', '.tsx', '.mts', '.mjs', '.js', '.jsx']);
const ENV_REF_RE = /\b(?:env|process\.env)\.(LLM_[A-Z0-9_]+|SITE_URL)\b/g;

function collectFiles(dirPath, out) {
  if (!existsSync(dirPath)) return;
  for (const entry of readdirSync(dirPath)) {
    if (entry === 'node_modules' || entry === 'dist' || entry.startsWith('.')) continue;
    const full = join(dirPath, entry);
    const st = statSync(full);
    if (st.isDirectory()) collectFiles(full, out);
    else if (CODE_EXTS.has(extname(entry))) out.push(full);
  }
}

function scanCodeEnvVars() {
  const files = [];
  for (const dir of CODE_DIRS) collectFiles(join(ROOT, dir), files);
  for (const file of SINGLE_FILES) {
    const full = join(ROOT, file);
    if (existsSync(full)) files.push(full);
  }
  const found = new Set();
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(ENV_REF_RE)) {
      found.add(match[1]);
    }
  }
  return [...found].sort();
}

function parseEnvExampleKeys(filePath) {
  const content = readFileSync(filePath, 'utf8');
  const keys = new Set();
  for (const line of content.split(/\r?\n/)) {
    const m = line.match(/^\s*#?\s*([A-Z][A-Z0-9_]+)\s*=/);
    if (m) keys.add(m[1]);
  }
  return keys;
}

function warnIfHandoffStale() {
  try {
    const raw = execSync('git status --porcelain', { cwd: ROOT, encoding: 'utf8' });
    const changed = raw
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => line.slice(3).trim());
    if (!changed.length) return;
    const touchedCore = changed.some(
      (f) => f.startsWith('api/') || f.startsWith('functions/') || f.startsWith('src/hooks/') || f === 'src/lib/types.ts',
    );
    const touchedHandoff = changed.includes('handoff.md');
    if (touchedCore && !touchedHandoff) {
      console.warn('[check:docs] 提示：检测到 api/functions/hooks/types 有未提交改动，提交前请确认是否需同步更新 handoff.md');
    }
  } catch {
    // Non-git environment or git unavailable; skip hint.
  }
}

const codeVars = scanCodeEnvVars();
const envExamplePath = join(ROOT, '.env.example');
const readmePath = join(ROOT, 'README.md');

const envExampleKeys = parseEnvExampleKeys(envExamplePath);
const readmeText = readFileSync(readmePath, 'utf8');

const missingInEnvExample = codeVars.filter((k) => !envExampleKeys.has(k));
const missingInReadme = codeVars.filter((k) => !readmeText.includes(`\`${k}\``));

if (missingInEnvExample.length || missingInReadme.length) {
  if (missingInEnvExample.length) {
    console.error(`[check:docs] .env.example 缺少环境变量声明：${missingInEnvExample.join(', ')}`);
  }
  if (missingInReadme.length) {
    console.error(`[check:docs] README.md 缺少环境变量说明：${missingInReadme.join(', ')}`);
  }
  process.exit(1);
}

warnIfHandoffStale();
console.log(`[check:docs] OK — 已核对 ${codeVars.length} 个环境变量与 .env.example / README.md 一致`);
