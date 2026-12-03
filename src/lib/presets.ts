import type { Plan, ScenarioId } from './types';

export const GLOBAL_CONSTRAINTS = [
  '单文件交付：HTML + CSS + JS 全部内联',
  '禁止引用任何外部 CDN、字体或图片',
  '数据持久化需在沙箱受限时降级为内存存储',
  '移动端 390px 宽度下可用',
];

export interface ScenarioPreset {
  id: Exclude<ScenarioId, 'custom'>;
  name: string;
  requirement: string;
  plan: Plan;
}

export const SCENARIOS: ScenarioPreset[] = [
  {
    id: 'kanban',
    name: '团队轻量任务看板',
    requirement:
      '为 5–10 人的小团队做一个轻量任务看板：任务分为待办 / 进行中 / 已完成三列，可新增任务并指定负责人与优先级，任务可在列之间流转、可删除，顶部显示各列计数。',
    plan: {
      title: '团队轻量任务看板',
      summary: '三列看板，支持任务新建、负责人与优先级标注、跨列流转与删除，实时统计。',
      scenario: 'kanban',
      features: [
        '新建任务：标题、负责人、优先级（高/中/低）',
        '三列看板：待办 / 进行中 / 已完成',
        '任务卡片左右流转与删除',
        '顶部各列计数与完成率',
        '按负责人筛选',
      ],
      dataModel: ['Task { id, title, owner, priority, status, createdAt }'],
      constraints: [...GLOBAL_CONSTRAINTS],
    },
  },
  {
    id: 'ledger',
    name: '个人收支记账助手',
    requirement:
      '做一个个人收支记账助手：可录入收入或支出（金额、分类、备注、日期），展示本月收入、支出与结余，按分类汇总支出占比，支持删除记录。',
    plan: {
      title: '个人收支记账助手',
      summary: '快速记一笔收入或支出，自动汇总本月结余与支出分类占比。',
      scenario: 'ledger',
      features: [
        '记一笔：类型、金额、分类、备注、日期',
        '本月收入 / 支出 / 结余概览',
        '支出分类占比条形图',
        '流水列表与删除',
        '按类型筛选流水',
      ],
      dataModel: ['Entry { id, type, amount, category, note, date }'],
      constraints: [...GLOBAL_CONSTRAINTS],
    },
  },
  {
    id: 'event',
    name: '活动报名与签到管理页',
    requirement:
      '做一个活动报名与签到管理页：参会者填写姓名、手机号、所属单位报名，生成签到码；管理员可按签到码或姓名搜索并完成签到，显示报名人数、签到人数与签到率。',
    plan: {
      title: '活动报名与签到管理页',
      summary: '报名生成签到码，现场按码或姓名签到，实时统计签到率。',
      scenario: 'event',
      features: [
        '报名表单：姓名、手机号、单位（含校验）',
        '自动生成 4 位签到码',
        '按签到码 / 姓名搜索并签到、撤销签到',
        '报名数、签到数、签到率统计',
        '参会名单与状态筛选',
      ],
      dataModel: ['Attendee { id, name, phone, org, code, checkedIn, checkedAt }'],
      constraints: [...GLOBAL_CONSTRAINTS],
    },
  },
];

export function detectScenario(requirement: string): ScenarioId {
  const text = requirement.toLowerCase();
  if (/番茄|倒计时|计时器|pomodoro|换算|单位|converter|打卡|habit|笔记|书签|备忘/.test(text)) {
    return 'custom';
  }
  if (/记账|收支|账单|记一笔|预算|ledger/.test(text)) return 'ledger';
  if (/三列看板|任务看板|任务流转|kanban|团队.*任务/.test(text)) return 'kanban';
  if (/报名.*签到|签到.*报名|签到码|活动报名/.test(text)) return 'event';
  return 'custom';
}

function extractCustomTitle(requirement: string): string {
  const cleaned = requirement
    .replace(/\*\*/g, '')
    .trim()
    .replace(/^(?:请帮我|帮我|请)?(?:做|制作|生成|构建|开发|设计|写)?一个/, '')
    .replace(/应用$|工具$|页面$|系统$/, '')
    .trim();
  const head = cleaned.split(/[：:。.\n!！]/)[0]?.trim() ?? '';
  return (head || '轻量交互应用').slice(0, 22);
}

