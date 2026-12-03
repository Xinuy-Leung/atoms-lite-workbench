import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useWorkbench } from '@/hooks/useWorkbench';
import type { Viewport } from '@/hooks/useWorkbench';
import { initGlobalTelemetryWatchers, recordPagePerf } from '@/lib/telemetry';
import type { Snapshot } from '@/lib/types';
import { HistoryDrawer } from '@/components/workbench/HistoryDrawer';
import { HomePage } from '@/components/workbench/HomePage';
import { SandboxPanel } from '@/components/workbench/SandboxPanel';
import { SopPanel } from '@/components/workbench/SopPanel';
import { TopBar, type MobilePane, type WorkspaceTab } from '@/components/workbench/TopBar';

const UI_VIEW_KEY = 'atoms-lite:ui-view:v1';

function loadInitialView(hasWorkInActiveProject: boolean): 'home' | 'workspace' {
  try {
    const saved = sessionStorage.getItem(UI_VIEW_KEY);
    if (saved === 'workspace' || saved === 'home') return saved;
  } catch {
    // Ignore storage access errors.
  }
  return hasWorkInActiveProject ? 'workspace' : 'home';
}

function downloadSnapshotHtml(projectName: string, snap: Snapshot) {
  const blob = new Blob([snap.code], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${projectName.replace(/[\\/:*?"<>|\s]+/g, '-') || 'atoms-lite-app'}-v${snap.version}.html`;
  a.click();
  URL.revokeObjectURL(url);
}

function openSnapshotInNewTab(snap: Snapshot) {
  const blob = new Blob([snap.code], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const opened = window.open(url, '_blank', 'noopener,noreferrer');
  if (!opened) {
    URL.revokeObjectURL(url);
    toast.info('浏览器拦截了新标签页弹窗，请允许弹出窗口或直接导出 .html');
    return;
  }
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export default function Index() {
  const wb = useWorkbench();
  const hasWork = Boolean(wb.project.snapshots.length > 0 || wb.project.plan || wb.project.traces.length > 0);
  const [viewMode, setViewMode] = useState<'home' | 'workspace'>(() => loadInitialView(hasWork));
  const [tab, setTab] = useState<WorkspaceTab>('preview');
  const [viewport, setViewport] = useState<Viewport>('desktop');
  const [followMode, setFollowMode] = useState(true);
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [mobilePane, setMobilePane] = useState<MobilePane>('sop');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyCompare, setHistoryCompare] = useState<{ base: number | null; target: number } | null>(null);
  const [waitingSec, setWaitingSec] = useState(0);

  useEffect(() => {
    initGlobalTelemetryWatchers(() => viewMode);
  }, [viewMode]);

  const viewPerfStartRef = useRef<number>(typeof performance !== 'undefined' ? performance.now() : 0);
  useEffect(() => {
    const start = viewPerfStartRef.current;
    const raf = window.requestAnimationFrame(() => {
      const elapsed = typeof performance !== 'undefined' ? performance.now() - start : 16;
      recordPagePerf(viewMode, elapsed);
      viewPerfStartRef.current = typeof performance !== 'undefined' ? performance.now() : 0;
    });
    return () => window.cancelAnimationFrame(raf);
  }, [viewMode]);

  useEffect(() => {
    try {
      sessionStorage.setItem(UI_VIEW_KEY, viewMode);
    } catch {
      // Ignore storage access errors.
    }
  }, [viewMode]);

  useEffect(() => {
    if (!wb.busy) {
      setWaitingSec(0);
      return;
    }
    const started = Date.now();
    setWaitingSec(0);
    const id = window.setInterval(() => {
      setWaitingSec(Math.floor((Date.now() - started) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [wb.busy]);

  const enterWorkspace = useCallback(() => setViewMode('workspace'), []);
  const goHome = useCallback(() => {
    setHistoryOpen(false);
    setHistoryCompare(null);
    setViewMode('home');
  }, []);

  const openHistory = useCallback(() => {
    setHistoryCompare(null);
    setHistoryOpen(true);
  }, []);

  const openHistoryDiff = useCallback((base: number | null, target: number) => {
    setHistoryCompare({ base, target });
    setHistoryOpen(true);
  }, []);

  const inspectVersion = useCallback(
    (version: number, targetTab: WorkspaceTab) => {
      if (wb.project.activeVersion !== version) {
        wb.actions.selectVersion(version);
      }
      setTab(targetTab);
      setMobilePane('sandbox');
    },
    [wb.actions, wb.project.activeVersion],
  );

  if (viewMode === 'home') {
    return <HomePage wb={wb} onEnterWorkspace={enterWorkspace} />;
  }

  return (
    <div className="flex h-screen min-h-screen flex-col bg-[#161617] text-zinc-100">
      <TopBar
        wb={wb}
        activeTab={tab}
        onTabChange={setTab}
        viewport={viewport}
        onViewportChange={setViewport}
        followMode={followMode}
        onToggleFollow={() => setFollowMode((v) => !v)}
        leftCollapsed={leftCollapsed}
        onToggleLeft={() => setLeftCollapsed((v) => !v)}
        mobilePane={mobilePane}
        onMobilePaneChange={setMobilePane}
        onOpenHistory={openHistory}
        onGoHome={goHome}
        onRerun={wb.actions.rerun}
        onOpenNewTab={() => wb.activeSnapshot && openSnapshotInNewTab(wb.activeSnapshot)}
        onDownload={() => wb.activeSnapshot && downloadSnapshotHtml(wb.project.name, wb.activeSnapshot)}
      />

      <main className="flex min-h-0 flex-1 overflow-hidden">
        {!leftCollapsed && (
          <aside
            className={`${
              mobilePane === 'sop' ? 'flex w-full' : 'hidden'
            } min-h-0 shrink-0 flex-col border-r border-white/[0.07] md:flex md:w-[400px] lg:w-[430px]`}
          >
            <SopPanel
              wb={wb}
              waitingSec={waitingSec}
              onOpenHistory={openHistory}
              onOpenHistoryDiff={openHistoryDiff}
              onInspectVersion={inspectVersion}
              onDownload={() => wb.activeSnapshot && downloadSnapshotHtml(wb.project.name, wb.activeSnapshot)}
            />
          </aside>
        )}

        <section
          className={`${
            mobilePane === 'sandbox' ? 'flex' : 'hidden'
          } min-w-0 flex-1 flex-col md:flex`}
        >
          <SandboxPanel
            wb={wb}
            tab={tab}
            onTabChange={setTab}
            viewport={viewport}
            followMode={followMode}
            waitingSec={waitingSec}
            onOpenHistory={openHistory}
          />
        </section>
      </main>

      <HistoryDrawer
        open={historyOpen}
        snapshots={wb.project.snapshots}
        activeVersion={wb.project.activeVersion}
        initialCompare={historyCompare}
        busy={wb.busy !== null}
        onSelectVersion={wb.actions.selectVersion}
        onDownloadSnapshot={(snap) => downloadSnapshotHtml(wb.project.name, snap)}
        onClose={() => {
          setHistoryOpen(false);
          setHistoryCompare(null);
        }}
      />
    </div>
  );
}
