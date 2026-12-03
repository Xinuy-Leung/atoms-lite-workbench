import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Database,
  Download,
  Gauge,
  MessageSquareWarning,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { toast } from 'sonner';
import { Btn } from '@/components/workbench/Btn';
import {
  clearTelemetry,
  computeTelemetrySummary,
  exportTelemetryReport,
  filterTelemetryStore,
  initGlobalTelemetryWatchers,
  loadTelemetryStore,
  recordPagePerf,
  seedDemoTelemetry,
  subscribeTelemetry,
  type TelemetryFilters,
  type TelemetrySourceMode,
  type TelemetryStore,
  type TelemetryTimeRange,
  type TelemetryView,
} from '@/lib/telemetry';

type MonitorTab = 'product' | 'engineering';
type FeedbackFilter = 'all' | 'up' | 'down';

const VIEW_LABEL: Record<TelemetryView, string> = {
  home: '启动台 (Home)',
  workspace: '研发工作台 (Workspace)',
  monitor: '监控中心 (Monitor)',
};

const STEP_LABEL = {
  plan: '01 方案规划 (Plan)',
  build: '02 应用构建 (Build)',
  fix: '03 自愈修复 (Fix)',
} as const;

const SOURCE_META = {
  sandbox_runtime: { label: '沙箱应用异常', cls: 'border-amber-500/30 bg-amber-500/15 text-amber-200' },
  host_window: { label: '宿主脚本异常', cls: 'border-rose-500/30 bg-rose-500/15 text-rose-300' },
  host_unhandledrejection: { label: '宿主 Promise 异常', cls: 'border-rose-500/30 bg-rose-500/15 text-rose-300' },
} as const;

function fmtMs(val: number | null): string {
  if (val === null) return '—';
  return val >= 1000 ? `${(val / 1000).toFixed(2)}s` : `${val}ms`;
}

function fmtPct(val: number | null): string {
  return val === null ? '—' : `${val}%`;
}

