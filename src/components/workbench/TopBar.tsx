import {
  Activity,
  ArrowLeft,
  Code2,
  Download,
  Eye,
  History,
  Monitor,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  Smartphone,
} from 'lucide-react';
import type { Viewport, Workbench } from '@/hooks/useWorkbench';
import { Btn } from './Btn';

export type WorkspaceTab = 'preview' | 'source' | 'trace';
export type MobilePane = 'sop' | 'sandbox';

interface TopBarProps {
  wb: Workbench;
  activeTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
  viewport: Viewport;
  onViewportChange: (v: Viewport) => void;
  followMode: boolean;
  onToggleFollow: () => void;
  leftCollapsed: boolean;
  onToggleLeft: () => void;
  mobilePane: MobilePane;
  onMobilePaneChange: (p: MobilePane) => void;
  onOpenHistory: () => void;
  onGoHome: () => void;
  onDownload: () => void;
}

const TABS: { id: WorkspaceTab; label: string; Icon: typeof Eye }[] = [
  { id: 'preview', label: 'Preview', Icon: Eye },
  { id: 'source', label: 'Code', Icon: Code2 },
  { id: 'trace', label: 'Trace', Icon: Activity },
];

export function TopBar({
  wb,
  activeTab,
  onTabChange,
  viewport,
  onViewportChange,
  followMode,
  onToggleFollow,
  leftCollapsed,
  onToggleLeft,
  mobilePane,
  onMobilePaneChange,
  onOpenHistory,
  onGoHome,
  onDownload,
}: TopBarProps) {
  const { project, activeSnapshot, busy } = wb;

  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-2 whitespace-nowrap border-b border-zinc-800/80 bg-[#0D0E12] px-3 text-zinc-100">
      {/* Left: Navigation & Project Title */}
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={onGoHome}
          aria-label="返回启动台"
          title="返回启动台"
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-zinc-800 bg-[#101116] px-2.5 text-xs text-zinc-300 transition-colors hover:border-zinc-700 hover:bg-[#14161D] hover:text-zinc-100"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
          <span className="hidden sm:inline">首页</span>
        </button>

        <button
          type="button"
          onClick={onToggleLeft}
          aria-label={leftCollapsed ? '展开协作流栏' : '收起协作流栏'}
          title={leftCollapsed ? '展开协作流栏' : '收起协作流栏'}
          className="hidden h-8 w-8 items-center justify-center rounded-md border border-zinc-800 bg-[#101116] text-zinc-400 transition-colors hover:border-zinc-700 hover:text-zinc-100 md:inline-flex"
        >
          {leftCollapsed ? <PanelLeftOpen className="h-3.5 w-3.5" aria-hidden /> : <PanelLeftClose className="h-3.5 w-3.5" aria-hidden />}
        </button>

        <div className="flex min-w-0 items-center gap-2 pl-1">
          <input
            aria-label="项目名称"
            value={project.name}
            onChange={(e) => wb.actions.renameProject(e.target.value)}
            className="w-28 min-w-0 truncate rounded border border-transparent bg-transparent px-1.5 py-1 text-[13px] font-semibold text-zinc-100 transition-colors hover:border-zinc-800 hover:bg-[#101116] focus:border-blue-500 focus:bg-[#101116] focus:outline-none sm:w-44"
          />
          {activeSnapshot ? (
            <span className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
              v{activeSnapshot.version}
            </span>
          ) : (
            <span className="shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
              草稿
            </span>
          )}
        </div>
      </div>

      {/* Mobile Pane Toggle */}
      <div className="flex rounded-md border border-zinc-800 bg-[#0A0B0E] p-0.5 md:hidden" role="group" aria-label="移动端视图切换">
        <button
          type="button"
          onClick={() => onMobilePaneChange('sop')}
          className={`rounded px-2 py-1 text-[11px] font-medium ${
            mobilePane === 'sop' ? 'bg-blue-600 text-white' : 'text-zinc-400'
          }`}
        >
          协作流
        </button>
        <button
          type="button"
          onClick={() => onMobilePaneChange('sandbox')}
          className={`rounded px-2 py-1 text-[11px] font-medium ${
            mobilePane === 'sandbox' ? 'bg-blue-600 text-white' : 'text-zinc-400'
          }`}
        >
          工作区
        </button>
      </div>

      {/* Right Controls */}
      <div className="flex items-center gap-1.5 sm:gap-2">
        {/* 3 View Tabs */}
        <div role="tablist" aria-label="右侧工作区视图" className="hidden rounded-md border border-zinc-800 bg-[#0A0B0E] p-0.5 md:flex">
          {TABS.map(({ id, label, Icon }) => {
            const selected = activeTab === id;
            return (
              <button
                key={id}
                role="tab"
                type="button"
                aria-selected={selected}
                title={label}
                onClick={() => onTabChange(id)}
                className={`inline-flex h-7 items-center gap-1.5 rounded px-2.5 text-xs font-medium transition-colors ${
                  selected
                    ? 'bg-[#14161D] text-zinc-100 shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${selected ? 'text-blue-400' : ''}`} aria-hidden />
                <span className="hidden lg:inline">{label}</span>
              </button>
            );
          })}
        </div>

        {/* Viewport Toggle (only in Preview tab) */}
        {activeTab === 'preview' && (
          <div className="hidden rounded-md border border-zinc-800 bg-[#0A0B0E] p-0.5 md:flex" role="group" aria-label="视口切换">
            <button
              type="button"
              aria-label="桌面视口"
              aria-pressed={viewport === 'desktop'}
              onClick={() => onViewportChange('desktop')}
              className={`flex h-7 w-7 items-center justify-center rounded transition-colors ${
                viewport === 'desktop' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-500 hover:text-zinc-200'
              }`}
            >
              <Monitor className="h-3.5 w-3.5" aria-hidden />
            </button>
            <button
              type="button"
              aria-label="移动端视口"
              aria-pressed={viewport === 'mobile'}
              onClick={() => onViewportChange('mobile')}
              className={`flex h-7 w-7 items-center justify-center rounded transition-colors ${
                viewport === 'mobile' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-500 hover:text-zinc-200'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>
        )}

        {/* Follow Mode Toggle */}
        <button
          type="button"
          role="switch"
          aria-checked={followMode}
          title="关注模式：生成期间自动切换 Code / Preview"
          onClick={onToggleFollow}
          className={`hidden h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors sm:inline-flex ${
            followMode
              ? 'border-blue-500/50 bg-blue-500/15 text-blue-300'
              : 'border-zinc-800 bg-[#101116] text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Radio className={`h-3.5 w-3.5 ${busy && followMode ? 'animate-pulse text-blue-400' : ''}`} aria-hidden />
          <span className="hidden xl:inline">{followMode ? '关注中' : '已关闭'}</span>
        </button>

        {/* History Drawer Button */}
        <Btn
          variant="outline"
          onClick={onOpenHistory}
          aria-label="版本历史与 Diff"
          title="查看版本历史与行级 Diff"
          className="px-2.5"
        >
          <History className="h-3.5 w-3.5 text-zinc-400" aria-hidden />
          <span className="hidden md:inline">历史</span>
          {project.snapshots.length > 0 && (
            <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
              {project.snapshots.length}
            </span>
          )}
        </Btn>

        {/* Export HTML */}
        <Btn
          onClick={onDownload}
          disabled={!activeSnapshot}
          title="导出可独立运行的单文件 HTML"
          className="px-2.5"
        >
          <Download className="h-3.5 w-3.5" aria-hidden />
          <span className="hidden xl:inline">导出 .html</span>
        </Btn>
      </div>
    </header>
  );
}
