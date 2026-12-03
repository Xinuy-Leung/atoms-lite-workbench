import type { ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'outline' | 'danger' | 'ghost' | 'emerald' | 'amber';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-[#4F6BF6] text-white border border-transparent hover:bg-[#5E78F8]',
  outline: 'bg-[#242427] text-zinc-200 border border-white/[0.08] hover:bg-[#2E2E32] hover:text-white',
  danger: 'bg-rose-500/90 text-white border border-transparent hover:bg-rose-500',
  ghost: 'bg-transparent text-zinc-400 border border-transparent hover:bg-white/[0.06] hover:text-zinc-100',
  emerald: 'bg-emerald-600 text-white border border-transparent hover:bg-emerald-500',
  amber: 'bg-amber-500/15 text-amber-200 border border-amber-500/25 hover:bg-amber-500/25',
};

export function Btn({
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-colors duration-150 disabled:pointer-events-none disabled:opacity-45 ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}