export default function Monitor() {
  const [store, setStore] = useState<TelemetryStore>(loadTelemetryStore);
  const [tab, setTab] = useState<MonitorTab>('product');
  const [fbFilter, setFbFilter] = useState<FeedbackFilter>('all');
  const [filters, setFilters] = useState<TelemetryFilters>({
    timeRange: 'all',
    userId: 'all',
    projectId: 'all',
    sourceMode: 'all',
  });

  useEffect(() => {
    initGlobalTelemetryWatchers(() => 'monitor');
    const start = typeof performance !== 'undefined' ? performance.now() : 0;
    const raf = window.requestAnimationFrame(() => {
      const elapsed = typeof performance !== 'undefined' ? performance.now() - start : 16;
      recordPagePerf('monitor', elapsed);
    });
    const unsub = subscribeTelemetry(() => setStore(loadTelemetryStore()));
    return () => {
      window.cancelAnimationFrame(raf);
      unsub();
    };
  }, []);

  const userOptions = useMemo(() => {
    const set = new Set<string>();
    store.events.forEach((e) => e.userId && set.add(e.userId));
    store.feedbacks.forEach((f) => f.userId && set.add(f.userId));
    return Array.from(set);
  }, [store]);

  const projectOptions = useMemo(() => {
    const set = new Set<string>();
    store.events.forEach((e) => e.projectId && set.add(e.projectId));
    store.feedbacks.forEach((f) => f.projectId && set.add(f.projectId));
    return Array.from(set);
  }, [store]);

  const filteredStore = useMemo(() => filterTelemetryStore(store, filters), [store, filters]);
  const summary = useMemo(() => computeTelemetrySummary(filteredStore), [filteredStore]);
  const isEmpty = store.events.length === 0 && store.feedbacks.length === 0;
  const hasActiveFilter =
    filters.timeRange !== 'all' ||
    filters.userId !== 'all' ||
    filters.projectId !== 'all' ||
    filters.sourceMode !== 'all';

  const resetFilters = () =>
    setFilters({ timeRange: 'all', userId: 'all', projectId: 'all', sourceMode: 'all' });

  const filteredFeedbacks = useMemo(() => {
    if (fbFilter === 'all') return summary.feedbacks;
    return summary.feedbacks.filter((f) => f.rating === fbFilter);
  }, [fbFilter, summary.feedbacks]);

  const handleSeedDemo = () => {
    seedDemoTelemetry();
    toast.success('已注入多场景示例观测数据');
  };

  const handleClear = () => {
    clearTelemetry();
    toast.info('已清空本地观测记录');
  };

  const handleExport = () => {
    const json = exportTelemetryReport();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `atoms-lite-telemetry-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('已导出诊断 JSON 报告');
  };

  const maxScenarioCount = Math.max(1, ...summary.scenarioDistribution.map((s) => s.count));

  return (
    <div className="min-h-screen bg-[#161617] text-zinc-100">
      {/* Top Header */}
      <header className="sticky top-0 z-20 border-b border-white/[0.07] bg-[#111112]/95 backdrop-blur">
        <div className="mx-auto flex h-12 max-w-7xl items-center justify-between gap-2 px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              to="/"
              className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/[0.08] bg-[#1E1E20] px-3 text-xs font-medium text-zinc-200 transition-colors hover:bg-[#27272A] hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
              返回工作台
            </Link>
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#4F6BF6]/20 text-[#8FA4FF]">
                <Activity className="h-3.5 w-3.5" aria-hidden />
              </span>
              <h1 className="truncate whitespace-nowrap text-sm font-semibold text-zinc-100">系统可观测与稳定性中心</h1>
              <span className="hidden shrink-0 whitespace-nowrap rounded-full border border-white/[0.08] bg-[#1E1E20] px-2 py-0.5 font-mono text-[11px] text-zinc-400 lg:inline-flex">
                {store.events.length} 事件 · {store.feedbacks.length} 反馈
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <div
              role="tablist"
              aria-label="监控视角切换"
              className="hidden items-center gap-1 rounded-full border border-white/[0.08] bg-[#1E1E20] p-0.5 md:flex"
            >
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'product'}
                onClick={() => setTab('product')}
                className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  tab === 'product' ? 'bg-[#4F6BF6] text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                产品运营与反馈
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'engineering'}
                onClick={() => setTab('engineering')}
                className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  tab === 'engineering' ? 'bg-[#4F6BF6] text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                研发稳定性与性能
              </button>
            </div>

            <Btn variant="outline" className="h-8 shrink-0 whitespace-nowrap px-3 text-xs" onClick={handleSeedDemo}>
              <Database className="h-3.5 w-3.5 text-[#8FA4FF]" aria-hidden />
              <span className="hidden lg:inline">注入示例数据</span>
            </Btn>
            <Btn variant="outline" className="h-8 shrink-0 whitespace-nowrap px-3 text-xs" onClick={handleExport} disabled={isEmpty}>
              <Download className="h-3.5 w-3.5" aria-hidden />
              <span className="hidden lg:inline">导出诊断</span>
            </Btn>
            <Btn variant="ghost" className="h-8 shrink-0 whitespace-nowrap px-2.5 text-xs text-zinc-400 hover:text-rose-300" onClick={handleClear} disabled={isEmpty}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
              <span className="hidden lg:inline">清空</span>
            </Btn>
          </div>
        </div>

        {/* Mobile Tab Strip */}
        <div className="flex items-center gap-1 border-t border-white/[0.06] bg-[#111112] px-4 py-1.5 md:hidden">
          <button
            type="button"
            onClick={() => setTab('product')}
            className={`flex-1 rounded-full py-1 text-xs font-medium ${
              tab === 'product' ? 'bg-[#4F6BF6] text-white' : 'text-zinc-400'
            }`}
          >
            产品运营与反馈
          </button>
          <button
            type="button"
            onClick={() => setTab('engineering')}
            className={`flex-1 rounded-full py-1 text-xs font-medium ${
              tab === 'engineering' ? 'bg-[#4F6BF6] text-white' : 'text-zinc-400'
            }`}
          >
            研发稳定性与性能
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6">
        {/* Global Multi-Dimension Filter Bar */}
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-[#1E1E20] px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-zinc-400">全局筛选：</span>
            <select
              aria-label="按时间范围筛选"
              value={filters.timeRange}
              onChange={(e) => setFilters((f) => ({ ...f, timeRange: e.target.value as TelemetryTimeRange }))}
              className="h-7 rounded-full border border-white/[0.08] bg-[#161617] px-3 text-xs text-zinc-200 focus:border-[#4F6BF6] focus:outline-none"
            >
              <option value="all">全部时间</option>
              <option value="15m">近 15 分钟</option>
              <option value="1h">近 1 小时</option>
              <option value="today">今天</option>
            </select>

            <select
              aria-label="按用户 ID 筛选"
              value={filters.userId}
              onChange={(e) => setFilters((f) => ({ ...f, userId: e.target.value }))}
              className="h-7 rounded-full border border-white/[0.08] bg-[#161617] px-3 font-mono text-xs text-zinc-200 focus:border-[#4F6BF6] focus:outline-none"
            >
              <option value="all">全部用户 ({userOptions.length})</option>
              {userOptions.map((uid) => (
                <option key={uid} value={uid}>
                  用户: {uid}
                </option>
              ))}
            </select>

            <select
              aria-label="按项目 ID 筛选"
              value={filters.projectId}
              onChange={(e) => setFilters((f) => ({ ...f, projectId: e.target.value }))}
              className="h-7 rounded-full border border-white/[0.08] bg-[#161617] px-3 font-mono text-xs text-zinc-200 focus:border-[#4F6BF6] focus:outline-none"
            >
              <option value="all">全部项目 ({projectOptions.length})</option>
              {projectOptions.map((pid) => (
                <option key={pid} value={pid}>
                  项目: {pid}
                </option>
              ))}
            </select>

            <select
              aria-label="按数据来源筛选"
              value={filters.sourceMode}
              onChange={(e) => setFilters((f) => ({ ...f, sourceMode: e.target.value as TelemetrySourceMode }))}
              className="h-7 rounded-full border border-white/[0.08] bg-[#161617] px-3 text-xs text-zinc-200 focus:border-[#4F6BF6] focus:outline-none"
            >
              <option value="all">全部来源</option>
              <option value="real">仅真实采集</option>
              <option value="demo">仅示例数据</option>
            </select>

            {hasActiveFilter && (
              <button
                type="button"
                onClick={resetFilters}
                className="h-7 rounded-full border border-[#4F6BF6]/40 bg-[#4F6BF6]/15 px-3 text-[11px] font-medium text-[#9DB0FF] hover:bg-[#4F6BF6]/25"
              >
                重置筛选
              </button>
            )}
          </div>
          <span className="text-[11px] text-zinc-500">
            单机演示版以匿名 <code className="text-zinc-300">userId / sessionId / projectId</code> 模拟多维下钻排查
          </span>
        </section>

        {isEmpty && (
          <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-[#4F6BF6]/30 bg-[#1B2238]/60 p-5 sm:flex-row sm:items-center">
            <div className="space-y-1">
              <p className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <Sparkles className="h-4 w-4 text-[#8FA4FF]" aria-hidden />
                当前浏览器暂无运行记录
              </p>
              <p className="text-[13px] text-zinc-300">
                返回工作台生成应用或提交反馈后将自动采集真实性能与稳定性数据；你也可以先注入一组多场景示例数据快速预览监控效果。
              </p>
            </div>
            <Btn variant="primary" className="shrink-0" onClick={handleSeedDemo}>
              <Database className="h-3.5 w-3.5" aria-hidden />
              注入示例观测数据
            </Btn>
          </div>
        )}

        {tab === 'product' ? (
          <div className="space-y-6">
            {/* KPI Cards */}
            <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              <KpiCard
                title="一次生成通过率 (First-Pass)"
                value={fmtPct(summary.firstPassRate)}
                sub={`免自愈直通 ${summary.firstPassCount} / ${summary.totalQaRuns} 次 QA`}
                icon={<CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden />}
              />
              <KpiCard
                title="端到端可用率（含自愈）"
                value={fmtPct(summary.qaPassRate)}
                sub={`自动/手动自愈挽回 ${summary.healedCount} 次`}
                icon={<TrendingUp className="h-4 w-4 text-[#8FA4FF]" aria-hidden />}
              />
              <KpiCard
                title="模型直出率（非降级）"
                value={summary.fallbackRate === null ? '—' : `${100 - summary.fallbackRate}%`}
                sub={`触发兜底 ${summary.fallbackCount} / ${summary.totalSteps} 步`}
                icon={<Sparkles className="h-4 w-4 text-purple-300" aria-hidden />}
              />
              <KpiCard
                title="用户满意度"
                value={fmtPct(summary.satisfactionRate)}
                sub={`👍 ${summary.feedbackUp} · 👎 ${summary.feedbackDown}`}
                icon={<ThumbsUp className="h-4 w-4 text-emerald-300" aria-hidden />}
              />
            </section>

            {/* Distributions */}
            <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="rounded-2xl border border-white/[0.07] bg-[#1E1E20] p-5 lg:col-span-2">
                <h2 className="text-sm font-semibold text-zinc-100">场景使用分布</h2>
                <p className="mt-0.5 text-xs text-zinc-400">统计各预设场景与自由需求触发 AI 构建/规划的频次</p>
                {summary.scenarioDistribution.length === 0 ? (
                  <p className="mt-6 text-xs text-zinc-500">暂无场景调用样本</p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {summary.scenarioDistribution.map((item) => (
                      <div key={item.name} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="truncate text-zinc-200">{item.name}</span>
                          <span className="font-mono text-zinc-400">{item.count} 次</span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-[#161617]">
                          <div
                            className="h-full rounded-full bg-[#4F6BF6]"
                            style={{ width: `${Math.max(8, Math.round((item.count / maxScenarioCount) * 100))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-white/[0.07] bg-[#1E1E20] p-5">
                <h2 className="text-sm font-semibold text-zinc-100">构建模式偏好</h2>
                <p className="mt-0.5 text-xs text-zinc-400">Build（直接构建）与 Plan（先规划审批）占比</p>
                <div className="mt-5 space-y-3">
                  {summary.modeDistribution.map((m) => {
                    const total = summary.modeDistribution.reduce((s, i) => s + i.count, 0);
                    const pct = total > 0 ? Math.round((m.count / total) * 100) : 0;
                    return (
                      <div key={m.mode} className="rounded-xl border border-white/[0.06] bg-[#161617] p-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-zinc-200">
                            {m.mode === 'build' ? 'Build 模式（端到端直出）' : 'Plan 模式（先审后建）'}
                          </span>
                          <span className="font-mono text-zinc-400">
                            {m.count} 次 ({pct}%)
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* User Feedback List */}
            <section className="rounded-2xl border border-white/[0.07] bg-[#1E1E20] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                    <MessageSquareWarning className="h-4 w-4 text-[#8FA4FF]" aria-hidden />
                    用户反馈与问题归因
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-400">关联当时生成的项目版本、Prompt 与最近运行时异常</p>
                </div>
                <div className="flex items-center gap-1 rounded-full border border-white/[0.08] bg-[#161617] p-0.5">
                  {(
                    [
                      ['all', '全部'],
                      ['down', '问题反馈'],
                      ['up', '正向点赞'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setFbFilter(id)}
                      className={`rounded-full px-3 py-1 text-xs transition-colors ${
                        fbFilter === id ? 'bg-[#4F6BF6] text-white' : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredFeedbacks.length === 0 ? (
                <p className="mt-6 rounded-xl border border-dashed border-white/[0.08] bg-[#161617] px-4 py-6 text-center text-xs text-zinc-500">
                  暂无匹配的用户反馈记录，可在工作台交付卡右下角点击「👍 / 👎」测试上报闭环
                </p>
              ) : (
                <ul className="mt-4 space-y-2.5">
                  {filteredFeedbacks.map((fb) => (
                    <li key={fb.id} className="rounded-xl border border-white/[0.06] bg-[#161617] p-3.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {fb.rating === 'up' ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                              <ThumbsUp className="h-3 w-3" aria-hidden /> 有帮助
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-200">
                              <ThumbsDown className="h-3 w-3" aria-hidden /> {fb.category || '问题反馈'}
                            </span>
                          )}
                          <span className="font-medium text-zinc-200">{fb.projectTitle}</span>
                          {fb.version !== undefined && (
                            <span className="rounded-full bg-white/[0.07] px-2 py-0.5 font-mono text-[10px] text-zinc-300">
                              v{fb.version}
                            </span>
                          )}
                          {fb.userId && (
                            <button
                              type="button"
                              onClick={() => setFilters((f) => ({ ...f, userId: fb.userId! }))}
                              title="点击按该用户过滤大盘"
                              className="rounded-full border border-white/[0.08] bg-[#1E1E20] px-2 py-0.5 font-mono text-[10px] text-[#9DB0FF] hover:border-[#4F6BF6]/50"
                            >
                              uid:{fb.userId}
                            </button>
                          )}
                          {fb.projectId && (
                            <button
                              type="button"
                              onClick={() => setFilters((f) => ({ ...f, projectId: fb.projectId }))}
                              title="点击按该项目过滤大盘"
                              className="rounded-full border border-white/[0.08] bg-[#1E1E20] px-2 py-0.5 font-mono text-[10px] text-zinc-300 hover:border-[#4F6BF6]/50"
                            >
                              pid:{fb.projectId}
                            </button>
                          )}
                          {fb.sessionId && (
                            <span className="rounded-full border border-white/[0.06] px-2 py-0.5 font-mono text-[10px] text-zinc-500">
                              sid:{fb.sessionId}
                            </span>
                          )}
                          {fb.isDemo && (
                            <span className="rounded-full border border-white/[0.08] px-2 py-0.5 text-[10px] text-zinc-500">
                              示例
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-[11px] text-zinc-500">
                          {new Date(fb.createdAt).toLocaleString()}
                        </span>
                      </div>
                      {fb.comment && <p className="mt-2 text-[13px] text-zinc-200">{fb.comment}</p>}
                      {fb.prompt && (
                        <p className="mt-1.5 truncate text-[11px] text-zinc-400">需求：{fb.prompt}</p>
                      )}
                      {fb.recentError && (
                        <p className="mt-1.5 rounded-lg border border-rose-500/20 bg-[#221618] px-2.5 py-1 font-mono text-[11px] text-rose-300">
                          伴随异常：{fb.recentError}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Page Performance Matrix */}
            <section className="rounded-2xl border border-white/[0.07] bg-[#1E1E20] p-5">
              <div className="flex items-center gap-2">
                <Gauge className="h-4 w-4 text-[#8FA4FF]" aria-hidden />
                <h2 className="text-sm font-semibold text-zinc-100">宿主页面性能监控（Performance API 实采）</h2>
              </div>
              <p className="mt-0.5 text-xs text-zinc-400">
                分视图统计路由切换渲染耗时、TTFB、DOM Ready 与 Long Task（&gt;50ms）阻塞次数
              </p>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.07] text-zinc-400">
                      <th className="py-2.5 pr-4 font-medium">页面视图</th>
                      <th className="py-2.5 pr-4 font-medium">采样次数</th>
                      <th className="py-2.5 pr-4 font-medium">平均渲染耗时</th>
                      <th className="py-2.5 pr-4 font-medium">P95 渲染耗时</th>
                      <th className="py-2.5 pr-4 font-medium">首字节 TTFB</th>
                      <th className="py-2.5 pr-4 font-medium">DOM Ready</th>
                      <th className="py-2.5 font-medium">长任务 (Long Task)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05] font-mono">
                    {summary.pagePerfByView.map((row) => (
                      <tr key={row.view} className="text-zinc-200">
                        <td className="py-3 pr-4 font-sans font-medium">{VIEW_LABEL[row.view]}</td>
                        <td className="py-3 pr-4 text-zinc-400">{row.samples}</td>
                        <td className="py-3 pr-4 text-emerald-300">{fmtMs(row.avgRenderMs)}</td>
                        <td className="py-3 pr-4">{fmtMs(row.p95RenderMs)}</td>
                        <td className="py-3 pr-4">{fmtMs(row.avgTtfbMs)}</td>
                        <td className="py-3 pr-4">{fmtMs(row.avgDomReadyMs)}</td>
                        <td className="py-3">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] ${
                              row.longTasks > 0 ? 'bg-amber-500/15 text-amber-200' : 'bg-emerald-500/15 text-emerald-300'
                            }`}
                          >
                            {row.longTasks} 次
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* AI Step Stability */}
            <section className="rounded-2xl border border-white/[0.07] bg-[#1E1E20] p-5">
              <h2 className="text-sm font-semibold text-zinc-100">AI 代理链路耗时与降级率（/api/agent/step）</h2>
              <p className="mt-0.5 text-xs text-zinc-400">按 Plan / Build / Fix 三阶段拆解首包响应（TTFT）、P95 耗时与降级占比</p>
              <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
                {summary.stepMetrics.map((m) => (
                  <div key={m.step} className="rounded-xl border border-white/[0.06] bg-[#161617] p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-zinc-100">{STEP_LABEL[m.step]}</span>
                      <span className="font-mono text-[11px] text-zinc-400">{m.count} 次</span>
                    </div>
                    <dl className="mt-3 grid grid-cols-2 gap-2 font-mono text-xs">
                      <div>
                        <dt className="font-sans text-[11px] text-zinc-500">平均耗时</dt>
                        <dd className="mt-0.5 text-zinc-200">{fmtMs(m.avgDurationMs)}</dd>
                      </div>
                      <div>
                        <dt className="font-sans text-[11px] text-zinc-500">P95 耗时</dt>
                        <dd className="mt-0.5 text-zinc-200">{fmtMs(m.p95DurationMs)}</dd>
                      </div>
                      <div>
                        <dt className="font-sans text-[11px] text-zinc-500">平均 TTFT</dt>
                        <dd className="mt-0.5 text-[#9DB0FF]">{fmtMs(m.avgTtftMs)}</dd>
                      </div>
                      <div>
                        <dt className="font-sans text-[11px] text-zinc-500">降级率</dt>
                        <dd className={`mt-0.5 ${m.fallbackRate && m.fallbackRate > 0 ? 'text-amber-300' : 'text-emerald-300'}`}>
                          {fmtPct(m.fallbackRate)}
                        </dd>
                      </div>
                    </dl>
                  </div>
                ))}
              </div>
            </section>

            {/* Runtime Errors Stream */}
            <section className="rounded-2xl border border-white/[0.07] bg-[#1E1E20] p-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                    <AlertTriangle className="h-4 w-4 text-rose-400" aria-hidden />
                    异常执行抓取流（宿主 + 沙箱）
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-400">
                    实时捕获宿主脚本异常、未处理 Promise 拒绝及生成应用在沙箱内触发的运行时错误
                  </p>
                </div>
                <span className="rounded-full bg-white/[0.07] px-2.5 py-0.5 font-mono text-[11px] text-zinc-300">
                  {summary.recentErrors.length} 条
                </span>
              </div>

              {summary.recentErrors.length === 0 ? (
                <p className="mt-4 rounded-xl border border-dashed border-white/[0.08] bg-[#161617] px-4 py-6 text-center text-xs text-emerald-300/90">
                  当前未捕获任何宿主或沙箱运行时异常
                </p>
              ) : (
                <ul className="mt-4 space-y-2.5">
                  {summary.recentErrors.map((err) => {
                    const meta = SOURCE_META[err.source];
                    return (
                      <li key={err.id} className="rounded-xl border border-rose-500/20 bg-[#1B1416] p-3.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${meta.cls}`}>
                              {meta.label}
                            </span>
                            {err.version !== undefined && (
                              <span className="rounded-full bg-white/[0.08] px-2 py-0.5 font-mono text-[10px] text-zinc-300">
                                v{err.version}
                              </span>
                            )}
                            {err.userId && (
                              <button
                                type="button"
                                onClick={() => setFilters((f) => ({ ...f, userId: err.userId! }))}
                                title="点击按该用户过滤大盘"
                                className="rounded-full border border-white/[0.08] bg-[#1E1E20] px-2 py-0.5 font-mono text-[10px] text-[#9DB0FF] hover:border-[#4F6BF6]/50"
                              >
                                uid:{err.userId}
                              </button>
                            )}
                            {err.projectId && (
                              <button
                                type="button"
                                onClick={() => setFilters((f) => ({ ...f, projectId: err.projectId! }))}
                                title="点击按该项目过滤大盘"
                                className="rounded-full border border-white/[0.08] bg-[#1E1E20] px-2 py-0.5 font-mono text-[10px] text-zinc-300 hover:border-[#4F6BF6]/50"
                              >
                                pid:{err.projectId}
                              </button>
                            )}
                            {err.sessionId && (
                              <span className="rounded-full border border-white/[0.06] px-2 py-0.5 font-mono text-[10px] text-zinc-500">
                                sid:{err.sessionId}
                              </span>
                            )}
                            {err.isDemo && (
                              <span className="rounded-full border border-white/[0.08] px-2 py-0.5 text-[10px] text-zinc-500">
                                示例
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-[11px] text-zinc-500">
                            {new Date(err.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <p className="mt-2 break-all font-mono text-[12px] text-rose-200">{err.message}</p>
                        {err.stack && (
                          <p className="mt-1 break-all font-mono text-[11px] text-rose-300/70">{err.stack}</p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}

function KpiCard({
  title,
  value,
  sub,
  icon,
}: {
  title: string;
  value: string;
  sub: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-[#1E1E20] p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-zinc-400">{title}</span>
        {icon}
      </div>
      <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-zinc-100">{value}</div>
      <p className="mt-1 text-[11px] text-zinc-500">{sub}</p>
    </div>
  );
}