function extractCustomFeatures(requirement: string): string[] {
  const raw = requirement.replace(/\*\*/g, '').replace(/^[^：:]+[：:]/, '');
  const parts = raw
    .split(/[，,、;；。\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 4 && s.length <= 36);
  const unique = Array.from(new Set(parts)).slice(0, 5);
  if (unique.length >= 2) return unique;
  return [
    '核心交互操作与状态切换',
    '新增与管理记录项',
    '实时统计关键指标',
    '本地持久化与重置支持',
  ];
}

export function buildPresetPlan(requirement: string): Plan {
  const scenario = detectScenario(requirement);
  const preset = SCENARIOS.find((s) => s.id === scenario);
  if (preset) {
    if (requirement.trim() === preset.requirement.trim()) {
      return structuredClone(preset.plan);
    }
    const customTitle = extractCustomTitle(requirement);
    const customFeatures = extractCustomFeatures(requirement);
    return {
      ...structuredClone(preset.plan),
      title: customTitle || preset.plan.title,
      features: customFeatures.length >= 2 ? customFeatures : [...preset.plan.features],
    };
  }

  const title = extractCustomTitle(requirement);
  const features = extractCustomFeatures(requirement);
  const isTimer = /番茄|倒计时|计时|pomodoro|专注/i.test(requirement);
  const isConverter = /换算|单位|converter/i.test(requirement);

  return {
    title,
    summary: `围绕「${title}」构建的轻量单文件工具（兜底方案）。`,
    scenario: 'custom',
    features,
    dataModel: isTimer
      ? ['Session { mode, secondsLeft, running, completedPomodoros, focusMinutes }', 'TodoItem { id, title, done, createdAt }']
      : isConverter
        ? ['Unit { type, key, label, ratioToBase }', 'ConversionState { type, amount, fromUnit, toUnit, result }']
        : ['PlanSpec { title, summary, features, dataModel }'],
    constraints: [...GLOBAL_CONSTRAINTS],
  };
}

const FOLLOW_UP_POOL: Record<'kanban' | 'ledger' | 'event' | 'timer' | 'custom', string[]> = {
  kanban: [
    '补充按关键字搜索与负责人/优先级组合筛选',
    '新增任务编辑弹窗、截止日期与逾期高亮',
    '增加任务拖拽换列或一键归档已完成卡片',
    '支持看板数据导出 JSON / Markdown 周报',
    '补充浅色/白色主题切换与紧凑卡片视图',
    '强化表单校验、空列引导与本地存储兜底',
  ],
  ledger: [
    '增加预算上限设置与超支预警进度条',
    '补充按月份筛选与关键字搜索流水记录',
    '支持账单流水导出 CSV 与导入恢复',
    '增加收支趋势折线或月度对比统计卡',
    '补充浅色/白色主题切换与分类图标优化',
    '强化金额输入校验、空状态引导与删除确认',
  ],
  event: [
    '支持参会名单批量导入与导出签到表 CSV',
    '新增按单位分组统计与签到二维码预览',
    '补充签到成功音效反馈与大屏签到播报条',
    '支持修改报名信息与已签到状态二次确认',
    '补充浅色/白色主题切换与移动端单手签到',
    '强化手机号格式校验与重复报名防呆提示',
  ],
  timer: [
    '增加训练阶段 Web Audio 提示音与静音开关',
    '支持保存多套自定义间歇训练方案并一键切换',
    '补充历史训练完成记录与本周累计时长统计',
    '增加浅色/白色主题切换与全屏大字专注模式',
    '补充键盘快捷键（空格暂停/R 重置）与防误触锁',
    '强化参数边界校验、空记录引导与存储异常兜底',
  ],
  custom: [
    '补充关键字实时搜索与多维度状态筛选',
    '新增浅色/白色主题切换与排版细节优化',
    '增加核心记录编辑、清空确认与数据导出 JSON',
    '补充操作统计概览卡与快捷键盘操作支持',
    '优化 390px 移动端单列布局与触控按钮间距',
    '强化表单输入校验提示、空状态引导与存储兜底',
  ],
};

const TOPIC_KEYWORDS = [
  '搜索',
  '筛选',
  '白色主题',
  '浅色',
  '深色',
  '主题',
  '导出',
  'csv',
  'json',
  '移动端',
  '390px',
  '空状态',
  '校验',
  '预算',
  '拖拽',
  '归档',
  '统计',
  '图表',
  '提示音',
  '语音',
  '快捷键',
  '编辑',
  '二维码',
  '历史',
  '记录',
];

function normalizeText(s: string): string {
  return s.toLowerCase().replace(/[\s，,。.;；:：!！?？、\-_/（）()「」]+/g, '');
}

function isRedundantFollowUp(candidate: string, usedPrompts: string[]): boolean {
  const normCand = normalizeText(candidate);
  if (!normCand) return true;
  for (const used of usedPrompts) {
    const normUsed = normalizeText(used);
    if (!normUsed) continue;
    if (normUsed.includes(normCand) || normCand.includes(normUsed)) return true;
    const candLow = candidate.toLowerCase();
    const usedLow = used.toLowerCase();
    for (const kw of TOPIC_KEYWORDS) {
      if (candLow.includes(kw) && usedLow.includes(kw)) {
        return true;
      }
    }
  }
  return false;
}

/** Resolves 3 non-redundant, context-aware follow-up prompts for the current project turn. */
export function resolveFollowUps(
  scenario: ScenarioId,
  plan: Plan | null,
  usedPrompts: string[],
): string[] {
  const combinedText = `${plan?.title ?? ''} ${plan?.summary ?? ''} ${(plan?.features ?? []).join(' ')} ${usedPrompts.join(' ')}`;
  const poolKey: keyof typeof FOLLOW_UP_POOL =
    scenario !== 'custom'
      ? scenario
      : /tabata|计时|倒计时|番茄|间歇|timer|pomodoro/i.test(combinedText)
        ? 'timer'
        : 'custom';

  const result: string[] = [];
  const seen = [...usedPrompts];

  const tryPush = (raw: string) => {
    const cleaned = raw.trim().replace(/^[+＋•\-\d.\s]+/, '');
    if (!cleaned || result.length >= 3) return;
    if (result.some((item) => normalizeText(item) === normalizeText(cleaned))) return;
    if (isRedundantFollowUp(cleaned, seen)) return;
    result.push(cleaned);
    seen.push(cleaned);
  };

  for (const item of plan?.followUps ?? []) {
    tryPush(item);
  }
  for (const item of FOLLOW_UP_POOL[poolKey]) {
    tryPush(item);
  }
  for (const item of FOLLOW_UP_POOL.custom) {
    tryPush(item);
  }

  return result.slice(0, 3);
}
