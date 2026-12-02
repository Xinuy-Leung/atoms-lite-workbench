import { useWorkbench } from '@/hooks/useWorkbench';
import { SopPanel } from '@/components/workbench/SopPanel';
import { SandboxPanel } from '@/components/workbench/SandboxPanel';

export default function Index() {
  const wb = useWorkbench();
  return (
    <div className="flex min-h-screen flex-col lg:h-screen">
      <header className="flex h-11 shrink-0 items-center justify-between bg-[#16181D] px-4 text-[#F4F2EE]">
        <div className="flex items-baseline gap-3">
          <span className="text-[15px] font-semibold tracking-tight">Atoms-Lite</span>
          <span className="hidden font-mono text-[10px] uppercase tracking-[0.14em] text-[#F4F2EE]/60 sm:inline">
            AI Native App Workbench
          </span>
        </div>
        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#F4F2EE]/60">PM → ENG → QA</span>
      </header>
      <main className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <aside className="shrink-0 border-[#DAD6CE] bg-[#FAF9F6] lg:w-[440px] lg:overflow-y-auto lg:border-r">
          <SopPanel wb={wb} />
        </aside>
        <section className="min-w-0 flex-1 border-t border-[#DAD6CE] lg:border-t-0">
          <SandboxPanel wb={wb} />
        </section>
      </main>
    </div>
  );
}
