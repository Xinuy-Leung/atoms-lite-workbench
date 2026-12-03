import type { ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'outline' | 'danger' | 'ghost' | 'emerald' | 'amber';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-blue-600 text-white border border-blue-500/80 hover:bg-blue-500',
  outline: 'bg-[#101116] text-zinc-200 border border-zinc-800 hover:border-zinc-700 hover:bg-[#14161D]',
  danger: 'bg-rose-600 text-white border border-rose-500/80 hover:bg-rose-500',
  ghost: 'bg-transparent text-zinc-400 border border-transparent hover:bg-zinc-800/70 hover:text-zinc-100',
  emerald: 'bg-emerald-600 text-white border border-emerald-500/80 hover:bg-emerald-500',
  amber: 'bg-amber-500/15 text-amber-200 border border-amber-500/40 hover:bg-amber-500/25',
};

export function Btn({
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors duration-150 disabled:pointer-events-none disabled:opacity-45 ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}
