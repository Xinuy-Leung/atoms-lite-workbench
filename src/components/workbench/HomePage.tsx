import { useState } from 'react';
import { ArrowRight, CheckCircle2, FolderKanban, Hammer, ListChecks, Plus, Sparkles, Terminal, Trash2 } from 'lucide-react';
import { SCENARIOS } from '@/lib/presets';
import type { Project } from '@/lib/types';
import { MAX_SNAPSHOTS, RECOMMENDED_MAX_TURNS, type Workbench } from '@/hooks/useWorkbench';
import { Btn } from './Btn';

interface HomePageProps {
  wb: Workbench;
  onEnterWorkspace: () => void;
}

function getProjectStatus(p: Project, isBusyProject: boolean): { label: string; dotCls: string } {
  if (isBusyProject) return { label: '运行中', dotCls: 'bg-blue-400 animate-pulse' };
  if (p.qaStatus === 'fail' || p.runtimeErrors.length > 0) return { label: '有异常', dotCls: 'bg-rose-400' };
  if (p.plan && !p.planConfirmed) return { label: '待审批', dotCls: 'bg-amber-400' };
  if (p.snapshots.length > 0) return { label: '已就绪', dotCls: 'bg-emerald-400' };
  return { label: '草稿', dotCls: 'bg-zinc-600' };
}

