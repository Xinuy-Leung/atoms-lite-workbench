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
  if (/看板|任务|kanban|todo|待办/.test(text)) return 'kanban';
  if (/记账|收支|账单|支出|ledger|预算/.test(text)) return 'ledger';
  if (/报名|签到|活动|参会|event/.test(text)) return 'event';
  return 'custom';
}

export function buildPresetPlan(requirement: string): Plan {
  const scenario = detectScenario(requirement);
  const preset = SCENARIOS.find((s) => s.id === scenario);
  if (preset) return structuredClone(preset.plan);
  const firstLine = requirement.split(/[。\n.!！]/)[0].trim().slice(0, 24) || '轻量记录应用';
  return {
    title: firstLine,
    summary: `围绕"${firstLine}"的轻量记录工具：录入、检索、状态切换与统计。`,
    scenario: 'custom',
    features: [
      '新增记录：标题与备注',
      '记录列表与关键字搜索',
      '标记完成 / 取消完成',
      '删除记录',
      '总数与完成数统计',
    ],
    dataModel: ['Item { id, title, note, done, createdAt }'],
    constraints: [...GLOBAL_CONSTRAINTS],
  };
}
