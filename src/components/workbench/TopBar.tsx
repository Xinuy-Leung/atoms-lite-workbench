import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  ChevronsLeft,
  ChevronsRight,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Gauge,
  History,
  Monitor,
  Radio,
  RotateCw,
  Share2,
  Smartphone,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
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
  onRerun: () => void;
  onOpenNewTab: () => void;
  onDownload: () => void;
}

const TABS: { id: WorkspaceTab; label: string; Icon: typeof Eye }[] = [
  { id: 'preview', label: '预览', Icon: Eye },
  { id: 'source', label: '代码', Icon: Code2 },
  { id: 'trace', label: '追踪', Icon: Activity },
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
  onRerun,
  onOpenNewTab,
  onDownload,
}: TopBarProps) {
  const { project, activeSnapshot, busy } = wb;
  const [shareOpen, setShareOpen] = useState(false);

  useEffect(() => {
    if (!shareOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShareOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shareOpen]);

  const handleCopyCode = () => {
    if (!activeSnapshot) return;
    navigator.clipboard.writeText(activeSnapshot.code).then(
      () => toast.success('已复制单文件 HTML 源码'),
      () => toast.error('复制失败，请检查剪贴板权限'),
    );
  };

  return (
    <>
      <header className="flex h-12 shrink-0 items-center justify-between whitespace-nowrap border-b border-white/[0.07] bg-[#111112] text-zinc-100">
        {/* Left Zone (aligned with chat/collaboration pane) */}
        <div
          className={`flex h-full min-w-0 items-center justify-between gap-2 px-3 ${
            leftCollapsed
              ? 'md:border-r md:border-white/[0.07]'
              : 'md:w-[400px] md:shrink-0 md:border-r md:border-white/[0.07] lg:w-[430px]'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2">
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={onGoHome}
                  aria-label="返回首页"
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#1E1E20] px-2.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-[#27272A] hover:text-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
                  <span className="hidden sm:inline">首页</span>
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">返回首页启动台</TooltipContent>
            </Tooltip>

            <div className="flex min-w-0 items-center gap-1.5">
              <input
                aria-label="项目名称"
                value={project.name}
                onChange={(e) => wb.actions.renameProject(e.target.value)}
                className={`min-w-0 truncate rounded-lg border border-transparent bg-transparent px-2 py-1 text-[13.5px] font-semibold text-zinc-100 transition-colors hover:bg-white/[0.05] focus:border-[#4F6BF6]/60 focus:bg-[#1E1E20] focus:outline-none ${
                  leftCollapsed ? 'w-28 sm:w-36' : 'w-28 sm:w-40'
                }`}
              />
              {activeSnapshot ? (
                <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-300">
                  v{activeSnapshot.version}
                </span>
              ) : (
                <span className="shrink-0 rounded-full bg-white/[0.07] px-2 py-0.5 text-[11px] text-zinc-400">
                  草稿
                </span>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={onOpenHistory}
                  aria-label="版本历史与 Diff"
                  className="inline-flex h-8 items-center gap-1 rounded-full border border-white/[0.08] bg-[#1E1E20] px-2.5 text-xs text-zinc-300 transition-colors hover:bg-[#27272A] hover:text-white"
                >
                  <History className="h-3.5 w-3.5 text-zinc-400" aria-hidden />
                  <span className="hidden sm:inline">历史</span>
                  {project.snapshots.length > 0 && (
                    <span className="rounded-full bg-white/[0.1] px-1.5 py-0.2 font-mono text-[10px] text-zinc-200">
                      {project.snapshots.length}
                    </span>
                  )}
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">查看版本快照与代码 Diff</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={onToggleLeft}
                  aria-label={leftCollapsed ? '打开聊天框' : '收起聊天框'}
                  className="hidden h-8 w-8 items-center justify-center rounded-full border border-white/[0.08] bg-[#1E1E20] text-zinc-300 transition-colors hover:bg-[#27272A] hover:text-white md:inline-flex"
                >
                  {leftCollapsed ? (
                    <ChevronsRight className="h-4 w-4" aria-hidden />
                  ) : (
                    <ChevronsLeft className="h-4 w-4" aria-hidden />
                  )}
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{leftCollapsed ? '打开聊天框' : '收起聊天框'}</TooltipContent>
            </Tooltip>
          </div>
        </div>

        {/* Mobile Pane Toggle */}
        <div
          className="flex rounded-full border border-white/[0.08] bg-[#1C1C1F] p-0.5 md:hidden"
          role="group"
          aria-label="移动端视图切换"
        >
          <button
            type="button"
            onClick={() => onMobilePaneChange('sop')}
            className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
              mobilePane === 'sop' ? 'bg-[#4F6BF6] text-white' : 'text-zinc-400'
            }`}
          >
            对话
          </button>
          <button
            type="button"
            onClick={() => onMobilePaneChange('sandbox')}
            className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
              mobilePane === 'sandbox' ? 'bg-[#4F6BF6] text-white' : 'text-zinc-400'
            }`}
          >
            预览
          </button>
        </div>

        {/* Right Zone (aligned with workspace preview/code/trace) */}
        <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5 px-3 md:justify-between">
          <div className="hidden items-center gap-2 md:flex">
            <div
              role="tablist"
              aria-label="右侧工作区视图"
              className="flex rounded-full border border-white/[0.07] bg-[#1C1C1F] p-0.5"
            >
              {TABS.map(({ id, label, Icon }) => {
                const selected = activeTab === id;
                return (
                  <button
                    key={id}
                    role="tab"
                    type="button"
                    aria-selected={selected}
                    aria-label={label}
                    onClick={() => onTabChange(id)}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors ${
                      selected
                        ? 'bg-[#4F6BF6] text-white shadow-sm'
                        : 'text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            {activeTab === 'preview' && (
              <div
                className="flex rounded-full border border-white/[0.07] bg-[#1C1C1F] p-0.5"
                role="group"
                aria-label="视口切换"
              >
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      aria-label="桌面视口"
                      aria-pressed={viewport === 'desktop'}
                      onClick={() => onViewportChange('desktop')}
                      className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
                        viewport === 'desktop' ? 'bg-[#2E2E32] text-white' : 'text-zinc-400 hover:text-zinc-100'
                      }`}
                    >
                      <Monitor className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">桌面全宽视口</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      aria-label="移动端视口"
                      aria-pressed={viewport === 'mobile'}
                      onClick={() => onViewportChange('mobile')}
                      className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
                        viewport === 'mobile' ? 'bg-[#2E2E32] text-white' : 'text-zinc-400 hover:text-zinc-100'
                      }`}
                    >
                      <Smartphone className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">390px 移动端视口</TooltipContent>
                </Tooltip>
              </div>
            )}

            {activeTab === 'preview' && activeSnapshot && (
              <div className="flex items-center gap-1">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={onOpenNewTab}
                      aria-label="在新标签页打开预览"
                      className="flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.08] bg-[#1E1E20] text-zinc-300 transition-colors hover:bg-[#27272A] hover:text-white"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">在新标签页打开预览</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={onRerun}
                      aria-label="重新运行沙箱"
                      className="flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.08] bg-[#1E1E20] text-zinc-300 transition-colors hover:bg-[#27272A] hover:text-white"
                    >
                      <RotateCw className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">重新运行沙箱与门禁</TooltipContent>
                </Tooltip>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  role="switch"
                  aria-checked={followMode}
                  aria-label="关注模式：生成期间自动切换代码与预览"
                  onClick={onToggleFollow}
                  className={`hidden h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors sm:inline-flex ${
                    followMode
                      ? 'border-[#4F6BF6]/40 bg-[#4F6BF6]/15 text-[#9DB0FF]'
                      : 'border-white/[0.08] bg-[#1E1E20] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Radio className={`h-3.5 w-3.5 ${busy && followMode ? 'animate-pulse text-[#6F87FF]' : ''}`} aria-hidden />
                  <span className="hidden xl:inline">{followMode ? '关注中' : '已关闭'}</span>
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">关注模式：生成时自动切代码，完成后切回预览</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Link
                  to="/monitor"
                  aria-label="系统监控中心"
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.08] bg-[#1E1E20] text-zinc-300 transition-colors hover:bg-[#27272A] hover:text-white"
                >
                  <Gauge className="h-3.5 w-3.5 text-[#8FA4FF]" aria-hidden />
                </Link>
              </TooltipTrigger>
              <TooltipContent side="bottom">系统可观测与稳定性监控中心</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Btn
                  variant="outline"
                  onClick={() => setShareOpen(true)}
                  disabled={!activeSnapshot}
                  aria-label="分享"
                  className="px-3"
                >
                  <Share2 className="h-3.5 w-3.5" aria-hidden />
                  <span className="hidden sm:inline">分享</span>
                </Btn>
              </TooltipTrigger>
              <TooltipContent side="bottom">分享或复制当前单文件应用</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Btn
                  onClick={onDownload}
                  disabled={!activeSnapshot}
                  aria-label="导出可独立运行的单文件 HTML"
                  className="px-3"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden />
                  <span className="hidden lg:inline">导出 .html</span>
                </Btn>
              </TooltipTrigger>
              <TooltipContent side="bottom">导出可独立运行的单文件 HTML</TooltipContent>
            </Tooltip>
          </div>
        </div>
      </header>

      {/* Lightweight Local Share Modal */}
      {shareOpen && activeSnapshot && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="分享当前应用"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShareOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-white/[0.1] bg-[#1E1E20] p-5 text-zinc-100 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold text-zinc-100">分享当前应用</h2>
                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] text-emerald-300">
                    v{activeSnapshot.version}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                  Atoms-Lite 为纯本地工作台，不会将你的应用上传至云端。可通过以下方式保存或分享运行成品：
                </p>
              </div>
              <button
                type="button"
                aria-label="关闭分享弹窗"
                onClick={() => setShareOpen(false)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>

            <div className="mt-4 space-y-2">
              <button
                type="button"
                onClick={() => {
                  onDownload();
                  setShareOpen(false);
                }}
                className="flex w-full items-center justify-between rounded-xl bg-[#4F6BF6] px-4 py-2.5 text-left text-xs font-medium text-white transition-colors hover:bg-[#5E78F8]"
              >
                <span className="flex items-center gap-2">
                  <Download className="h-4 w-4" aria-hidden />
                  导出独立单文件 .html
                </span>
                <span className="text-[11px] text-white/80">可离线直接打开</span>
              </button>

              <button
                type="button"
                onClick={handleCopyCode}
                className="flex w-full items-center justify-between rounded-xl border border-white/[0.08] bg-[#27272A] px-4 py-2.5 text-left text-xs font-medium text-zinc-100 transition-colors hover:bg-[#323236]"
              >
                <span className="flex items-center gap-2">
                  <Copy className="h-4 w-4 text-zinc-300" aria-hidden />
                  复制完整单文件源码
                </span>
                <span className="font-mono text-[11px] text-zinc-400">
                  {activeSnapshot.code.split('\n').length} 行
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onOpenNewTab();
                  setShareOpen(false);
                }}
                className="flex w-full items-center justify-between rounded-xl border border-white/[0.08] bg-[#27272A] px-4 py-2.5 text-left text-xs font-medium text-zinc-100 transition-colors hover:bg-[#323236]"
              >
                <span className="flex items-center gap-2">
                  <ExternalLink className="h-4 w-4 text-zinc-300" aria-hidden />
                  在新标签页独立预览
                </span>
                <span className="text-[11px] text-zinc-400">全屏体验</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