export function HomePage({ wb, onEnterWorkspace }: HomePageProps) {
  const { workspace, project, busy, autoRun, actions } = wb;
  const [draft, setDraft] = useState('');
  const [selectedMode, setSelectedMode] = useState<'build' | 'plan'>(autoRun ? 'build' : 'plan');

  const handleModeChange = (mode: 'build' | 'plan') => {
    setSelectedMode(mode);
    actions.setAutoRun(mode === 'build');
  };

  const handleOpenProject = (id: string) => {
    actions.switchProject(id);
    onEnterWorkspace();
  };

  const handleCreateBlank = () => {
    actions.createProject();
    setDraft('');
    onEnterWorkspace();
  };

  const handleQuickStartPreset = () => {
    actions.clonePresetSample('ledger');
    onEnterWorkspace();
  };

  const handleTemplateCard = (presetId: string) => {
    const needFresh =
      project.snapshots.length > 0 ||
      project.planConfirmed ||
      Boolean(project.plan) ||
      Boolean(project.requirement.trim());
    actions.setAutoRun(selectedMode === 'build');
    actions.applyPreset(presetId, { mode: selectedMode, createNew: needFresh });
    onEnterWorkspace();
  };

  const handleSubmit = () => {
    const text = draft.trim();
    if (!text || busy !== null) return;
    actions.startFromPrompt(text, selectedMode);
    setDraft('');
    onEnterWorkspace();
  };

  const activeSnap = project.snapshots[project.snapshots.length - 1];

  return (
    <div className="flex min-h-screen bg-[#09090B] text-zinc-100">
      {/* Left Sidebar (Desktop) */}
      <aside className="hidden w-72 shrink-0 flex-col border-r border-zinc-800/80 bg-[#0D0E12] md:flex">
        <div className="flex h-12 items-center justify-between border-b border-zinc-800/80 px-4">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-blue-600 font-mono text-xs font-semibold text-white">
              A
            </span>
            <span className="text-sm font-semibold tracking-tight text-zinc-100">Atoms-Lite</span>
          </div>
          <Btn variant="outline" className="h-7 px-2.5 text-[11px]" onClick={handleCreateBlank}>
            <Plus className="h-3.5 w-3.5" aria-hidden /> 新建
          </Btn>
        </div>

        <div className="flex items-center justify-between px-4 pt-3 pb-2">
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-500">
            Workspace · 项目 ({workspace.projects.length})
          </span>
        </div>

        <div className="flex-1 space-y-1 overflow-y-auto px-2.5 pb-3">
          {workspace.projects.map((p) => {
            const st = getProjectStatus(p, busy !== null && p.id === project.id);
            const latest = p.snapshots[p.snapshots.length - 1];
            const isCurrent = p.id === project.id;
            return (
              <div
                key={p.id}
                className={`group relative flex items-center rounded-lg border transition-colors ${
                  isCurrent
                    ? 'border-zinc-700 bg-[#14161D]'
                    : 'border-transparent bg-transparent hover:border-zinc-800/80 hover:bg-[#101116]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleOpenProject(p.id)}
                  className="flex min-w-0 flex-1 flex-col gap-1 px-3 py-2.5 pr-8 text-left"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${st.dotCls}`} aria-hidden />
                      <span className="truncate text-[13px] font-medium text-zinc-100">{p.name}</span>
                    </span>
                    {latest ? (
                      <span className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                        v{latest.version}
                      </span>
                    ) : (
                      <span className="shrink-0 font-mono text-[10px] text-zinc-500">{st.label}</span>
                    )}
                  </div>
                  <p className="truncate pl-4 text-[11px] text-zinc-500">
                    {p.requirement.trim() || '点击进入工作台开始编写需求…'}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => actions.deleteProject(p.id)}
                  aria-label={`删除项目 ${p.name}`}
                  title="删除项目"
                  className="absolute right-1.5 top-2 inline-flex h-6 w-6 items-center justify-center rounded text-zinc-500 opacity-0 transition-opacity hover:bg-zinc-800 hover:text-rose-300 focus:opacity-100 group-hover:opacity-100"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                </button>
              </div>
            );
          })}
        </div>

        <div className="border-t border-zinc-800/80 bg-[#0A0B0E] px-4 py-3 text-[11px] text-zinc-500">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-zinc-400">
              <Terminal className="h-3.5 w-3.5 text-blue-400" aria-hidden />
              同源边缘代理
            </span>
            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
              SSE Ready
            </span>
          </div>
          <p className="mt-1 font-mono text-[10px] text-zinc-600">
            本地持久化 · 最多保留 {MAX_SNAPSHOTS} 个版本快照 · 单项目建议 3~{RECOMMENDED_MAX_TURNS} 轮增量迭代
          </p>
        </div>
      </aside>

      {/* Main Launcher Area */}
      <main className="flex flex-1 flex-col overflow-y-auto px-4 py-8 sm:px-8 lg:px-12">
        <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center space-y-7">
          {/* Top Brand Bar on Mobile */}
          <div className="flex items-center justify-between md:hidden">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-blue-600 font-mono text-xs font-semibold text-white">
                A
              </span>
              <span className="text-sm font-semibold">Atoms-Lite</span>
            </div>
            <Btn variant="outline" className="h-7 px-2.5 text-[11px]" onClick={() => handleOpenProject(project.id)}>
              进入工作台
            </Btn>
          </div>

          {/* Hero */}
          <div className="space-y-3 text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-zinc-800 bg-[#101116] px-3 py-1 font-mono text-[11px] text-zinc-300">
              <Sparkles className="h-3.5 w-3.5 text-blue-400" aria-hidden />
              PM → Engineer → QA 三阶段 AI 应用工作台
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-100 sm:text-3xl">
              描述想法，实时构建并验证单文件应用
            </h1>
            <p className="mx-auto max-w-2xl text-xs leading-relaxed text-zinc-400 sm:text-sm">
              无需注册即可体验完整闭环：流式代码生成、受控沙箱预览、3 条确定性质量门禁、有限次自愈修复与版本 Diff 追溯。
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleQuickStartPreset}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-3 text-xs font-medium text-emerald-300 transition-colors hover:bg-emerald-500/25"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                秒开成品示例（免等待预览）：个人收支记账助手
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </button>
              {activeSnap && (
                <Btn variant="outline" onClick={() => handleOpenProject(project.id)}>
                  <FolderKanban className="h-3.5 w-3.5 text-blue-400" aria-hidden />
                  继续上次工作区：{project.name} (v{activeSnap.version})
                </Btn>
              )}
            </div>
          </div>

          {/* Centered Prompt Box */}
          <div className="mx-auto w-full max-w-2xl rounded-xl border border-zinc-800 bg-[#101116] p-3 shadow-2xl shadow-black/40 focus-within:border-blue-500/70 transition-colors">
            <textarea
              aria-label="应用需求描述"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              rows={4}
              placeholder="描述你想生成的应用，例如：一个极简记账与今日预算看板，支持按分类筛选与 localStorage 持久化……（Enter 提交，Shift+Enter 换行）"
              className="w-full resize-none bg-transparent px-2 py-1.5 text-[13px] leading-relaxed text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
            />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 pt-2.5">
              <div className="inline-flex rounded-md border border-zinc-800 bg-[#0A0B0E] p-0.5" role="group" aria-label="执行模式">
                <button
                  type="button"
                  onClick={() => handleModeChange('build')}
                  className={`inline-flex h-7 items-center gap-1.5 rounded px-2.5 text-xs font-medium transition-colors ${
                    selectedMode === 'build'
                      ? 'bg-blue-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Hammer className="h-3.5 w-3.5" aria-hidden />
                  构建 Build
                </button>
                <button
                  type="button"
                  onClick={() => handleModeChange('plan')}
                  className={`inline-flex h-7 items-center gap-1.5 rounded px-2.5 text-xs font-medium transition-colors ${
                    selectedMode === 'plan'
                      ? 'bg-purple-500/25 text-purple-200 border border-purple-500/40'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <ListChecks className="h-3.5 w-3.5" aria-hidden />
                  计划 Plan
                </button>
              </div>
              <Btn onClick={handleSubmit} disabled={!draft.trim() || busy !== null}>
                {selectedMode === 'build' ? '一键生成并质检' : '生成方案并审批'}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Btn>
            </div>
          </div>

          {/* 3-Column Presets */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-500">
                {selectedMode === 'build'
                  ? 'Preset Templates · 点击立即构建并质检'
                  : 'Preset Templates · 点击生成方案待审批'}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {SCENARIOS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handleTemplateCard(s.id)}
                  className="group flex flex-col justify-between rounded-xl border border-zinc-800/80 bg-[#101116] p-4 text-left transition-colors hover:border-zinc-700 hover:bg-[#14161D]"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                        预置模板
                      </span>
                      <ArrowRight
                        className="h-3.5 w-3.5 text-zinc-600 transition-transform group-hover:translate-x-0.5 group-hover:text-zinc-300"
                        aria-hidden
                      />
                    </div>
                    <h2 className="text-sm font-semibold text-zinc-100">{s.name}</h2>
                    <p className="text-xs leading-relaxed text-zinc-400">{s.plan.summary}</p>
                  </div>
                  <p className="mt-3 border-t border-zinc-800/70 pt-2 font-mono text-[10px] text-zinc-500">
                    {s.plan.features.length} 项预设能力 ·{' '}
                    {selectedMode === 'build' ? '点击立即生成应用' : '点击生成方案待确认'}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
